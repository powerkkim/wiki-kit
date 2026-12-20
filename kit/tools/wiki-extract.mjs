// wiki-extract v0.24 — 소스에서 뼈대(항목과 연결)를 기계적으로 뽑는다 (외부 패키지 없음)
// 실행: 위키 폴더에서  node tools/wiki-extract.mjs
// 대상: Spring 컨트롤러·서비스(Java), MyBatis(XML·어노테이션), Vue 라우터·화면·API 모듈(JS/TS)
// 소스는 읽기만 한다. 결과는 atlas.json(뼈대, 미결 목록, 이전 형식의 표), data/skeleton-relations.csv, data/skeleton-report.md 에만 쓴다.
// 정규식 기반이라 놓치는 것이 있다. 결과는 "후보"이며, 페이지에 옮기기 전에 소스에서 확인한다.
//
// 범위: config.local.md 의 "소스 위치"는 연결을 따라가려고 읽는 전체 범위,
//       "담당 범위"는 그중 내가 정리할 부분이다. 담당 범위가 비어 있으면 전체가 담당이다.
//       결과에는 담당 항목과, 담당 항목이 닿거나 담당 항목을 부르는 항목만 담는다.
import fs from 'node:fs'
import path from 'node:path'
import { loadRaw, buildRelations, relationsCsv, loadLinks, applyLinks } from './raw.mjs'
import { loadStore, updateStore, backupStore, retireLegacy, legacyMaps, legacyMeta, STORE } from './store.mjs'

const root = process.cwd()
const t0 = Date.now()
const SKIP = new Set(['node_modules', 'target', 'build', 'dist', '.git', '.idea', '.gradle', 'out', 'bin', '.nuxt', '.output', 'coverage'])
const slash = (p) => p.split(path.sep).join('/')

// ---------- 설정 ----------
if (!fs.existsSync(path.join(root, 'config.local.md'))) {
  console.error('config.local.md 가 없다. /wiki-diagnose 를 먼저 실행한다.')
  process.exit(1)
}
const config = fs.readFileSync(path.join(root, 'config.local.md'), 'utf8')
const section = (title) => (config.split(new RegExp(`^##\\s*${title}.*$`, 'm'))[1] ?? '').split(/^## /m)[0]
const aliases = {} // 별칭 -> 절대 경로
for (const line of section('소스 위치').split('\n')) {
  const m = line.match(/^\|\s*([A-Z][A-Z0-9]{1,9})\s*\|[^|]*\|\s*([^|]+?)\s*\|\s*$/)
  if (m && !m[2].startsWith('{') && m[2] !== '경로') aliases[m[1]] = path.resolve(root, m[2])
}
// 메뉴 방식: "단순"이면 라우트 하나를 메뉴 하나로 본다 (딸린 화면으로 묶지 않고, 라우트에 없는 화면을 메뉴로 만들지 않는다)
const menuSimple = /^단순/m.test(((config.split(/^##\s*메뉴 방식.*$/m)[1] ?? '').split(/^## /m)[0]).split('\n').map((l) => l.replace(/^\s*[-*|]\s*/, '').trim()).join('\n'))
if (!Object.keys(aliases).length) { console.error('config.local.md 의 "소스 위치" 표에 별칭과 경로가 없다.'); process.exit(1) }
const scope = {} // 별칭 -> [포함 경로]
for (const line of section('담당 범위').split('\n')) {
  const m = line.match(/^\|\s*([A-Z][A-Z0-9]{1,9})\s*\|\s*([^|]+?)\s*\|\s*$/)
  if (m && aliases[m[1]] && !m[2].startsWith('{')) (scope[m[1]] ??= []).push(slash(m[2]).replace(/^\.?\/+|\/+$/g, ''))
}
const hasScope = Object.keys(scope).length > 0
// 공통 범위: 담당 범위 안에서, 어느 메뉴에서나 부르는 공통(코드 목록, 권한 확인 등)이 있는 경로. 비어 있으면 공통을 나누지 않는다
const common = {} // 별칭 -> [공통 경로]
for (const line of section('공통 범위').split('\n')) {
  const m = line.match(/^\|\s*([A-Z][A-Z0-9]{1,9})\s*\|\s*([^|]+?)\s*\|\s*$/)
  if (m && aliases[m[1]] && !m[2].startsWith('{')) (common[m[1]] ??= []).push(slash(m[2]).replace(/^\.?\/+|\/+$/g, ''))
}
const hasCommon = Object.keys(common).length > 0
{ // 경로가 실제로 있는지 먼저 확인한다
  const bad = []
  for (const [a, dir] of Object.entries(aliases)) if (!fs.existsSync(dir)) bad.push(`소스 위치 ${a}: ${dir} 가 없다`)
  for (const [a, list] of Object.entries(scope)) for (const p of list) if (p && !fs.existsSync(path.join(aliases[a], p))) bad.push(`담당 범위 ${a}: ${p} 가 ${aliases[a]} 아래에 없다`)
  for (const [a, list] of Object.entries(common)) for (const p of list) { if (!p || !fs.existsSync(path.join(aliases[a], p))) bad.push(`공통 범위 ${a}: ${p || '(빈 경로)'} 가 ${aliases[a]} 아래에 없다`); else if (hasScope && !(scope[a] ?? []).some((q) => q === '' || p === q || p.startsWith(q + '/'))) bad.push(`공통 범위 ${a}: ${p} 가 담당 범위 밖이다. 담당 밖의 공통은 공통 범위에 적지 않는다 (지금처럼 담당 밖으로 다룬다)`) }
  if (bad.length) { console.error('config.local.md 의 경로를 확인한다.\n' + bad.map((b) => '- ' + b).join('\n')); process.exit(1) }
}
const aliasOf = (file) => {
  let best = null
  for (const [a, dir] of Object.entries(aliases)) {
    if ((file + path.sep).startsWith(dir + path.sep) && (!best || dir.length > aliases[best].length)) best = a
  }
  return best
}
const relOf = (file) => slash(path.relative(aliases[aliasOf(file)], file))
const src = (file, line) => `${aliasOf(file)}:${relOf(file)}:${line}`
const inScope = (file) => {
  if (!hasScope) return true
  const list = scope[aliasOf(file)]
  if (!list) return false // 담당 범위를 하나라도 적었다면, 적지 않은 별칭은 참조 전용이다
  const rel = relOf(file)
  return list.some((p) => p === '' || rel === p || rel.startsWith(p + '/'))
}

const inCommon = (file) => { if (!hasCommon) return false; const rel = relOf(file); return (common[aliasOf(file)] ?? []).some((p) => rel === p || rel.startsWith(p + '/')) }

// ---------- 공통 ----------
function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(dir, e.name), exts, out) }
    else if (exts.some((x) => e.name.endsWith(x))) out.push(path.join(dir, e.name))
  }
  return out
}
const lineAt = (text, idx) => { let n = 1; for (let i = text.indexOf('\n'); i !== -1 && i < idx; i = text.indexOf('\n', i + 1)) n++; return n }
const read = (f) => fs.readFileSync(f, 'utf8') // 파일 내용을 쌓아 두지 않는다 (큰 소스에서 메모리를 아낀다)
const nodes = new Map(), edges = new Map()
const notes = { unmatched: [], unresolvedUrl: [], unresolvedJava: [], dynamicSql: [], skipped: [], unsupported: [], routeDup: [], missingInclude: new Map() }
function addNode(id, type, name, source, file, extra = {}) {
  if (!nodes.has(id)) nodes.set(id, { id, type, name, source, auto: true, ...(file && !inScope(file) ? { outside: true } : {}), ...(file && hasCommon && inScope(file) && inCommon(file) ? { common: true } : {}), ...extra })
  return id
}
function addEdge(from, to, type, source, extra = {}) {
  const k = `${from}|${to}|${type}`
  if (!edges.has(k)) edges.set(k, { from, to, type, source, auto: true, ...extra })
  else { const e = edges.get(k); if (!extra.indirect) delete e.indirect; if (!extra.loose && e.loose) { delete e.loose; if (extra.fn) e.fn = extra.fn } if (!extra.why) { delete e.why; delete e.pre; delete e.wide } else if (e.why && !extra.pre) delete e.pre } // 직접 연결이 하나라도 있으면 직접으로, 정밀하게 읽은 것이 하나라도 있으면 추정이 아닌 것으로 본다
}
const normUrl = (u) => u.replace(/\$\{[^}]*\}/g, '{}').replace(/\{[^}]*\}/g, '{}').replace(/:\w+/g, '{}').replace(/\?.*$/, '').replace(/\/+$/, '') || '/'
const showUrl = (u) => u.replace(/\$\{([^}]*)\}/g, '{$1}').replace(/\?.*$/, '')

const allFiles = [...new Set(Object.values(aliases).flatMap((d) => walk(d, ['.java', '.xml', '.vue', '.js', '.ts'])))]

