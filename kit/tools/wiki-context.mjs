// wiki-context v0.11 — 메뉴와 관련된 소스 파일의 사본을 위키 폴더로 가져온다 (외부 패키지 없음)
// AI는 프로젝트 폴더에 접근하지 않는다. 이 도구가 필요한 파일의 사본을 만들어 주고, AI는 사본만 읽는다.
//
// 사본은 한 곳(context/src/)에 원본 경로 그대로 둔다. 같은 파일을 여러 메뉴가 써도 한 번만 복사한다.
// 메뉴마다 생기는 것은 안내 파일(context/<메뉴>.md) 하나다. 거기에 그 메뉴가 볼 파일 목록이 있다.
//
// 실행: 위키 폴더에서
//   node tools/wiki-context.mjs <메뉴 이름 | 메뉴 ID | 화면 주소>   그 메뉴와 관련된 담당 파일을 가져온다
//   node tools/wiki-context.mjs <메뉴> --file BE:src/.../Foo.java   그 메뉴의 목록에 파일을 더한다 (전에 더한 것은 남는다)
//   node tools/wiki-context.mjs <메뉴> --file FooService.java       경로 대신 파일 이름만 적어도 된다 (하나로 정해질 때)
//   node tools/wiki-context.mjs <메뉴> --list 목록.txt              한 줄에 하나씩 적은 파일을 더한다
//   node tools/wiki-context.mjs --find FooService                   이름에 FooService 가 든 파일의 출처를 찾는다 (가져오지는 않는다)
//   node tools/wiki-context.mjs <메뉴> --with-outside               담당 밖 파일도 함께 가져온다
//   node tools/wiki-context.mjs --status                            지금 가져와 둔 것을 보여준다
//   node tools/wiki-context.mjs --clean                             사본을 모두 지운다
//
// 프로젝트 폴더는 읽기만 한다. 쓰는 곳은 위키 폴더의 context/ 뿐이다.
// 사본에는 실제 소스가 들어 있다. 위키 폴더 밖으로 내보내지 않는다.
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const ctxRoot = path.join(root, 'context'), srcRoot = path.join(ctxRoot, 'src')
const args = process.argv.slice(2)
const flag = (n) => args.includes(n)
const fail = (m) => { console.error(m); process.exit(1) }
const slash = (p) => p.split(path.sep).join('/')

if (!fs.existsSync(path.join(root, 'CLAUDE.md')) || !fs.existsSync(path.join(root, 'config.local.md'))) fail('위키 폴더에서 실행한다. (CLAUDE.md 와 config.local.md 가 있는 폴더)')

const VALUE_FLAGS = ['--file', '--list', '--find']
const valuesOf = (n) => args.map((a, i) => (a === n ? args[i + 1] : null)).filter(Boolean)
const query = args.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1])).join(' ').trim()

if (flag('--clean')) {
  fs.rmSync(ctxRoot, { recursive: true, force: true })
  console.log('context/ 의 사본을 모두 지웠다.')
  process.exit(0)
}

// ---------- 설정 ----------
const config = fs.readFileSync(path.join(root, 'config.local.md'), 'utf8').replace(/\r\n?/g, '\n')
const section = (title) => (config.split(new RegExp(`^##\\s*${title}.*$`, 'm'))[1] ?? '').split(/^## /m)[0]
const aliases = {}
for (const line of section('소스 위치').split('\n')) {
  const m = line.match(/^\|\s*([A-Z][A-Z0-9]{1,9})\s*\|[^|]*\|\s*([^|]+?)\s*\|\s*$/)
  if (m && !m[2].startsWith('{') && m[2] !== '경로') aliases[m[1]] = path.resolve(root, m[2])
}
const MAX = 1024 * 1024
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'target', 'out', '.gradle', '.idea', '.vscode', '.nuxt', 'coverage'])
const lineCount = (t) => (t.length ? t.split('\n').length - (t.endsWith('\n') ? 1 : 0) : 0)

