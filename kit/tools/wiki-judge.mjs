// wiki-judge v0.2 — 도구가 확신하지 못한 연결을 모델이 판정하게 한다 (외부 패키지 없음)
//
// 생각: 추출 도구는 연결마다 등급을 매긴다. 확실한 것은 건드리지 않는다. 남는 것은 두 가지다.
//   - 추정 연결: 이었지만 다른 답이 있을 수 있다 (data/skeleton-open.json 의 kind: guess)
//   - 잇지 못한 호출: 호출은 보이는데 상대를 찾지 못했다 (kind: miss)
// 이것을 사람에게 넘기기 전에 모델에게 먼저 묻는다. 질문은 작게, 답은 고르는 것으로 한다.
//   link: "이 줄의 호출이 이 API를 부르는가?"  → yes / no / unknown
//   pick: "이 호출은 아래 후보 중 어느 API를 부르는가?" → 후보 하나 / null
// 모델의 답은 이 프로그램이 검사한다. 근거로 든 글자(quote)가 보여준 소스에 실제로 있어야 받아들인다.
// 받아들인 판정은 data/judged.json 에 쌓이고, 추출 도구가 다음에 뽑을 때 적용한다.
//   yes → 그 연결은 "에이전트 확인"이 되어 추정 목록에서 빠진다
//   no  → 연결은 그대로 두고 "에이전트가 틀리다고 봤다"는 표시를 붙여 사람이 먼저 보게 한다 (자동으로 끊지 않는다)
//   pick → 고른 API로 잇는다 ("에이전트가 이음")
//   unknown / null → 사람이 본다
// 아직 묻지 않는 것: 서비스 쪽 추정(구현 클래스가 여럿, 이름이 같은 메서드), 컴포저블에서 꺼낸 것으로 좁히지 못한 연결. 이것은 사람이 본다.
//
// 실행: 위키 폴더에서
//   node tools/wiki-judge.mjs start                  질문을 만든다 (필요한 파일의 사본을 가져온다)
//   node tools/wiki-judge.mjs next [--json]          다음 질문을 보여준다 (모델에게 그대로 준다)
//   node tools/wiki-judge.mjs submit <답 파일>        답을 검사해 받아들인다
//   node tools/wiki-judge.mjs run --url http://localhost:11434 --model <모델 이름>     로컬 모델로 끝까지
//   node tools/wiki-judge.mjs status
// 판정이 끝나면 node tools/wiki-extract.mjs 를 다시 돌려야 뼈대와 그림에 반영된다 (run 과 마지막 submit 은 스스로 돌린다).
// 프로젝트 폴더는 읽지 않는다. 소스는 tools/wiki-context.mjs 가 가져온 사본(context/src/)에서만 읽는다.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const root = process.cwd()
const args = process.argv.slice(2), cmd = args[0]
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d }
const fail = (m) => { console.error(m); process.exit(1) }
if (!fs.existsSync(path.join(root, 'CLAUDE.md')) || !fs.existsSync(path.join(root, 'config.local.md'))) fail('위키 폴더에서 실행한다. (CLAUDE.md 와 config.local.md 가 있는 폴더)')
const agentDir = path.join(root, 'agent'), srcRoot = path.join(root, 'context', 'src'), stateFile = path.join(agentDir, 'judge.json'), outFile = path.join(root, 'data/judged.json')
const readJson = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return d } }
const nodes = readJson(path.join(root, 'data/skeleton-nodes.json')), open = readJson(path.join(root, 'data/skeleton-open.json'))
if (!nodes || !open) fail('뼈대나 미결 목록이 없다. node tools/wiki-extract.mjs 를 먼저 실행한다.')
const byId = new Map(nodes.map((n) => [n.id, n]))
const lineOf = (s) => Number(String(s ?? '').split(':').pop()) || 0
const fileOf = (s) => String(s ?? '').replace(/:\d+$/, '')
const readCopy = (ref) => { const p = path.join(srcRoot, ref.replace(':', '/')); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(/\r\n?/g, '\n') : null }
const numbered = (text, from, to) => text.split('\n').slice(from - 1, to).map((l, i) => `${String(from + i).padStart(4)}| ${l}`).join('\n')
const SPAN = 40 // 호출 줄의 앞뒤로 보여주는 줄 수
const askable = (o) => o.kind === 'guess' && o.type === 'calls' && !o.wide && isScreen(o.from) && o.to.startsWith('api:') // 컴포저블을 좁히지 못한 것(wide)은 화면의 그 줄만 봐서는 가릴 수 없어 묻지 않는다
const isScreen = (id) => /^(screen|component):/.test(id ?? '')
const apiText = (id) => { const n = byId.get(id); return `${id.slice(4)}${n ? ` (컨트롤러 ${n.name})` : ''}` }
const segs = (u) => String(u).split(/[/?]/).filter((x) => x && !/^[{:$]/.test(x) && !x.includes('{')).map((x) => x.toLowerCase())

// ---------- 질문 만들기 ----------
function candidates(item) { // 잇지 못한 호출의 후보 API: 추출 도구가 남긴 것이 있으면 그것, 없으면 주소의 뒤쪽이 비슷한 것
  if (item.cands?.length) return item.cands.filter((c) => byId.has(c)).slice(0, 8)
  const want = segs(item.url); if (!want.length) return []
  const score = (id) => { const [verb, ...u] = id.slice(4).split(' '), have = segs(u.join(' ')); let s = 0; for (let i = 1; i <= Math.min(want.length, have.length) && want.at(-i) === have.at(-i); i++) s += 3; if (!s) return 0; s += want.filter((w) => have.includes(w)).length; return s + (verb === item.verb || item.verb === 'ANY' || verb === 'ANY' ? 1 : 0) }
  return nodes.filter((n) => n.type === 'api').map((n) => [n.id, score(n.id)]).filter((x) => x[1] >= 3).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0])
}
function makeTasks() {
  const tasks = []
  for (const o of open) {
    if (askable(o) && o.at) tasks.push({ id: `link|${o.from}|${o.to}`, kind: 'link', from: o.from, to: o.to, type: o.type, ref: fileOf(o.at), line: lineOf(o.at), why: o.why, status: 'pending', tries: 0 })
    else if (o.kind === 'miss' && o.what === 'api' && isScreen(o.from) && o.at) { const cands = candidates(o); if (cands.length) tasks.push({ id: `pick|${o.from}|${o.at}`, kind: 'pick', from: o.from, ref: fileOf(o.at), line: lineOf(o.at), verb: o.verb, url: o.url, cands, status: 'pending', tries: 0 }) }
  }
  return tasks
}
const skipped = () => ({ guess: open.filter((o) => o.kind === 'guess' && !askable(o)).length, miss: open.filter((o) => o.kind === 'miss' && !(o.what === 'api' && isScreen(o.from))).length })

