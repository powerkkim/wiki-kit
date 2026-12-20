// wiki-lint v0.9 — 위키 형식 점검 (외부 패키지 없음)
// 실행: 위키 폴더에서  node tools/wiki-lint.mjs
// 읽기만 한다. 아무 파일도 고치지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import { loadStore } from './store.mjs'

const root = process.cwd()
const errors = []
const warns = []
const err = (where, msg) => errors.push(`[오류] ${where}: ${msg}`)
const warn = (where, msg) => warns.push(`[주의] ${where}: ${msg}`)
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
const exists = (p) => fs.existsSync(path.join(root, p))
const listMd = (dir) =>
  exists(dir) ? fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.md')).map((f) => `${dir}/${f}`) : []

// 1. 소스 별칭 (config.local.md의 "| 별칭 | 구분 | 경로 |" 표)
const aliases = {}
if (exists('config.local.md')) {
  for (const line of read('config.local.md').split('\n')) {
    const m = line.match(/^\|\s*([A-Z][A-Z0-9]{1,9})\s*\|[^|]*\|\s*([^|]+?)\s*\|\s*$/)
    if (m && !m[2].startsWith('{') && m[2] !== '경로') aliases[m[1]] = m[2]
  }
} else {
  warn('config.local.md', '파일이 없다. /wiki-diagnose를 먼저 실행한다')
}

// 2. 출처 검사:  별칭:경로:줄
const lineCount = {}
const mtime = {} // 출처 파일의 수정일 (YYYY-MM-DD, 이 컴퓨터의 날짜)
const localDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const stale = new Map() // 페이지 -> 작성 뒤에 바뀐 출처 파일들
function checkSource(where, src) {
  if (String(src) === '사람이 이음') return // 그림에서 사람이 이은 연결 (atlas.json 의 edits). 소스의 줄이 없다
  if (String(src).startsWith('data/raw/')) {
    if (!exists(String(src))) err(where, `원본 데이터 파일이 없다 → ${src}`)
    return
  }
  const m =String(src).match(/^([A-Z][A-Z0-9]{1,9}):(.+):(\d+)$/)
  if (!m) return err(where, `출처 형식이 "별칭:경로:줄"이 아니다 → ${src}`)
  const [, alias, rel, line] = m
  if (!aliases[alias]) return err(where, `정의되지 않은 별칭 "${alias}" → ${src}`)
  const full = path.resolve(root, aliases[alias], rel)
  if (!fs.existsSync(full)) return err(where, `출처 파일이 없다 → ${src}`)
  lineCount[full] ??= fs.readFileSync(full, 'utf8').split('\n').length
  if (Number(line) < 1 || Number(line) > lineCount[full]) err(where, `줄 번호가 파일 범위를 벗어난다 → ${src}`)
  mtime[`${alias}:${rel}`] ??= localDate(fs.statSync(full).mtime)
  return `${alias}:${rel}`
}

