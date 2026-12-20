// atlas.json — 위키 폴더의 데이터 원본 하나 (외부 패키지 없음)
//
// 위키 페이지(.md) 말고는 모든 데이터가 이 파일 하나에 있다.
//   graph     도구가 소스에서 뽑고, 판정과 사람의 수정을 적용한 연결 (매번 새로 뽑는다)
//   open      도구가 확신하지 못한 것 (추정 연결, 잇지 못한 호출)
//   relations 테이블 사이의 관계 후보
//   edits     사람이 그림에서 끊고·잇고·확인한 연결   ← 다시 뽑아도 남는다
//   judged    판정 에이전트가 받아들인 판정           ← 다시 뽑아도 남는다
//   verified  AI가 소스에서 확인해 넣은 항목과 연결   ← 다시 뽑아도 남는다
//   agent     메뉴 정리 에이전트의 질문과 받아들인 답 (메뉴 페이지는 여기서 다시 만든다)
//   judge     판정 에이전트의 진행 상태
//   notes     사람이 그림에서 남긴 메모                ← 다시 뽑아도 남는다
//   screens·apis·methods·queries·tables·codes·commons·meta
//             이전 아틀라스와 같은 형식의 표. graph 에서 매번 다시 만든다.
//             이전 아틀라스 화면에서도 이 파일이 그대로 열린다.
//
// 이 파일은 손으로 고치지 않는다. 고치는 일은 그림(atlas.html)과 도구가 한다.
// 다시 뽑을 때마다 직전 파일을 backup/ 에 남긴다 (최근 10개).
import fs from 'node:fs'
import path from 'node:path'

export const STORE = 'atlas.json'
export const KIT_VERSION = 'v0.24'
const KEEP_BACKUPS = 10

const empty = () => ({
  format: 'wiki-kit atlas', version: 1, kit: KIT_VERSION, savedAt: '',
  meta: {}, screens: {}, apis: {}, methods: {}, queries: {}, tables: {}, codes: {}, commons: [],
  graph: { nodes: [], edges: [] }, open: [], relations: [],
  edits: { savedAt: '', items: [] }, judged: [], verified: { nodes: [], edges: [] },
  agent: {}, judge: null, notes: {},
})
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''))

// 예전 버전(v0.21 까지)이 여러 파일에 나눠 두던 것. 처음 한 번 atlas.json 으로 옮긴다.
const LEGACY = ['data/skeleton-nodes.json', 'data/skeleton-edges.json', 'data/skeleton-open.json', 'data/judged.json', 'data/nodes.json', 'data/edges.json']
function legacyInto(root, d) {
  const f = (p) => path.join(root, p), has = (p) => fs.existsSync(f(p))
  const tryRead = (p, fb) => { try { return readJson(f(p)) } catch { return fb } }
  if (has('data/skeleton-nodes.json')) d.graph.nodes = tryRead('data/skeleton-nodes.json', [])
  if (has('data/skeleton-edges.json')) d.graph.edges = tryRead('data/skeleton-edges.json', [])
  if (has('data/skeleton-open.json')) d.open = tryRead('data/skeleton-open.json', [])
  if (has('data/judged.json')) d.judged = tryRead('data/judged.json', {}).items ?? []
  if (has('data/nodes.json')) d.verified.nodes = tryRead('data/nodes.json', [])
  if (has('data/edges.json')) d.verified.edges = tryRead('data/edges.json', [])
  if (fs.existsSync(f('agent'))) for (const n of fs.readdirSync(f('agent'))) {
    if (!n.endsWith('.json')) continue
    const v = tryRead(path.join('agent', n), null); if (!v) continue
    if (n === 'judge.json') d.judge = v; else d.agent[n.slice(0, -5)] = v
  }
  return d
}
export function hasLegacy(root) { return LEGACY.some((p) => fs.existsSync(path.join(root, p))) || fs.existsSync(path.join(root, 'agent')) }
// 옮긴 뒤 예전 파일은 backup/legacy-<시각>/ 으로 치운다 (지우지 않는다)
export function retireLegacy(root) {
  if (!hasLegacy(root)) return null
  const dir = path.join(root, 'backup', `legacy-${stamp()}`)
  for (const p of [...LEGACY, 'agent']) {
    const from = path.join(root, p); if (!fs.existsSync(from)) continue
    const to = path.join(dir, p); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to)
  }
  return path.relative(root, dir)
}