const RULES = `너는 소스 코드를 보고 연결이 맞는지 판정하는 도구다. 지켜야 할 것:
- 아래에 보여준 소스에 실제로 있는 것만 근거로 삼는다. 짐작하지 않는다. 보여준 소스만으로 알 수 없으면 모른다고 답한다.
- "line"(근거가 있는 줄 번호)과 "quote"(그 줄에 있는 글자를 그대로 옮긴 것, 5~80자)를 넣는다. quote 는 한 글자도 바꾸지 않는다.
- JSON 하나만 답한다. 설명, 머리말, 코드 블록 표시를 붙이지 않는다.`
function promptOf(t) {
  const text = readCopy(t.ref), n = text.split('\n').length, from = Math.max(1, t.line - SPAN), to = Math.min(n, t.line + SPAN)
  const head = `파일: ${t.ref} (${from}~${to}줄, 보려는 호출은 ${t.line}번째 줄 근처)\n\n${numbered(text, from, to)}\n\n`
  if (t.kind === 'link') return `${RULES}

할 일: ${t.line}번째 줄 근처의 코드가 아래 API를 호출하는지 판정한다.
API: ${apiText(t.to)}
도구가 확신하지 못한 이유: ${t.why}
- 그 코드가 이 API의 주소로 요청을 보내면 "yes".
- 그 글자가 API 호출이 아니거나(화면 이동 주소, 권한 코드, 설명 글 등) 다른 API를 부르는 것이면 "no".
- 보여준 소스만으로 알 수 없으면 "unknown".

${head}답 형식:
{"verdict":"yes","line":12,"quote":"request.get('/x/list')","reason":"한 문장으로 쓴 이유"}`
  return `${RULES}

할 일: ${t.line}번째 줄 근처의 호출(${t.verb} ${t.url})이 아래 후보 중 어느 API를 부르는지 고른다.
주소의 앞부분이 상수나 변수라서 도구가 고르지 못했다. 보여준 소스에서 그 상수의 값이나 다른 단서를 찾을 수 있을 때만 고른다.
보여준 소스만으로 고를 수 없으면 "api" 를 null 로 답한다. "api" 에는 후보에 있는 값만 그대로 쓴다.

후보:
${t.cands.map((c) => `- "${c.slice(4)}"${byId.get(c) ? ` — 컨트롤러 ${byId.get(c).name}` : ''}`).join('\n')}

${head}답 형식:
{"api":"POST /api/x/save","line":12,"quote":"const BASE = '/api/x'","reason":"한 문장으로 쓴 이유"}`
}

