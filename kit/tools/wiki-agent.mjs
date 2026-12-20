// wiki-agent v0.16 — 메뉴 하나를 끝까지 정리하는 에이전트 (외부 패키지 없음)
//
// 생각: 모델에게 "페이지를 써라"고 맡기지 않는다. 일을 이 프로그램이 쥐고, 모델에게는 작은 질문만 한다.
//   1) 뼈대(추출 결과)로 알 수 있는 것은 모델 없이 채운다. (흐름, 화면, API, SQL, 테이블)
//   2) 소스를 읽어야만 알 수 있는 것만 모델에게 묻는다. 파일 하나에 질문 하나, 답은 JSON.
//      (버튼과 동작, 권한 검사, 업무 규칙, 목적)
//   3) 모델의 답은 이 프로그램이 검사한다. 근거로 든 글자가 그 파일에 실제로 있어야 받아들인다. 없으면 버린다.
//   4) 받아들인 것만으로 양식에 맞춰 페이지를 조립하고, 목차·데이터·기록을 갱신하고, 점검을 돌린다.
// 그래서 작은 모델(PC에서 도는 모델)로도 돌 수 있고, 모델이 없어도 1)과 4)는 된다.
//
// 실행: 위키 폴더에서
//   node tools/wiki-agent.mjs start <메뉴 이름 | 메뉴 ID | 화면 주소 | 전체>   작업을 만든다 (사본 가져오기 포함)
//   node tools/wiki-agent.mjs next                      다음 질문을 보여준다 (모델에게 그대로 준다)
//   node tools/wiki-agent.mjs submit <답 파일>           답을 검사해 받아들인다
//   node tools/wiki-agent.mjs run --url http://localhost:11434 --model <모델 이름>      로컬 모델로 끝까지 돌린다
//       주소가 /v1 로 끝나면 OpenAI 방식(chat/completions), 아니면 Ollama 방식(api/chat)으로 부른다.
//       Ollama 방식에서는 생각 과정을 끄고(--think 로 켠다) 문맥 길이를 8192로 잡는다(--ctx 로 바꾼다).
//   node tools/wiki-agent.mjs build [메뉴]               페이지를 조립한다 (질문이 남아 있어도 된다)
//   node tools/wiki-agent.mjs status                    진행 상태
//
// 모델은 Ollama 이거나 OpenAI 방식의 chat/completions 주소면 된다 (LM Studio, llama.cpp 서버 등).
// 프로젝트 폴더는 읽지 않는다. 소스는 tools/wiki-context.mjs 가 가져온 사본(context/src/)에서만 읽는다.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const root = process.cwd()
const args = process.argv.slice(2), cmd = args[0]
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d }
const rest = args.slice(1).filter((a, i, arr) => !a.startsWith('--') && !(arr[i - 1] ?? '').startsWith('--')).join(' ').trim()
const fail = (m) => { console.error(m); process.exit(1) }
if (!fs.existsSync(path.join(root, 'CLAUDE.md')) || !fs.existsSync(path.join(root, 'config.local.md'))) fail('위키 폴더에서 실행한다. (CLAUDE.md 와 config.local.md 가 있는 폴더)')
const agentDir = path.join(root, 'agent'), srcRoot = path.join(root, 'context', 'src')
const readJson = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return d } }
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const today = localDate()

// ---------- 뼈대 ----------
const nodes = readJson(path.join(root, 'data/skeleton-nodes.json')), edges = readJson(path.join(root, 'data/skeleton-edges.json'))
if (!nodes || !edges) fail('뼈대 데이터가 없다. node tools/wiki-extract.mjs 를 먼저 실행한다.')
const byId = new Map(nodes.map((n) => [n.id, n]))
const outE = new Map(), inE = new Map()
for (const e of edges) { (outE.get(e.from) ?? outE.set(e.from, []).get(e.from)).push(e); (inE.get(e.to) ?? inE.set(e.to, []).get(e.to)).push(e) }
const lineOf = (s) => Number(String(s ?? '').split(':').pop()) || 0
const fileOf = (s) => String(s ?? '').replace(/:\d+$/, '')
const myMenus = nodes.filter((n) => n.type === 'menu' && !n.outside)
const slugOf = (m) => (m.routeName ?? m.route ?? m.id.slice(5)).replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'menu'
const stateFile = (m) => path.join(agentDir, slugOf(m) + '.json')
function findMenu(q) {
  const keys = (n) => [n.id, n.id.slice(5), n.name, n.route, n.routeName, slugOf(n)].filter(Boolean).map((v) => v.toLowerCase())
  const k = q.toLowerCase()
  let hit = myMenus.filter((n) => keys(n).includes(k))
  if (!hit.length) hit = myMenus.filter((n) => keys(n).some((v) => v.includes(k)))
  if (!hit.length) fail(`"${q}" 에 맞는 담당 메뉴가 없다. data/skeleton-report.md 의 "담당 메뉴별 요약"을 본다.`)
  if (hit.length > 1) fail(`"${q}" 에 맞는 메뉴가 여러 개다:\n` + hit.map((n) => `- ${n.name} (${n.route ?? n.id})`).join('\n'))
  return hit[0]
}
function chainOf(menuId) { // 메뉴에서 닿는 항목과 연결 (소스의 줄 순서로)
  const seen = new Set([menuId]), list = [], st = [menuId]
  while (st.length) { const c = st.shift(); for (const e of [...(outE.get(c) ?? [])].sort((a, b) => lineOf(a.source) - lineOf(b.source))) { list.push(e); if (!seen.has(e.to)) { seen.add(e.to); st.push(e.to) } } }
  return { ids: [...seen], edges: list }
}

// ---------- 사본 읽기 ----------
const copyPath = (ref) => path.join(srcRoot, ref.replace(':', '/'))
const readCopy = (ref) => { const p = copyPath(ref); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(/\r\n?/g, '\n') : null }
const numbered = (text, from, to) => text.split('\n').slice(from - 1, to).map((l, i) => `${String(from + i).padStart(4)}| ${l}`).join('\n')
const CHUNK = 320 // 한 번에 보여주는 줄 수. 작은 모델이 놓치지 않을 만큼만

