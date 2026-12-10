// wiki-extract v0.4 — 소스에서 뼈대(항목과 연결)를 기계적으로 뽑는다 (외부 패키지 없음)
// 실행: 위키 폴더에서  node tools/wiki-extract.mjs
// 대상: Spring 컨트롤러·서비스(Java), MyBatis XML, Vue 라우터·화면·API 모듈
// 소스는 읽기만 한다. 결과는 data/skeleton-*.json 과 data/skeleton-report.md 에만 쓴다.
// 정규식 기반이라 놓치는 것이 있다. 결과는 "후보"이며, 페이지에 옮기기 전에 소스에서 확인한다.
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const SKIP = new Set(['node_modules', 'target', 'build', 'dist', '.git', '.idea', '.gradle', 'out', 'bin'])

// ---------- 설정: config.local.md 의 "| 별칭 | 구분 | 경로 |" 표 ----------
const aliases = {}
if (!fs.existsSync(path.join(root, 'config.local.md'))) {
  console.error('config.local.md 가 없다. /wiki-diagnose 를 먼저 실행한다.')
  process.exit(1)
}
for (const line of fs.readFileSync(path.join(root, 'config.local.md'), 'utf8').split('\n')) {
  const m = line.match(/^\|\s*([A-Z][A-Z0-9]{1,9})\s*\|[^|]*\|\s*([^|]+?)\s*\|\s*$/)
  if (m && !m[2].startsWith('{') && m[2] !== '경로') aliases[m[1]] = path.resolve(root, m[2])
}
const aliasOf = (file) => {
  let best = null
  for (const [a, dir] of Object.entries(aliases)) {
    if ((file + path.sep).startsWith(dir + path.sep) && (!best || dir.length > aliases[best].length)) best = a
  }
  return best
}
const src = (file, line) => {
  const a = aliasOf(file)
  return `${a}:${path.relative(aliases[a], file).split(path.sep).join('/')}:${line}`
}

// ---------- 공통 ----------
function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(dir, e.name), exts, out) }
    else if (exts.some((x) => e.name.endsWith(x))) out.push(path.join(dir, e.name))
  }
  return out
}
const lineAt = (text, idx) => text.slice(0, idx).split('\n').length
const nodes = new Map()
const edges = new Map()
const notes = { unmatchedCalls: [], unresolvedJava: [], dynamicSql: [], skipped: [], stores: [] }
function addNode(id, type, name, source, extra = {}) {
  if (!nodes.has(id)) nodes.set(id, { id, type, name, source, auto: true, ...extra })
  return id
}
function addEdge(from, to, type, source) {
  const k = `${from}|${to}|${type}`
  if (!edges.has(k)) edges.set(k, { from, to, type, source, auto: true })
}
const normUrl = (u) => u.replace(/\$\{[^}]*\}/g, '{}').replace(/\{[^}]*\}/g, '{}').replace(/\?.*$/, '').replace(/\/+$/, '') || '/'
const showUrl = (u) => u.replace(/\$\{([^}]*)\}/g, '{$1}').replace(/\?.*$/, '')

const allFiles = Object.values(aliases).flatMap((d) => walk(d, ['.java', '.xml', '.vue', '.js', '.ts']))
const read = (f) => fs.readFileSync(f, 'utf8')