// 그림을 파일로 직접 연 경우, 브라우저는 고친 연결을 data/links.json 에 쓴다 (atlas.json 을 다시 쓰지 않게).
// 이 파일은 받은 편지함이다: 읽을 때 atlas.json 의 edits 보다 새것이면 그것을 쓰고, 다음에 저장할 때 backup/ 으로 치운다.
const INBOX = 'data/links.json'
function inboxInto(root, d) {
  const f = path.join(root, INBOX); if (!fs.existsSync(f)) return d
  try {
    const l = readJson(f)
    if (Array.isArray(l.edits) && String(l.savedAt ?? '') >= String(d.edits.savedAt ?? '')) d.edits = { savedAt: String(l.savedAt ?? ''), items: l.edits }
    Object.defineProperty(d, '_inbox', { value: true, enumerable: false })
  } catch (e) { Object.defineProperty(d, '_inboxError', { value: `${INBOX} 을 읽지 못해 적용하지 않았다 (${e.message}). 그림에서 다시 저장하면 새로 쓴다.`, enumerable: false }) }
  return d
}
export function loadStore(root) {
  const f = path.join(root, STORE)
  if (!fs.existsSync(f)) return inboxInto(root, legacyInto(root, empty()))
  let d
  try { d = readJson(f) } catch (e) { throw new Error(`${STORE} 을 읽지 못했다 (${e.message}). backup/ 의 최근 파일을 ${STORE} 로 복사하면 되돌린다.`) }
  const base = empty()
  for (const k of Object.keys(base)) if (d[k] === undefined) d[k] = base[k]
  d.graph.nodes ??= []; d.graph.edges ??= []; d.edits.items ??= []; d.verified.nodes ??= []; d.verified.edges ??= []
  return inboxInto(root, d)
}