// ---------- 질문 만들기 ----------
const PRE = { // 물어볼 가치가 있는 파일인지 미리 거른다 (모델 호출을 줄인다)
  auth: /auth|perm|role|권한|grant|@PreAuthorize|@Secured|hasAny|isAdmin|v-permission|v-auth/i,
  rules: /\bif\s*\(|throw\s+new|\.isEmpty\(|==\s*null|!=\s*null|validate|check/i,
}
function makeTasks(menu) {
  const { ids, edges: ch } = chainOf(menu.id)
  const tasks = []
  const add = (kind, ref, extra = {}) => {
    const text = readCopy(ref); if (text == null) return
    if (PRE[kind] && !PRE[kind].test(text)) return
    const n = text.split('\n').length
    for (let from = 1; from <= n; from += CHUNK) tasks.push({ id: `${kind}:${ref}:${from}`, kind, ref, from, to: Math.min(n, from + CHUNK + 20 - 1), status: 'pending', tries: 0, ...extra })
  }
  const vue = ids.map((i) => byId.get(i)).filter((n) => (n.type === 'screen' || n.type === 'component') && !n.outside && n.self)
  for (const n of vue) {
    const apis = ch.filter((e) => e.from === n.id && e.type === 'calls').map((e) => ({ api: e.to.slice(4), line: lineOf(e.source), fn: e.fn ?? null }))
    add('actions', n.self, { node: n.id, apis })
    add('auth', n.self, { node: n.id, side: '화면' })
  }
  const be = new Map() // 파일 -> 종류
  for (const i of ids) { const n = byId.get(i); if (n.outside || n.common) continue; if (n.type === 'api') be.set(fileOf(n.source), 'api'); else if (n.type === 'service' && !be.has(fileOf(n.source))) be.set(fileOf(n.source), 'service') }
  for (const [ref, kind] of be) { if (kind === 'api') add('auth', ref, { side: 'API' }); else add('rules', ref) }
  tasks.push({ id: 'summary', kind: 'summary', status: 'pending', tries: 0 })
  return tasks
}

const RULES = `너는 소스 코드에서 사실만 뽑는 도구다. 지켜야 할 것:
- 아래에 보여준 소스에 실제로 있는 것만 답한다. 짐작하지 않는다. 없으면 빈 목록으로 답한다.
- 모든 항목에 "line"(그 내용이 있는 줄 번호)과 "quote"(그 줄에 있는 글자를 그대로 옮긴 것, 5~60자)를 넣는다. quote 는 한 글자도 바꾸지 않는다.
- JSON 하나만 답한다. 설명, 머리말, 코드 블록 표시를 붙이지 않는다.`
function promptOf(state, t) {
  const src = t.ref ? numbered(readCopy(t.ref), t.from, t.to) : ''
  const head = t.ref ? `파일: ${t.ref} (${t.from}~${t.to}줄)\n\n${src}\n\n` : ''
  if (t.kind === 'actions') return `${RULES}

할 일: 이 화면 파일에서 사용자가 하는 동작(버튼 누르기, 조회, 저장, 삭제, 행 선택 등)을 찾는다.
각 동작이 어떤 함수를 부르고, 그 함수가 아래 "API 목록" 중 무엇을 부르는지 적는다. API를 부르지 않으면 "api" 는 null 이다.
"api" 에는 API 목록에 있는 값만 그대로 쓴다.

API 목록 (이 파일에서 도구가 찾은 호출):
${t.apis.length ? t.apis.map((a) => `- "${a.api}" — ${a.fn ? `이 파일에서 ${a.fn}( ) 를 부르면 호출된다` : `${a.line}번째 줄 근처에서 호출한다`}`).join('\n') : '- 없음'}

${head}답 형식:
{"actions":[{"label":"화면에 보이는 이름이나 동작 (예: 삭제 버튼)","line":3,"quote":"@click=\\"remove\\"","handler":"remove","api":"POST /api/x/delete"}]}`
  if (t.kind === 'auth') return `${RULES}

할 일: 이 파일에서 권한을 검사하는 곳을 찾는다. (권한 코드로 버튼을 보이거나 숨기는 곳, 권한 어노테이션, 역할을 확인하는 조건)
권한과 관계없는 조건은 넣지 않는다.

${head}답 형식:
{"checks":[{"line":3,"quote":"v-if=\\"hasAuth('X_DEL')\\"","code":"X_DEL","target":"무엇을 막는지 (예: 삭제 버튼)"}]}`
  if (t.kind === 'rules') return `${RULES}

할 일: 이 서비스 파일에서 업무 규칙을 찾는다. (값을 검사해 예외를 던지는 곳, 상태에 따라 처리를 달리하는 곳, 지울 수 없는 조건 등)
단순한 null 검사나 로그 출력은 넣지 않는다. "rule" 은 코드가 하는 일을 한국어 한 문장으로 쓴다.

${head}답 형식:
{"rules":[{"line":41,"quote":"if (order.isClosed())","method":"saveOrder","rule":"마감된 주문은 저장할 수 없다"}]}`
  // summary: 모은 사실만 보여주고 목적을 쓰게 한다
  const f = factsText(state)
  return `너는 정리된 사실만으로 짧은 설명을 쓰는 도구다. 아래 사실에 없는 내용을 보태지 않는다. JSON 하나만 답한다.

할 일: 이 메뉴로 무엇을 하는지 한국어 두 문장 이내로 쓴다. 업무 배경은 짐작하지 않는다. 화면 동작과 다루는 데이터만 말한다.

사실:
${f}

답 형식:
{"purpose":"…"}`
}

// ---------- 답 검사 ----------
function parseJson(raw) {
  let s = String(raw).replace(/^﻿/, '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  const a = s.indexOf('{'), b = s.lastIndexOf('}')
  if (a < 0 || b <= a) throw new Error('JSON 을 찾지 못했다')
  return JSON.parse(s.slice(a, b + 1))
}
const squash = (s) => String(s).replace(/\s+/g, ' ').trim()
function locate(lines, from, to, line, quote) { // quote 가 실제로 있는 줄을 찾는다. 줄 번호가 조금 틀려도 글자가 있으면 바로잡는다
  const q = squash(quote)
  if (q.length < 3) return { error: 'quote 가 너무 짧다' }
  const has = (n) => n >= 1 && n <= lines.length && squash(lines[n - 1]).includes(q)
  for (const d of [0, 1, -1, 2, -2]) if (has(line + d)) return { line: line + d }
  const all = []; for (let n = from; n <= to; n++) if (has(n)) all.push(n)
  if (all.length === 1) return { line: all[0], fixed: true }
  if (all.length > 1) return { line: all.sort((x, y) => Math.abs(x - line) - Math.abs(y - line))[0], fixed: true }
  return { error: '그 글자가 보여준 소스에 없다' }
}
function check(t, ans) {
  const ok = [], bad = []
  if (t.kind === 'summary') {
    const p = squash(ans.purpose ?? '')
    if (p.length < 8 || p.length > 300) return { ok, bad: [{ why: 'purpose 가 없거나 너무 길다 (300자 이내)' }] }
    return { ok: [{ purpose: p }], bad }
  }
  const key = { actions: 'actions', auth: 'checks', rules: 'rules' }[t.kind]
  const items = ans[key] ?? (ans && typeof ans === 'object' && !Array.isArray(ans) ? [] : null) // 작은 모델은 찾은 것이 없을 때 {} 만 답하기도 한다. 빈 목록으로 본다
  if (!Array.isArray(items)) return { ok, bad: [{ why: `"${key}" 목록이 없다` }] }
  const lines = readCopy(t.ref).split('\n')
  const allowed = new Set((t.apis ?? []).map((a) => a.api))
  for (const it of items.slice(0, 60)) {
    if (!it || typeof it !== 'object') { bad.push({ why: '항목이 객체가 아니다' }); continue }
    const loc = locate(lines, t.from, t.to, Number(it.line), it.quote ?? '')
    if (loc.error) { bad.push({ item: it, why: loc.error }); continue }
    const base = { ref: t.ref, line: loc.line, quote: squash(it.quote).slice(0, 80) }
    if (t.kind === 'actions') {
      const label = squash(it.label ?? '').slice(0, 60)
      if (!label) { bad.push({ item: it, why: 'label 이 없다' }); continue }
      let api = it.api == null || it.api === '' || it.api === 'null' ? null : String(it.api).trim()
      if (api && !allowed.has(api)) { bad.push({ item: it, why: `api "${api}" 는 API 목록에 없다` }); continue }
      const handler = /^[\w$.]{1,60}$/.test(String(it.handler ?? '')) && lines.some((l) => l.includes(String(it.handler).split('.').pop())) ? String(it.handler) : null
      ok.push({ ...base, label, handler, api, node: t.node })
    } else if (t.kind === 'auth') {
      const code = squash(it.code ?? '').slice(0, 80)
      if (code && !lines.join('\n').includes(code)) { bad.push({ item: it, why: `code "${code}" 가 파일에 없다` }); continue }
      ok.push({ ...base, code, target: squash(it.target ?? '').slice(0, 60), side: t.side })
    } else {
      const rule = squash(it.rule ?? '').slice(0, 160)
      if (rule.length < 4) { bad.push({ item: it, why: 'rule 이 없다' }); continue }
      ok.push({ ...base, rule, method: /^[\w$]{1,60}$/.test(String(it.method ?? '')) ? String(it.method) : '' })
    }
  }
  const seen = new Set()
  return { ok: ok.filter((x) => { const k = `${x.line}|${x.label ?? x.code ?? x.rule}`; if (seen.has(k)) return false; seen.add(k); return true }), bad }
}
const MAX_TRIES = 2
function submit(state, raw) {
  const t = state.tasks.find((x) => x.status === 'pending'); if (!t) return { done: true }
  t.tries++
  let res
  try { res = check(t, parseJson(raw)) } catch (e) { res = { ok: [], bad: [{ why: 'JSON 형식이 아니다: ' + e.message }] } }
  // 받아들일 것이 있거나 더 물어볼 수 없으면 끝낸다. 전부 틀렸으면 한 번 더 묻는다
  const retry = !res.ok.length && res.bad.length && t.tries < MAX_TRIES
  if (!retry) { t.status = res.ok.length || !res.bad.length ? 'done' : 'failed'; t.accepted = res.ok; t.rejected = res.bad.length }
  else t.feedback = res.bad.slice(0, 5).map((b) => `- ${b.why}${b.item ? `: ${JSON.stringify(b.item).slice(0, 120)}` : ''}`).join('\n')
  save(state)
  return { task: t, ...res, retry }
}
const save = (state) => { fs.mkdirSync(agentDir, { recursive: true }); fs.writeFileSync(stateFile(byId.get(state.menu)), JSON.stringify(state, null, 1) + '\n') }
const loadState = (m) => readJson(stateFile(m))
function currentState() { // 진행 중인 메뉴 (질문이 남은 것 중 가장 먼저 만든 것)
  if (!fs.existsSync(agentDir)) return null
  const all = fs.readdirSync(agentDir).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(agentDir, f))).filter((s) => s && byId.has(s.menu))
  return all.filter((s) => s.tasks.some((t) => t.status === 'pending')).sort((a, b) => a.started.localeCompare(b.started) || a.order - b.order)[0] ?? null
}
const facts = (state, kind) => state.tasks.filter((t) => t.kind === kind).flatMap((t) => t.accepted ?? [])

// ---------- 조립: 뼈대 + 받아들인 답 -> 페이지 ----------
const cite = (s) => (s ? `\`${s}\`` : '')
const short = (id) => id.replace(/^\w+:/, '')
const outTag = (n) => (n?.outside ? ' (담당 밖)' : n?.common ? ' (공통)' : '')
const COMMON_LINK = '[공통](../common.md)' // 공통 API의 안쪽(서비스·SQL·테이블)은 메뉴 페이지에 풀지 않고 공통 페이지로 잇는다
function model(menu) { // 이 메뉴에 대해 뼈대가 아는 것
  const { ids, edges: ch } = chainOf(menu.id)
  const N = (t) => ids.map((i) => byId.get(i)).filter((n) => n.type === t)
  const out = (id, type) => ch.filter((e) => e.from === id && (!type || e.type === type))
  const services = (id, seen = new Set()) => out(id, 'calls').filter((e) => e.to.startsWith('service:') && !seen.has(e.to)).flatMap((e) => { seen.add(e.to); return [e.to, ...services(e.to, seen)] })
  const sqls = (id, seen = new Set()) => { const r = []; const walk = (x) => { for (const e of out(x, 'calls')) { if (e.to.startsWith('sql:')) { if (!r.includes(e.to)) r.push(e.to) } else if (!seen.has(e.to)) { seen.add(e.to); walk(e.to) } } }; walk(id); return r }
  const tablesOf = (sqlId) => out(sqlId).filter((e) => e.type === 'reads' || e.type === 'writes')
  const apis = N('api').map((a) => {
    const sv = services(a.id), sq = sqls(a.id)
    const tb = new Map(); for (const s of sq) for (const e of tablesOf(s)) { const o = tb.get(e.to) ?? tb.set(e.to, { r: false, w: false }).get(e.to); if (e.type === 'writes') o.w = true; else o.r = true }
    const callers = ch.filter((e) => e.to === a.id && e.type === 'calls' && /^(screen|component):/.test(e.from))
    return { a, sv, sq, tb, callers }
  })
  return { ids, ch, screens: N('screen'), comps: N('component'), apis, sqlN: N('sql'), tables: N('table'), out, tablesOf }
}
function factsText(state) {
  const menu = byId.get(state.menu), m = model(menu)
  const acts = facts(state, 'actions')
  return [
    `메뉴: ${menu.name} (${menu.route ?? ''})`,
    `화면 파일: ${m.screens.map((s) => s.name).join(', ')}`,
    `동작: ${acts.map((a) => `${a.label}${a.api ? ` → ${a.api}` : ''}`).join('; ') || '확인된 것 없음'}`,
    `API: ${m.apis.map((x) => short(x.a.id)).join('; ') || '없음'}`,
    `변경하는 테이블: ${[...new Set(m.apis.flatMap((x) => [...x.tb].filter(([, v]) => v.w).map(([t]) => short(t))))].join(', ') || '없음'}`,
    `조회만 하는 테이블: ${[...new Set(m.apis.flatMap((x) => [...x.tb].map(([t]) => t)))].filter((t) => !m.apis.some((x) => x.tb.get(t)?.w)).map(short).join(', ') || '없음'}`,
  ].join('\n')
}
const OPK = { select: '조회', insert: '등록', update: '수정', delete: '삭제', merge: '등록·수정' }
function buildPage(menu, state) {
  const m = model(menu), acts = state ? facts(state, 'actions') : [], checks = state ? facts(state, 'auth') : [], rules = state ? facts(state, 'rules') : []
  const purpose = state ? facts(state, 'summary')[0]?.purpose : null
  const pending = state ? state.tasks.filter((t) => t.status === 'pending').length : null
  const todo = []
  const asked = (kind) => state && state.tasks.some((t) => t.kind === kind && t.status !== 'pending')
  const actOf = (apiId) => acts.filter((a) => a.api === short(apiId)).map((a) => a.label)
  const tbCell = (tb) => [...tb].map(([t, v]) => `${short(t)} (${v.w ? 'W' : 'R'})${outTag(byId.get(t))}`).join(', ') || '없음'
  const row = (...c) => `| ${c.map((x) => String(x ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ')} |`
  const main = m.screens.filter((s) => m.ch.some((e) => e.from === menu.id && e.to === s.id && !e.sub))
  const subs = m.screens.filter((s) => !main.includes(s))
  const routes = [menu.route, ...subs.flatMap((s) => s.routes ?? [])].filter(Boolean)
  if (menu.noTitle) todo.push('메뉴 이름: 소스에서 찾지 못했다. 라우트 이름으로 적었다. data/raw/menus.csv 에 넣으면 붙는다')
  if (!state) todo.push('버튼과 동작, 권한 검사, 업무 규칙, 목적: 모델에게 묻지 않았다 (wiki-agent start 로 시작한다)')
  else if (pending) todo.push(`모델에게 물을 질문이 ${pending}개 남아 있다 (wiki-agent next 또는 run)`)
  const viaW = (x) => [...x.tb].filter(([, v]) => v.w).map(([t]) => `${short(t)} (W, 공통 경유)`) // 공통 API가 변경하는 테이블은 메뉴에도 남긴다 (영향 범위)
  const flow = m.apis.map((x) => x.a.common
    ? row(actOf(x.a.id).join(', ') || '확인 필요', [...new Set(x.callers.map((e) => byId.get(e.from).name))].join(', '), short(x.a.id) + outTag(x.a), COMMON_LINK, COMMON_LINK, viaW(x).join(', ') || COMMON_LINK)
    : row(actOf(x.a.id).join(', ') || '확인 필요', [...new Set(x.callers.map((e) => byId.get(e.from).name))].join(', '), short(x.a.id) + outTag(x.a), x.sv.map(short).join(' → ') || '없음', x.sq.map(short).join(', ') || '없음', tbCell(x.tb)))
  // 공통 API를 거쳐서만 닿는 SQL은 이 메뉴의 표에 적지 않는다
  const ownSql = new Set(m.apis.filter((x) => !x.a.common).flatMap((x) => x.sq)), viaCommon = new Set(m.apis.filter((x) => x.a.common).flatMap((x) => x.sq).filter((q) => !ownSql.has(q)))
  const mySql = m.sqlN.filter((q) => !viaCommon.has(q.id))
  for (const e of m.ch.filter((e) => e.why && !e.manual)) todo.push(`추정 연결: ${short(e.from)} → ${short(e.to)} — ${e.why} ${cite(e.at ?? e.source)}`) // 도구가 확실하다고 본 연결은 적지 않는다
  if (m.apis.some((x) => !actOf(x.a.id).length)) todo.push('흐름 요약의 "동작"이 확인 필요인 API: 어느 버튼에서 부르는지 확인하지 못했다')
  const screenRows = [
    ...main.map((s) => row('메인 화면', s.self ? s.self.split(':')[1] : s.name, cite(s.source))),
    ...subs.map((s) => row('딸린 화면', (s.self ? s.self.split(':')[1] : s.name) + ((s.routes ?? []).length ? ` (${s.routes.join(', ')})` : ''), cite(s.source))),
    ...m.comps.map((c) => row('팝업·하위 컴포넌트', (c.self ? c.self.split(':')[1] : c.name) + outTag(c), cite(c.source))),
  ]
  const actRows = acts.map((a) => row(a.label, a.handler ?? '확인 필요', a.api ?? '없음', cite(`${a.ref}:${a.line}`)))
  const apiRows = m.apis.map((x) => { const [verb, ...u] = short(x.a.id).split(' '); return row(verb, u.join(' ') + outTag(x.a), x.a.name, x.a.common ? COMMON_LINK : x.sv.map(short).join(' → ') || '없음', cite(x.a.source)) })
  const sqlRows = mySql.map((s) => row(short(s.id) + outTag(s), OPK[s.op] ?? '확인 필요', m.tablesOf(s.id).map((e) => short(e.to)).join(', ') || '확인 필요', s.dynamic ? '있음' : '없음', cite(s.source)))
  const tbUse = new Map(); for (const s of mySql) for (const e of m.tablesOf(s.id)) { const o = tbUse.get(e.to) ?? tbUse.set(e.to, { r: false, w: false }).get(e.to); if (e.type === 'writes') o.w = true; else o.r = true }
  for (const q of viaCommon) for (const e of m.tablesOf(q)) if (e.type === 'writes') { const o = tbUse.get(e.to) ?? tbUse.set(e.to, { r: false, w: false }).get(e.to); if (!o.w) o.via = true } // 공통을 거쳐 변경하는 테이블
  const tbRows = [...tbUse].map(([t, v]) => { const p = `tables/${short(t).toLowerCase().replace(/_/g, '-')}.md`; return row(short(t) + outTag(byId.get(t)), v.r ? 'O' : '', v.w ? 'O' : v.via ? 'O (공통 경유)' : '', fs.existsSync(path.join(root, p)) ? `[${short(t)}](../${p})` : v.w ? '없음' : '없음 (조회만)') })
  // 권한: 화면과 API를 나란히
  const authRows = checks.map((c) => row(c.target || c.code || '확인 필요', c.side === '화면' ? `${c.code || c.quote}` : '', c.side === 'API' ? `${c.code || c.quote}` : '', cite(`${c.ref}:${c.line}`)))
  const scr = checks.filter((c) => c.side === '화면').length, api = checks.filter((c) => c.side === 'API').length
  const mismatch = !asked('auth') ? '확인 필요' : scr && !api ? `화면에서 검사하는 곳이 ${scr}곳 있는데 API(컨트롤러)에서는 권한 검사를 찾지 못했다. 공통 필터나 인터셉터에서 검사하는지 확인 필요` : !scr && api ? `API에서 검사하는 곳이 ${api}곳 있는데 화면에서는 찾지 못했다` : '없음'
  if (asked('auth') && scr && !api) todo.push('권한: API 쪽 검사를 컨트롤러에서 찾지 못했다 (공통 필터·인터셉터일 수 있다)')
  // 관련 메뉴: 같은 테이블을 쓰는 다른 담당 메뉴
  const related = new Map()
  for (const [t] of tbUse) { const st = [t], seen = new Set([t]); while (st.length) { const c = st.pop(); for (const e of inE.get(c) ?? []) { if (seen.has(e.from)) continue; seen.add(e.from); const n = byId.get(e.from); if (n.type === 'menu') { if (n.id !== menu.id) (related.get(n.id) ?? related.set(n.id, new Set()).get(n.id)).add(short(t)) } else if (!n.common) st.push(e.from) } } } // 공통을 거쳐 같은 테이블에 닿는 것만으로는 관련 메뉴로 보지 않는다
  const relRows = [...related].slice(0, 30).map(([id, ts]) => { const n = byId.get(id), p = `menus/${slugOf(n)}.md`; return `- ${!n.outside && fs.existsSync(path.join(root, p)) ? `[${n.name}](${slugOf(n)}.md)` : n.name}${outTag(n)} — 같은 테이블: ${[...ts].join(', ')}` })
  return `# ${menu.name}

- 상태: 초안
- 작성일: ${today}
- 메뉴 ID: ${menu.id.slice(5) === menu.route ? '해당 없음' : menu.id.slice(5)}
- 메뉴 경로: 확인 필요
- 화면 주소: ${routes.join(', ') || '확인 필요'}
- 만든 방법: wiki-agent (뼈대 + 모델 답 ${acts.length + checks.length + rules.length}건을 소스와 대조해 채택)

## 1. 목적

${purpose ?? '확인 필요'}

## 2. 흐름 요약

동작 하나를 화면부터 테이블까지 한 줄로 적는다. 이 표만 봐도 전체가 보여야 한다.

| 동작 | 화면 | API | 서비스 | SQL | 테이블 (조회 R / 변경 W) |
|---|---|---|---|---|---|
${flow.join('\n')}

## 3. 화면

| 구분 | 파일 | 출처 |
|---|---|---|
${screenRows.join('\n')}

### 주요 동작

| 동작 (버튼·이벤트) | 처리 함수 | 호출 API 함수 | 출처 |
|---|---|---|---|
${actRows.join('\n') || row('확인 필요', '', '', '')}

## 4. API

| 메서드 | 주소 | 컨트롤러 메서드 | 서비스 메서드 | 출처 |
|---|---|---|---|---|
${apiRows.join('\n')}

## 5. SQL과 테이블

| SQL ID (또는 메서드) | 종류 (조회·등록·수정·삭제) | 테이블 | 동적 조건 | 출처 |
|---|---|---|---|---|
${sqlRows.join('\n')}

### 사용하는 테이블

| 테이블 | 조회 | 변경 | 페이지 |
|---|---|---|---|
${tbRows.join('\n')}

## 6. 권한

### 역할별 권한

| 역할 | 조회 | 등록·수정 | 삭제 | 근거 |
|---|---|---|---|---|
| 확인 필요 | | | | 권한 데이터(data/raw)가 없다 |

### 동작별 권한 검사 위치

| 동작 | 화면에서 검사 | API에서 검사 | 출처 |
|---|---|---|---|
${authRows.join('\n') || row(asked('auth') ? '찾지 못했다' : '확인 필요', '', '', '')}

- 화면과 API의 검사가 서로 다르거나, 화면에서만 막고 API에서는 막지 않는 동작이 있으면 아래에 적는다.
- 불일치: ${mismatch}

## 7. 업무 규칙과 주의사항

${rules.map((r) => `- ${r.rule}${r.method ? ` (${r.method})` : ''} ${cite(`${r.ref}:${r.line}`)}`).join('\n') || (asked('rules') || (state && !state.tasks.some((t) => t.kind === 'rules')) ? '소스에서 찾은 규칙이 없다.' : '확인 필요')}

## 8. 관련 메뉴

${relRows.join('\n') || '같은 테이블을 쓰는 다른 담당 메뉴를 찾지 못했다.'}

## 9. 확인 필요

${todo.map((t) => `- ${t}`).join('\n') || '없음'}
`
}
// ---------- 공통 페이지 ----------
// 공통 API마다 안쪽(서비스·SQL·테이블)과 그것을 부르는 메뉴를 한 장에 적는다. 뼈대만으로 만든다 (모델에게 묻지 않는다)
function buildCommon() {
  const row = (...c) => `| ${c.map((x) => String(x ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ')} |`
  const out = (id, type) => (outE.get(id) ?? []).filter((e) => !type || e.type === type)
  const sqlsOf = (id) => { const r = [], seen = new Set(); const walk = (x) => { for (const e of out(x, 'calls')) { if (e.to.startsWith('sql:')) { if (!r.includes(e.to)) r.push(e.to) } else if (!seen.has(e.to)) { seen.add(e.to); walk(e.to) } } }; walk(id); return r }
  const svOf = (id, seen = new Set()) => out(id, 'calls').filter((e) => e.to.startsWith('service:') && !seen.has(e.to)).flatMap((e) => { seen.add(e.to); return [e.to, ...svOf(e.to, seen)] })
  const tbOf = (q) => out(q).filter((e) => e.type === 'reads' || e.type === 'writes')
  const apis = nodes.filter((n) => n.type === 'api' && n.common && !n.outside).sort((a, b) => a.id.localeCompare(b.id))
  const sqlIds = [...new Set([...apis.flatMap((a) => sqlsOf(a.id)), ...nodes.filter((n) => n.type === 'sql' && n.common && !n.outside).map((n) => n.id)])]
  const apiRows = apis.map((a) => { const tb = new Map(); for (const q of sqlsOf(a.id)) for (const e of tbOf(q)) { const o = tb.get(e.to) ?? tb.set(e.to, { w: false }).get(e.to); if (e.type === 'writes') o.w = true }
    return row(short(a.id), a.name, svOf(a.id).map(short).join(' → ') || '없음', sqlsOf(a.id).map(short).join(', ') || '없음', [...tb].map(([t, v]) => `${short(t)} (${v.w ? 'W' : 'R'})`).join(', ') || '없음', cite(a.source)) })
  const sqlRows = sqlIds.map((id) => byId.get(id)).map((q) => row(short(q.id) + (q.common ? '' : ' (공통 밖)'), OPK[q.op] ?? '확인 필요', tbOf(q.id).map((e) => short(e.to)).join(', ') || '확인 필요', q.dynamic ? '있음' : '없음', cite(q.source)))
  const tbUse = new Map(); for (const id of sqlIds) for (const e of tbOf(id)) { const o = tbUse.get(e.to) ?? tbUse.set(e.to, { r: false, w: false }).get(e.to); if (e.type === 'writes') o.w = true; else o.r = true }
  const tbRows = [...tbUse].map(([t, v]) => row(short(t) + (byId.get(t)?.outside ? ' (담당 밖)' : ''), v.r ? 'O' : '', v.w ? 'O' : '', byId.get(t)?.common ? 'O' : ''))
  const useRows = apis.flatMap((a) => myMenus.map((m) => { const { ids, edges: ch } = chainOf(m.id); if (!ids.includes(a.id)) return null; const p = `menus/${slugOf(m)}.md`
    return row(short(a.id), fs.existsSync(path.join(root, p)) ? `[${m.name}](${p})` : m.name, [...new Set(ch.filter((e) => e.to === a.id && e.type === 'calls').map((e) => byId.get(e.from)?.name))].join(', ')) }).filter(Boolean))
  const writes = [...tbUse].filter(([, v]) => v.w).map(([t]) => short(t)), unused = apis.filter((a) => !useRows.some((r) => r.includes(`| ${short(a.id)} |`)))
  const todo = ['개요: 공통이 무엇을 하는지는 사람이 적는다', ...(unused.length ? [`담당 메뉴에서 부르는 곳을 찾지 못한 공통 API ${unused.length}개: ${unused.slice(0, 8).map((a) => short(a.id)).join(', ')}`] : [])]
  const scopeText = (fs.readFileSync(path.join(root, 'config.local.md'), 'utf8').split(/^##\s*공통 범위.*$/m)[1]?.split(/^## /m)[0].split('\n').map((l) => l.match(/^\|\s*([A-Z][A-Z0-9]{1,9})\s*\|\s*([^|]+?)\s*\|\s*$/)).filter(Boolean).map((m) => `${m[1]}:${m[2]}`).join(', ')) || '확인 필요'
  return `# 공통

- 상태: 초안
- 작성일: ${today}
- 공통 범위: ${scopeText}
- 만든 방법: wiki-agent (뼈대로 채움)

## 1. 개요

확인 필요

공통 API ${apis.length}개, 공통 SQL ${sqlIds.length}개. 메뉴 페이지에는 "공통 ○○를 부른다"까지만 적고, 안쪽은 이 페이지에 한 번만 적는다.

## 2. 공통 API

| API | 컨트롤러 메서드 | 서비스 | SQL | 테이블 (R/W) | 출처 |
|---|---|---|---|---|---|
${apiRows.join('\n') || row('없음', '', '', '', '', '')}

## 3. 공통 SQL과 테이블

| SQL ID | 종류 | 테이블 | 동적 조건 | 출처 |
|---|---|---|---|---|
${sqlRows.join('\n') || row('없음', '', '', '', '')}

| 테이블 | 조회 | 변경 | 공통만 쓰는 테이블 |
|---|---|---|---|
${tbRows.join('\n') || row('없음', '', '', '')}

## 4. 쓰는 메뉴

| 공통 API | 메뉴 | 화면·컴포넌트 |
|---|---|---|
${useRows.join('\n') || row('없음', '', '')}

## 5. 주의사항

${writes.length ? `공통 API가 변경하는 테이블이 있다: ${writes.join(', ')}. 이 테이블의 변경은 공통을 부르는 메뉴 어디에서나 일어날 수 있다. 메뉴 페이지에는 "공통 경유"로 적혀 있다.` : '공통 API는 모두 조회만 한다. 변경하는 테이블이 없다.'}

## 6. 확인 필요

${todo.map((t) => `- ${t}`).join('\n')}
`
}
function writeCommon() { // 공통 범위가 없으면 아무것도 하지 않는다. 사람이 고친 공통 페이지는 덮어쓰지 않는다
  if (!nodes.some((n) => n.common)) return null
  const pf = path.join(root, 'common.md'), sf = path.join(agentDir, 'common.json'), text = buildCommon(), norm = (t) => t.replace(/\r\n?/g, '\n'), sum = (t) => createHash('sha1').update(norm(t)).digest('hex')
  const cur = fs.existsSync(pf) ? fs.readFileSync(pf, 'utf8') : null, st = readJson(sf, {})
  if (cur != null && norm(cur) !== norm(text) && sum(cur) !== st.pageSum && !args.includes('--force')) { console.log('common.md: 손으로 고친 페이지라 덮어쓰지 않았다. 새로 조립하려면 node tools/wiki-agent.mjs build --force'); return 'common.md' }
  fs.writeFileSync(pf, text); fs.mkdirSync(agentDir, { recursive: true }); fs.writeFileSync(sf, JSON.stringify({ pageSum: sum(text) }) + '\n')
  return 'common.md'
}
function writeAll(menu, state) {
  const slug = slugOf(menu), rel = `menus/${slug}.md`
  fs.mkdirSync(path.join(root, 'menus'), { recursive: true })
  // 에이전트가 마지막으로 쓴 뒤에 누가 고친 페이지는 덮어쓰지 않는다 (--force 를 주면 덮어쓴다)
  const pf = path.join(root, rel), text = buildPage(menu, state), norm = (t) => t.replace(/\r\n?/g, '\n'), sum = (t) => createHash('sha1').update(norm(t)).digest('hex')
  const cur0 = fs.existsSync(pf) ? fs.readFileSync(pf, 'utf8') : null
  if (cur0 != null && norm(cur0) !== norm(text) && sum(cur0) !== state.pageSum && !args.includes('--force')) {
    console.log(`${rel}: 손으로 고친 페이지라 덮어쓰지 않았다. 새로 조립하려면 node tools/wiki-agent.mjs build ${slug} --force`)
    return rel
  }
  fs.writeFileSync(pf, text)
  state.pageSum = sum(text); save(state)
  // 데이터: 이 메뉴 항목에 페이지를 건다
  const nf = path.join(root, 'data/nodes.json'), list = readJson(nf, [])
  const cur = list.find((n) => n.id === menu.id)
  if (cur) cur.page = rel; else list.push({ id: menu.id, type: 'menu', name: menu.name, page: rel, source: menu.source, ...(menu.route ? { route: menu.route } : {}) })
  fs.writeFileSync(nf, JSON.stringify(list, null, 2) + '\n')
  // 목차: 메뉴 표와 진행 현황을 실제 페이지에서 다시 만든다
  const ixf = path.join(root, 'index.md')
  if (fs.existsSync(ixf)) {
    let ix = fs.readFileSync(ixf, 'utf8').replace(/\r\n?/g, '\n')
    const pages = fs.readdirSync(path.join(root, 'menus')).filter((f) => f.endsWith('.md')).sort().map((f) => { const t = fs.readFileSync(path.join(root, 'menus', f), 'utf8'); return { f, title: t.match(/^# (.+)$/m)?.[1] ?? f, st: t.match(/^- 상태:\s*(.+)$/m)?.[1]?.trim() ?? '초안' } })
    const area = (f) => { const n = myMenus.find((x) => slugOf(x) === f.slice(0, -3)), s = n && nodes.find((x) => x.type === 'screen' && (outE.get(n.id) ?? []).some((e) => e.to === x.id)); return s?.self?.match(/modules\/[^/]+\/([^/]+)\//)?.[1] ?? '' }
    const table = `## 메뉴\n\n| 메뉴 | 업무 영역 | 페이지 | 상태 |\n|---|---|---|---|\n${pages.map((p) => `| ${p.title} | ${area(p.f)} | [menus/${p.f}](menus/${p.f}) | ${p.st} |`).join('\n')}\n\n${fs.existsSync(path.join(root, 'common.md')) ? '공통(여러 메뉴가 부르는 공통 API와 그 안쪽): [common.md](common.md)\n\n' : ''}`
    ix = ix.replace(/## 메뉴\n[\s\S]*?(?=^## )/m, table)
    const cnt = (s) => pages.filter((p) => p.st === s).length
    ix = ix.replace(/^\| 메뉴 \|.*$/m, `| 메뉴 | ${pages.length} | ${cnt('초안')} | ${cnt('확인됨')} | ${cnt('갱신 필요')} |`).replace(/^- 마지막 갱신:.*$/m, `- 마지막 갱신: ${today}`)
    const left = myMenus.filter((n) => !fs.existsSync(path.join(root, 'menus', slugOf(n) + '.md')))
    ix = ix.replace(/## 아직 페이지가 없는 메뉴\n[\s\S]*$/, `## 아직 페이지가 없는 메뉴\n\n${left.map((n) => `- ${n.name} (${n.route ?? n.id.slice(5)})`).join('\n') || '없음'}\n`)
    fs.writeFileSync(ixf, ix)
  }
  // 기록
  const lf = path.join(root, 'log.md')
  if (fs.existsSync(lf)) {
    const done = state ? state.tasks.filter((t) => t.status !== 'pending').length : 0, acc = state ? state.tasks.reduce((s, t) => s + (t.accepted?.length ?? 0), 0) : 0, rej = state ? state.tasks.reduce((s, t) => s + (t.rejected ?? 0), 0) : 0
    const line = `| ${today} | wiki-agent 메뉴 정리 | ${rel} | 질문 ${done}개, 채택 ${acc}건, 버림 ${rej}건 |`
    const log = fs.readFileSync(lf, 'utf8').replace(/\r\n?/g, '\n')
    fs.writeFileSync(lf, log.replace(/(## 작업 이력\n\n\|[^\n]*\n\|[-|]+\n(?:\|[^\n]*\n)*)/, (s) => s + line + '\n'))
  }
  return rel
}
function lint() { try { return execFileSync(process.execPath, ['tools/wiki-lint.mjs'], { cwd: root, encoding: 'utf8' }) } catch (e) { return String(e.stdout ?? '') } }

// ---------- 명령 ----------
function start(menu, order = 0) {
  try { execFileSync(process.execPath, ['tools/wiki-context.mjs', menu.id], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { /* 일부 파일을 못 가져와도 계속한다 */ if (!fs.existsSync(srcRoot)) fail('사본을 가져오지 못했다:\n' + String(e.stdout ?? e.message)) }
  const old = loadState(menu)
  const tasks = makeTasks(menu)
  if (old) for (const t of tasks) { const o = old.tasks.find((x) => x.id === t.id && x.status !== 'pending'); if (o && t.kind !== 'summary') Object.assign(t, o) } // 이미 답을 받은 질문은 다시 묻지 않는다
  const state = { menu: menu.id, name: menu.name, started: old?.started ?? new Date().toISOString(), order, tasks, ...(old?.pageSum ? { pageSum: old.pageSum } : {}) }
  save(state)
  return state
}
function showNext(state) {
  const t = state.tasks.find((x) => x.status === 'pending')
  if (!t) return null
  return promptOf(state, t) + (t.feedback ? `\n\n앞의 답에서 받아들이지 못한 것 (같은 실수를 하지 않는다. 확실하지 않으면 빼라):\n${t.feedback}` : '')
}
async function ask(url, modelName, key, prompt) {
  const base = url.replace(/\/+$/, '')
  if (!/\/v\d+$/.test(base)) { // Ollama 의 자체 주소 (예: http://localhost:11434). 생각 과정을 끄고, 문맥 길이를 넉넉히 잡는다
    const r = await fetch(base + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: modelName, messages: [{ role: 'user', content: prompt }], stream: false, think: args.includes('--think'), format: 'json', options: { temperature: 0, num_ctx: Number(opt('--ctx', 8192)) } }) })
    if (!r.ok) throw new Error(`모델 서버가 ${r.status} 로 답했다: ${(await r.text()).slice(0, 200)}`)
    return (await r.json()).message?.content ?? ''
  }
  const body = { model: modelName, messages: [{ role: 'user', content: prompt }], temperature: 0, stream: false }
  const call = async (b) => fetch(url.replace(/\/+$/, '') + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(b) })
  let r = await call({ ...body, response_format: { type: 'json_object' } })
  if (r.status === 400) r = await call(body) // JSON 모드를 모르는 서버
  if (!r.ok) throw new Error(`모델 서버가 ${r.status} 로 답했다: ${(await r.text()).slice(0, 200)}`)
  const j = await r.json()
  return j.choices?.[0]?.message?.content ?? ''
}

if (cmd === 'start') {
  if (!rest) fail('사용법: node tools/wiki-agent.mjs start <메뉴 이름 | 메뉴 ID | 화면 주소 | 전체>')
  const list = rest === '전체' || rest === 'all' ? myMenus : [findMenu(rest)]
  if (!list.length) fail('담당 메뉴가 없다. data/skeleton-report.md 의 "경고"를 본다.')
  writeCommon() // 메뉴 페이지가 공통 페이지로 링크하므로 먼저 만든다
  list.forEach((m, i) => { const s = start(m, i); const rel = writeAll(m, s); console.log(`${m.name}: 질문 ${s.tasks.filter((t) => t.status === 'pending').length}개 대기 — 뼈대로 채운 초안 ${rel}`) })
  { const c = writeCommon(); if (c) console.log(`공통 페이지: ${c}`) } // 메뉴 페이지가 생긴 뒤 "쓰는 메뉴"의 링크를 채워 다시 쓴다
  console.log('\n다음: node tools/wiki-agent.mjs next   (질문을 하나씩 본다)\n  또는 node tools/wiki-agent.mjs run --url http://localhost:11434 --model <모델 이름>   (로컬 모델로 끝까지)')
} else if (cmd === 'next' && args.includes('--json')) { // 지금 물을 수 있는 질문을 한꺼번에 (다른 프로그램이 모델에 대신 물어줄 때)
  const s = currentState()
  const list = s ? s.tasks.filter((t) => t.status === 'pending' && (t.kind !== 'summary' || s.tasks.every((x) => x === t || x.status !== 'pending'))).map((t) => ({ menu: s.name, id: t.id, prompt: promptOf(s, t) + (t.feedback ? `\n\n앞의 답에서 받아들이지 못한 것 (같은 실수를 하지 않는다. 확실하지 않으면 빼라):\n${t.feedback}` : '') })) : []
  console.log(JSON.stringify(list))
} else if (cmd === 'next') {
  const s = currentState()
  if (!s) { console.log('남은 질문이 없다. node tools/wiki-agent.mjs build 로 페이지를 마무리한다.'); process.exit(0) }
  const left = s.tasks.filter((t) => t.status === 'pending').length
  console.log(`[${s.name}] 남은 질문 ${left}개. 아래 글에 대한 답(JSON)을 파일로 저장하고 submit 한다.\n${'='.repeat(60)}\n${showNext(s)}`)
} else if (cmd === 'submit') {
  const s = currentState(); if (!s) fail('남은 질문이 없다.')
  const f = rest ? path.resolve(root, rest) : null
  if (!f || !fs.existsSync(f)) fail('사용법: node tools/wiki-agent.mjs submit <답 파일>')
  const r = submit(s, fs.readFileSync(f, 'utf8'))
  console.log(`[${s.name}] ${r.task.id}: 채택 ${r.ok.length}건, 버림 ${r.bad.length}건${r.retry ? ' — 다시 묻는다 (next)' : ''}`)
  for (const b of r.bad.slice(0, 8)) console.log(`  버림: ${b.why}${b.item ? ` — ${JSON.stringify(b.item).slice(0, 100)}` : ''}`)
  if (!s.tasks.some((t) => t.status === 'pending')) { const rel = writeAll(byId.get(s.menu), s); console.log(`질문이 끝났다. 페이지를 조립했다: ${rel}\n${lint().split('\n').slice(0, 4).join('\n')}`) }
} else if (cmd === 'run') {
  const url = opt('--url'), modelName = opt('--model'), key = opt('--key') ?? process.env.WIKI_AGENT_KEY
  if (!url || !modelName) fail('사용법: node tools/wiki-agent.mjs run --url http://localhost:11434 --model <모델 이름>')
  let s, n = 0
  while ((s = currentState())) {
    const t = s.tasks.find((x) => x.status === 'pending')
    let raw
    try { raw = await ask(url, modelName, key, showNext(s)) } catch (e) { fail(`모델을 부르지 못했다: ${e.message}`) }
    const r = submit(s, raw); n++
    console.log(`[${s.name}] ${t.id}: 채택 ${r.ok.length}, 버림 ${r.bad.length}${r.retry ? ' (다시 묻는다)' : ''}`)
    if (!s.tasks.some((x) => x.status === 'pending')) console.log(`  → ${writeAll(byId.get(s.menu), s)}`)
  }
  console.log(`\n모델 호출 ${n}번. ${lint().split('\n').slice(0, 4).join(' / ')}`)
} else if (cmd === 'build') {
  const list = rest ? [findMenu(rest)] : myMenus.filter((m) => loadState(m))
  if (!list.length) fail('조립할 메뉴가 없다. start 를 먼저 한다.')
  writeCommon()
  for (const m of list) console.log(`조립: ${writeAll(m, loadState(m))}`)
  { const c = writeCommon(); if (c) console.log(`조립: ${c}`) }
  console.log(lint().split('\n').slice(0, 6).join('\n'))
} else if (cmd === 'status') {
  for (const m of myMenus) { const s = loadState(m); console.log(`- ${m.name}: ${!s ? '시작 전' : `질문 ${s.tasks.length}개 중 ${s.tasks.filter((t) => t.status !== 'pending').length}개 끝, 채택 ${s.tasks.reduce((a, t) => a + (t.accepted?.length ?? 0), 0)}건, 버림 ${s.tasks.reduce((a, t) => a + (t.rejected ?? 0), 0)}건`}${fs.existsSync(path.join(root, 'menus', slugOf(m) + '.md')) ? ' — 페이지 있음' : ''}`) }
} else fail('사용법: node tools/wiki-agent.mjs <start|next|submit|run|build|status>  (파일 맨 위의 설명을 본다)')