// 3. 데이터 파일
const TYPES = ['menu', 'screen', 'component', 'api', 'service', 'sql', 'table', 'role']
const EDGE_TYPES = ['opens', 'uses', 'calls', 'reads', 'writes', 'grants']
function loadJson(p) {
  if (!exists(p)) { err(p, '파일이 없다'); return [] }
  try {
    const v = JSON.parse(read(p))
    if (!Array.isArray(v)) { err(p, '배열이 아니다'); return [] }
    return v
  } catch (e) { err(p, `JSON 형식 오류: ${e.message}`); return [] }
}
let store = null
try { store = loadStore(root) } catch (e) { err('atlas.json', e.message) }
if (store && !exists('atlas.json')) err('atlas.json', '파일이 없다. node tools/wiki-extract.mjs 를 먼저 실행한다')
const nodes = store?.verified.nodes ?? []
const edges = store?.verified.edges ?? []
const ids = new Set(), sidsAll = new Set((store?.graph.nodes ?? []).map((n) => n.id))
for (const n of nodes) {
  const w = `atlas.json verified ${n.id ?? '(id 없음)'}`
  if (!n.id || !n.type || !n.name) { err(w, 'id, type, name은 필수다'); continue }
  if (ids.has(n.id)) err(w, 'id가 중복된다')
  ids.add(n.id)
  if (!TYPES.includes(n.type)) err(w, `알 수 없는 type "${n.type}"`)
  if (!n.id.startsWith(n.type + ':')) err(w, 'id는 "type:이름" 형식이어야 한다')
  if (n.page && !exists(n.page)) err(w, `page 파일이 없다 → ${n.page}`)
  if (!n.source) err(w, 'source가 없다'); else checkSource(w, n.source)
}
for (const e of edges) {
  const w = `atlas.json verified ${e.from} → ${e.to}`
  if (!ids.has(e.from) && !sidsAll.has(e.from)) err(w, 'from 항목이 없다')
  if (!ids.has(e.to) && !sidsAll.has(e.to)) err(w, 'to 항목이 없다')
  if (!EDGE_TYPES.includes(e.type)) err(w, `알 수 없는 type "${e.type}"`)
  if (!e.source) err(w, 'source가 없다'); else checkSource(w, e.source)
}

// 3-2. 자동 추출 뼈대 (있을 때만)
if (store && store.graph.nodes.length) {
  const sn = store.graph.nodes
  const sids = new Set(sn.map((n) => n.id))
  if (sids.size !== sn.length) err('atlas.json graph', 'id가 중복된다')
  for (const n of sn) if (!n.source) err(`atlas.json graph ${n.id}`, 'source가 없다'); else checkSource(`atlas.json graph ${n.id}`, n.source)
  for (const e of store.graph.edges) {
    const w = `atlas.json graph ${e.from} → ${e.to}`
    if (!sids.has(e.from) || !sids.has(e.to)) err(w, '양쪽 항목이 graph 에 있어야 한다')
    if (!e.source) err(w, 'source가 없다'); else checkSource(w, e.source)
  }
  // 손으로 정리한 연결이 뼈대에 없으면 알려준다 (틀렸다는 뜻은 아니다. 확인 대상이다)
  const auto = new Set(store.graph.edges.map((e) => `${e.from}|${e.to}|${e.type}`))
  for (const e of edges) if (e.type !== 'grants' && !auto.has(`${e.from}|${e.to}|${e.type}`)) warn('atlas.json verified', `자동 추출에는 없는 연결 → ${e.from} → ${e.to}`)
}