// ---------- 이름으로 찾기 (파일 이름만 읽는다) ----------
let allCache = null
function allSourceFiles() {
  if (allCache) return allCache
  allCache = []
  for (const [a, dir] of Object.entries(aliases)) {
    const st = [dir]
    while (st.length) {
      const d = st.pop()
      let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }) } catch { continue }
      for (const e of ents) {
        if (e.isDirectory()) { if (!SKIP.has(e.name) && !e.name.startsWith('.')) st.push(path.join(d, e.name)) }
        else if (/\.(java|xml|vue|ts|js|tsx|jsx|sql|properties|ya?ml|json)$/.test(e.name)) allCache.push(`${a}:${slash(path.relative(dir, path.join(d, e.name)))}`)
      }
    }
  }
  return allCache
}
function findByName(name) {
  const q = name.toLowerCase().replace(/\\/g, '/')
  const all = allSourceFiles()
  const exact = all.filter((r) => r.split('/').pop().toLowerCase() === q || r.toLowerCase().endsWith('/' + q))
  return exact.length ? exact : all.filter((r) => r.split('/').pop().toLowerCase().includes(q))
}
if (flag('--find')) {
  for (const n of valuesOf('--find')) {
    const hit = findByName(n)
    console.log(`"${n}" — ${hit.length}개${hit.length > 40 ? ' (앞의 40개)' : ''}`)
    for (const r of hit.slice(0, 40)) console.log(`  ${r}`)
  }
  if (!query && !valuesOf('--file').length && !valuesOf('--list').length) process.exit(0)
}

// ---------- 복사 (한 곳에, 원본 경로 그대로) ----------
function resolveRef(ref) { // "BE:src/.../Foo.java" 또는 파일 이름만
  ref = ref.trim().replace(/^`|`$/g, '').replace(/:\d+$/, '')
  if (/^[A-Z][A-Z0-9]{1,9}:/.test(ref)) return { ref }
  const hit = findByName(ref)
  if (hit.length === 1) return { ref: hit[0] }
  return { ref, error: hit.length ? `이름이 같은 파일이 ${hit.length}개다. 출처로 적는다: ${hit.slice(0, 6).join(', ')}${hit.length > 6 ? ' …' : ''}` : '그런 이름의 파일이 없다' }
}
function copyOne(ref0) {
  const r = resolveRef(ref0); if (r.error) return r
  const ref = r.ref, m = ref.match(/^([A-Z][A-Z0-9]{1,9}):(.+)$/)
  if (!m || !aliases[m[1]]) return { ref, error: '별칭을 모른다' }
  const from = path.resolve(aliases[m[1]], m[2])
  if (!(from + path.sep).startsWith(aliases[m[1]] + path.sep)) return { ref, error: '소스 위치 밖의 경로다' }
  if (!fs.existsSync(from) || !fs.statSync(from).isFile()) return { ref, error: '파일이 없다' }
  const st = fs.statSync(from)
  if (st.size > MAX) return { ref, error: `너무 크다 (${Math.round(st.size / 1024)}KB)` }
  const to = path.join(srcRoot, m[1], m[2])
  if (!(to + path.sep).startsWith(srcRoot + path.sep)) return { ref, error: '쓸 수 없는 위치다' }
  let fresh = true
  if (fs.existsSync(to)) { const t = fs.statSync(to); fresh = t.size !== st.size || t.mtimeMs < st.mtimeMs }
  if (fresh) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to) }
  return { ref, copy: slash(path.relative(root, to)), lines: lineCount(fs.readFileSync(to, 'utf8')), fresh }
}
const listRefs = valuesOf('--list').flatMap((f) => {
  const p = path.resolve(root, f)
  if (!fs.existsSync(p)) fail(`목록 파일이 없다: ${f}`)
  return fs.readFileSync(p, 'utf8').split(/\r?\n/).map((l) => l.replace(/^\s*[-*]\s*/, '').trim()).filter((l) => l && !l.startsWith('#'))
})
const extraArgs = [...valuesOf('--file'), ...listRefs]
const slugOf = (id) => id.replace(/^\w+:/, '').replace(/[^\w가-힣.-]+/g, '-').replace(/^-+|-+$/g, '') || 'menu'
const readState = (slug) => { try { return JSON.parse(fs.readFileSync(path.join(ctxRoot, slug + '.json'), 'utf8')) } catch { return { extra: [] } } }

if (flag('--status')) {
  const lists = fs.existsSync(ctxRoot) ? fs.readdirSync(ctxRoot).filter((f) => f.endsWith('.json')) : []
  let n = 0; const st = [srcRoot]; while (st.length) { const d = st.pop(); if (!fs.existsSync(d)) continue; for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? st.push(path.join(d, e.name)) : n++ }
  console.log(`사본 파일 ${n}개 (context/src/), 메뉴 목록 ${lists.length}개`)
  for (const f of lists) { const s = readState(f.slice(0, -5)); console.log(`- context/${f.slice(0, -5)}.md — ${s.name ?? ''} 파일 ${s.count ?? '?'}개 (직접 더한 것 ${s.extra.length}개)`) }
  process.exit(0)
}