// ================= 백엔드 =================
// ---------- 1. MyBatis XML ----------
const NOT_TABLE = new Set(['DUAL', 'SET', 'SELECT', 'TABLE', 'LATERAL', 'ONLY', 'VALUES', 'WHERE', 'ON'])
const sqlIds = new Map() // "OrderMapper.selectOrders" -> node id
const mapperNames = new Set()
const fragments = new Map() // "ns.id" 와 "Mapper.id" -> <sql> 조각
const fragById = new Map() // id -> [조각] (네임스페이스를 못 맞출 때 이름만으로 찾는다)
const xmlMappers = []
for (const f of allFiles.filter((x) => x.endsWith('.xml'))) {
  const text = read(f)
  const ns = text.match(/<mapper\s+namespace\s*=\s*"([^"]+)"/)
  if (!ns) continue
  const mapper = ns[1].split('.').pop()
  mapperNames.add(mapper)
  xmlMappers.push({ f, text, ns: ns[1], mapper })
  for (const m of text.matchAll(/<sql\b[^>]*\bid\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/sql>/g)) { fragments.set(`${ns[1]}.${m[1]}`, m[2]); fragments.set(`${mapper}#${m[1]}`, m[2]); (fragById.get(m[1]) ?? fragById.set(m[1], []).get(m[1])).push(m[2]) }
}
// 조각 찾기: 그대로, 같은 네임스페이스, 같은 매퍼, 네임스페이스의 끝 이름, 이름이 하나뿐인 조각 순서로
function findFragment(ref, ns, mapper) {
  const parts = ref.split('.'), id = parts.pop(), last = parts.pop()
  return fragments.get(ref) ?? fragments.get(`${ns}.${ref}`) ?? fragments.get(`${mapper}#${ref}`) ?? (last ? fragments.get(`${last}#${id}`) : undefined) ?? (fragById.get(id)?.length === 1 ? fragById.get(id)[0] : undefined)
}
// <![CDATA[ ... ]]> 안의 부등호(<, <=)를 태그의 시작으로 보지 않게 지운다. 글자 수는 그대로 둔다 (줄 번호 계산에 쓴다)
const uncdata = (t) => t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (m, body) => ' '.repeat(9) + body.replace(/</g, ' ') + '   ')
function tablesOf(sqlText) { // -> [{ name, kind, offset }]
  const clean = uncdata(sqlText).replace(/<!--[\s\S]*?-->/g, (s) => s.replace(/[^\n]/g, ' ')).replace(/<[^>]+>/g, (s) => s.replace(/[^\n]/g, ' ')).replace(/--[^\n]*/g, (s) => ' '.repeat(s.length)).replace(/\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, ' '))
  const out = [], seen = new Set()
  const U = clean.toUpperCase()
  const cte = new Set([...U.matchAll(/\b([A-Z_]\w*)\s+AS\s*\(\s*(?:SELECT|WITH)\b/g)].map((m) => m[1])) // WITH 로 만든 이름은 테이블이 아니다
  const aliasOf = new Map() // UPDATE C SET ... FROM TB_X C 처럼 별칭을 고치는 문장: 실제 테이블은 TB_X 다
  for (const m of U.matchAll(TABLE_REF)) if (m[2]) aliasOf.set(m[2], m[1].split('.').pop())
  const hit = (t, re, kind) => {
    for (const m of t.matchAll(re)) {
      let name = m[1].split('.').pop().toUpperCase()
      if (kind === 'writes' && aliasOf.has(name) && aliasOf.get(name) !== name) name = aliasOf.get(name)
      if (NOT_TABLE.has(name) || cte.has(name) || /^[#$]/.test(m[1]) || seen.has(kind + name)) continue
      seen.add(kind + name); out.push({ name, kind, offset: m.index })
    }
  }
  hit(clean, /\b(?:INSERT\s+INTO|MERGE\s+INTO|DELETE\s+FROM|UPDATE)\s+([A-Za-z_][\w.$]*)/gi, 'writes')
  hit(clean.replace(/\bDELETE\s+FROM\s+[A-Za-z_][\w.$]*/gi, (s) => ' '.repeat(s.length)), /\b(?:FROM|JOIN|USING)\s+([A-Za-z_][\w.$]*)/gi, 'reads')
  for (const it of fromItems(clean.toUpperCase())) { // FROM A a, B b 처럼 쉼표로 나열한 테이블
    const name = tableName(it.name)
    if (it.first || NOT_TABLE.has(name) || seen.has('reads' + name)) continue
    seen.add('reads' + name); out.push({ name, kind: 'reads', offset: it.offset })
  }
  return out
}
// SQL 한 문장에서 종류, 컬럼, 테이블 사이의 관계를 뽑는다 (후보. 동적 SQL은 조건부로 표시한다)
const SQL_KW = new Set('SELECT FROM WHERE AND OR NOT NULL IS IN LIKE BETWEEN EXISTS CASE WHEN THEN ELSE END AS ON JOIN LEFT RIGHT INNER OUTER FULL CROSS NATURAL GROUP BY ORDER HAVING UNION ALL DISTINCT ASC DESC LIMIT OFFSET INSERT INTO VALUES UPDATE SET DELETE MERGE USING MATCHED WITH TOP FETCH FIRST ROWS ONLY NEXT ROW OVER PARTITION ROWNUM SYSDATE SYSTIMESTAMP NOW CURRENT_TIMESTAMP CURRENT_DATE DUAL TRUE FALSE FOR ESCAPE ANY SOME INTERVAL NULLS LAST MINUS INTERSECT EXCEPT CONNECT START PRIOR LEVEL NOCYCLE RETURNING LATERAL TABLE'.split(' '))
const tableName = (s) => s.split('.').pop()
// 테이블 이름과 그 뒤의 별칭. 별칭 자리에 예약어가 오면 별칭으로 삼키지 않는다 (FROM A JOIN B 에서 JOIN 을 삼키면 B 를 놓친다)
const TABLE_REF = new RegExp(String.raw`\b(?:FROM|JOIN|UPDATE|INTO|USING)\s+([A-Z_][\w.$]*)(?:\s+(?:AS\s+)?(?!(?:${[...SQL_KW].join('|')})\b)([A-Z_]\w*))?`, 'g')
function fromItems(up) { // FROM 절의 쉼표 목록 (FROM A a, B b) -> [{ name, alias, offset }]
  const out = []
  for (const m of up.matchAll(/\bFROM\s+/g)) {
    let i = m.index + m[0].length, first = true
    for (;;) {
      const it = up.slice(i).match(/^\s*([A-Z_][\w.$]*)(?:\s+(?:AS\s+)?([A-Z_]\w*))?/)
      if (!it) break
      const alias = it[2] && !SQL_KW.has(it[2]) ? it[2] : null
      if (!first) out.push({ name: it[1], alias, offset: i + it[0].indexOf(it[1]) })
      else if (alias) out.push({ name: it[1], alias, offset: i + it[0].indexOf(it[1]), first: true })
      first = false
      i += it[0].length - (it[2] && !alias ? it[2].length : 0)
      const c = up.slice(i).match(/^\s*,/)
      if (!c) break
      i += c[0].length
    }
  }
  return out
}
// 조인 조건에서 테이블 사이의 관계를 찾는다 (DB에 FK가 없어도 SQL이 실제로 잇는 방식).
// 별칭은 그것이 선언된 조회 범위(괄호 안의 SELECT, UNION 으로 나뉜 조각) 안에서 먼저 풀고, 없으면 바깥 범위에서 푼다.
// 같은 별칭을 다른 테이블에 다시 쓰는 SQL에서 관계가 섞이지 않게 하기 위해서다. 안쪽 조회에 붙인 이름과 WITH 이름은 테이블이 아니므로 버린다.
const WRAP = /\b(?:TRIM|LTRIM|RTRIM|UPPER|LOWER|TO_CHAR|TO_NUMBER|NVL|COALESCE|IFNULL|ISNULL|CAST|CONVERT)\s*\(\s*([A-Z_]\w*\.[A-Z_]\w*)\s*(?:,[^()]*|\bAS\s+\w+(?:\s*\(\s*\d+(?:\s*,\s*\d+)?\s*\))?)?\)/g
function joinsOf(s0) {
  let s = s0.replace(/[`"\[\]]/g, '')
  for (let i = 0; i < 3; i++) s = s.replace(WRAP, ' $1 ') // TRIM(A.X) = B.Y 처럼 함수로 감싼 컬럼
  const depth = new Int32Array(s.length + 1), sel = []
  { const st = []; let d = 0
    for (let i = 0; i < s.length; i++) { if (s[i] === '(') { st.push(i); d++ } else if (s[i] === ')') { const o = st.pop(); d = Math.max(0, d - 1); if (o != null && /^\s*(?:SELECT|WITH)\b/.test(s.slice(o + 1, o + 14))) sel.push([o + 1, i]) } depth[i + 1] = d } }
  const ranges = [[0, s.length], ...sel]
  for (const [a, b] of [...ranges]) { // UNION 등으로 나뉜 조각도 따로 본다
    const cuts = []
    for (const m of s.slice(a, b).matchAll(/\b(?:UNION(?:\s+ALL)?|MINUS|INTERSECT|EXCEPT)\b/g)) if (depth[a + m.index] === depth[a]) cuts.push([a + m.index, a + m.index + m[0].length])
    if (cuts.length) { let p = a; for (const [c0, c1] of cuts) { ranges.push([p, c0]); p = c1 } ranges.push([p, b]) }
  }
  ranges.sort((x, y) => (x[1] - x[0]) - (y[1] - y[0]))
  const maps = ranges.map(() => new Map()), order = ranges.map(() => [])
  const at = (p) => ranges.findIndex(([a, b]) => p >= a && p < b)
  const cte = new Set([...s.matchAll(/\b([A-Z_]\w*)\s+AS\s*\(\s*(?:SELECT|WITH)\b/g)].map((m) => m[1]))
  const reg = (name, al, p) => {
    const i = at(p), t = tableName(name); if (i < 0) return
    if (NOT_TABLE.has(t) || /^[#$?]/.test(name)) return // UPDATE SET 의 SET 같은 것
    const real = !cte.has(t)
    maps[i].set(t, real ? t : null); if (al && !SQL_KW.has(al)) maps[i].set(al, real ? t : null)
    if (real) order[i].push([p, t])
  }
  for (const m of s.matchAll(TABLE_REF)) reg(m[1], m[2], m.index)
  for (const it of fromItems(s)) reg(it.name, it.alias, it.offset)
  for (const [, e] of sel) { const m = s.slice(e + 1).match(/^\s*(?:AS\s+)?([A-Z_]\w*)/); const i = at(e + 1); if (m && i >= 0 && !SQL_KW.has(m[1])) maps[i].set(m[1], null) } // (SELECT ...) X 의 X
  const resolve = (name, p) => { for (let i = 0; i < ranges.length; i++) if (p >= ranges[i][0] && p < ranges[i][1] && maps[i].has(name)) return maps[i].get(name); return null }
  const only = (p) => { const i = at(p); if (i < 0) return null; const ts = new Set(order[i].map(([, t]) => t)); return ts.size === 1 ? [...ts][0] : null }
  const out = [], seen = new Set()
  const add = (x, y) => { const pair = [x, y].sort(), k = pair.join('='); if (x !== y && !seen.has(k)) { seen.add(k); out.push(pair) } }
  const sets = [] // SET A.X = B.Y 는 값을 넣는 것이지 조인이 아니다 (괄호 안의 조회에 있는 조건은 조인이다)
  for (const m of s.matchAll(/\bSET\s/g)) { let e = s.length; for (const k of s.slice(m.index).matchAll(/\b(?:WHERE|WHEN|FROM)\b/g)) if (depth[m.index + k.index] === depth[m.index]) { e = m.index + k.index; break } sets.push([m.index, e]) }
  for (const m of s.matchAll(/\b([A-Z_]\w*)\.([A-Z_]\w*)\s*(?:\(\+\))?\s*=\s*([A-Z_]\w*)\.([A-Z_]\w*)/g)) {
    if (sets.some(([a, b]) => m.index > a && m.index < b && depth[m.index] === depth[a])) continue
    const a = resolve(m[1], m.index), b = resolve(m[3], m.index)
    if (a && b && m[1] !== m[3]) add(`${a}.${m[2]}`, `${b}.${m[4]}`) // 같은 테이블을 두 이름으로 조인한 것(상위·하위)도 관계다
  }
  for (const m of s.matchAll(/\bJOIN\s+([A-Z_][\w.$]*)(?:\s+(?:AS\s+)?[A-Z_]\w*)?\s+USING\s*\(([^()]*)\)/g)) { // JOIN B USING (COL)
    const i = at(m.index), b = resolve(tableName(m[1]), m.index), prev = i < 0 ? null : order[i].filter(([p]) => p < m.index).pop()
    if (b && prev) for (const c of m[2].split(',').map((x) => x.trim()).filter((x) => /^[A-Z_]\w*$/.test(x))) add(`${prev[1]}.${c}`, `${b}.${c}`)
  }
  for (const m of s.matchAll(/(?<![.\w])((?:[A-Z_]\w*\.)?[A-Z_]\w*)\s+(?:NOT\s+)?IN\s*\(\s*SELECT\s+(?:DISTINCT\s+)?((?:[A-Z_]\w*\.)?[A-Z_]\w*)\s+FROM\s+([A-Z_][\w.$]*)/g)) { // X IN (SELECT Y FROM T)
    const L = m[1].split('.'), R = m[2].split('.'), inner = m.index + m[0].length - 1
    if (SQL_KW.has(L[L.length - 1]) || SQL_KW.has(R[R.length - 1])) continue
    const a = L.length === 2 ? resolve(L[0], m.index) : only(m.index), b = resolve(tableName(m[3]), inner)
    if (!a || !b || (R.length === 2 && resolve(R[0], inner) !== b)) continue
    add(`${a}.${L[L.length - 1]}`, `${b}.${R[R.length - 1]}`)
  }
  return out
}
function sqlInfo(raw) {
  const dynamic = /<(if|choose|when|otherwise|foreach)\b|\$\{/.test(raw)
  const s = uncdata(raw).replace(/<selectKey\b[\s\S]*?<\/selectKey>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ') // selectKey: 키를 얻는 조회일 뿐 이 문장의 종류가 아니다
   .replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/<set\b[^>]*>/gi, ' SET ').replace(/<where\b[^>]*>/gi, ' WHERE ').replace(/<trim\b[^>]*\bprefix\s*=\s*"([^"]*)"[^>]*>/gi, ' $1 ')
    .replace(/<[^>]+>/g, ' ').replace(/[#$]\{[^}]*\}/g, ' ? ').replace(/'(?:[^']|'')*'/g, " '' ").replace(/\s+/g, ' ').trim().toUpperCase()
  const first = s.match(/\b(SELECT|INSERT|UPDATE|DELETE|MERGE)\b/)
  const op = first ? first[1].toLowerCase() : 'select'
  const alias = new Map(), tables = new Set()
  const cteNames = new Set([...s.matchAll(/\b([A-Z_]\w*)\s+AS\s*\(\s*(?:SELECT|WITH)\b/g)].map((m) => m[1]))
  const reg = (name, al) => { const t = tableName(name); if (NOT_TABLE.has(t) || cteNames.has(t) || /^[#$?]/.test(name)) return; tables.add(t); alias.set(t, t); if (al && !SQL_KW.has(al)) alias.set(al, t) }
  for (const m of s.matchAll(TABLE_REF)) reg(m[1], m[2])
  for (const it of fromItems(s)) reg(it.name, it.alias)
  const cols = {}
  const put = (t, kind, c) => { if (!t || !c || SQL_KW.has(c) || /^\d/.test(c)) return; const o = (cols[t] ??= { w: [], r: [] }); if (!o[kind].includes(c) && o[kind].length < 80) o[kind].push(c) }
  const only = tables.size === 1 ? [...tables][0] : null
  // 변경하는 컬럼
  const target = (s.match(/\b(?:INSERT\s+INTO|MERGE\s+INTO|UPDATE)\s+([A-Z_][\w.$]*)/) || [])[1]
  let tt = target ? tableName(target) : null
  if (tt && alias.get(tt) && alias.get(tt) !== tt) { tables.delete(tt); tt = alias.get(tt) } // UPDATE 별칭 SET ... FROM 테이블 별칭
  for (const m of s.matchAll(/\bINSERT\s*(?:INTO\s+[A-Z_][\w.$]*\s*)?\(([^()]*)\)\s*(?:VALUES|SELECT)/g)) for (const c of m[1].split(',')) put(tt, 'w', c.trim().split('.').pop())
  for (const m of s.matchAll(/\bSET\s+(.*?)(?=\bWHERE\b|\bWHEN\b|$)/g)) {
    let depth = 0, cur = ''
    const parts = []
    for (const ch of m[1]) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { parts.push(cur); cur = '' } else cur += ch }
    parts.push(cur)
    for (const p of parts) { const l = p.match(/^\s*(?:[A-Z_]\w*\.)?([A-Z_]\w*)\s*=/); if (l) put(tt, 'w', l[1]) }
  }
  // 읽거나 조건에 쓰는 컬럼, 테이블 사이의 관계
  for (const m of s.matchAll(/\b([A-Z_]\w*)\.([A-Z_]\w*)\b(?!\s*\((?!\+\)))/g)) if (alias.has(m[1])) put(alias.get(m[1]), 'r', m[2])
  if (only) for (const m of s.matchAll(/(?<![.\w])([A-Z_][A-Z0-9_]*)\b(?!\s*[.(])/g)) {
    if (alias.has(m[1]) || /(?:\bAS|\))\s+$/.test(s.slice(Math.max(0, m.index - 4), m.index))) continue // 별칭 이름은 컬럼이 아니다
    put(only, 'r', m[1])
  }
  const joins = joinsOf(s)
  for (const t of Object.keys(cols)) { cols[t].r = cols[t].r.filter((c) => !cols[t].w.includes(c)); if (!cols[t].w.length) delete cols[t].w; if (!cols[t].r.length) delete cols[t].r }
  return { op, ...(dynamic ? { dynamic: true } : {}), ...(Object.keys(cols).length ? { cols } : {}), ...(joins.length ? { joins } : {}) }
}

function addSql(mapper, id, body, f, line, bodyStart, text, full = body) {
  const sqlId = addNode(`sql:${mapper}.${id}`, 'sql', `${mapper}.${id}`, src(f, line), f)
  Object.assign(nodes.get(sqlId), sqlInfo(full))
  sqlIds.set(`${mapper}.${id}`, sqlId)
  // ${} 가 테이블 자리에 있을 때만 알린다. 조건이나 정렬에 쓴 ${} 는 테이블과 상관없다
  if (/\b(?:FROM|JOIN|INTO|UPDATE|TABLE)\s+(?:[\w.]*\.)?[\w]*\$\{/i.test(uncdata(body).replace(/<[^>]+>/g, ' '))) notes.dynamicSql.push({ file: f, text: `${mapper}.${id} (${src(f, line)}) — 테이블 이름을 \${} 로 조립한다. 테이블이 더 있을 수 있다` })
  for (const t of tablesOf(body)) {
    const tl = text ? lineAt(text, bodyStart + t.offset) : line
    addNode(`table:${t.name}`, 'table', t.name, src(f, tl), null)
    addEdge(sqlId, `table:${t.name}`, t.kind, src(f, tl))
  }
}
for (const { f, text, ns, mapper } of xmlMappers) {
  for (const m of text.matchAll(/<(select|insert|update|delete)\b[^>]*\bid\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)) {
    const line = lineAt(text, m.index), bodyStart = m.index + m[0].indexOf(m[3])
    const findFrag = (ref) => findFragment(ref, ns, mapper)
    const full = m[3].replace(/<include\b[^>]*\brefid\s*=\s*"([^"]+)"[^>]*?(?:\/>|>\s*<\/include>)/g, (x, ref) => ` ${findFrag(ref) ?? ''} `) // 컬럼 분석은 조각을 끼워 넣은 문장으로 한다
    addSql(mapper, m[2], m[3], f, line, bodyStart, text, full)
    // <include refid> 로 끌어오는 조각의 테이블 (줄 번호는 include 가 있는 줄)
    for (const inc of m[3].matchAll(/<include\b[^>]*\brefid\s*=\s*"([^"]+)"/g)) {
      const frag = findFragment(inc[1], ns, mapper)
      const il = lineAt(text, bodyStart + inc.index)
      if (!frag) { const k = notes.missingInclude.get(inc[1]) ?? notes.missingInclude.set(inc[1], { n: 0, first: `${mapper}.${m[2]} (${src(f, il)})`, mine: false }).get(inc[1]); k.n++; k.mine ||= inScope(f); continue }
      for (const t of tablesOf(frag)) { addNode(`table:${t.name}`, 'table', t.name, src(f, il), null); addEdge(`sql:${mapper}.${m[2]}`, `table:${t.name}`, t.kind, src(f, il)) }
    }
  }
}

// ---------- 2. Java ----------
const METHOD_DECL = /^\s*(?:@\w+(?:\([^)]*\))?\s+)*(?:public|protected|private)?\s*(?:static\s+)?(?:final\s+)?(?:synchronized\s+)?(?:<[^>]+>\s+)?[\w<>\[\],.?\s]+?\s+(\w+)\s*\([^;{]*$|^\s*(?:public|protected|private)\s+(?:static\s+)?(?:final\s+)?(?:<[^>]+>\s+)?[\w<>\[\],.?\s]+?\s+(\w+)\s*\(/
const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'new', 'throw', 'else', 'try', 'synchronized', 'super', 'this', 'assert'])
const firstStr = (s) => s?.match(/"([^"]*)"/)?.[1] ?? ''
const joinPath = (a, b) => ('/' + [a, b].join('/')).replace(/\/+/g, '/').replace(/(.)\/$/, '$1')
function bodyFrom(lines, i) {
  let depth = 0, started = false
  const out = []
  for (let j = i; j < lines.length; j++) {
    out.push({ n: j + 1, s: lines[j] })
    for (const ch of lines[j]) { if (ch === '{') { depth++; started = true } else if (ch === '}') depth-- }
    if (started && depth <= 0) break
    if (!started && lines[j].includes(';')) break
  }
  return out
}
const javaConsts = new Map() // "ApiPath.ORDER" 와 "ORDER" -> 값
for (const f of allFiles.filter((x) => x.endsWith('.java'))) {
  const text = read(f), cls = text.match(/\b(?:class|interface)\s+(\w+)/)?.[1]
  if (!cls || !/static\s+final\s+String|String\s+\w+\s*=\s*"/.test(text)) continue
  for (const m of text.matchAll(/\bString\s+([A-Z_][A-Z0-9_]*)\s*=\s*"([^"]*)"\s*;/g)) javaConsts.set(`${cls}.${m[1]}`, m[2])
}
const mapPath = (arg, cls) => { // 매핑 어노테이션의 주소. 문자열 또는 상수(+연결)
  if (!arg) return { url: '' }
  const arr = arg.match(/^\s*(?:(?:value|path)\s*=\s*)?\{/) // 주소를 여러 개 적은 것: { "/", "/{id}" } — 가장 긴 것을 대표로, 나머지는 같은 메서드의 다른 주소로
  if (arr) {
    const lits = []
    let q = false, cur = ''
    for (let i = arr[0].length; i < arg.length; i++) { const ch = arg[i]; if (q) { if (ch === '"') { q = false; lits.push(cur) } else cur += ch } else if (ch === '"') { q = true; cur = '' } else if (ch === '}') break }
    if (lits.length) { const sorted = [...lits].sort((a, b) => b.length - a.length); return { url: sorted[0], alts: sorted.slice(1) } }
  }
  const a = (arg.match(/\b(?:value|path)\s*=\s*([^,]+)/)?.[1] ?? arg.split(/,\s*(?:method|produces|consumes|params|headers)\b/)[0]).replace(/^\s*\{|\}\s*$/g, '').split(',')[0].trim()
  if (!a || /^(method|produces|consumes)\b/.test(a)) return { url: '' }
  let url = '', ok = true
  for (const p of a.split('+').map((x) => x.trim())) {
    const lit = p.match(/^"([^"]*)"$/)
    if (lit) url += lit[1]
    else if (javaConsts.has(p)) url += javaConsts.get(p)
    else if (javaConsts.has(`${cls}.${p}`)) url += javaConsts.get(`${cls}.${p}`)
    else ok = false
  }
  return ok ? { url } : { url: firstStr(arg), unresolved: a }
}
const classes = new Map() // 클래스명 -> 정보
const implOf = {}, implAll = {}, clsCount = new Map() // implAll: 인터페이스 -> 구현 클래스들, clsCount: 같은 이름의 클래스 수
for (const f of allFiles.filter((x) => x.endsWith('.java'))) {
  const text = read(f)
  const decl = text.match(/^(?!\s*(?:\*|\/\/)).*?\b(class|interface)\s+(\w+)([^{]*)\{/m)
  if (!decl) continue
  const cls = decl[2], isInterface = decl[1] === 'interface'
  for (const i of (decl[3].match(/\bimplements\s+([\w\s,<>.]+)/)?.[1] ?? '').split(',')) { const n = i.trim().replace(/<.*$/, '').split('.').pop(); if (n) { implOf[n] = cls; (implAll[n] ??= new Set()).add(cls) } }
  clsCount.set(cls, (clsCount.get(cls) ?? 0) + 1)
  const head = text.slice(0, decl.index + decl[0].length)
  const info = {
    f, cls, isInterface, methods: new Map(), fields: {},
    controller: /@(Rest)?Controller\b/.test(head),
    component: /@(Service|Component|Repository)\b/.test(head),
    mapper: /@Mapper\b/.test(head) || mapperNames.has(cls) || (isInterface && /(Mapper|Dao|DAO|Repository)$/.test(cls)),
    jpa: /@Entity\b/.test(head) || /\bextends\s+(Jpa|Crud|PagingAndSorting)Repository\b/.test(decl[3]),
  }
  for (const m of text.matchAll(/^\s*(?:@\w+(?:\([^)]*\))?\s*)*(?:private|protected|public)?\s*(?:static\s+)?(?:final\s+)?([A-Z]\w*)(?:<[^>;]*>)?\s+(\w+)\s*(?:=[^;]*)?;/gm)) info.fields[m[2]] = m[1]
  const lines = text.split('\n')
  const classLine = lineAt(text, decl.index) - 1
  let base = ''
  for (let i = 0; i < classLine; i++) { const m = lines[i].match(/@RequestMapping\s*\(([^)]*)\)/); if (m) base = mapPath(m[1], cls).url }
  info.base = base
  let pending = null
  for (let i = classLine + 1; i < lines.length; i++) {
    const l = lines[i]
    if (/^\s*(\/\/|\*|\/\*)/.test(l)) continue
    const mp = l.match(/@(Get|Post|Put|Delete|Patch|Request)Mapping\b(?:\s*\(([^)]*)\))?/)
    if (info.controller && mp) {
      let verb = mp[1].toUpperCase()
      let verbs = null // 방식을 여러 개 적은 매핑: method = { RequestMethod.PUT, RequestMethod.POST } — 첫째를 대표로, 나머지도 같은 API로 맞춘다
      if (verb === 'REQUEST') { const all = [...(mp[2] ?? '').matchAll(/RequestMethod\.(\w+)/g)].map((x) => x[1]); verb = all[0] ?? 'ANY'; if (all.length > 1) verbs = all.slice(1) }
      const mpath = mapPath(mp[2], cls)
      if (mpath.unresolved) notes.unresolvedUrl.push({ file: f, text: `${cls} (${src(f, i + 1)}) — 매핑 주소의 상수를 풀지 못했다: ${mpath.unresolved.slice(0, 50)}` })
      pending = { verb, sub: mpath.url, line: i + 1, ...(mpath.alts?.length ? { alts: mpath.alts } : {}), ...(verbs ? { verbs } : {}) }
      if (!METHOD_DECL.test(l.replace(mp[0], ''))) continue
    }
    const md = l.match(METHOD_DECL) ?? (mp ? l.replace(mp[0], '').match(METHOD_DECL) : null) // 어노테이션과 메서드가 한 줄에 있는 경우
    const name = md?.[1] ?? md?.[2]
    if (!name || KEYWORDS.has(name) || name === cls || /^\s*(return|throw|new)\b/.test(l) || /[=]/.test(l.split('(')[0])) continue
    const body = bodyFrom(lines, i)
    const m = { line: i + 1, calls: [], bare: new Set(), mapping: pending }
    pending = null
    const oneLine = body.length === 1 && l.includes('{') // 한 줄짜리 메서드: 여는 중괄호 뒤만 본다
    for (const { n, s: raw } of oneLine ? body : body.slice(body.length > 1 ? 0 : 1)) {
      const s = oneLine ? raw.slice(raw.indexOf('{') + 1) : raw
      for (const c of s.matchAll(/\b(\w+)\s*\.\s*(\w+)\s*\(/g)) {
        if (c[1] === 'this') m.bare.add(c[2])
        else if (info.fields[c[1]]) m.calls.push({ type: info.fields[c[1]], method: c[2], n })
      }
      if (n !== i + 1 || oneLine) for (const c of s.matchAll(/(?<![\w.])(\w+)\s*\(/g)) if (!KEYWORDS.has(c[1])) m.bare.add(c[1])
    }
    if (!info.methods.has(name)) info.methods.set(name, m)
    else if (info.controller && m.mapping && info.methods.get(name).mapping) info.methods.set(`${name}#${m.line}`, m) // 이름이 같아도 주소가 따로 있으면 다른 API 다
    else { const o = info.methods.get(name), ks = (x) => new Set(x.calls.map((c) => `${c.type}.${c.method}`)), a = ks(o), b = ks(m); o.over = (o.over ?? 1) + 1
      // 이름이 같은 메서드: 어느 것이 불리는지 가리지 못한다. 모두에 들어 있는 호출은 어느 쪽이 불려도 일어나므로 확실하고, 일부에만 있는 호출은 추정이다.
      // 같은 이름의 다른 메서드를 부르기만 하는 것(인자를 채워 넘기는 것)은 하는 일이 같으므로 비교에서 뺀다
      const pass = (x) => x.bare.has(name) && !x.calls.length
      if (!pass(m)) { const first = o.common === undefined && pass(o); o.common = first ? b : new Set([...(o.common ?? a)].filter((k) => b.has(k))); o.bareCommon = first ? new Set(m.bare) : new Set([...(o.bareCommon ?? o.bare)].filter((k) => m.bare.has(k))) }
      o.calls.push(...m.calls); m.bare.forEach((b) => o.bare.add(b)); o.mapping ??= m.mapping } // 같은 이름의 메서드는 합친다
    i += Math.max(body.length - 1, 0)
  }
  // 어노테이션 방식 SQL
  if (info.mapper) for (const a of text.matchAll(/@(Select|Insert|Update|Delete)\s*\(([\s\S]*?)\)\s*(?:@\w+(?:\([^)]*\))?\s*)*[\w<>\[\],.?\s]+?\s+(\w+)\s*\(/g)) {
    const sql = [...a[2].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]).join(' ')
    if (sql) addSql(cls, a[3], sql, f, lineAt(text, a.index), 0, null)
  }
  if (info.jpa) notes.unsupported.push({ file: f, text: `${cls} (${src(f, classLine + 1)}) — JPA. 이 도구는 테이블을 뽑지 못한다` })
  if (!classes.has(cls) || inScope(f)) classes.set(cls, info)
}
const resolveClass = (type) => { const c = classes.get(type); return c && c.isInterface && implOf[type] && classes.get(implOf[type]) ? classes.get(implOf[type]) : c }
function effective(info, name, seen = new Set()) { // 같은 클래스의 다른 메서드를 거친 호출까지 편다
  const m = info.methods.get(name)
  if (!m || seen.has(name)) return []
  seen.add(name)
  const out = [...m.calls]
  for (const b of m.bare) if (b !== name && info.methods.has(b)) out.push(...effective(info, b, seen).map((c) => (seen.size && name === seen.values().next().value ? { ...c, viaBare: b } : c)))
  return out
}
const svcName = (cls) => cls.replace(/Impl$/, '')
const visited = new Set()
function follow(fromId, info, name, depth = 0, baseWhy = '') { // baseWhy: 이 항목에서 나가는 연결 모두에 붙는 추정 이유 (구현 클래스가 여럿일 때)
  if (depth > 12) return
  for (const c of effective(info, name)) {
    const target = resolveClass(c.type)
    const key = `${c.type}.${c.method}`
    const m0 = info.methods.get(name)
    const why = [m0?.common && !(c.viaBare ? m0.bareCommon.has(c.viaBare) : m0.common.has(key)) ? `${info.cls}.${name} 이 ${m0.over}개(이름이 같고 하는 일이 다름)인데 그중 일부에만 있는 호출이다` : '',
      (clsCount.get(c.type) ?? 0) > 1 ? `이름이 ${c.type} 인 클래스가 ${clsCount.get(c.type)}개라 하나를 골랐다` : '',
      target && target.cls !== c.type && (implAll[c.type]?.size ?? 0) > 1 ? `${c.type} 의 구현 클래스가 ${implAll[c.type].size}개(${[...implAll[c.type]].slice(0, 4).join(', ')})라 어느 것이 불리는지 가리지 못해 모두 이었다` : '',
      target && target.cls !== c.type && (clsCount.get(target.cls) ?? 0) > 1 ? `이름이 ${target.cls} 인 클래스가 ${clsCount.get(target.cls)}개라 하나를 골랐다` : ''].filter(Boolean).join('; ')
    const ex = why || baseWhy ? { why: [baseWhy, why].filter(Boolean).join('; ') } : {}
    if (sqlIds.has(key)) { addEdge(fromId, sqlIds.get(key), 'calls', src(info.f, c.n), ex); continue }
    if (!target) continue // JDK·라이브러리 타입
    if (target.mapper) { if (inScope(info.f)) notes.unresolvedJava.push({ file: info.f, text: `${fromId} → ${key} (${src(info.f, c.n)}) — 매퍼 메서드에 맞는 SQL을 찾지 못했다` }); continue }
    if (target.controller || !target.methods.has(c.method)) continue
    if (!(target.component || /(Service|ServiceImpl|Manager|Facade|Biz|Logic|Handler|Helper|Component|Support|Provider)$/.test(target.cls))) continue
    const sn = svcName(c.type === target.cls ? target.cls : c.type)
    const multi = target.cls !== c.type && (implAll[c.type]?.size ?? 0) > 1 && classes.get(c.type)
    let at = src(target.f, target.methods.get(c.method).line)
    if (multi) { const t = read(multi.f), k = t.search(new RegExp(`\\b${c.method}\\s*\\(`)); at = src(multi.f, k >= 0 ? lineAt(t, k) : 1) } // 구현이 여럿이면 출처는 인터페이스
    const to = addNode(`service:${sn}.${c.method}`, 'service', `${sn}.${c.method}`, at, (multi || target).f)
    addEdge(fromId, to, 'calls', src(info.f, c.n), ex)
    const impls = target.cls !== c.type && (implAll[c.type]?.size ?? 0) > 1 ? [...implAll[c.type]].slice(0, 8).map((x) => classes.get(x)).filter((x) => x?.methods.has(c.method)) : [target]
    for (const t of impls) { const vk = impls.length > 1 ? `${to}@${t.cls}` : to; if (!visited.has(vk)) { visited.add(vk); follow(to, t, c.method, depth + 1, impls.length > 1 ? `${c.type} 의 구현 클래스가 ${impls.length}개(${impls.map((x) => x.cls).join(', ')})라 모두 이었다` : '') } }
  }
}
const apiByKey = new Map(), apiDup = new Map() // apiDup: 방식과 주소가 같은 API가 여럿인 것
for (const info of classes.values()) {
  if (!info.controller) continue
  for (const [name, m] of info.methods) {
    if (!m.mapping) continue
    const url = joinPath(info.base, m.mapping.sub)
    const id = addNode(`api:${m.mapping.verb} ${url}`, 'api', `${info.cls}.${name.split('#')[0]}`, src(info.f, m.mapping.line), info.f)
    { const k0 = `${m.mapping.verb} ${normUrl(url)}`; if (apiByKey.has(k0) && apiByKey.get(k0) !== id) apiDup.set(k0, (apiDup.get(k0) ?? 1) + 1); apiByKey.set(k0, id) }
    for (const v of [m.mapping.verb, ...(m.mapping.verbs ?? [])]) for (const sub of [m.mapping.sub, ...(m.mapping.alts ?? [])]) { const k = `${v} ${normUrl(joinPath(info.base, sub))}`; if (!apiByKey.has(k)) apiByKey.set(k, id) }
    follow(id, info, name)
  }
}

// ================= 프론트 =================
const feFiles = allFiles.filter((x) => /\.(vue|js|ts)$/.test(x) && !x.endsWith('.d.ts'))
// ---------- 경로 별칭 (@/ 등) ----------
const feRoots = Object.values(aliases).filter((d) => fs.existsSync(path.join(d, 'package.json')) || fs.existsSync(path.join(d, 'src')))
const pathAlias = new Map() // 루트 -> [[접두어, 폴더]]
for (const d of feRoots) {
  const list = [['@/', 'src/'], ['~/', 'src/']]
  for (const cfg of ['tsconfig.json', 'jsconfig.json', 'tsconfig.app.json']) {
    const p = path.join(d, cfg); if (!fs.existsSync(p)) continue
    for (const m of read(p).matchAll(/"([^"*]+)\*"\s*:\s*\[\s*"([^"*]*)\*"/g)) list.unshift([m[1], m[2].replace(/^\.\//, '')])
  }
  for (const cfg of ['vite.config.ts', 'vite.config.js', 'vue.config.js', 'webpack.config.js']) {
    const p = path.join(d, cfg); if (!fs.existsSync(p)) continue
    for (const m of read(p).matchAll(/['"]?(@[\w-]*|~)['"]?\s*:\s*[^,\n]*?['"]\.?\/?([\w/-]+)['"]/g)) list.unshift([m[1] + '/', m[2].replace(/\/?$/, '/')])
  }
  pathAlias.set(d, list)
}
const feRootOf = (file) => feRoots.filter((d) => (file + path.sep).startsWith(d + path.sep)).sort((a, b) => b.length - a.length)[0]
function resolveImport(fromFile, spec) {
  let base = null
  if (spec.startsWith('.')) base = path.resolve(path.dirname(fromFile), spec)
  else { const r = feRootOf(fromFile); for (const [pre, dir] of pathAlias.get(r) ?? []) if (spec.startsWith(pre)) { base = path.join(r, dir, spec.slice(pre.length)); break } }
  if (!base) return null
  for (const c of [base, base + '.ts', base + '.js', base + '.vue', path.join(base, 'index.ts'), path.join(base, 'index.js')]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
  }
  return null
}

// ---------- API 호출 찾기 ----------
const HTTPISH = /(http|axios|request|api|client|ajax|fetch|instance|service)/i
function evalUrl(expr, consts) { // 주소 식을 문자열로. 못 풀면 null
  expr = expr.trim()
  const parts = []; let cur = '', q = null, depth = 0
  for (const ch of expr) { // 따옴표 밖의 + 로 나눈다
    if (q) { cur += ch; if (ch === q) q = null; continue }
    if (ch === '"' || ch === "'" || ch === '`') { q = ch; cur += ch; continue }
    if (ch === '(') depth++; if (ch === ')') depth--
    if (ch === '+' && depth === 0) { parts.push(cur.trim()); cur = '' } else cur += ch
  }
  parts.push(cur.trim())
  let out = '', known = false
  for (const p of parts) {
    const lit = p.match(/^(['"`])([\s\S]*)\1$/)
    if (lit) { const fill = (t) => t.replace(/\$\{\s*([\w$.]+)\s*\}/g, (s, v) => consts.get(v) ?? s); out += fill(fill(lit[2])); known = true }
    else if (consts.has(p.replace(/\s+/g, ''))) { out += consts.get(p.replace(/\s+/g, '')); known = true }
    else out += '{}'
  }
  for (let i = 0; i < 4 && /\$\{\s*[\w$.]+\s*\}/.test(out); i++) { const next = out.replace(/\$\{\s*([\w$.]+)\s*\}/g, (s, v) => consts.get(v) ?? s); if (next === out) break; out = next } // 상수가 다른 상수를 품은 경우
  if (!known || !/^(\/|https?:|\{\}\/|\$\{)/.test(out)) return null
  return /\/[\w-]/.test(normUrl(out)) ? out : null // 글자로 된 경로가 하나도 없으면 주소를 푼 것이 아니다
}
// 여는 중괄호 자리에서 객체의 끝을 중괄호 짝으로 찾아, 맨 바깥 단계의 글자만 돌려준다 (안쪽 객체 headers: { ... } 는 비운다)
function topLevelOf(part, open) {
  let d = 0, tpl = 0, flat = ''
  for (let i = open; i < part.length && i < open + 4000; i++) {
    const ch = part[i]
    if (ch === '{' && part[i - 1] === '$') tpl++ // 템플릿 문자열의 ${ } 는 객체가 아니다
    else if (ch === '}' && tpl > 0) tpl--
    else if (ch === '{') { d++; if (d > 1) continue }
    else if (ch === '}') { d--; if (d === 0) return flat.slice(1); if (d >= 1) continue }
    if (d === 1) flat += ch
  }
  return null
}
const PRECISE = process.env.WIKI_PRECISE !== 'off' // off: 호출 형태 읽기를 끈다 (안전망만으로 얼마나 이어지는지 재는 시험용)
function findCalls(text, from, to, baseConsts, file) {
  if (!PRECISE) return []
  const part = text.slice(from, to), out = []
  const locals = (modules.get(file)?.locals ?? []).filter((l) => l.pos >= from && l.pos < to)
  const constsAt = (pos) => { if (!locals.length) return baseConsts; const v = new Map(baseConsts); for (const l of locals) if (l.pos <= pos) for (const [k, x] of l.map) v.set(k, x); return v }
  let consts = baseConsts
  // 주소 식 -> 주소 목록. 바로 못 풀면: 둘 중 하나를 고르는 식(조건 ? A : B)은 둘 다, 지역 변수면 그 변수에 넣은 식을 찾아 푼다
  const urlsOf = (expr, pos, depth = 0) => {
    expr = expr.trim()
    if (depth < 2 && /^[A-Za-z_$][\w$]*$/.test(expr)) { // 변수 이름: 이 호출 앞에서 가장 가까운 선언을 먼저 본다 (같은 이름의 변수가 함수마다 있다)
      const decl = [...part.slice(0, pos).matchAll(new RegExp('\\b(?:const|let|var)\\s+' + expr.replace(/\$/g, '\\$') + '\\s*(?::[^=\\n]+)?=\\s*([^;\\n]+)', 'g'))].pop()
      if (decl) { const r = urlsOf(decl[1], pos, depth + 1); if (r.length) return r }
    }
    const direct = evalUrl(expr, consts); if (direct) return [direct]
    const tern = expr.match(/^[^?`'"]+\?\s*([^:]+?)\s*:\s*([^:]+)$/)
    if (tern) return [tern[1], tern[2]].flatMap((x) => urlsOf(x, pos, depth + 1))
    return []
  }
  const urlExprIn = (flat) => flat.match(/\burl\s*:\s*([^,\n]+)/)?.[1] ?? (/(?:^|[,\s])url\s*(?:,|$)/.test(flat) ? 'url' : null) // { url: 식 } 또는 줄여 쓴 { url }
  // const { post, get } = useRequest() 처럼 꺼낸 메서드를 직접 부르는 경우
  const bare = new Map()
  for (const m of text.matchAll(/\{([^{}]*)\}\s*=\s*(?:await\s+)?[\w$.]*(?:http|axios|request|api|client|ajax|fetch)[\w$]*\s*(?:\([^)]*\))?/gi)) for (const p of m[1].split(',')) { const [o, a] = p.trim().split(/\s*:\s*/); if (/^(get|post|put|delete|patch)$/i.test(o)) bare.set((a ?? o).trim(), o.toUpperCase()) }
  for (const [local, verb] of bare) for (const m of part.matchAll(new RegExp('(?<![\\w$.])' + local + '\\s*(?:<(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>)?\\(\\s*((?:`[^`]*`|\'[^\'\\n]*\'|"[^"\\n]*"|[^,)\\n\'"`])+)', 'g'))) {
    consts = constsAt(from + m.index)
    const urls = urlsOf(m[1], m.index), line = lineAt(text, from + m.index)
    for (const url of urls) out.push({ verb, url, file, line, pos: from + m.index, via: [file] })
    if (!urls.length) notes.unresolvedUrl.push({ file, text: `${verb} ${m[1].trim().slice(0, 50)} (${src(file, line)}) — 주소가 상수·변수다` })
  }
  for (const m of part.matchAll(/([\w$.]*)\s*\.\s*(get|post|put|delete|patch|download|upload)\s*(?:<(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>)?\(\s*((?:`[^`]*`|'[^'\n]*'|"[^"\n]*"|[^,)\n'"`])+)/gi)) {
    let arg = m[3].trim()
    if (arg.startsWith('{')) { // http.get({ url: ..., params }) 처럼 객체를 넘기는 형태
      if (!HTTPISH.test(m[1])) continue
      const flat = topLevelOf(part, m.index + m[0].indexOf('{', m[0].indexOf('('))), u = flat == null ? null : urlExprIn(flat)
      if (!u) continue
      arg = u.trim()
    }
    const isLit = /^['"`]/.test(arg)
    if (!HTTPISH.test(m[1]) && !(isLit && /^['"`](\/|https?:|\$\{)/.test(arg))) continue
    consts = constsAt(from + m.index)
    const verb = /^(download|upload)$/i.test(m[2]) ? 'ANY' : m[2].toUpperCase() // 내려받기·올리기 메서드는 방식을 알 수 없다
    if (verb === 'ANY' && !HTTPISH.test(m[1])) continue
    const urls = urlsOf(arg, m.index), line = lineAt(text, from + m.index)
    for (const url of urls) out.push({ verb, url, file, line, pos: from + m.index, via: [file] })
    if (!urls.length && HTTPISH.test(m[1])) notes.unresolvedUrl.push({ file, text: `${m[2].toUpperCase()} ${arg.slice(0, 50)} (${src(file, line)}) — 주소가 상수·변수다` })
  }
  for (const m0 of part.matchAll(/\b(\w*(?:request|http|axios|fetch|ajax)\w*)\s*(?:<(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>)?\(\s*\{/gi)) { // request({ url, method })
    // 객체의 끝을 중괄호 짝으로 찾고, 안쪽 객체(headers: { ... })는 비워서 맨 바깥의 url, method 만 본다
    const flat = topLevelOf(part, m0.index + m0[0].length - 1)
    if (flat == null || !urlExprIn(flat)) continue
    const m = { index: m0.index, 1: m0[1], 2: flat }
    const u = urlExprIn(m[2]), verb = (m[2].match(/\bmethod\s*:\s*['"`](\w+)['"`]/)?.[1] ?? 'GET').toUpperCase()
    consts = constsAt(from + m.index)
    const urls = u ? urlsOf(u, m.index) : [], line = lineAt(text, from + m.index)
    for (const url of urls) out.push({ verb, url, file, line, pos: from + m.index, via: [file] })
    if (!urls.length) notes.unresolvedUrl.push({ file, text: `${verb} ${(u ?? '').trim().slice(0, 50)} (${src(file, line)}) — 주소가 상수·변수다` })
  }
  return out
}

// 객체 리터럴의 문자열 값을 "이름.키.키" 로 편다
function flatten(text, start, name, out) {
  const stack = [name]; let key = null, i = start, guard = 0
  while (i < text.length && stack.length && guard++ < 20000) {
    const rest = text.slice(i)
    let m
    if ((m = rest.match(/^\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/)/))) { i += m[0].length; continue }
    if ((m = rest.match(/^\s*['"]?([\w$]+)['"]?\s*:\s*/))) { key = m[1]; i += m[0].length; continue }
    if ((m = rest.match(/^\s*(['"])([^'"\n]*)\1\s*,?/) ?? rest.match(/^\s*(`)([^`\n]*)`\s*,?/))) { if (key) out.set([...stack, key].join('.'), m[2]); key = null; i += m[0].length; continue } // `${접두어}/경로` 도 그대로 둔다
    if ((m = rest.match(/^\s*\{/))) { stack.push(key ?? '_'); key = null; i += m[0].length; continue }
    if ((m = rest.match(/^\s*\}\s*,?/))) { stack.pop(); i += m[0].length; continue }
    if ((m = rest.match(/^\s*((?:`[^`\n]*`|'[^'\n]*'|"[^"\n]*"|[\w$.]+)(?:\s*\+\s*(?:`[^`\n]*`|'[^'\n]*'|"[^"\n]*"|[\w$.]+))+)\s*,?/))) { // 접두어 + "/경로" 처럼 이어 붙인 값
      if (key) out.set([...stack, key].join('.'), m[1].split('+').map((p) => p.trim()).map((p) => (/^[`'"]/.test(p) ? p.slice(1, -1) : '${' + p + '}')).join(''))
      key = null; i += m[0].length; continue
    }
    if ((m = rest.match(/^\s*[^,{}\n]*,?\n?/)) && m[0].length) { key = null; i += m[0].length; continue }
    break
  }
}

// ---------- 모듈 분석 (JS/TS) ----------
const modules = new Map()
function analyze(f) {
  if (modules.has(f)) return modules.get(f)
  const text = read(f)
  const mod = { f, text, consts: new Map(), imports: [], exports: new Map(), reNamed: new Map(), reStar: [] }
  modules.set(f, mod)
  for (const m of text.matchAll(/\b(?:const|let|var)\s+(\w+)\s*(?::\s*string)?\s*=\s*(['"`])([^'"`$\n]*)\2/g)) mod.consts.set(m[1], m[3])
  for (const m of text.matchAll(/\b(?:const|let|var)\s+(\w+)\s*(?::\s*string)?\s*=\s*`([^`\n]*\$\{[^`\n]*)`/g)) mod.consts.set(m[1], m[2])
  mod.locals = [] // 객체 상수의 위치. 같은 이름의 객체가 함수마다 있으면 호출 자리에서 가장 가까운 앞의 것을 쓴다
  for (const m of text.matchAll(/\b(?:const|let|var)\s+(\w+)\s*(?::[^=\n]+)?=\s*(?:Object\.freeze\(\s*|reactive\(\s*|readonly\(\s*)?\{/g)) { const one = new Map(); flatten(text, m.index + m[0].length, m[1], one); if (one.size) { mod.locals.push({ pos: m.index, map: one }); for (const [k, v] of one) mod.consts.set(k, v) } } // 객체 상수
  // TypeScript enum 에 모아 둔 주소: enum Api { list = '/x/list' }
  for (const m of text.matchAll(/\benum\s+(\w+)\s*\{([^{}]*)\}/g)) for (const k of m[2].matchAll(/(\w+)\s*=\s*(['"`])([^'"`\n]*)\2/g)) mod.consts.set(`${m[1]}.${k[1]}`, k[3])
  mod.own = new Map(mod.consts)
  for (const m of text.matchAll(/import\s+(?:type\s+)?(?:(\w+)\s*,?\s*)?(?:\*\s+as\s+(\w+)\s*)?(?:\{([^}]*)\}\s*)?from\s*['"]([^'"]+)['"]/g)) {
    const target = resolveImport(f, m[4]); if (!target) continue
    const named = (m[3] ?? '').split(',').map((s) => s.trim().replace(/^type\s+/, '')).filter(Boolean).map((s) => { const [o, l] = s.split(/\s+as\s+/); return { orig: o.trim(), local: (l ?? o).trim() } })
    mod.imports.push({ def: m[1], ns: m[2], named, target, line: lineAt(text, m.index) })
  }
  for (const m of text.matchAll(/export\s+\*\s+from\s*['"]([^'"]+)['"]/g)) { const t = resolveImport(f, m[1]); if (t) mod.reStar.push(t) }
  for (const m of text.matchAll(/export\s+\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    const t = resolveImport(f, m[2]); if (!t) continue
    for (const s of m[1].split(',')) { const [o, l] = s.trim().split(/\s+as\s+/); if (o) mod.reNamed.set((l ?? o).trim(), { target: t, orig: o.trim() }) }
  }
  for (const im of mod.imports) { // 다른 모듈에서 가져온 상수 (한 단계)
    if (im.target.endsWith('.vue')) continue
    const t = analyze(im.target); if (!t.own) continue
    for (const n of im.named) for (const [k, v] of t.own) if (k === n.orig || k.startsWith(n.orig + '.')) mod.consts.set(n.local + k.slice(n.orig.length), v)
  }
  const starts = [...text.matchAll(/^export\s+(?:(default)\b|(?:declare\s+)?(?:const|let|var|async\s+function|function|class)\s+(\w+))/gm)]
  starts.forEach((s, k) => {
    const name = s[1] ? 'default' : s[2], from = s.index, to = k + 1 < starts.length ? starts[k + 1].index : text.length
    const seg = text.slice(from, to)
    const e = { from, to, line: lineAt(text, from), indirect: /^use[A-Z]/.test(name) || /defineStore\s*\(|createStore\s*\(/.test(seg), members: new Map() }
    if (!e.indirect && /^export\s+(?:default\s+(?:new\s+)?(?:class\b|\{)|(?:const|let|var)\s+\w+[^=\n]*=\s*(?:\{|new\s+class\b)|class\s)/.test(seg)) {
      const ms = [...seg.matchAll(/^[ \t]+(?:public\s+|private\s+|static\s+|readonly\s+)*(?:async\s+)?(\w+)\s*(?:\([^)]*\)\s*(?::\s*[^={\n]+)?\{|[:=]\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*(?::\s*[^=\n]+?)?=>|:\s*(?:async\s+)?function\b)/gm)]
      ms.forEach((mm, j) => { if (mm[1] !== 'constructor') e.members.set(mm[1], { from: from + mm.index, to: from + (j + 1 < ms.length ? ms[j + 1].index : seg.length) }) })
      if (!ms.length) { // 한 줄에 쓴 객체: export default { list: (g) => http.get(...), get: (id) => ... }
        const one = [...seg.matchAll(/[{,]\s*(?:async\s+)?(\w+)\s*(?::\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>|:\s*(?:async\s+)?function\b|\([^)]*\)\s*\{)/g)]
        one.forEach((mm, j) => e.members.set(mm[1], { from: from + mm.index, to: from + (j + 1 < one.length ? one[j + 1].index : seg.length) }))
      }
    }
    mod.exports.set(name, e)
  })
  return mod
}
// ================= 안전망: 주소 문자열로 잇기 =================
// 호출 형태(get/post/request, 객체·인자 모양)를 읽지 못해도, 화면이 쓰는 함수 안에 백엔드의 API 주소와 같은 문자열이 있으면 잇는다.
// 근거가 약하므로 loose 로 표시한다. 정밀하게 읽은 연결이 있으면 그것이 우선이다.
const STR = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g
const urlLike = (v) => /\//.test(v) && !/^(?:\.{1,2}\/|@|~|https?:|[a-z]+:\/\/|#)/i.test(v) && !/\s/.test(v) && !/\.(?:vue|ts|js|mjs|json|css|scss|less|png|jpe?g|gif|svg|html?)$/i.test(v) && v.split('/').filter((x) => x && !/^[{$]/.test(x)).length >= 2
// 화면 이동 주소가 오는 자리: to= / redirect: / href= / router.push( … . path: 는 이동 함수나 라우터 근처에 있을 때만 (요청 도구가 path 라는 이름을 쓰기도 한다)
const routeish = (before, vue) => (vue && /\bpath\s*:\s*$/.test(before)) || /(?:\b(?:to|redirect|href|fullPath)\s*[:=]\s*|\.(?:push|replace|resolve|go|open\w*|close\w*|navigate\w*)\s*\(\s*)$/.test(before) || (/\b(?:path|name)\s*:\s*$/.test(before) && /router|route\b|\.push\b|\.replace\b|redirect|\$tab|menu/i.test(before))
function looseUrlsIn(mod, from, to, file) { // -> [{ url, more, verbs, file, line }]   more: 주소 뒤에 값을 더 붙인다 (+ id)
  const seg = mod.text.slice(from, to), out = [], spans = []
  const verbs = new Set([...seg.matchAll(/\b(get|post|put|delete|patch)\b/gi)].map((m) => m[1].toUpperCase()))
  const fill = (v) => v.replace(/\$\{\s*([\w$.]+)\s*\}/g, (all, k) => (mod.consts.has(k) && urlLike(mod.consts.get(k)) ? mod.consts.get(k) : all))
  // 뒤에 이어 붙이는 것: + '글자' 는 주소의 일부로 합치고, + 값 은 "값을 더 붙인다"로 본다
  const tail = (end) => { let add = '', more = false, p = end; for (;;) { const m = seg.slice(p, p + 200).match(/^\s*\+\s*(?:(['"`])((?:\\.|(?!\1)[^\\\n])*)\1|([\w$.]+(?:\([^()]*\))?))/); if (!m) break; if (m[1]) { if (more) break; add += m[2] } else more = true; p += m[0].length } return { add, more } }
  for (const m of seg.matchAll(STR)) {
    spans.push([m.index, m.index + m[0].length])
    const before = seg.slice(Math.max(0, m.index - 80), m.index)
    if (/\b(?:import|from)\s*\(?\s*$/.test(before) || routeish(before, file.endsWith('.vue'))) continue // import 경로, 화면 이동 주소
    const t = tail(m.index + m[0].length), v = fill(m[2] + t.add); if (!urlLike(v)) continue
    out.push({ url: v, more: t.more && !v.includes('?'), verbs, file, line: lineAt(mod.text, from + m.index) }) // ? 뒤에 붙이는 값은 주소의 일부가 아니다
  }
  mod.urlConsts ??= [...mod.consts].filter(([k, v]) => typeof v === 'string' && urlLike(v)).map(([k, v]) => ({ k, v, re: new RegExp(`(?<![\\w$.])${k.replace(/[.$]/g, '\\$&')}(?![\\w$])`, 'g') }))
  for (const c of mod.urlConsts) for (const m of seg.matchAll(c.re)) { // 이름 붙여 모아 둔 주소(상수, 객체, enum)를 이 함수가 쓰는 경우
    if (spans.some(([a, b]) => m.index >= a && m.index < b)) continue // 문자열 안에서 쓴 것은 위에서 문자열째로 봤다
    const after = seg.slice(m.index + m[0].length, m.index + m[0].length + 4), before = seg.slice(Math.max(0, m.index - 80), m.index)
    if ((/^\s*[:=](?!=)/.test(after) && !/[?:]\s*$/.test(before)) || routeish(before, file.endsWith('.vue'))) continue // 선언하는 자리, 화면 이동 주소
    const t = tail(m.index + m[0].length)
    out.push({ url: c.v + t.add, more: t.more && !(c.v + t.add).includes('?'), verbs, file, line: lineAt(mod.text, from + m.index) })
  }
  return out
}
let apiPaths = null // 주소 -> [{ verb, id }]
function apisForLoose(u) { // 주소 문자열 하나에 맞는 API 들. 방식을 짐작할 수 있으면 그 방식만
  if (!apiPaths) { apiPaths = new Map(); for (const [k, id] of apiByKey) { const i = k.indexOf(' '), p = k.slice(i + 1); (apiPaths.get(p) ?? apiPaths.set(p, []).get(p)).push({ verb: k.slice(0, i), id }) } }
  const nu = normUrl(u.url), real = (p) => p.split('/').filter((x) => x && x !== '{}').length
  if (real(nu) < 2) return []
  const base = nu.startsWith('/') ? nu : '/' + nu
  const cands = u.more ? [base + '/{}', base + '/{}/{}'].map((p) => p.replace(/\/+/g, '/')) : [base] // 값을 더 붙이는 주소는 그 자리에 값이 있는 주소로만 맞춘다
  let hit = cands.filter((p) => apiPaths.has(p)), exact = hit.length > 0 && !u.more
  if (!hit.length) { // 접두어가 다른 경우 (프론트의 기본 주소, 게이트웨이 접두어): 남는 앞부분이 접두어로 보이고, 뒤쪽이 같은 주소가 하나뿐일 때만
    const prefixish = (x) => { const segs = x.split('/').filter(Boolean); return segs.length === 1 || (segs.length <= 3 && segs.every((g) => /api|^v\d+$|gateway|service|rest|prod|dev|stage/i.test(g))) }
    const tails = [...apiPaths.keys()].filter((p) => p.startsWith('/') && cands.some((c) => (p.length > c.length && p.endsWith(c) && prefixish(p.slice(0, p.length - c.length))) || (c.length > p.length && c.endsWith(p) && prefixish(c.slice(0, c.length - p.length)))))
    if (tails.length === 1 && real(tails[0]) >= 2) hit = tails
  }
  const all = hit.flatMap((p) => apiPaths.get(p)), same = all.filter((a) => u.verbs.has(a.verb) || a.verb === 'ANY')
  const ids = [...new Set((u.verbs.size && same.length ? same : all).map((a) => a.id))]
  looseSure = exact && ids.length === 1 // 주소가 그대로 같고 그 주소의 API가 하나뿐이면 다른 답이 없다
  return ids
}
let looseSure = false
// 컴포저블(useX)에서 무엇을 꺼내 쓰는지 모은다.  const { a, b: c } = useX()  또는  const h = useX(); h.a()
// spans 가 있으면 그 구간들에서 실제로 쓴 것만 모은다 (컴포저블 안에서 다른 컴포저블을 쓰는 경우).
// -> { names: 꺼내 쓴 안쪽 이름들, handles: 통째로 받은 변수 이름들, passed: 통째로 받은 것을 다른 함수에 넘겼다 }
function pickedFrom(text, local, spans = null) {
  const names = new Set(), handles = [], G = '(?:<(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>)?'
  const segs = spans ? spans.map((r) => text.slice(r.pos, r.end)) : [text], inSeg = (re) => segs.some((s) => re.test(s))
  for (const m of text.matchAll(new RegExp(`\\{([^{}]*)\\}\\s*=\\s*(?:await\\s+)?${local}\\s*${G}\\(`, 'g'))) for (const p of m[1].split(',')) {
    const k = p.trim().split(/[:=\s]/)[0]; if (!k || k.startsWith('...')) continue
    const as = p.includes(':') ? p.split(':')[1].trim().split(/[=\s]/)[0] : k
    if (!spans || inSeg(new RegExp(`(?<![\\w$.])${as.replace(/\$/g, '\\$')}(?![\\w$])`))) names.add(k)
  }
  let passed = false
  for (const m of text.matchAll(new RegExp(`\\b(?:const|let|var)\\s+(\\w+)\\s*=\\s*(?:await\\s+)?${local}\\s*${G}\\(`, 'g'))) {
    handles.push(m[1])
    for (const s of segs) { for (const k of s.matchAll(new RegExp(`(?<![\\w$.])${m[1]}\\s*\\.\\s*(\\w+)`, 'g'))) names.add(k[1]); if (spans && new RegExp(`[(,]\\s*${m[1]}\\s*[,)]`).test(s)) passed = true }
  }
  return { names, handles, passed }
}
function resolveExport(f, name, depth = 0, seen = new Set(), only = null) { // -> { calls, indirect, loose }. only: 꺼내 쓰는 안쪽 함수 이름들. 호출의 wide: 꺼낸 것으로 좁히지 못해 모두 이은 것
  const key = `${f}#${name}#${only?.size ? [...only].sort().join(',') : ''}` // 같은 컴포저블도 꺼낸 것이 다르면 따로 푼다
  if (depth > 5 || seen.has(key)) return { calls: [], indirect: false, loose: [] }
  seen.add(key)
  const mod = analyze(f)
  const [head, member] = name.split('.')
  const e = mod.exports.get(head)
  if (!e) {
    if (mod.reNamed.has(head)) { const r = mod.reNamed.get(head); return resolveExport(r.target, member ? `${r.orig}.${member}` : r.orig, depth + 1, seen) }
    for (const t of mod.reStar) { const r = resolveExport(t, name, depth + 1, seen); if (r.calls.length || r.loose.length) return r }
    return { calls: [], indirect: false, loose: [] }
  }
  let from = e.from, to = e.to
  if (member) { const mm = e.members.get(member); if (!mm) return { calls: [], indirect: false, loose: [] }; from = mm.from; to = mm.to }
  let calls = findCalls(mod.text, from, to, mod.consts, f)
  let loose = only?.size ? [] : looseUrlsIn(mod, from, to, f) // 컴포저블에서 일부만 꺼내 쓰는 경우는 어느 주소인지 가릴 수 없어 뺀다
  let indirect = e.indirect, precise = false, spans = [], forward = { names: [], spread: [] }
  { // 호출이 들어 있는 안쪽 함수의 이름을 붙여 둔다 (화면의 어느 함수 호출이 어느 API인지 알 수 있게)
    const decls = [...mod.text.slice(from, to).matchAll(/\b(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*(?::[^=\n]+?)?=>|\b(?:async\s+)?function\s+(\w+)\s*\(|^[ \t]+(?:async\s+)?(\w+)\s*\([^)]*\)\s*(?::[^{\n]+)?\{/gm)].filter((m) => !['if', 'for', 'while', 'switch', 'catch', 'function'].includes(m[3])).map((m) => ({ name: m[1] ?? m[2] ?? m[3], pos: from + m.index })).filter((x) => x.pos > from)
    { // 객체의 메서드 선언 중 인자가 여러 줄이거나 타입에 괄호·중괄호가 든 것: 괄호의 짝을 세어 찾는다
      const seg = mod.text.slice(from, to)
      for (const m of seg.matchAll(/^[ \t]+(?:async\s+)?(\w+)\s*\(/gm)) {
        if (['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'await'].includes(m[1]) || decls.some((d) => d.pos === from + m.index)) continue
        let i = m.index + m[0].length, d = 1; while (i < seg.length && d) { const ch = seg[i++]; if (ch === '(') d++; else if (ch === ')') d-- }
        if (!d && /^\s*(?::[^;=\n]*?)?\{/.test(seg.slice(i, i + 200)) && from + m.index > from) decls.push({ name: m[1], pos: from + m.index })
      }
      decls.sort((a, b) => a.pos - b.pos)
    }
    const all = decls.map((x, i) => ({ ...x, end: i + 1 < decls.length ? decls[i + 1].pos : to }))
    calls = calls.map((c) => { const r = all.find((r) => c.pos >= r.pos && c.pos < r.end); return r ? { ...c, fn: r.name } : c })
    // 컴포저블이 돌려주는 것 중 화면이 꺼내 쓰는 함수의 호출만 남긴다
    if (only?.size) {
      const seg = mod.text.slice(from, to), ret = seg.lastIndexOf('return'), obj = ret >= 0 ? seg.slice(ret).match(/^return\s*\{([^{}]*)\}/)?.[1] ?? '' : ''
      const alias = new Map(), spread = [] // return { remove: del, ...api } — 다른 이름으로 돌려주는 것과 펼쳐서 돌려주는 것
      for (const p of obj.split(',')) { const m = p.trim().match(/^(\w+)\s*:\s*(\w+)$/); if (m) alias.set(m[1], m[2]); const sp = p.trim().match(/^\.\.\.(\w+)$/); if (sp) spread.push(sp[1]) }
      const picked = new Set(all.filter((x) => only.has(x.name) || [...only].some((k) => alias.get(k) === x.name)))
      const lost = [...only].filter((k) => !all.some((x) => x.name === k || x.name === alias.get(k))) // 이 컴포저블 안에서 함수로 찾지 못한 이름
      for (const todo = [...picked]; todo.length;) { const r = todo.pop(), s = mod.text.slice(r.pos, r.end); for (const d of all) if (!picked.has(d) && new RegExp(`(?:(?<![\\w$.])|\\bthis\\s*\\.\\s*)${d.name.replace(/\$/g, '\\$')}\\s*\\(`).test(s)) { picked.add(d); todo.push(d) } } // 꺼낸 함수가 부르는 같은 컴포저블 안의 함수까지
      spans = [...picked]; forward = { names: lost, spread }
      if (spans.length) { calls = calls.filter((c) => spans.some((r) => c.pos >= r.pos && c.pos < r.end)); precise = true }
    }
  }
  // w: 이 단계에서 좁히지 못하고 따라간 것. 그렇게 얻은 호출에만 표시를 붙인다 (좁혀서 얻은 호출은 확실한 채로 둔다)
  const sub = (u, next, w = false) => { const r = resolveExport(u.target, u.name, depth + 1, seen, next); calls.push(...r.calls.map((c) => ({ ...c, via: [f, ...c.via], ...(w ? { wide: true } : {}) }))); loose.push(...r.loose); indirect ||= r.indirect; return r }
  if (!only?.size) for (const u of usesIn(mod, from, to)) sub(u, null)
  else {
    // 꺼낸 함수의 구간에서 쓰는 것만 다음 단계로 따라간다. 안쪽 컴포저블은 그 구간에서 실제로 부른 이름만 넘긴다
    let narrowed = spans.length > 0
    for (const u of usesIn(mod, from, to)) {
      if (!(u.local && /^use[A-Z]/.test(u.local))) continue
      const p = pickedFrom(mod.text.slice(from, to), u.local, spans.map((r) => ({ pos: r.pos - from, end: r.end - from })))
      const next = new Set(spans.length ? p.names : [])
      if (p.handles.some((h) => forward.spread.includes(h))) for (const k of forward.names) next.add(k) // 펼쳐서 돌려준 것은 꺼낸 이름 그대로 안쪽에서 찾는다
      if (p.passed) { sub(u, null, true); continue } // 통째로 받은 것을 다른 함수에 넘겼다: 무엇을 부르는지 알 수 없다
      if (!next.size) continue
      const r = sub(u, next); if (r.calls.some((c) => !c.wide)) narrowed = true
    }
    for (const r of spans) for (const u of usesIn(mod, r.pos, r.end)) if (!(u.local && /^use[A-Z]/.test(u.local))) sub(u, null)
    if (!narrowed) { // 꺼낸 것이 함수가 아니거나(상태만 꺼냄) 찾지 못했다: 끊지 않고 이 컴포저블이 부르는 것을 모두 잇되 추정으로 매긴다
      precise = false; calls = calls.map((c) => ({ ...c, wide: true }))
      for (const u of usesIn(mod, from, to)) sub(u, null, true)
    }
  }
  { // 같은 파일의 다른 내보낸 함수를 거쳐 부르는 경우
    const seg = mod.text.slice(from, to)
    for (const [n, ex] of mod.exports) {
      if (n === head || n === 'default' || !(ex.from >= to || ex.to <= from)) continue
      if (!new RegExp(`(?<![\\w$.])${n.replace(/\$/g, '\\$')}\\s*\\(`).test(seg)) continue
      const r = resolveExport(f, n, depth + 1, seen); calls.push(...r.calls); loose.push(...r.loose); indirect ||= r.indirect
    }
  }
  return { calls, indirect: indirect && !precise, loose }
}
function usesIn(mod, from, to) { // 이 구간에서 쓰는, 다른 모듈에서 가져온 이름
  const seg = mod.text.slice(from, to), out = []
  const used = (local) => new RegExp(`(?<![\\w$.])${local}\\s*(?:<(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>)?\\(`).test(seg)
  const membersUsed = (local) => [...new Set([...seg.matchAll(new RegExp(`(?<![\\w$.])${local}\\s*\\.\\s*(\\w+)\\s*(?:<(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>)?\\(`, 'g'))].map((m) => m[1]))]
  for (const im of mod.imports) {
    if (im.target.endsWith('.vue')) continue
    if (im.line >= lineAt(mod.text, from) && im.line <= lineAt(mod.text, to) && from !== 0) continue
    for (const n of im.named) { if (used(n.local)) out.push({ target: im.target, name: n.orig, local: n.local }); for (const m of membersUsed(n.local)) out.push({ target: im.target, name: `${n.orig}.${m}` }) }
    if (im.def) { if (used(im.def)) out.push({ target: im.target, name: 'default' }); for (const m of membersUsed(im.def)) out.push({ target: im.target, name: `default.${m}` }) }
    if (im.ns) for (const m of membersUsed(im.ns)) out.push({ target: im.target, name: m })
  }
  return out
}
// ================= 프론트의 기본 주소 (axios baseURL) =================
// axios.create({ baseURL }) 나 axios.defaults.baseURL 에 적힌 앞부분. 값이 환경 변수면 프론트 폴더의 .env 계열 파일에서 읽는다.
// 호출 주소에 이 앞부분이 빠져 있으면 붙여서 컨트롤러와 맞춘다 (예: http.get('/eco') + baseURL '/api' → GET /api/eco).
let baseUrls = null
function frontBaseUrls() {
  if (baseUrls) return baseUrls
  const found = new Map() // 앞부분 -> 출처
  const envVal = (name) => {
    for (const dir of Object.values(aliases)) for (const f of ['.env', '.env.development', '.env.local', '.env.production']) {
      const p = path.join(dir, f); if (!fs.existsSync(p)) continue
      const m = read(p).match(new RegExp(`^\\s*${name}\\s*=\\s*['"]?([^'"\\r\\n#]*)`, 'm')); if (m) return m[1].trim()
    }
    return null
  }
  const pathOf = (v) => { v = String(v ?? '').trim(); if (!v) return null; v = v.replace(/^https?:\/\/[^/]+/i, ''); v = ('/' + v).replace(/\/+/g, '/').replace(/\/$/, ''); return v && v !== '/' ? v : null }
  for (const f of feFiles) {
    if (!/\.(js|ts)$/.test(f)) continue
    const t = read(f); if (!/baseURL/.test(t)) continue
    for (const m of t.matchAll(/\bbaseURL\s*[:=]\s*(?:(['"`])([^'"`]*)\1|((?:import\.meta\.env|process\.env)\.(\w+)))/g)) {
      const v = m[2] ?? envVal(m[4]); const p = pathOf(v); if (p && !found.has(p)) found.set(p, src(f, lineAt(t, m.index)))
    }
  }
  baseUrls = found
  return found
}
let matchHow = null // 방금 맞춘 방법: null 이면 방식과 주소가 그대로 맞았다
function apiNodeFor(call, screenFile) {
  const key = `${call.verb} ${normUrl(call.url)}`
  matchHow = apiDup.has(key) ? { why: `방식과 주소가 같은 API가 ${apiDup.get(key)}개라 하나를 골랐다` } : null
  if (apiByKey.has(key)) return apiByKey.get(key)
  matchHow = null
  const nu = normUrl(call.url)
  if (call.verb === 'ANY') { // 방식을 모르는 호출: 주소가 같은 API가 하나뿐이면 그것이다
    const same = [...apiByKey.keys()].filter((k) => k.slice(k.indexOf(' ') + 1) === nu)
    if (same.length === 1) return apiByKey.get(same[0])
  }
  { // 프론트의 기본 주소를 붙이면 맞는 경우. 기본 주소가 하나뿐이면 확실, 여럿이면 어느 인스턴스로 부르는지 몰라 추정으로 둔다
    const bases = [...frontBaseUrls()].filter(([b]) => !nu.startsWith(b + '/') && nu !== b)
    const hits = bases.map(([b, at]) => ({ b, at, k: `${call.verb} ${(b + nu).replace(/\/+/g, '/')}` })).filter((h) => apiByKey.has(h.k))
    if (hits.length) { if (frontBaseUrls().size > 1) matchHow = { why: `프론트의 기본 주소가 ${frontBaseUrls().size}개라 그중 ${hits[0].b} 를 붙여 맞췄다 (${hits[0].at})` }; return apiByKey.get(hits[0].k) }
  }
  const tail = [...apiByKey.keys()].filter((k) => { const [v, u] = [k.slice(0, k.indexOf(' ')), k.slice(k.indexOf(' ') + 1)]; return (v === call.verb || v === 'ANY') && (u.endsWith(nu) || nu.endsWith(u)) && Math.min(u.length, nu.length) > 4 })
  if (tail.length === 1) { const u = tail[0].slice(tail[0].indexOf(' ') + 1), pre = u.length >= nu.length ? `BE ${u.slice(0, u.length - nu.length)}` : `FE ${nu.slice(0, nu.length - u.length)}`; matchHow = { why: `주소의 뒷부분만 같다 (${pre.startsWith('BE') ? '백엔드' : '화면'} 쪽 앞에 ${pre.slice(3)} 가 더 있다)`, pre }; return apiByKey.get(tail[0]) }
  const rest = nu.replace(/^(\{\})+/, '') // 접두어가 외부 상수라 못 푼 주소: 뒤쪽 경로로 맞춘다
  if (rest !== nu && rest.split('/').filter((x) => x && x !== '{}').length >= 2) {
    const hit = [...apiByKey.keys()].filter((k) => k.slice(k.indexOf(' ') + 1).endsWith(rest)), same = hit.filter((k) => k.startsWith(call.verb + ' ') || k.startsWith('ANY '))
    const pick = same.length === 1 ? same : hit.length === 1 ? hit : []
    if (pick.length) { const u = pick[0].slice(pick[0].indexOf(' ') + 1); matchHow = { why: `주소의 앞부분(상수·변수)을 풀지 못해 뒷부분으로 맞췄다 (백엔드 쪽 앞부분은 ${u.slice(0, u.length - rest.length) || '/'})`, pre: `X ${u.slice(0, u.length - rest.length)}` }; return apiByKey.get(pick[0]) }
    if (hit.length > 1) { notes.unmatched.push({ file: screenFile, text: `${call.verb} ${showUrl(call.url)} (${src(call.file, call.line)}) — 뒤쪽 경로가 같은 컨트롤러가 ${hit.length}개라 고르지 못했다`, call: { verb: call.verb, url: showUrl(call.url), cands: hit.map((k) => apiByKey.get(k)) } }); return null }
  }
  notes.unmatched.push({ file: screenFile, text: `${call.verb} ${showUrl(call.url)} (${src(call.file, call.line)}) — 맞는 컨트롤러를 찾지 못했다`, call: { verb: call.verb, url: showUrl(call.url) } })
  return null
}

// ---------- 화면 ----------
const screenId = (file) => 'screen:' + relOf(file).replace(/^src\//, '').replace(/^(views|pages)\//, '')
const screenSeen = new Set()
const skippedCommon = new Set()
const routeTargets = new Set()
const WIDE = '컴포저블에서 꺼내 쓴 것으로 좁히지 못해 그 컴포저블이 부르는 API를 모두 이었다'
function scanScreen(file, source) {
  const id = addNode(screenId(file), 'screen', path.basename(file), source, file, { self: `${aliasOf(file)}:${relOf(file)}` }) // self: 이 화면·컴포넌트 자신의 파일
  if (screenSeen.has(file)) return id
  screenSeen.add(file)
  const mod = analyze(file), text = mod.text
  for (const c of findCalls(text, 0, text.length, mod.consts, file)) { const api = apiNodeFor(c, file); if (api) addEdge(id, api, 'calls', src(file, c.line), { ...matchHow }) }
  const looseLater = [] // 안전망은 정밀하게 읽은 연결을 모두 만든 뒤에 붙인다
  for (const u of looseUrlsIn(mod, 0, text.length, file)) looseLater.push({ u, source: src(file, u.line), extra: {} })
  for (const u of usesIn(mod, 0, text.length)) {
    let only = null
    if (u.local && /^use[A-Z]/.test(u.local)) only = pickedFrom(text, u.local).names
    const r = resolveExport(u.target, u.name, 0, new Set(), only)
    const called = u.name.split('.').pop(), fnOf = (c) => (only?.size || called === 'default' ? c.fn : called) // 화면이 부르는 함수의 이름. 컴포저블은 그 안에서 꺼내 쓴 함수 이름
    const local = u.name.split('.').pop()
    const at = text.search(new RegExp(`(?<![\\w$])${local === 'default' ? '\\w+' : local}\\s*(?:<(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>)?\\(`))
    const im = mod.imports.find((i) => i.target === u.target)
    const useSrc = src(file, at >= 0 && lineAt(text, at) !== im?.line ? lineAt(text, at) : im?.line ?? 1)
    for (const c of r.calls) { const api = apiNodeFor(c, file); if (api) addEdge(id, api, 'calls', useSrc, { ...matchHow, ...(c.wide ? { why: [matchHow?.why, WIDE].filter(Boolean).join('; '), wide: true } : {}), ...(r.indirect ? { indirect: true } : {}), ...(fnOf(c) ? { fn: fnOf(c) } : {}), files: [...new Set(c.via)].map((v) => `${aliasOf(v)}:${relOf(v)}`) }) }
    for (const lu of r.loose) looseLater.push({ u: lu, source: useSrc, extra: { ...(r.indirect ? { indirect: true } : {}), ...(called !== 'default' ? { fn: called } : {}), files: [`${aliasOf(lu.file)}:${relOf(lu.file)}`] } })
  }
  for (const { u, source: s0, extra } of looseLater) for (const api of apisForLoose(u)) if (!edges.has(`${id}|${api}|calls`)) addEdge(id, api, 'calls', s0, { ...extra, loose: true, ...(looseSure ? {} : { why: '호출 형태를 읽지 못해 주소 문자열만 보고 이었고, 맞는 API가 여럿이거나 주소가 조금 다르다' }), at: src(u.file, u.line) })
  const child = (target, tagName, fallbackIdx) => {
    if (hasScope && !inScope(target)) { skippedCommon.add(target); return } // 담당 밖 공통 컴포넌트는 건너뛴다
    const kebab = tagName.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase(), kebab2 = tagName.replace(/\B([A-Z])/g, '-$1').toLowerCase() // AGrid -> a-grid
    let at = text.search(new RegExp(`<(${tagName}|${kebab}|${kebab2})(?![\\w-])`))
    if (at < 0 && fallbackIdx === undefined) { // 태그로는 안 쓰고 스크립트에서 값으로 쓰는 경우 (그리드 셀 렌더러, component :is)
      const used = [...text.matchAll(new RegExp(`(?<![\\w$.'"/])${tagName}(?![\\w$])`, 'g'))].filter((m) => !/^\s*import\b/.test(text.slice(text.lastIndexOf('\n', m.index) + 1, m.index + 1)))
      if (!used.length) return
      at = used[0].index
    }
    const s = src(file, lineAt(text, at >= 0 ? at : fallbackIdx))
    addEdge(id, scanScreen(target, s), 'uses', s)
  }
  for (const im of mod.imports) if (im.target.endsWith('.vue') && im.def) child(im.target, im.def)
  for (const m of text.matchAll(/\b(\w+)\s*[:=]\s*defineAsyncComponent\s*\(\s*\(\)\s*=>\s*import\(\s*['"]([^'"]+)['"]/g)) { const t = resolveImport(file, m[2]); if (t) child(t, m[1], m.index) }
  return id
}

// ---------- 라우터 ----------
function depths(text) { // 각 위치의 괄호 깊이 (문자열·주석은 건너뛴다)
  const d = new Int32Array(text.length); let depth = 0, q = null
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) { if (ch === '\\') { d[i] = depth; i++ } else if (ch === q) q = null }
    else if (ch === '"' || ch === "'" || ch === '`') q = ch
    else if (ch === '/' && text[i + 1] === '/') { const e = text.indexOf('\n', i); const end = e < 0 ? text.length : e; d.fill(depth, i, end); i = end - 1; continue }
    else if (ch === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); const end = e < 0 ? text.length : e + 2; d.fill(depth, i, end); i = end - 1; continue }
    else if (ch === '{' || ch === '[') depth++
    else if (ch === '}' || ch === ']') depth--
    d[i] = depth
  }
  return d
}
const menus = []
// 메뉴 이름 자료 (사람이 넣는다. 없어도 된다): data/raw/menus.csv — 머리줄 route,name[,id][,component]
// component: 메뉴가 여는 화면 파일 (메뉴와 화면의 연결이 DB에 있는 프로젝트. 예: system/user/index). 라우트에 없는 화면에 이름을 붙인다
const menuNames = new Map(), menuByComp = new Map()
const compKey = (v) => v.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.vue$/i, '').replace(/\/index$/i, '').toLowerCase()
{
  const f = path.join(root, 'data/raw/menus.csv')
  if (fs.existsSync(f)) {
    const rows = read(f).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(',').map((x) => x.trim().replace(/^"|"$/g, '')))
    const head = (rows.shift() || []).map((h) => h.toLowerCase()), ix = (...ks) => ks.map((k) => head.indexOf(k)).find((i) => i >= 0) ?? -1
    const ir = ix('route', 'path'), inn = ix('name', 'title', 'menu_name'), ii = ix('id', 'menuid', 'menu_id'), ic = ix('component', 'view', 'file')
    if ((ir < 0 && ic < 0) || inn < 0) console.error('data/raw/menus.csv: 머리줄에 name 과, route 나 component 가 있어야 한다. 건너뛴다.')
    else for (const r of rows) if (r[inn]) {
      const v = { name: r[inn], id: ii >= 0 ? r[ii] || '' : '' }
      if (ir >= 0 && r[ir]) menuNames.set(r[ir], v)
      if (ic >= 0 && r[ic]) menuByComp.set(compKey(r[ic]), v)
    }
  }
}
const routes = [] // 모든 라우트 파일에서 모은 뒤, 메뉴와 딸린 화면으로 나눈다
for (const f of feFiles) {
  const text = read(f)
  if (!/createRouter|new\s+(Vue)?Router|\broutes?\b|RouteRecordRaw/i.test(text) || !/\bpath\s*:/.test(text)) continue
  const mod = analyze(f), d = depths(text)
  const lazyVars = new Map() // const listPage = () => import("...")  또는 defineAsyncComponent(() => import("..."))
  for (const m of text.matchAll(/\b(?:const|let|var)\s+(\w+)\s*(?::[^=\n]+)?=\s*(?:defineAsyncComponent\s*\(\s*)?(?:async\s*)?\(\s*\)\s*=>\s*import\(\s*(?:\/\*[\s\S]*?\*\/\s*)?['"`]([^'"`]+)['"`]/g)) lazyVars.set(m[1], m[2])
  const hits = [...text.matchAll(/(?<![\w$.])path\s*:\s*(['"`])([^'"`]*)\1/g)]
  const stack = []
  for (const h of hits) {
    const depth = d[h.index]
    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop()
    const parent = stack[stack.length - 1]
    const full = h[2].startsWith('/') || !parent ? h[2] || '/' : joinPath(parent.full, h[2])
    stack.push({ depth, full })
    // 이 라우트 객체의 범위 ({ ... }) 를 찾아, 속성의 순서와 상관없이 읽는다
    let s = h.index; while (s > 0 && !(text[s] === '{' && d[s] === depth)) s--
    let e = h.index; while (e < text.length && !(text[e] === '}' && d[e] === depth - 1)) e++
    let own = ''; for (let i = s + 1; i < e; i++) own += d[i] === depth ? text[i] : text[i] === '\n' ? '\n' : ' ' // 이 라우트 자신의 속성만
    const hasChildren = /\bchildren\s*:/.test(own)
    const comp = own.match(/\bcomponent\s*:\s*([^\n]*)/)?.[1] ?? text.slice(s, e).match(/\bcomponents\s*:\s*\{\s*default\s*:\s*([^\n}]*)/)?.[1] ?? '' // components: { default: ... } 도 본다
    const lazy = comp.match(/import\(\s*(?:\/\*[\s\S]*?\*\/\s*)?['"`]([^'"`]+)['"`]\s*\)/)?.[1]
    const named = lazy ? null : comp.match(/^(\w+)\s*(?:,|$)/)?.[1]
    const line = lineAt(text, h.index)
    let target = lazy ? resolveImport(f, lazy) : null
    if (!target && named) {
      if (lazyVars.has(named)) target = resolveImport(f, lazyVars.get(named))
      else { const im = mod.imports.find((i) => (i.def === named || i.named.some((n) => n.local === named)) && i.target.endsWith('.vue')); target = im?.target ?? null }
    }
    if (!target) { if ((lazy || named) && !hasChildren) notes.skipped.push({ file: f, text: `라우트 ${full} (${src(f, line)}) — 화면 파일을 찾지 못했다: ${lazy ?? named}` }); continue }
    if (hasChildren) continue // 하위 라우트를 감싸는 틀(레이아웃)은 메뉴로 보지 않는다
    const val = (re) => { const m = own.match(re); if (!m) return null; return m[2] ?? mod.consts.get(m[3]) ?? m[3] }
    const obj = text.slice(s, e)
    const meta = obj.match(/\bmeta\s*:\s*\{([^{}]*)\}/)?.[1] ?? ''
    const mval = (re) => { const m = meta.match(re); if (!m) return null; return m[2] ?? mod.consts.get(m[3]) ?? m[3] }
    routes.push({
      f, line, full, target,
      name: val(/\bname\s*:\s*(?:(['"`])([^'"`]+)\1|([\w.$]+))/),
      menuId: mval(/\bmenuId\s*:\s*(?:(['"`])([^'"`]+)\1|([\w.$]+))/),
      title: mval(/\b(?:title|menuNm|menuName|label)\s*:\s*(?:(['"`])([^'"`]+)\1|([\w.$]+))/),
      parentRef: mval(/\b(?:route|parent|parentName|parentRoute|activeMenu)\s*:\s*(?:(['"`])([^'"`]+)\1|([\w.$]+))/), // 딸린 화면이 자기 메뉴(목록 화면)를 가리키는 값
    })
  }
}
{
  const byName = new Map(), byPath = new Map()
  for (const r of routes) {
    if (r.name) { if (byName.has(r.name) && byName.get(r.name).full !== r.full) notes.routeDup.push({ file: r.f, text: `라우트 이름 ${r.name} 이 둘이다: ${byName.get(r.name).full} (${src(byName.get(r.name).f, byName.get(r.name).line)}), ${r.full} (${src(r.f, r.line)})` }); else byName.set(r.name, r) }
    byPath.set(r.full, r)
  }
  const ownerOf = (r, hop = 0) => { if (menuSimple) return r; const p = r.parentRef && (byName.get(r.parentRef) ?? byPath.get(r.parentRef)); return p && p !== r && hop < 4 ? ownerOf(p, hop + 1) : r }
  const menuIdOf = new Map()
  for (const r of routes) { // 메뉴: 다른 라우트를 가리키지 않는 라우트
    if (ownerOf(r) !== r) continue
    const csv = menuNames.get(r.full) ?? (r.name ? menuNames.get(r.name) : null)
    const id = addNode(`menu:${csv?.id || r.menuId || r.full}`, 'menu', csv?.name ?? r.title ?? r.name ?? r.full, src(r.f, r.line), r.target, { route: r.full, ...(r.name ? { routeName: r.name } : {}), ...(csv?.name || r.title ? {} : { noTitle: true }) })
    menuIdOf.set(r, id)
    const sid = scanScreen(r.target, src(r.f, r.line))
    routeTargets.add(sid)
    addEdge(id, sid, 'opens', src(r.f, r.line))
    menus.push(id)
  }
  for (const r of routes) { // 딸린 화면: 등록·상세처럼 메뉴에는 없고 목록 화면에서 넘어가는 화면
    const o = ownerOf(r); if (o === r) continue
    const sid = scanScreen(r.target, src(r.f, r.line))
    routeTargets.add(sid)
    const n = nodes.get(sid); (n.routes ??= []).includes(r.full) || n.routes.push(r.full)
    addEdge(menuIdOf.get(o), sid, 'opens', src(r.f, r.line), { sub: true })
  }
}
// 라우터에 없는 담당 화면도 뽑는다 (팝업, 탭, 라우트가 DB에 있는 경우)
// 앱의 뼈대 파일(App.vue)과 틀(layout 폴더)은 화면이 아니므로 뺀다
for (const f of feFiles) if (f.endsWith('.vue') && inScope(f) && !screenSeen.has(f) && !/(^|[\\/])(App\.vue$|layouts?[\\/])/i.test(f)) scanScreen(f, src(f, 1))

// ================= 화면과 컴포넌트 구분 =================
// 화면: 라우트가 직접 여는 것, 또는 다른 .vue 가 불러 쓰지 않는 것 (메뉴가 DB에만 있는 경우의 화면)
// 컴포넌트: 다른 .vue 가 불러 쓰는 것
{
  const rename = new Map()
  for (const e of edges.values()) if (e.type === 'uses' && !routeTargets.has(e.to)) rename.set(e.to, 'component:' + e.to.slice(7))
  for (const [oldId, newId] of rename) { const n = nodes.get(oldId); nodes.delete(oldId); nodes.set(newId, { ...n, id: newId, type: 'component' }) }
  const usedIds = new Set([...edges.values()].filter((e) => e.type === 'uses').map((e) => e.to))
  for (const n of [...nodes.values()]) if (n.type === 'screen' && !routeTargets.has(n.id) && !usedIds.has(n.id) && /(^|\/)(components?|renderers?|cells?|widgets?|parts?|common|shared|items?|grid|columns?)\//i.test(n.id.slice(7))) rename.set(n.id, 'component:' + n.id.slice(7)) // 어디서도 쓰는 곳을 못 찾았지만 부품 폴더에 있다
  for (const [oldId, newId] of rename) if (nodes.has(oldId)) { const n = nodes.get(oldId); nodes.delete(oldId); nodes.set(newId, { ...n, id: newId, type: 'component' }) }
  const fixed = [...edges.values()].map((e) => ({ ...e, from: rename.get(e.from) ?? e.from, to: rename.get(e.to) ?? e.to }))
  edges.clear()
  for (const e of fixed) edges.set(`${e.from}|${e.to}|${e.type}`, e)
}
// ================= 라우트에 없는 화면 =================
// 메뉴와 화면의 연결이 DB에 있는 프로젝트는 라우트 파일에 화면이 없다. 그런 담당 화면은 화면 하나를 항목 하나로 넣어 정리 단위가 되게 한다 (noRoute 표시).
// 이름은 data/raw/menus.csv 의 component 열로 줄 수 있다. 없으면 화면 파일의 경로로 붙인다.
{
  const next = new Map()
  for (const e of edges.values()) if (e.type === 'opens' || e.type === 'uses') (next.get(e.from) ?? next.set(e.from, []).get(e.from)).push(e.to)
  const reached = new Set(), st = [...nodes.values()].filter((n) => n.type === 'menu').map((n) => n.id)
  while (st.length) { const x = st.pop(); if (reached.has(x)) continue; reached.add(x); st.push(...(next.get(x) ?? [])) }
  for (const n of [...nodes.values()]) {
    if (menuSimple || n.type !== 'screen' || n.outside || reached.has(n.id)) continue
    const key = n.id.slice(7).replace(/\.vue$/i, '').replace(/\/index$/i, ''), parts = key.toLowerCase().split('/')
    let csv = null
    for (let k = 0; k < parts.length && !csv; k++) csv = menuByComp.get(parts.slice(k).join('/')) ?? null // 설정한 값이 경로의 뒷부분과 같으면 맞는 것으로 본다
    const short = key.split('/').filter((x) => !/^(views?|pages?|src|modules?)$/i.test(x)).slice(-2).join('/') || key
    const id = addNode(`menu:${csv?.id || '@' + key}`, 'menu', csv?.name ?? short, n.source, null, { noRoute: true, ...(csv?.name ? {} : { noTitle: true }) })
    addEdge(id, n.id, 'opens', n.source)
    menus.push(id)
  }
}

// ================= 범위로 거르기 =================
// 사람이 그림에서 고친 연결을 적용한다 (끊기·잇기·확인). 담당 범위를 따지기 전에 적용해, 이은 쪽 끝도 결과에 들어가게 한다
const links = loadLinks(root)
// 주소의 뒷부분만 맞은 연결: 같은 앞부분이 여러 연결에서 되풀이되면 공통 접두어(기본 주소, 게이트웨이 경로)이므로 확실한 것으로 본다
{ const preN = new Map(); for (const e of edges.values()) if (e.pre) preN.set(e.pre, (preN.get(e.pre) ?? 0) + 1)
  for (const e of edges.values()) if (e.pre) { if (preN.get(e.pre) >= 3) delete e.why; delete e.pre } }
// 에이전트의 판정 (atlas.json 의 judged, tools/wiki-judge.mjs 가 쓴다): 추정 연결에만 적용한다. 사람이 고친 것이 그 뒤에 적용되어 우선한다
const judged = { ok: 0, no: 0, add: 0 }, judgedMiss = new Set()
let store0 = null
try { store0 = loadStore(root) } catch (e) { console.error(e.message); process.exit(1) } // 판정·고친 연결·메모를 담고 있다. 읽지 못하면 덮어쓰지 않도록 멈춘다
{
  for (const j of store0.judged ?? []) {
    const k = `${j.from}|${j.to}|${j.type}`, e = edges.get(k)
    if (j.op === 'add') { if (!nodes.has(j.from) || !nodes.has(j.to)) continue; judgedMiss.add(`${j.from}|${j.miss}`); if (!e) { edges.set(k, { from: j.from, to: j.to, type: j.type, source: j.at, auto: true, judged: 'add', ...(j.reason ? { note: j.reason } : {}) }); judged.add++ } }
    else if (e?.why && (j.op === 'ok' || j.op === 'no')) { e.judged = j.op; if (j.reason) e.note = j.reason; judged[j.op]++ }
  }
}
const fixed = applyLinks(edges, (id) => nodes.has(id), links.edits)
const E0 = [...edges.values()]
const outMap = new Map(), inMap = new Map()
for (const e of E0) { (outMap.get(e.from) ?? outMap.set(e.from, []).get(e.from)).push(e); (inMap.get(e.to) ?? inMap.set(e.to, []).get(e.to)).push(e) }
const reachFrom = (starts, map, key) => { const seen = new Set(starts); const st = [...starts]; while (st.length) { const c = st.pop(); for (const e of map.get(c) ?? []) if (!seen.has(e[key])) { seen.add(e[key]); st.push(e[key]) } } return seen }
const mine = [...nodes.values()].filter((n) => !n.outside && n.type !== 'table').map((n) => n.id)
let keep = new Set(nodes.keys())
if (hasScope) {
  const down = reachFrom(mine, outMap, 'to') // 담당 항목이 닿는 것
  const up = reachFrom(mine, inMap, 'from')  // 담당 항목을 부르는 것
  keep = new Set([...down, ...up])
}
// 테이블은 담당 SQL이 쓰면 담당으로 본다
const myTables = new Set(E0.filter((e) => (e.type === 'reads' || e.type === 'writes') && !nodes.get(e.from).outside).map((e) => e.to))
for (const n of nodes.values()) if (n.type === 'table' && hasScope && !myTables.has(n.id)) n.outside = true
// 공통 테이블: 담당 SQL 가운데 공통 SQL만 쓰는 테이블 (메뉴 쪽 SQL이 하나라도 쓰면 공통이 아니다)
if (hasCommon) { const by = new Map(); for (const e of E0) if (e.type === 'reads' || e.type === 'writes') { const f = nodes.get(e.from); if (!f.outside) (by.get(e.to) ?? by.set(e.to, []).get(e.to)).push(f) }
  for (const [t, list] of by) if (list.every((f) => f.common) && !nodes.get(t).outside) nodes.get(t).common = true }
const N = [...nodes.values()].filter((n) => keep.has(n.id))
const E = E0.filter((e) => keep.has(e.from) && keep.has(e.to))
// 담당 테이블을 담당 밖 SQL도 쓰는 경우
const sharedTables = []
if (hasScope) for (const t of myTables) {
  const others = (inMap.get(t) ?? []).filter((e) => nodes.get(e.from).outside)
  if (others.length) sharedTables.push(`${t.slice(6)} — 담당 밖 SQL ${others.length}개가 쓴다 (변경 ${others.filter((e) => e.type === 'writes').length}개). 예: ${others.slice(0, 3).map((e) => e.from.slice(4)).join(', ')}`)
}

// ================= 권한 검사 코드 (담당 범위만) =================
const authCode = []
for (const f of allFiles) {
  if (!inScope(f) || !/\.(java|vue|ts|js)$/.test(f)) continue
  const re = f.endsWith('.java') ? /@PreAuthorize|@Secured|@RolesAllowed|hasRole|hasAuthority|hasAnyRole/ : /v-if\s*=\s*"[^"]*(auth|perm|role|can[A-Z])[^"]*"|v-(permission|auth|role)\b|has(Role|Permission|Auth)\s*\(/i
  read(f).split('\n').forEach((l, i) => { if (re.test(l) && authCode.length < 400) authCode.push(`${src(f, i + 1)} — ${l.trim().slice(0, 90)}`) })
}

// ================= 프로젝트 구성 요약 (진단에 쓴다) =================
function profile() {
  const out = [], ext = (x) => allFiles.filter((f) => f.endsWith(x)).length
  out.push(['파일 수', `Java ${ext('.java')}, XML ${ext('.xml')}, Vue ${ext('.vue')}, TS ${ext('.ts')}, JS ${ext('.js')}`])
  for (const [a, dir] of Object.entries(aliases)) {
    const has = (f) => fs.existsSync(path.join(dir, f))
    if (has('pom.xml')) { const t = read(path.join(dir, 'pom.xml')); out.push([`${a} 빌드`, `Maven${/spring-boot/.test(t) ? ', Spring Boot' : ''}${/mybatis/i.test(t) ? ', MyBatis' : ''}${/jpa|hibernate/i.test(t) ? ', JPA' : ''}${/ojdbc/.test(t) ? ', Oracle 드라이버' : ''}${/postgresql/.test(t) ? ', PostgreSQL 드라이버' : ''}${/mysql|mariadb/.test(t) ? ', MySQL/MariaDB 드라이버' : ''}`]) }
    if (has('build.gradle') || has('build.gradle.kts')) out.push([`${a} 빌드`, 'Gradle'])
    if (has('package.json')) { const t = read(path.join(dir, 'package.json')); const v = (n) => t.match(new RegExp(`"${n}"\\s*:\\s*"([^"]+)"`))?.[1]; out.push([`${a} 프론트`, ['vue', 'vue-router', 'pinia', 'vuex', 'axios', 'typescript', 'vite'].filter((n) => v(n)).map((n) => `${n} ${v(n)}`).join(', ') || '확인 필요']) }
  }
  const cs = [...classes.values()]
  out.push(['컨트롤러 / API', `${cs.filter((c) => c.controller).length} / ${apiByKey.size}`])
  out.push(['SQL 방식', `MyBatis XML 매퍼 ${xmlMappers.length}개, 어노테이션 SQL·JPA는 "지원하지 않는 것" 목록 참고`])
  out.push(['전체 SQL 문 / 테이블', `${sqlIds.size} / ${[...nodes.values()].filter((n) => n.type === 'table').length}`])
  out.push(['라우트(메뉴 후보)', `${menus.length}`])
  out.push(['프론트 기본 주소', [...frontBaseUrls()].map(([b, at]) => `${b} (${at})`).join(', ') || '없음 (호출 주소를 그대로 컨트롤러와 맞춘다)'])
  out.push(['메뉴 방식', menuSimple ? '단순 (라우트 하나 = 메뉴 하나)' : '라우트 (딸린 화면은 목록 메뉴에 묶는다)'])
  out.push(['경로 별칭', [...new Set([...pathAlias.values()].flat().map(([p, d]) => `${p} → ${d}`))].join(', ') || '없음'])
  return out
}
const authTables = [...nodes.values()].filter((n) => n.type === 'table' && /(MENU|ROLE|AUTH|PERM|GRANT)/.test(n.name)).map((n) => `${n.name} — 쓰는 SQL 예: ${[...edges.values()].filter((e) => e.to === n.id).slice(0, 3).map((e) => e.from.slice(4)).join(', ')}`)

// ================= 결과 =================
fs.mkdirSync(path.join(root, 'data'), { recursive: true })
// 테이블 사이의 관계: 조인 조건에서 찾은 것 + DB에 선언된 것 (data/raw/fk.csv). 엑셀로 열어 볼 수 있게 CSV 로도 남긴다.
const rawDb = loadRaw(root)
const relations = buildRelations(N.filter((n) => n.type === 'sql'), rawDb)
fs.writeFileSync(path.join(root, 'data/skeleton-relations.csv'), relationsCsv(relations, (id) => N.find((n) => n.id === id)?.name ?? id))

const out2 = new Map(); for (const e of E) (out2.get(e.from) ?? out2.set(e.from, []).get(e.from)).push(e)
const byId = new Map(N.map((n) => [n.id, n]))
const own = (t) => N.filter((n) => n.type === t && !n.outside)
const total = (t) => N.filter((n) => n.type === t).length
const reach = (id) => [...reachFrom([id], out2, 'to')].filter((x) => x !== id).map((x) => byId.get(x))
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}% (${a}/${b})` : '해당 없음')
const myMenus = menus.filter((m) => byId.has(m) && !byId.get(m).outside)
const sc = own('screen'), ap = own('api'), sq = own('sql')
const comp = own('component')
const scWithApi = sc.filter((n) => reach(n.id).some((x) => x.type === 'api')).length
const apToSql = ap.filter((n) => reach(n.id).some((x) => x.type === 'sql')).length
const sqWithTable = sq.filter((n) => (out2.get(n.id) ?? []).some((e) => e.type === 'reads' || e.type === 'writes')).length
// 공통: 공통 API마다 그것을 부르는 메뉴. 공통 범위가 없으면, 담당 메뉴의 절반 이상이 부르는 API를 후보로 알린다
const menuApis = new Map(myMenus.map((m) => [m, new Set(reach(m).filter((x) => x.type === 'api' && !x.outside).map((x) => x.id))]))
const usersOf = (api) => myMenus.filter((m) => menuApis.get(m).has(api))
const commonApis = hasCommon ? ap.filter((n) => n.common) : []
const commonCand = myMenus.length >= 4 ? ap.filter((n) => !n.common && usersOf(n.id).length * 2 >= myMenus.length) : []
const routeMenus = myMenus.filter((m) => !byId.get(m).noRoute), noRouteMenus = myMenus.filter((m) => byId.get(m).noRoute)
const routed = new Set(routeMenus.flatMap((m) => [m, ...reach(m).map((x) => x.id)]))
const unroutedScreens = sc.filter((n) => !routed.has(n.id))
const orphanApi = ap.filter((n) => !E.some((e) => e.to === n.id))
const orphanSql = sq.filter((n) => !E.some((e) => e.to === n.id))
const mineOnly = (arr) => [...new Set(arr.filter((x) => !x.file || inScope(x.file)).map((x) => x.text))]
// 등급: 이유(why)가 없는 연결은 도구가 확실하다고 본 것, 있는 것은 추정. 사람이 확인하거나 이은 것은 확실.
const gradeOf = (e) => (e.why && !e.manual && e.judged !== 'ok' ? 'guess' : 'sure') // 에이전트가 맞다고 본 추정 연결도 사람이 볼 목록에서 뺀다
const myEdges = E.filter((e) => !byId.get(e.from)?.outside), guessEdges = myEdges.filter((e) => gradeOf(e) === 'guess')
const whyKind = (w) => (w.includes(WIDE) ? '컴포저블에서 꺼내 쓴 것으로 좁히지 못함' : /이름이 같고 하는 일이 다름/.test(w) ? '이름이 같고 하는 일이 다른 메서드가 여러 개' : /의 구현 클래스가/.test(w) ? '구현 클래스가 여러 개' : /^이름이 \S+ 인 클래스가/.test(w) ? '이름이 같은 클래스가 여러 개' : w.replace(/ \(.*\)$/, ''))
const fileNode = new Map(N.filter((n) => n.self).map((n) => [n.self, n.id])) // 화면 파일 -> 항목
const atOf = (t) => t.match(/\(([A-Za-z][\w-]*:[^()\s]+:\d+)\)/)?.[1]
const openItems = [ // 도구가 끝까지 잇지 못한 곳. 그림의 "데이터 점검"과 에이전트가 이 목록을 쓴다
  ...guessEdges.map((e) => ({ kind: 'guess', from: e.from, to: e.to, type: e.type, why: e.why, at: e.at ?? e.source, ...(e.wide ? { wide: true } : {}), ...(e.judged ? { judged: e.judged } : {}) })),
  ...[['url', notes.unresolvedUrl, '주소를 풀지 못한 호출'], ['api', notes.unmatched, '맞는 API를 찾지 못한 호출'], ['sql', notes.unresolvedJava, '맞는 SQL을 찾지 못한 매퍼 호출'], ['dynamic', notes.dynamicSql, '조립하는 SQL'], ['route', notes.skipped.filter(() => !hasScope), '화면 파일을 찾지 못한 라우트']]
    .flatMap(([k, arr, name]) => { const seen = new Set(); return arr.filter((x) => (!x.file || inScope(x.file)) && !seen.has(x.text) && seen.add(x.text) && !(x.call && judgedMiss.has(`${fileNode.get(`${aliasOf(x.file)}:${relOf(x.file)}`)}|${atOf(x.text)}`))).map((x) => ({ kind: 'miss', what: k, name, text: x.text, ...(atOf(x.text) ? { at: atOf(x.text) } : {}),
      ...(x.call ? { from: fileNode.get(`${aliasOf(x.file)}:${relOf(x.file)}`), verb: x.call.verb, url: x.call.url, ...(x.call.cands ? { cands: x.call.cands } : {}) } : {}) })) }),
]
const missN = openItems.length - guessEdges.length, surePct = myEdges.length ? `${Math.floor(((myEdges.length - guessEdges.length) / myEdges.length) * 1000) / 10}%` : "해당 없음" // 내림: 추정이 하나라도 있으면 100%로 보이지 않게
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` // 이 컴퓨터의 날짜 (UTC 날짜가 아니다)
const today = localDate()
const secs = ((Date.now() - t0) / 1000).toFixed(1)
// ---------- 경고: 이대로는 다음 단계가 막히는 것 ----------
const warns = []
for (const n of rawDb.notes) warns.push(n)
if (!myMenus.length) warns.push(`**담당 메뉴를 하나도 찾지 못했다.** 위키는 메뉴 단위로 정리하므로 이 상태로는 진행하기 어렵다. 전체 라우트는 ${routes.length}개 찾았다. 의심할 것: (1) 담당 범위에 프론트 모듈 폴더가 빠졌다 (2) 라우트의 component 를 이 도구가 모르는 방식으로 쓴다 (3) 메뉴와 화면의 연결이 DB에만 있다. 아래 "화면 파일을 찾지 못한 라우트"와 "메뉴에서 닿지 않는 담당 화면"을 본다.`)
// 알림: 진행을 막지는 않지만 알고 있어야 하는 것
const infos = []
if (links.error) infos.push(links.error)
if (fixed.stale.length) infos.push(`그림에서 고친 연결 중 ${fixed.stale.length}개를 적용하지 못했다. 소스가 바뀌어 그 연결이나 항목이 없어진 것이다. 아래 "사람이 고친 연결"에서 보고, 그림의 "고친 것"에서 취소하면 목록에서 빠진다.`)
const myCalls = E.filter((e) => e.type === 'calls' && /^(screen|component):/.test(e.from) && !byId.get(e.from)?.outside), looseCalls = myCalls.filter((e) => e.loose)
if (myCalls.length && looseCalls.length / myCalls.length > 0.3) infos.push(`화면→API 연결 ${myCalls.length}개 중 ${looseCalls.length}개를 호출 형태를 읽지 못해 주소 문자열로 이었다. 도구가 모르는 호출 형태가 있다. 아래 "화면→API 연결의 근거"의 목록에서 한두 곳의 형태를 보고한다. 연결 자체는 쓸 수 있다.`)
if (noRouteMenus.length) infos.push(`라우트에 없는 담당 화면 ${noRouteMenus.length}개를 화면 하나가 항목 하나인 단위로 넣었다 (라우트에서 찾은 메뉴는 ${routeMenus.length}개). 메뉴와 화면의 연결이 DB에 있는 프로젝트라면 정상이다. 메뉴 이름을 붙이려면 \`data/raw/menus.csv\`(머리줄 \`name,component\`)에 메뉴 이름과 화면 파일 경로를 넣는다. **라우트 파일이 담당 범위에 있는데도 이렇게 나오면 도구가 라우트를 읽지 못한 것이다.** 아래 "메뉴에서 닿지 않는 담당 화면"과 라우트 파일의 형태를 보고한다.`)
if (sc.length >= 3 && scWithApi === 0) warns.push(`**담당 화면에서 API 호출을 하나도 찾지 못했다.** 아래 "주소를 풀지 못한 호출"의 형태를 확인한다. 이 상태로는 화면에서 백엔드로 이어지지 않아, 메뉴를 정리할 때 파일을 일일이 지정해야 한다.`)
if (hasScope) for (const [a, dir] of Object.entries(aliases)) {
  const mineFiles = allFiles.filter((f) => aliasOf(f) === a && inScope(f)), has = (re) => mineFiles.some((f) => re.test(f)), any = (re) => allFiles.some((f) => aliasOf(f) === a && re.test(f))
  if (!scope[a]) { warns.push(`소스 위치 ${a} 에는 담당 범위가 없다. 이 소스는 연결을 따라가는 데만 쓰이고, 그 안의 화면·API·SQL은 모두 "담당 밖"이 된다. 담당하는 폴더가 있으면 담당 범위에 넣는다.`); continue }
  if (has(/\.xml$/) && !has(/\.java$/) && any(/\.java$/)) warns.push(`담당 범위 ${a} 에 매퍼(XML) 폴더만 있고 자바 폴더가 없다. 담당 API와 서비스가 0개로 나온다. 컨트롤러·서비스가 있는 자바 패키지 폴더도 담당 범위에 넣는다.`)
  if (has(/\.java$/) && !has(/\.xml$/) && any(/mapper.*\.xml$/i)) warns.push(`담당 범위 ${a} 에 자바 폴더만 있고 매퍼(XML) 폴더가 없다. 담당 SQL이 빠질 수 있다. 매퍼 폴더도 담당 범위에 넣는다.`)
}
const noTitle = myMenus.filter((m) => byId.get(m).noTitle).length
const missingInc = [...notes.missingInclude].filter(([, v]) => !hasScope || v.mine).map(([k, v]) => `<include refid="${k}"> — ${v.n}곳에서 쓴다. 예: ${v.first}`)
const rows = myMenus.map((m) => {
  const r = reach(m), c = (t) => r.filter((n) => n.type === t).length
  const tables = r.filter((n) => n.type === 'table').map((n) => n.name)
  return `| ${byId.get(m).name} | ${m.slice(5)} | ${byId.get(m).route ?? '(라우트 없음)'} | ${c('screen')} | ${c('component')} | ${c('api')} | ${c('sql')} | ${tables.slice(0, 8).join(', ') + (tables.length > 8 ? ` 외 ${tables.length - 8}` : '') || '-'} |`
})
const list = (title, arr, max = 200) => `## ${title} (${arr.length}건)\n\n${arr.length ? arr.slice(0, max).map((x) => `- ${x}`).join('\n') + (arr.length > max ? `\n- … 외 ${arr.length - max}건` : '') : '없음'}\n`
const scopeText = hasScope ? Object.entries(scope).map(([a, ps]) => ps.map((p) => `${a}:${p || '(전체)'}`).join(', ')).join(', ') : '전체 (담당 범위를 지정하지 않음)'
// ---------- atlas.json: 데이터 원본 하나 ----------
// 도구가 뽑은 부분(graph·open·relations·이전 형식의 표)만 새로 쓰고, 사람의 수정·판정·확인·에이전트 답·메모는 그대로 둔다
const backedUp = backupStore(root)
{
  const unmatchedOld = {
    frontendCalls: [...new Set(notes.unmatched.filter((x) => x.call).map((x) => `${x.call.verb} ${x.call.url}`))].sort(),
    sqlNotInXml: [...new Set(notes.unresolvedJava.map((x) => x.text.match(/→ (\S+)/)?.[1]).filter(Boolean))].sort(),
    sqlWithoutTable: N.filter((n) => n.type === 'sql' && !E.some((e) => e.from === n.id && (e.type === 'reads' || e.type === 'writes'))).map((n) => n.name).sort(),
  }
  const maps = legacyMaps(N, E, rawDb)
  // 쓰기 직전에 새로 읽어 도구 칸만 바꾼다: 뽑는 동안 그림에서 저장한 고친 연결 · 메모 · 판정을 덮지 않도록
  updateStore(root, (st) => {
    st.graph = { nodes: N, edges: E }; st.open = openItems; st.relations = relations
    Object.assign(st, maps)
    st.meta = legacyMeta(maps, { name: hasScope ? Object.values(scope).flat().map((p) => p.split('/').pop()).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ') : '', unmatched: unmatchedOld, warnings: [] })
    st.meta.extractedAt = today
  })
}
const retired = retireLegacy(root)
fs.writeFileSync(path.join(root, 'data/skeleton-report.md'), `# 뼈대 추출 결과

- 추출일: ${today}
- 담당 범위: ${scopeText}
- 읽은 파일: ${allFiles.length}개 (${secs}초)
- 건너뛴 담당 밖 공통 컴포넌트: ${skippedCommon.size}종
- 이 파일은 도구가 만든다. 손으로 고치지 않는다. 다시 실행하면 덮어쓴다.
- 정규식 기반 추출이다. 여기 없는 연결이 실제로는 있을 수 있고, 있는 연결도 페이지에 옮기기 전에 소스에서 확인한다.

## 경고 (${warns.length}건)

${warns.length ? warns.map((w) => `- ${w}`).join('\n') : '없음'}

## 알림 (${infos.length}건)

${infos.length ? infos.map((w) => `- ${w}`).join('\n') : '없음'}

## 개수

| | 메뉴(라우트) | 화면 | 컴포넌트 | API | 서비스 메서드 | SQL | 테이블 | 연결 |
|---|---|---|---|---|---|---|---|---|
| 담당 | ${myMenus.length} | ${sc.length} | ${comp.length} | ${ap.length} | ${own('service').length} | ${sq.length} | ${own('table').length} | |
| 담당 밖 (닿거나 부르는 것) | ${total('menu') - myMenus.length} | ${total('screen') - sc.length} | ${total('component') - comp.length} | ${total('api') - ap.length} | ${total('service') - own('service').length} | ${total('sql') - sq.length} | ${total('table') - own('table').length} | |
| 합계 | ${total('menu')} | ${total('screen')} | ${total('component')} | ${total('api')} | ${total('service')} | ${total('sql')} | ${total('table')} | ${E.length} |

## 테이블 관계 — 조인 조건에서 찾은 것과 DB에 선언된 것

DB에 FK가 없어도 SQL이 테이블을 잇는 방식에서 관계를 찾는다. 목록은 \`data/skeleton-relations.csv\` 에 있고(엑셀로 열린다), 그림의 "데이터 구조"에서 본다. 다시 추출하면 새로 만든다.

| 항목 | 값 |
|---|---|
| 관계 후보 | ${relations.length} |
| 조인에서만 찾은 것 | ${relations.filter((r) => r.basis === 'join').length} |
| DB에 선언된 것 (data/raw/fk.csv) | ${relations.filter((r) => r.basis !== 'join').length} |
| 방향을 정하지 못한 것 | ${relations.filter((r) => r.dir === 'unknown').length} — 기본 키 정보(data/raw/columns.csv)가 있으면 줄어든다 |
| DB에서 뽑아 넣은 목록 | 컬럼 ${Object.keys(rawDb.columns).length}개 테이블, 테이블 설명 ${Object.keys(rawDb.tables).length}개, FK ${rawDb.fks.length}개 — 뽑는 쿼리는 \`sql/\` 폴더에 있다 |

## 연결의 등급

도구가 연결마다 등급을 매긴다. 사람이 볼 것은 "추정"과 "잇지 못한 곳"뿐이다. 목록은 \`atlas.json\`의 \`open\`에 있고, 그림의 [데이터 점검]에 나온다.

| 등급 | 수 | 뜻 |
|---|---|---|
| 확실 | ${myEdges.length - guessEdges.length} (${surePct}) | 호출 형태를 읽었고 양 끝이 하나로 정해졌다. 확인할 필요가 없다 |
| 추정 | ${guessEdges.length} | 이었지만 다른 답이 있을 수 있다. 이유가 함께 적힌다 |
| 잇지 못한 곳 | ${missN} | 호출은 보이는데 상대를 찾지 못했다. 그 줄이 함께 적힌다 |

에이전트의 판정(\`node tools/wiki-judge.mjs\`)을 적용한 것: 맞다 ${judged.ok}, 틀리다 ${judged.no}, 이음 ${judged.add}. "맞다"와 "이음"은 확실에 넣었고, "틀리다"는 추정에 남겨 사람이 먼저 보게 했다.

${guessEdges.length ? '추정의 이유별 수:\n\n' + Object.entries(guessEdges.reduce((a, e) => { const k = whyKind(e.why); a[k] = (a[k] ?? 0) + 1; return a }, {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => `- ${k}: ${v}`).join('\n') + '\n' : ''}
## 화면→API 연결의 근거

| 항목 | 값 |
|---|---|
| 호출을 읽어 이은 연결 | ${myCalls.length - looseCalls.length} |
| 주소 문자열로 이은 연결 | ${looseCalls.length} |

"주소 문자열로 이은 연결"은 도구가 호출 형태(어떤 함수에 어떤 모양으로 주소를 넘기는지)를 읽지 못해, 화면이 쓰는 함수 안에 API 주소와 같은 문자열이 있다는 것만으로 이은 것이다. 그림과 페이지에 "추정"으로 표시된다. 방식(GET/POST)이 틀리거나, 실제로는 부르지 않는 주소가 섞일 수 있다.
**이 수가 크면 도구가 모르는 호출 형태가 있는 것이다.** 아래 목록에서 한두 곳의 형태를 보고하면 도구가 읽게 고친다.

${looseCalls.length ? looseCalls.slice(0, 30).map((e) => `- ${byId.get(e.from)?.name ?? e.from}${e.fn ? ` · ${e.fn}()` : ''} → ${e.to.slice(4)} (\`${e.at ?? e.source}\`)`).join('\n') + (looseCalls.length > 30 ? `\n- … 외 ${looseCalls.length - 30}건` : '') : '없음'}

## 사람이 고친 연결

그림(atlas)의 "고치기"에서 끊고·잇고·확인한 것이다. \`atlas.json\`의 \`edits\`에 있고 뽑을 때마다 다시 적용한다. 고치는 일은 그림에서 한다.

| 항목 | 값 |
|---|---|
| 끊음 | ${fixed.cut} |
| 이음 | ${fixed.add} |
| 확인 | ${fixed.ok} |
| 적용하지 못한 것 | ${fixed.stale.length} |

${fixed.stale.length ? fixed.stale.slice(0, 30).map((x) => `- ${{ cut: '끊기', add: '잇기', ok: '확인' }[x.edit.op]}: ${x.edit.from} → ${x.edit.to} — ${x.why}`).join('\n') : ''}
${links.error ? `- ${links.error}` : ''}

## 연결률 — 도구가 이 프로젝트를 얼마나 따라갔는지

낮은 항목이 있으면 이 프로젝트의 작성 방식을 도구가 놓치는 것이다. 아래 "직접 확인할 것" 목록에서 원인을 찾는다.

| 항목 | 값 | 낮을 때 의심할 것 |
|---|---|---|
| 담당 화면 중 API 호출을 찾은 화면 | ${pct(scWithApi, sc.length)} | 주소 상수, 공통 호출 함수, 전역 등록 플러그인 |
| 담당 API 중 SQL까지 이어진 API | ${pct(apToSql, ap.length)} | 공통 DAO, JPA, 상속받은 메서드, 다른 이름의 계층 |
| 담당 SQL 중 테이블을 찾은 SQL | ${pct(sqWithTable, sq.length)} | 프로시저 호출, 동적 테이블 |
| 담당 화면 중 메뉴(라우트)에서 닿는 화면 | ${pct(sc.length - unroutedScreens.length, sc.length)} | 메뉴가 DB에 있음, 라우트를 코드로 조립함 |

${hasCommon ? `## 공통

공통 범위: ${Object.entries(common).map(([a, ps]) => ps.map((p) => `${a}:${p}`).join(', ')).join(', ')}. 이 경로의 항목에는 \`common\` 표시가 붙는다. 연결은 빼지 않는다. 메뉴 페이지에는 "공통 ○○를 부른다"까지만 적고 안쪽은 공통 페이지(\`common.md\`)에 적는다.

공통 항목: API ${commonApis.length}, 서비스 ${own('service').filter((n) => n.common).length}, SQL ${sq.filter((n) => n.common).length}, 화면 부품 ${[...sc, ...comp].filter((n) => n.common).length}, 테이블 ${N.filter((n) => n.type === 'table' && n.common).length}

| 공통 API | 부르는 담당 메뉴 수 | 변경하는 테이블 수 |
|---|---|---|
${commonApis.map((n) => `| ${n.id.slice(4)} | ${usersOf(n.id).length} | ${new Set(reach(n.id).filter((x) => x.type === 'sql').flatMap((q) => (out2.get(q.id) ?? []).filter((e) => e.type === 'writes').map((e) => e.to))).size} |`).join('\n') || '| 없음 | | |'}

` : ''}${commonCand.length ? `## 공통 후보

공통 범위 밖인데 담당 메뉴의 절반 이상이 부르는 API다. 공통이 맞으면 그 폴더를 설정의 "공통 범위"에 적는다. 도구가 스스로 공통으로 정하지는 않는다.

${commonCand.map((n) => `- ${n.id.slice(4)} — 메뉴 ${usersOf(n.id).length}/${myMenus.length}개 (${n.source})`).join('\n')}

` : ''}## 담당 메뉴별 요약

${noTitle ? `메뉴 이름을 소스에서 찾지 못한 메뉴가 ${noTitle}개다(라우트 이름이나 주소로 표시했다). 이름을 넣으려면 \`data/raw/menus.csv\`(머리줄 \`route,name\`. 라우트에 없는 화면은 \`name,component\`)에 화면 주소나 화면 파일과 메뉴 이름을 적고 다시 추출한다.\n\n` : ''}| 메뉴 | 메뉴 ID | 화면 주소 | 화면 | 컴포넌트 | API | SQL | 테이블 |
|---|---|---|---|---|---|---|---|
${rows.join('\n')}

# 직접 확인할 것

${list('주소를 풀지 못한 호출 (상수·변수)', mineOnly(notes.unresolvedUrl))}
${list('화면에서 부르지만 컨트롤러를 못 찾은 호출', mineOnly(notes.unmatched))}
${list('메뉴에서 닿지 않는 담당 화면', unroutedScreens.map((n) => `${n.id} (${n.source})`))}
${list('어디서도 부르지 않는 담당 API', orphanApi.map((n) => `${n.id} (${n.source})`))}
${list('어디서도 부르지 않는 담당 SQL', orphanSql.map((n) => `${n.id} (${n.source})`))}
${list('매퍼 메서드에 맞는 SQL을 못 찾은 호출', mineOnly(notes.unresolvedJava))}
${list('동적 SQL — 테이블을 직접 확인해야 하는 것', mineOnly(notes.dynamicSql))}
${list('찾지 못한 SQL 조각 (include) — 소스 위치 밖에 있거나 다른 방식으로 등록된 것', missingInc)}
${list('이름이 같은 라우트', mineOnly(notes.routeDup))}
${list('스토어·컴포저블을 거친 연결 (어느 함수가 부르는지는 확인 필요)', E.filter((e) => e.indirect && !byId.get(e.from).outside).map((e) => `${e.from} → ${e.to} (${e.source})`))}
${list('담당 테이블인데 담당 밖에서도 쓰는 것', sharedTables)}
${list('화면 파일을 찾지 못한 라우트', mineOnly(notes.skipped.filter((x) => !hasScope)))}
${list('이 도구가 지원하지 않는 것', mineOnly(notes.unsupported))}
${list('권한 검사 코드 (담당 범위)', authCode, 400)}
# 프로젝트 구성 (전체 소스 기준)

| 항목 | 값 |
|---|---|
${profile().map(([k, v]) => `| ${k} | ${v} |`).join('\n')}

${list('메뉴·권한 관련으로 보이는 테이블 (이름에 MENU, ROLE, AUTH, PERM, GRANT 포함)', authTables, 60)}`)

console.log('== 뼈대 추출 결과 ==')
console.log(`담당 범위: ${scopeText}`)
console.log(`읽은 파일 ${allFiles.length}개, ${secs}초`)
console.log(`담당: 메뉴 ${myMenus.length}, 화면 ${sc.length}, 컴포넌트 ${comp.length}, API ${ap.length}, 서비스 ${own('service').length}, SQL ${sq.length}, 테이블 ${own('table').length} / 전체 항목 ${N.length}, 연결 ${E.length}`)
console.log(`연결률: 화면→API ${pct(scWithApi, sc.length)}, API→SQL ${pct(apToSql, ap.length)}, SQL→테이블 ${pct(sqWithTable, sq.length)}, 메뉴→화면 ${pct(sc.length - unroutedScreens.length, sc.length)}`)
console.log(`직접 확인: 주소 못 푼 호출 ${mineOnly(notes.unresolvedUrl).length}, 컨트롤러 못 찾음 ${mineOnly(notes.unmatched).length}, 매퍼 SQL 못 찾음 ${mineOnly(notes.unresolvedJava).length}, 동적 SQL ${mineOnly(notes.dynamicSql).length}`)
if (warns.length) console.log(`\n경고 ${warns.length}건:\n` + warns.map((w) => '- ' + w.replace(/\*\*/g, '')).join('\n') + '\n')
if (infos.length) console.log(`알림 ${infos.length}건:\n` + infos.map((w) => '- ' + w.replace(/\*\*/g, '').replace(/`/g, '')).join('\n') + '\n')
console.log(`화면→API 연결 ${myCalls.length}개 (호출을 읽음 ${myCalls.length - looseCalls.length}, 주소 문자열로 추정 ${looseCalls.length})`)
console.log(`테이블 관계 ${relations.length}개 (조인에서 ${relations.filter((r) => r.basis !== 'db').length}, DB 선언 ${relations.filter((r) => r.basis !== 'join').length})`)
console.log(`연결 등급: 확실 ${myEdges.length - guessEdges.length} (${surePct}), 추정 ${guessEdges.length}, 잇지 못한 곳 ${missN}`)
console.log(`결과: ${STORE} (데이터 원본), data/skeleton-report.md, data/skeleton-relations.csv${backedUp ? ` — 직전 파일은 ${backedUp}` : ''}`)
if (retired) console.log(`예전 버전의 데이터 파일(data/skeleton-*.json, links.json, judged.json, nodes.json, edges.json, agent/)을 ${STORE} 로 옮기고 ${retired} 로 치웠다.`)