// 4. 페이지: 양식 항목, 상태, 출처, 링크
const headings = (text) => text.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.trim())
const kinds = { menus: 'templates/menu.md', tables: 'templates/table.md', roles: 'templates/role.md' }
const pages = []
let todo = 0
const stat = {}
for (const [dir, tpl] of Object.entries(kinds)) {
  const need = exists(tpl) ? headings(read(tpl)) : []
  if (!need.length) warn(tpl, '양식이 없거나 항목이 없다')
  for (const p of listMd(dir)) {
    pages.push(p)
    const text = read(p)
    const have = headings(text)
    for (const h of need) if (!have.includes(h)) err(p, `양식 항목이 빠졌다 → ${h}`)
    const st = text.match(/^- 상태:\s*(.+)$/m)?.[1]?.trim()
    if (!['초안', '확인됨', '갱신 필요'].includes(st)) err(p, `상태가 올바르지 않다 → ${st ?? '(없음)'}`)
    stat[dir] ??= { 전체: 0, 초안: 0, 확인됨: 0, '갱신 필요': 0 }
    stat[dir].전체++
    if (stat[dir][st] !== undefined) stat[dir][st]++
    const written = text.match(/^- 작성일:\s*(\d{4}-\d{2}-\d{2})/m)?.[1]
    for (const m of text.matchAll(/`([A-Z][A-Z0-9]{1,9}:[^`\s]+:\d+)`/g)) { const ref = checkSource(p, m[1]); if (ref && written && mtime[ref] > written) (stale.get(p) ?? stale.set(p, new Set()).get(p)).add(ref) }
    for (const m of text.matchAll(/\]\(([^)#\s]+\.md)(#[^)]*)?\)/g)) {
      if (!fs.existsSync(path.resolve(root, path.dirname(p), m[1]))) err(p, `링크가 깨졌다 → ${m[1]}`)
    }
    const body = text.split(/^## \d+\. 확인 필요\s*$/m)[0]
    const n = (body.match(/확인 필요/g) ?? []).length
    if (n) { todo += n; warn(p, `확인 필요 ${n}건`) }
    // 양식 자리는 한글 설명이 들어 있다. /api/orders/{orderId} 같은 주소 변수는 제외한다
    if (/\{[^}\n]*[^\x00-\x7F][^}\n]*\}/.test(text)) warn(p, '채우지 않은 양식 자리({ })가 남아 있다')
  }
}

// 공통 페이지 (있을 때만): 양식 항목과 링크
if (exists('common.md')) {
  const p = 'common.md', text = read(p), need = exists('templates/common.md') ? headings(read('templates/common.md')) : []
  pages.push(p)
  for (const h of need) if (!headings(text).includes(h)) err(p, `양식 항목이 빠졌다 → ${h}`)
  const st = text.match(/^- 상태:\s*(.+)$/m)?.[1]?.trim()
  if (!['초안', '확인됨', '갱신 필요'].includes(st)) err(p, `상태가 올바르지 않다 → ${st ?? '(없음)'}`)
  for (const m of text.matchAll(/`([A-Z][A-Z0-9]{1,9}:[^`\s]+:\d+)`/g)) checkSource(p, m[1])
  for (const m of text.matchAll(/\]\(([^)#\s]+\.md)(#[^)]*)?\)/g)) if (!fs.existsSync(path.resolve(root, m[1]))) err(p, `링크가 깨졌다 → ${m[1]}`)
  if (exists('index.md') && !read('index.md').includes('(common.md)')) warn('index.md', '공통 페이지(common.md)가 목차에 없다')
}
for (const [p, refs] of stale) warn(p, `출처 파일이 페이지 작성 뒤에 바뀌었다 (${refs.size}개). 다시 확인한다 → ${[...refs].slice(0, 3).join(', ')}`)

// 5. 목차
if (exists('index.md')) {
  const idx = read('index.md')
  for (const p of pages) if (!idx.includes(p)) err('index.md', `목차에 없는 페이지 → ${p}`)
  for (const m of idx.matchAll(/\]\(([^)#\s]+\.md)\)/g)) if (!exists(m[1])) err('index.md', `목차 링크가 깨졌다 → ${m[1]}`)
} else err('index.md', '파일이 없다')

// 6. 접속 정보로 보이는 것
const secret = /(jdbc:[a-z]+:|password\s*[=:]\s*\S+|passwd\s*[=:]\s*\S+|\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b)/i // wiki-scan:ignore
for (const p of [...pages, 'index.md', 'log.md', 'config.local.md']) {
  if (!exists(p)) continue
  read(p).split('\n').forEach((l, i) => { if (secret.test(l)) err(`${p}:${i + 1}`, '접속 정보로 보이는 내용이 있다') })
}

// 결과
console.log('== 위키 점검 결과 ==')
for (const [dir, s] of Object.entries(stat)) console.log(`${dir}: 전체 ${s.전체} / 초안 ${s.초안} / 확인됨 ${s.확인됨} / 갱신 필요 ${s['갱신 필요']}`)
console.log(`항목 ${nodes.length}개, 연결 ${edges.length}개, 확인 필요 ${todo}건`)
console.log(`오류 ${errors.length}건, 주의 ${warns.length}건`)
for (const l of [...errors, ...warns]) console.log(l)
process.exit(errors.length ? 1 : 0)