// ---------- 메뉴 없이 파일만 ----------
if (!query) {
  if (!extraArgs.length) fail('사용법: node tools/wiki-context.mjs <메뉴 이름 | 메뉴 ID | 화면 주소> [--file 출처 또는 파일 이름] [--list 목록파일] [--with-outside]\n       node tools/wiki-context.mjs --find <파일 이름>')
  const res = extraArgs.map(copyOne)
  for (const r of res) console.log(r.error ? `가져오지 못함: ${r.ref} — ${r.error}` : `가져옴: ${r.ref} → ${r.copy} (${r.lines}줄)`)
  console.log('메뉴를 함께 적으면 그 메뉴의 목록(context/<메뉴>.md)에 더해진다.')
  process.exit(res.some((r) => r.error) ? 1 : 0)
}

// ---------- 메뉴 찾기 ----------
const load = (p) => (fs.existsSync(path.join(root, p)) ? JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')) : null)
const nodes = load('data/skeleton-nodes.json'), edges = load('data/skeleton-edges.json')
if (!nodes || !edges) fail('뼈대 데이터가 없다. node tools/wiki-extract.mjs 를 먼저 실행한다.')
const byId = new Map(nodes.map((n) => [n.id, n]))
const starts = nodes.filter((n) => n.type === 'menu' || n.type === 'screen')
const q = query.toLowerCase()
const keys = (n) => [n.id, n.id.replace(/^\w+:/, ''), n.name, n.route, n.routeName].filter(Boolean)
let found = starts.filter((n) => keys(n).some((v) => v.toLowerCase() === q))
if (!found.length) found = starts.filter((n) => keys(n).some((v) => v.toLowerCase().includes(q)))
if (found.length > 1 && found.some((n) => n.type === 'menu')) found = found.filter((n) => n.type === 'menu') // 메뉴와 화면이 함께 맞으면 메뉴를 고른다
if (!found.length) fail(`"${query}" 에 맞는 메뉴나 화면이 없다. data/skeleton-report.md 의 "담당 메뉴별 요약"을 확인한다.`)
if (found.length > 1) fail(`"${query}" 에 맞는 것이 여러 개다. 더 정확히 적는다.\n` + found.slice(0, 20).map((n) => `- ${n.name} (${n.id})${n.route ? ' ' + n.route : ''}`).join('\n'))
const start = found[0]

// ---------- 관련 파일 모으기 ----------
const out = new Map()
for (const e of edges) (out.get(e.from) ?? out.set(e.from, []).get(e.from)).push(e)
const seen = new Set([start.id]), chain = [], st = [start.id]
while (st.length) { const c = st.pop(); for (const e of out.get(c) ?? []) { chain.push(e); if (!seen.has(e.to)) { seen.add(e.to); st.push(e.to) } } }
const fileOf = (s) => (/^[A-Z][A-Z0-9]{1,9}:/.test(s) ? s.replace(/:\d+$/, '') : null)
const files = new Map() // ref -> { outside, why:Set }
const add = (ref, outside, why) => { if (!ref) return; const f = files.get(ref) ?? files.set(ref, { outside, why: new Set() }).get(ref); f.outside &&= outside; f.why.add(why) }
for (const id of seen) { const n = byId.get(id); if (n.type !== 'table') add(fileOf(n.source), !!n.outside, n.id); if (n.self) add(n.self, !!n.outside, n.id) }
for (const e of chain) {
  const o = !!byId.get(e.from).outside
  add(fileOf(e.source), o, `${e.from} → ${e.to}`)
  for (const f of e.files ?? []) add(f, o && !!byId.get(e.to).outside, `${e.from} → ${e.to} 의 경유 파일`)
}
const slug = slugOf(start.id)
const state = readState(slug)
const copied = [], skipped = [], failed = []
for (const [ref, info] of [...files].sort()) {
  if (info.outside && !flag('--with-outside')) { skipped.push(ref); continue }
  const r = copyOne(ref)
  if (r.error) failed.push(`${ref} — ${r.error}`); else copied.push({ ...r, outside: info.outside })
}
// 직접 더한 파일: 전에 더한 것은 남기고, 이번 것을 보탠다
const extra = [...state.extra]
for (const a of extraArgs) { const r = resolveRef(a); if (r.error) failed.push(`${a} — ${r.error}`); else if (!extra.includes(r.ref)) extra.push(r.ref) }
for (const ref of extra) {
  if (copied.some((c) => c.ref === ref)) continue
  const r = copyOne(ref)
  if (r.error) failed.push(`${ref} — ${r.error}`); else copied.push({ ...r, extra: true })
}

// ---------- 안내 파일 ----------
const kind = { opens: '열기', uses: '사용', calls: '호출', reads: '조회', writes: '변경' }
const label = (id) => { const n = byId.get(id); return `${id}${n?.outside ? ' (담당 밖)' : ''}` }
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` // 이 컴퓨터의 날짜 (UTC 날짜가 아니다)
fs.mkdirSync(ctxRoot, { recursive: true })
fs.writeFileSync(path.join(ctxRoot, slug + '.json'), JSON.stringify({ id: start.id, name: start.name, count: copied.length, extra }, null, 2) + '\n')
fs.writeFileSync(path.join(ctxRoot, slug + '.md'), `# 작업용 소스 목록 — ${start.name}

- 대상: ${start.id}${start.route ? ` (${start.route})` : ''}
- 만든 날: ${localDate()}
- 사본은 모두 \`context/src/\` 한 곳에 원본과 같은 경로로 있다. 같은 파일을 여러 메뉴가 써도 사본은 하나다.
- 사본은 **읽기만** 한다. 고치지 않는다. 그 시점의 복사본이므로, 원본이 바뀌었으면 이 명령을 다시 실행한다.
- 사본에는 실제 소스가 들어 있다. 위키 폴더 밖으로 내보내지 않는다.

## 출처 쓰는 법

사본 경로에서 \`context/src/\` 를 떼고, 첫 폴더(별칭) 뒤의 \`/\` 를 \`:\` 로 바꾸면 출처가 된다. 줄 번호는 사본과 원본이 같다.

- 사본: \`context/src/BE/src/main/java/.../Foo.java\` 의 12번째 줄
- 출처: \`BE:src/main/java/.../Foo.java:12\`

## 이 메뉴에서 볼 파일 (${copied.length}개)

| 출처 (원본) | 사본 | 줄 수 | 비고 |
|---|---|---|---|
${copied.map((c) => `| \`${c.ref}\` | ${c.copy} | ${c.lines} | ${c.extra ? '직접 더함' : c.outside ? '담당 밖' : ''} |`).join('\n')}