// ---------- 답 검사 ----------
function parseJson(raw) {
  const s = String(raw).replace(/^﻿/, '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  const a = s.indexOf('{'), b = s.lastIndexOf('}')
  if (a < 0 || b <= a) throw new Error('JSON 을 찾지 못했다')
  return JSON.parse(s.slice(a, b + 1))
}
const squash = (s) => String(s).replace(/\s+/g, ' ').trim()
function locate(t, line, quote) {
  const lines = readCopy(t.ref).split('\n'), q = squash(quote ?? ''), from = Math.max(1, t.line - SPAN), to = Math.min(lines.length, t.line + SPAN)
  if (q.length < 3) return { error: 'quote 가 없거나 너무 짧다' }
  const has = (n) => n >= from && n <= to && squash(lines[n - 1]).includes(q)
  for (const d of [0, 1, -1, 2, -2]) if (has(Number(line) + d)) return { line: Number(line) + d }
  const all = []; for (let n = from; n <= to; n++) if (has(n)) all.push(n)
  return all.length ? { line: all.sort((x, y) => Math.abs(x - t.line) - Math.abs(y - t.line))[0] } : { error: '그 글자가 보여준 소스에 없다' }
}
function check(t, ans) {
  const reason = squash(ans.reason ?? '').slice(0, 160)
  if (t.kind === 'link') {
    const v = String(ans.verdict ?? '').toLowerCase()
    if (!['yes', 'no', 'unknown'].includes(v)) return { error: 'verdict 는 yes, no, unknown 중 하나여야 한다' }
    if (v === 'unknown') return { result: { op: 'unknown' } }
    const loc = locate(t, ans.line, ans.quote); if (loc.error) return { error: loc.error }
    return { result: { op: v === 'yes' ? 'ok' : 'no', from: t.from, to: t.to, type: t.type, at: `${t.ref}:${loc.line}`, quote: squash(ans.quote).slice(0, 100), reason } }
  }
  const api = ans.api == null || ans.api === '' || ans.api === 'null' ? null : 'api:' + String(ans.api).trim().replace(/^api:/, '')
  if (!api) return { result: { op: 'none' } }
  if (!t.cands.includes(api)) return { error: `api "${ans.api}" 는 후보에 없다` }
  const loc = locate(t, ans.line, ans.quote); if (loc.error) return { error: loc.error }
  return { result: { op: 'add', from: t.from, to: api, type: 'calls', at: `${t.ref}:${t.line}`, quote: squash(ans.quote).slice(0, 100), reason, miss: `${t.ref}:${t.line}` } }
}
const MAX_TRIES = 2
const loadState = () => readJson(stateFile)
const save = (s) => { fs.mkdirSync(agentDir, { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(s, null, 1) + '\n') }
function writeOut(state) { // 받아들인 판정을 data/judged.json 에 쓴다. 지금의 미결 목록에 없는 옛 판정은 남겨 둔다 (추출 도구가 맞는 것만 적용한다)
  const old = readJson(outFile, { items: [] }).items ?? [], key = (x) => `${x.from}|${x.to}|${x.type}`
  const now = state.tasks.filter((t) => t.result && ['ok', 'no', 'add'].includes(t.result.op)).map((t) => t.result)
  const keep = old.filter((o) => !now.some((n) => key(n) === key(o)) && !state.tasks.some((t) => t.kind === 'link' && key(t) === key(o)))
  fs.writeFileSync(outFile, JSON.stringify({ version: 1, savedAt: new Date().toISOString(), items: [...keep, ...now] }, null, 2) + '\n')
}
function submit(state, raw) {
  const t = state.tasks.find((x) => x.status === 'pending'); if (!t) return { done: true }
  t.tries++
  let res
  try { res = check(t, parseJson(raw)) } catch (e) { res = { error: 'JSON 형식이 아니다: ' + e.message } }
  if (res.error && t.tries < MAX_TRIES) { t.feedback = res.error; save(state); return { task: t, retry: true, error: res.error } }
  t.status = res.error ? 'failed' : 'done'; t.result = res.result ?? { op: 'unknown' }; if (res.error) t.error = res.error
  save(state); writeOut(state)
  return { task: t, error: res.error }
}
const showNext = (state) => { const t = state.tasks.find((x) => x.status === 'pending'); return t ? promptOf(t) + (t.feedback ? `\n\n앞의 답은 받아들이지 못했다: ${t.feedback}\n확실하지 않으면 ${t.kind === 'link' ? '"unknown"' : 'null'} 으로 답한다.` : '') : null }
const count = (state) => { const c = { ok: 0, no: 0, add: 0, unknown: 0, none: 0, pending: 0 }; for (const t of state.tasks) c[t.status === 'pending' ? 'pending' : t.result?.op ?? 'unknown']++; return c }
const summary = (state) => { const c = count(state), s = skipped(); return `질문 ${state.tasks.length}개 — 맞다 ${c.ok}, 틀리다 ${c.no}, 이음 ${c.add}, 가리지 못함 ${c.unknown + c.none}, 남음 ${c.pending}. 묻지 않은 것(사람이 본다): 서비스 쪽·컴포저블 추정 ${s.guess}건, 그 밖의 잇지 못한 곳 ${s.miss}건` }
function reextract() { try { execFileSync(process.execPath, ['tools/wiki-extract.mjs'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); if (fs.existsSync(path.join(root, 'atlas.html'))) execFileSync(process.execPath, ['tools/wiki-atlas.mjs'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return '판정을 뼈대와 그림에 반영했다.' } catch (e) { return '판정을 반영하지 못했다. node tools/wiki-extract.mjs 를 직접 돌린다: ' + String(e.stderr ?? e.message).slice(0, 200) } }
async function ask(url, modelName, key, prompt) {
  const base = url.replace(/\/+$/, '')
  if (!/\/v\d+$/.test(base)) {
    const r = await fetch(base + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: modelName, messages: [{ role: 'user', content: prompt }], stream: false, think: args.includes('--think'), format: 'json', options: { temperature: 0, num_ctx: Number(opt('--ctx', 8192)) } }) })
    if (!r.ok) throw new Error(`모델 서버가 ${r.status} 로 답했다: ${(await r.text()).slice(0, 200)}`)
    return (await r.json()).message?.content ?? ''
  }
  const body = { model: modelName, messages: [{ role: 'user', content: prompt }], temperature: 0, stream: false }
  const call = async (b) => fetch(base + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(b) })
  let r = await call({ ...body, response_format: { type: 'json_object' } })
  if (r.status === 400) r = await call(body)
  if (!r.ok) throw new Error(`모델 서버가 ${r.status} 로 답했다: ${(await r.text()).slice(0, 200)}`)
  return (await r.json()).choices?.[0]?.message?.content ?? ''
}

if (cmd === 'start') {
  let tasks = makeTasks()
  const refs = [...new Set(tasks.map((t) => t.ref))]
  if (refs.length) { // 필요한 파일의 사본을 가져온다 (프로젝트 폴더는 읽기만 한다)
    fs.mkdirSync(agentDir, { recursive: true }); const list = path.join(agentDir, 'judge-files.txt'); fs.writeFileSync(list, refs.join('\n') + '\n')
    try { execFileSync(process.execPath, ['tools/wiki-context.mjs', '--list', list], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { /* 일부를 못 가져와도 계속한다 */ }
  }
  const noCopy = tasks.filter((t) => readCopy(t.ref) == null).length
  tasks = tasks.filter((t) => readCopy(t.ref) != null)
  const old = loadState()
  if (old) for (const t of tasks) { const o = old.tasks.find((x) => x.id === t.id && x.status !== 'pending' && x.why === t.why); if (o) Object.assign(t, o) } // 이미 판정한 것은 다시 묻지 않는다
  const state = { started: old?.started ?? new Date().toISOString(), tasks }
  save(state); writeOut(state)
  console.log(summary(state) + (noCopy ? ` (사본을 가져오지 못해 뺀 것 ${noCopy}건)` : ''))
  console.log(tasks.some((t) => t.status === 'pending') ? '\n다음: node tools/wiki-judge.mjs next   (질문을 하나씩 본다)\n  또는 node tools/wiki-judge.mjs run --url http://localhost:11434 --model <모델 이름>' : '\n물을 것이 없다.')
} else if (cmd === 'next') {
  const s = loadState(); if (!s) fail('먼저 node tools/wiki-judge.mjs start 를 한다.')
  if (args.includes('--json')) { console.log(JSON.stringify(s.tasks.filter((t) => t.status === 'pending').map((t) => ({ id: t.id, prompt: promptOf(t) })))); process.exit(0) }
  const p = showNext(s)
  if (!p) { console.log('남은 질문이 없다. ' + summary(s)); process.exit(0) }
  console.log(`남은 질문 ${s.tasks.filter((t) => t.status === 'pending').length}개. 아래 글에 대한 답(JSON)을 파일로 저장하고 submit 한다.\n${'='.repeat(60)}\n${p}`)
} else if (cmd === 'submit') {
  const s = loadState(); if (!s || !s.tasks.some((t) => t.status === 'pending')) fail('남은 질문이 없다.')
  const f = args[1] ? path.resolve(root, args[1]) : null
  if (!f || !fs.existsSync(f)) fail('사용법: node tools/wiki-judge.mjs submit <답 파일>')
  const r = submit(s, fs.readFileSync(f, 'utf8'))
  console.log(r.retry ? `${r.task.id}: 받아들이지 못했다 (${r.error}) — 다시 묻는다 (next)` : `${r.task.id}: ${{ ok: '맞다', no: '틀리다', add: '이음', unknown: '가리지 못함', none: '가리지 못함' }[r.task.result.op]}${r.error ? ` (${r.error})` : ''}`)
  if (!s.tasks.some((t) => t.status === 'pending')) console.log(`질문이 끝났다. ${summary(s)}\n${reextract()}`)
} else if (cmd === 'run') {
  const url = opt('--url'), modelName = opt('--model'), key = opt('--key') ?? process.env.WIKI_AGENT_KEY
  if (!url || !modelName) fail('사용법: node tools/wiki-judge.mjs run --url http://localhost:11434 --model <모델 이름>')
  const s = loadState(); if (!s) fail('먼저 node tools/wiki-judge.mjs start 를 한다.')
  let n = 0
  while (s.tasks.some((t) => t.status === 'pending')) {
    let raw
    try { raw = await ask(url, modelName, key, showNext(s)) } catch (e) { fail(`모델을 부르지 못했다: ${e.message}`) }
    const r = submit(s, raw); n++
    console.log(`${r.task.id}: ${r.retry ? '다시 묻는다' : r.task.result.op}`)
  }
  console.log(`\n모델 호출 ${n}번. ${summary(s)}\n${reextract()}`)
} else if (cmd === 'status') {
  const s = loadState(); console.log(s ? summary(s) : '아직 시작하지 않았다. node tools/wiki-judge.mjs start')
} else fail('사용법: node tools/wiki-judge.mjs <start|next|submit|run|status>  (파일 맨 위의 설명을 본다)')