// ---------- 1. MyBatis XML ----------
const NOT_TABLE = new Set(['DUAL', 'SET', 'SELECT', 'TABLE', 'LATERAL', 'ONLY', 'VALUES'])
const sqlIds = new Map() // "OrderMapper.selectOrders" -> node id
for (const f of allFiles.filter((x) => x.endsWith('.xml'))) {
  const text = read(f)
  const ns = text.match(/<mapper\s+namespace\s*=\s*"([^"]+)"/)
  if (!ns) continue
  const mapper = ns[1].split('.').pop()
  const re = /<(select|insert|update|delete)\b[^>]*\bid\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g
  let m
  while ((m = re.exec(text))) {
    const [, , id, body] = m
    const line = lineAt(text, m.index)
    const sqlId = addNode(`sql:${mapper}.${id}`, 'sql', `${mapper}.${id}`, src(f, line))
    sqlIds.set(`${mapper}.${id}`, sqlId)
    if (/\$\{/.test(body) || /<include\b/.test(body)) notes.dynamicSql.push(`${mapper}.${id} (${src(f, line)}) — \${} 또는 <include> 사용, 테이블이 더 있을 수 있다`)
    const clean = body.replace(/<!--[\s\S]*?-->/g, (s) => s.replace(/[^\n]/g, ' ')).replace(/<[^>]+>/g, (s) => s.replace(/[^\n]/g, ' ')).replace(/--[^\n]*/g, (s) => ' '.repeat(s.length))
    const bodyStart = m.index + m[0].indexOf(body)
    const seen = new Set()
    const hit = (sqlText, re2, kind) => {
      let t
      while ((t = re2.exec(sqlText))) {
        const name = t[1].split('.').pop().toUpperCase()
        if (NOT_TABLE.has(name) || /^[#$]/.test(t[1])) continue
        const key = `${kind}:${name}`
        if (seen.has(key)) continue
        seen.add(key)
        const tl = lineAt(text, bodyStart + t.index)
        addNode(`table:${name}`, 'table', name, src(f, tl))
        addEdge(sqlId, `table:${name}`, kind, src(f, tl))
      }
    }
    hit(clean, /\b(?:INSERT\s+INTO|MERGE\s+INTO|DELETE\s+FROM|UPDATE)\s+([A-Za-z_][\w.$]*)/gi, 'writes')
    const readable = clean.replace(/\bDELETE\s+FROM\s+[A-Za-z_][\w.$]*/gi, (s) => ' '.repeat(s.length))
    hit(readable, /\b(?:FROM|JOIN)\s+([A-Za-z_][\w.$]*)/gi, 'reads')
  }
}

// ---------- 2. Java: 컨트롤러와 서비스 ----------
function javaInfo(text) {
  const cls = text.match(/\b(?:class|interface)\s+(\w+)/)
  const fields = {}
  for (const m of text.matchAll(/^\s*(?:@\w+(?:\([^)]*\))?\s*)*(?:private|protected|public)?\s*(?:final\s+)?([A-Z]\w*)(?:<[^>]*>)?\s+(\w+)\s*;/gm)) fields[m[2]] = m[1]
  return { cls: cls?.[1], fields }
}
function bodyFrom(lines, i) { // i: 메서드 선언이 있는 줄 (0부터)
  let depth = 0, started = false
  const out = []
  for (let j = i; j < lines.length; j++) {
    out.push({ n: j + 1, s: lines[j] })
    for (const ch of lines[j]) { if (ch === '{') { depth++; started = true } else if (ch === '}') depth-- }
    if (started && depth <= 0) break
    if (!started && lines[j].includes(';')) break // 추상 메서드
  }
  return out
}
const firstStr = (s) => s?.match(/"([^"]*)"/)?.[1] ?? ''
const joinPath = (a, b) => ('/' + [a, b].join('/')).replace(/\/+/g, '/').replace(/(.)\/$/, '$1')
const METHOD_DECL = /^\s*(?:public|protected|private)\s+(?:static\s+)?(?:final\s+)?[\w<>\[\],.?\s]+?\s+(\w+)\s*\(/
const apiByKey = new Map() // "GET /api/orders" 정규화 -> node id
const serviceMethods = new Map() // "OrderService.findOrders" -> node id
const javaFiles = allFiles.filter((x) => x.endsWith('.java')).map((f) => ({ f, text: read(f) }))
const implOf = {} // 인터페이스명 -> 구현 클래스명
for (const { text } of javaFiles) {
  const m = text.match(/\bclass\s+(\w+)[^{]*\bimplements\s+([\w\s,]+)/)
  if (m) for (const i of m[2].split(',')) implOf[i.trim()] = m[1]
}
const pendingCalls = [] // { fromId, type, method, source, want }

for (const { f, text } of javaFiles) {
  const isController = /@(Rest)?Controller\b/.test(text)
  const isService = /@Service\b/.test(text)
  if (!isController && !isService) continue
  const { cls, fields } = javaInfo(text)
  if (!cls) continue
  const lines = text.split('\n')
  const classLine = lines.findIndex((l) => /\bclass\s+\w+/.test(l))
  let base = ''
  for (let i = 0; i < classLine; i++) { const m = lines[i].match(/@RequestMapping\s*\(([^)]*)\)/); if (m) base = firstStr(m[1]) }
  let pending = null // 직전에 본 매핑 어노테이션
  for (let i = classLine + 1; i < lines.length; i++) {
    const l = lines[i]
    const mp = l.match(/@(Get|Post|Put|Delete|Patch|Request)Mapping\b(?:\s*\(([^)]*)\))?/)
    if (isController && mp) {
      let verb = mp[1].toUpperCase()
      if (verb === 'REQUEST') verb = mp[2]?.match(/RequestMethod\.(\w+)/)?.[1] ?? 'ANY'
      pending = { verb, sub: firstStr(mp[2]), line: i + 1 }
      continue
    }
    const md = l.match(METHOD_DECL)
    if (!md) continue
    const name = md[1]
    const body = bodyFrom(lines, i)
    let fromId = null
    if (isController && pending) {
      const url = joinPath(base, pending.sub)
      fromId = addNode(`api:${pending.verb} ${url}`, 'api', `${cls}.${name}`, src(f, pending.line))
      apiByKey.set(`${pending.verb} ${normUrl(url)}`, fromId)
      pending = null
    } else if (isService) {
      const svc = cls.replace(/Impl$/, '')
      fromId = addNode(`service:${svc}.${name}`, 'service', `${svc}.${name}`, src(f, i + 1))
      serviceMethods.set(`${svc}.${name}`, fromId)
      serviceMethods.set(`${cls}.${name}`, fromId)
    }
    if (!fromId) continue
    for (const { n, s } of body) {
      for (const c of s.matchAll(/\b(\w+)\.(\w+)\s*\(/g)) {
        const type = fields[c[1]]
        if (!type) continue
        if (/(Service|ServiceImpl)$/.test(type)) pendingCalls.push({ fromId, type: type.replace(/Impl$/, ''), method: c[2], source: src(f, n), want: 'service' })
        else if (/(Mapper|Dao|DAO|Repository)$/.test(type)) pendingCalls.push({ fromId, type, method: c[2], source: src(f, n), want: 'sql' })
      }
    }
    i += Math.max(body.length - 1, 0)
  }
}
for (const c of pendingCalls) {
  const key = `${c.type}.${c.method}`
  const to = c.want === 'service' ? serviceMethods.get(key) ?? serviceMethods.get(`${implOf[c.type]}.${c.method}`) : sqlIds.get(key)
  if (to) addEdge(c.fromId, to, 'calls', c.source)
  else notes.unresolvedJava.push(`${c.fromId} → ${key} (${c.source}) — 대상을 찾지 못했다`)
}

// ---------- 3. 프론트: API 모듈 ----------
const feFiles = allFiles.filter((x) => /\.(vue|js|ts)$/.test(x) && !x.endsWith('.d.ts'))
const apiFns = new Map() // 파일 -> Map(함수명 -> { verb, url, line })
for (const f of feFiles.filter((x) => !x.endsWith('.vue'))) {
  const text = read(f)
  const exps = [...text.matchAll(/export\s+(?:const|async\s+function|function)\s+(\w+)/g)]
  exps.forEach((e, k) => {
    const end = k + 1 < exps.length ? exps[k + 1].index : text.length
    const part = text.slice(e.index, end)
    if (/defineStore\s*\(|createStore\s*\(/.test(part)) { // 스토어는 API 함수가 아니다
      if (/\.\s*(get|post|put|delete|patch)\s*\(/i.test(part)) notes.stores.push(`${e[1]} (${src(f, lineAt(text, e.index))}) — 스토어 안에서 API를 부른다. 이 스토어를 쓰는 화면은 직접 확인한다`)
      return
    }
    const call =part.match(/\.\s*(get|post|put|delete|patch)\s*(?:<[^>]*>)?\(\s*[`'"]([^`'"]+)[`'"]/i)
    if (!call) return
    if (!apiFns.has(f)) apiFns.set(f, new Map())
    apiFns.get(f).set(e[1], { verb: call[1].toUpperCase(), url: call[2], line: lineAt(text, e.index) })
  })
}
function resolveImport(fromFile, spec) {
  if (!spec.startsWith('.') && !spec.startsWith('@/')) return null
  const feRoot = aliases[aliasOf(fromFile)]
  const base = spec.startsWith('@/') ? path.join(feRoot, 'src', spec.slice(2)) : path.resolve(path.dirname(fromFile), spec)
  for (const c of [base, base + '.js', base + '.ts', base + '.vue', path.join(base, 'index.js'), path.join(base, 'index.ts')]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
  }
  return null
}
function apiNodeFor(fn, fromSource) {
  const key = `${fn.verb} ${normUrl(fn.url)}`
  if (apiByKey.has(key)) return apiByKey.get(key)
  const tail = [...apiByKey.keys()].filter((k) => k.startsWith(fn.verb + ' ') && (k.endsWith(normUrl(fn.url)) || normUrl(fn.url).endsWith(k.split(' ')[1])))
  if (tail.length === 1) return apiByKey.get(tail[0])
  notes.unmatchedCalls.push(`${fn.verb} ${showUrl(fn.url)} (${fromSource}) — 맞는 컨트롤러를 찾지 못했다`)
  return null
}
const screenId = (file) => {
  const rel = path.relative(aliases[aliasOf(file)], file).split(path.sep).join('/')
  return 'screen:' + rel.replace(/^src\//, '').replace(/^(views|pages)\//, '')
}

// ---------- 4. 프론트: 화면 ----------
const screenSeen = new Set()
function scanScreen(file, source) {
  const id = addNode(screenId(file), 'screen', path.basename(file), source)
  if (screenSeen.has(file)) return id
  screenSeen.add(file)
  const text = read(file)
  for (const im of text.matchAll(/import\s+(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*['"]([^'"]+)['"]/g)) {
    const target = resolveImport(file, im[3])
    if (!target) continue
    const line = lineAt(text, im.index)
    if (target.endsWith('.vue') && im[1]) {
      if (new RegExp(`<${im[1]}\\b`).test(text) || new RegExp(`<${im[1].replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}\\b`).test(text)) {
        const tagLine = lineAt(text, text.search(new RegExp(`<${im[1]}\\b`)) >= 0 ? text.search(new RegExp(`<${im[1]}\\b`)) : im.index)
        addEdge(id, scanScreen(target, src(file, tagLine)), 'opens', src(file, tagLine))
      }
    } else if (apiFns.has(target) && im[2]) {
      for (const raw of im[2].split(',')) {
        const [orig, alias] = raw.trim().split(/\s+as\s+/)
        const local = (alias ?? orig).trim()
        const fn = apiFns.get(target).get(orig.trim())
        if (!fn) continue
        const use = [...text.matchAll(new RegExp(`\\b${local}\\s*\\(`, 'g'))].find((u) => lineAt(text, u.index) !== line)
        if (!use) continue
        const useSrc = src(file, lineAt(text, use.index))
        const api = apiNodeFor(fn, useSrc)
        if (api) addEdge(id, api, 'calls', useSrc)
      }
    }
  }
  return id
}

// ---------- 5. 프론트: 라우터 ----------
const menus = []
for (const f of feFiles) {
  const text = read(f)
  if (!/createRouter|new\s+(Vue)?Router|\broutes\b/.test(text) || !/\bpath\s*:/.test(text)) continue
  const defaults = {}
  for (const im of text.matchAll(/import\s+(\w+)\s+from\s*['"]([^'"]+\.vue)['"]/g)) defaults[im[1]] = im[2]
  const hits = [...text.matchAll(/\bpath\s*:\s*['"]([^'"]*)['"]/g)]
  hits.forEach((h, k) => {
    const part = text.slice(h.index, k + 1 < hits.length ? hits[k + 1].index : text.length)
    const lazy = part.match(/import\(\s*['"]([^'"]+)['"]\s*\)/)?.[1]
    const named = part.match(/\bcomponent\s*:\s*(\w+)/)?.[1]
    const spec = lazy ?? defaults[named]
    if (!spec) return
    const target = resolveImport(f, spec)
    const line = lineAt(text, h.index)
    if (!target) { notes.skipped.push(`라우트 ${h[1]} (${src(f, line)}) — 화면 파일을 찾지 못했다: ${spec}`); return }
    const menuId = part.match(/\bmenuId\s*:\s*['"]([^'"]+)['"]/)?.[1]
    const title = part.match(/\b(?:title|menuNm|label)\s*:\s*['"]([^'"]+)['"]/)?.[1]
    const id = addNode(`menu:${menuId ?? h[1]}`, 'menu', title ?? h[1], src(f, line), { route: h[1] })
    addEdge(id, scanScreen(target, src(f, line)), 'opens', src(f, line))
    menus.push(id)
  })
}

// ---------- 6. 결과 ----------
const N = [...nodes.values()], E = [...edges.values()]
fs.mkdirSync(path.join(root, 'data'), { recursive: true })
fs.writeFileSync(path.join(root, 'data/skeleton-nodes.json'), JSON.stringify(N, null, 2) + '\n')
fs.writeFileSync(path.join(root, 'data/skeleton-edges.json'), JSON.stringify(E, null, 2) + '\n')

const out = (id) => E.filter((e) => e.from === id)
function reach(id, seen = new Set()) { // 이 항목에서 따라갈 수 있는 모든 항목
  for (const e of out(id)) if (!seen.has(e.to)) { seen.add(e.to); reach(e.to, seen) }
  return seen
}
const count = (t) => N.filter((n) => n.type === t).length
const reached = new Set(menus.flatMap((m) => [...reach(m)]))
const orphanApi = N.filter((n) => n.type === 'api' && !reached.has(n.id))
const today = new Date().toISOString().slice(0, 10)
const rows = menus.map((m) => {
  const r = [...reach(m)].map((id) => nodes.get(id))
  const c = (t) => r.filter((n) => n.type === t).length
  const tables = r.filter((n) => n.type === 'table').map((n) => n.name).join(', ')
  return `| ${nodes.get(m).name} | ${m.slice(5)} | ${nodes.get(m).route} | ${c('screen')} | ${c('api')} | ${c('sql')} | ${tables || '-'} |`
})
const list = (title, arr) => `## ${title} (${arr.length}건)\n\n${arr.length ? arr.map((x) => `- ${x}`).join('\n') : '없음'}\n`
fs.writeFileSync(path.join(root, 'data/skeleton-report.md'), `# 뼈대 추출 결과

- 추출일: ${today}
- 이 파일은 도구가 만든다. 손으로 고치지 않는다. 다시 실행하면 덮어쓴다.
- 정규식 기반 추출이다. 여기 없는 연결이 실제로는 있을 수 있고, 있는 연결도 페이지에 옮기기 전에 소스에서 확인한다.

## 개수

| 메뉴(라우트) | 화면 | API | 서비스 메서드 | SQL | 테이블 | 연결 |
|---|---|---|---|---|---|---|
| ${count('menu')} | ${count('screen')} | ${count('api')} | ${count('service')} | ${count('sql')} | ${count('table')} | ${E.length} |

## 메뉴별 요약

| 메뉴 | 메뉴 ID | 화면 주소 | 화면 | API | SQL | 테이블 |
|---|---|---|---|---|---|---|
${rows.join('\n')}

${list('화면에서 부르지만 컨트롤러를 못 찾은 호출', notes.unmatchedCalls)}
${list('어느 메뉴에서도 닿지 않는 API', orphanApi.map((n) => `${n.id} (${n.source})`))}
${list('대상을 찾지 못한 서비스·매퍼 호출', notes.unresolvedJava)}
${list('동적 SQL — 테이블을 직접 확인해야 하는 것', notes.dynamicSql)}
${list('스토어를 거치는 API 호출 — 화면 연결을 직접 확인해야 하는 것', notes.stores)}
${list('건너뛴 라우트', notes.skipped)}`)

console.log('== 뼈대 추출 결과 ==')
console.log(`메뉴 ${count('menu')}, 화면 ${count('screen')}, API ${count('api')}, 서비스 ${count('service')}, SQL ${count('sql')}, 테이블 ${count('table')}, 연결 ${E.length}`)
console.log(`컨트롤러 못 찾은 호출 ${notes.unmatchedCalls.length}, 닿지 않는 API ${orphanApi.length}, 못 찾은 Java 호출 ${notes.unresolvedJava.length}, 동적 SQL ${notes.dynamicSql.length}, 스토어 경유 ${notes.stores.length}, 건너뛴 라우트 ${notes.skipped.length}`)
console.log('결과: data/skeleton-nodes.json, data/skeleton-edges.json, data/skeleton-report.md')