## 가져오지 않은 담당 밖 파일 (${skipped.length}개)

담당 밖 소스의 내부는 분석하지 않는다. "담당 밖 ○○를 호출한다"까지만 쓴다. 꼭 필요하면 \`--file\` 로 더한다.

${skipped.map((s) => `- \`${s}\``).join('\n') || '없음'}

${failed.length ? `## 가져오지 못한 파일 (${failed.length}개)\n\n${failed.map((s) => `- ${s}`).join('\n')}\n` : ''}
## 뼈대가 찾은 연결 (${chain.length}개) — 후보다. 사본에서 하나씩 확인한다

| 어디서 | 종류 | 어디로 | 출처 |
|---|---|---|---|
${chain.map((e) => `| ${label(e.from)} | ${kind[e.type] ?? e.type}${e.sub ? ' (딸린 화면)' : ''}${e.why && !e.manual ? ` (추정: ${e.why})` : ''}${e.indirect ? ' (간접)' : ''} | ${label(e.to)} | \`${e.source}\` |`).join('\n')}

## 목록에 없는 파일이 필요하면

뼈대가 놓친 연결(공통 모듈, 상속, 상수 파일 등)은 목록에 없다. 이 메뉴의 목록에 더한다. 전에 더한 것은 남으므로 새 파일만 적는다.

    node tools/wiki-context.mjs "${query}" --file BE:src/main/java/.../Foo.java
    node tools/wiki-context.mjs "${query}" --file FooService.java        (파일 이름만 적어도 된다)
    node tools/wiki-context.mjs --find Foo                               (이름으로 출처를 찾는다)

찾지 못하면 사용자에게 "○○ 파일이 필요하다"고 알린다. 프로젝트 폴더를 직접 열지 않는다.
`)

const fresh = copied.filter((c) => c.fresh).length
console.log(`== 작업용 소스: ${start.name} (${start.id}) ==`)
console.log(`볼 파일 ${copied.length}개 (새로 복사 ${fresh}개, 이미 있던 것 ${copied.length - fresh}개, 직접 더한 것 ${extra.length}개), 가져오지 않은 담당 밖 파일 ${skipped.length}개`)
if (failed.length) { console.log(`가져오지 못한 것 ${failed.length}개:`); for (const f of failed) console.log(`  - ${f}`) }
console.log(`먼저 읽을 것: context/${slug}.md   (사본은 context/src/ 에 있다)`)
process.exit(failed.length ? 1 : 0)