function stamp(d = new Date()) { const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}` }
// 다시 뽑기 전에 부른다: 직전 atlas.json 을 backup/atlas-<시각>.json 으로 남기고 오래된 것은 지운다
export function backupStore(root) {
  const f = path.join(root, STORE); if (!fs.existsSync(f)) return null
  const dir = path.join(root, 'backup'); fs.mkdirSync(dir, { recursive: true })
  let name = `atlas-${stamp()}.json`, i = 1
  while (fs.existsSync(path.join(dir, name))) name = `atlas-${stamp()}-${i++}.json`
  fs.copyFileSync(f, path.join(dir, name))
  const old = fs.readdirSync(dir).filter((n) => /^atlas-\d{8}-\d{6}(-\d+)?\.json$/.test(n)).sort()
  for (const n of old.slice(0, Math.max(0, old.length - KEEP_BACKUPS))) fs.rmSync(path.join(dir, n))
  return path.join('backup', name)
}

// 쓰기: 임시 파일에 다 쓴 뒤 바꿔 끼운다 (쓰다가 멈춰도 원본이 깨지지 않게)
export function saveStore(root, d) {
  d.kit = KIT_VERSION; d.savedAt = new Date().toISOString()
  const f = path.join(root, STORE), tmp = f + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(d, null, 1) + '\n')
  fs.renameSync(tmp, f)
  if (d._inbox && fs.existsSync(path.join(root, INBOX))) { // 받은 편지함을 옮겼으니 치운다
    const dir = path.join(root, 'backup'); fs.mkdirSync(dir, { recursive: true })
    fs.renameSync(path.join(root, INBOX), path.join(dir, `links-${stamp()}.json`))
  }
}
// 읽고-고치고-쓰기. 다른 도구가 그 사이에 쓴 것을 덮지 않도록 쓰기 직전에 새로 읽는다
export function updateStore(root, fn) { const d = loadStore(root); const r = fn(d); saveStore(root, d); return r }

// ---------- 이전 아틀라스 형식의 표 ----------
const OP = { select: 'R', insert: 'C', update: 'U', delete: 'D', merge: 'CU' }
export function legacyMaps(nodes, edges, raw = { columns: {}, tables: {}, fks: [] }, opt = {}) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const out = new Map(), inn = new Map()
  for (const e of edges) { (out.get(e.from) ?? out.set(e.from, []).get(e.from)).push(e); (inn.get(e.to) ?? inn.set(e.to, []).get(e.to)).push(e) }
  const nm = (id) => byId.get(id)?.name ?? id.slice(id.indexOf(':') + 1)
  const apiOf = (id) => id.slice(4)
  // 화면: 라우트가 여는 화면. 화면이 쓰는 컴포넌트(그 아래 컴포넌트까지)가 부르는 API를 화면에 모은다
  const screens = {}, used = new Map()
  const apisUnder = (id, seen = new Set()) => {
    if (seen.has(id)) return []; seen.add(id)
    return (out.get(id) ?? []).flatMap((e) => e.to.startsWith('api:') ? [apiOf(e.to)] : e.to.startsWith('component:') ? apisUnder(e.to, seen) : [])
  }
  const screenNodes = nodes.filter((n) => n.type === 'screen')
  const baseName = (n) => n.name || n.id.slice(7).split('/').pop()
  const dup = new Map(); for (const n of screenNodes) dup.set(baseName(n), (dup.get(baseName(n)) ?? 0) + 1)
  for (const n of screenNodes) {
    const key = dup.get(baseName(n)) > 1 ? n.id.slice(7) : baseName(n)
    const opens = (inn.get(n.id) ?? []).filter((e) => e.type === 'opens' && e.from.startsWith('menu:'))
    const own = opens.find((e) => !e.sub) ?? opens[0], menu = own && byId.get(own.from)
    const route = n.routes?.[0] ?? menu?.route ?? (menu ? '' : null)
    screens[key] = { route: route ?? '', title: (own && !own.sub ? menu?.name : null) ?? menu?.name ?? key.replace(/\.vue$/, ''), apis: [...new Set(apisUnder(n.id))].sort(), id: n.id, ...(menu ? { menu: menu.id } : {}), ...(n.outside ? { outside: true } : {}) }
    for (const c of (out.get(n.id) ?? []).filter((e) => e.type === 'uses')) (used.get(c.to) ?? used.set(c.to, []).get(c.to)).push(key)
  }
  const apis = {}
  for (const n of nodes.filter((x) => x.type === 'api')) {
    const svcs = (out.get(n.id) ?? []).filter((e) => e.to.startsWith('service:')).map((e) => nm(e.to))
    apis[apiOf(n.id)] = { ctrl: n.name, ...(svcs[0] ? { svc: svcs[0] } : {}), ...(svcs.length > 1 ? { svcs } : {}), id: n.id, ...(n.outside ? { outside: true } : {}) }
  }
  const methods = {}
  for (const n of nodes.filter((x) => x.type === 'service')) methods[n.name] = { calls: [...new Set((out.get(n.id) ?? []).filter((e) => e.to.startsWith('sql:') || e.to.startsWith('service:')).map((e) => nm(e.to)))], id: n.id }
  const queries = {}
  for (const n of nodes.filter((x) => x.type === 'sql')) {
    const tb = (out.get(n.id) ?? []).filter((e) => e.to.startsWith('table:'))
    const tableOps = Object.fromEntries(tb.map((e) => [nm(e.to), e.type === 'writes' ? (OP[n.op] && OP[n.op] !== 'R' ? OP[n.op] : 'U') : 'R']))
    queries[n.name] = { op: OP[n.op] ?? (tb.some((e) => e.type === 'writes') ? 'U' : 'R'), tables: tb.map((e) => nm(e.to)), ...(tb.length > 1 ? { tableOps } : {}), id: n.id }
  }
  const tables = {}, fkOf = new Map((raw.fks ?? []).map((f) => [`${f.table}.${f.column}`, `${f.ref_table}.${f.ref_column}`]))
  const prefix = opt.tablePrefix ?? /^(TB|T|TBL)_/i
  for (const n of nodes.filter((x) => x.type === 'table')) {
    const t = n.name, cols = (raw.columns?.[t] ?? []).map((c) => { const key = [c.pk ? 'pk' : '', fkOf.has(`${t}.${c.name}`) ? `fk:${fkOf.get(`${t}.${c.name}`)}` : ''].filter(Boolean).join(' '); return key ? [c.name, c.type ?? '', key] : [c.name, c.type ?? ''] })
    tables[t] = { name: raw.tables?.[t] || t, group: (t.replace(prefix, '').split('_')[0] || 'etc').toLowerCase(), rows: 0, cols, id: n.id, ...(n.outside ? { outside: true } : {}) }
  }
  const commons = [...used].filter(([, by]) => by.length > 1).map(([id, by]) => ({ name: nm(id), file: id.slice(10), usedBy: [...new Set(by)] }))
  return { screens, apis, methods, queries, tables, codes: {}, commons }
}
export function legacyMeta(maps, { name = '', module = '', unmatched = {}, warnings = [] } = {}) {
  return { name, module, generatedAt: new Date().toISOString(), counts: Object.fromEntries(['screens', 'apis', 'methods', 'queries', 'tables'].map((k) => [k, Object.keys(maps[k]).length])), unmatched, warnings }
}

// ---------- 사람이 그림에서 고친 연결 ----------
export function loadEdits(root) {
  try { const d = loadStore(root); return { edits: d.edits.items ?? [], savedAt: d.edits.savedAt ?? '' } }
  catch (e) { return { edits: [], savedAt: '', error: `${e.message} 고친 연결을 적용하지 않았다.` } }
}
