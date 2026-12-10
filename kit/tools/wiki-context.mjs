// wiki-context v0.8 — 메뉴 하나와 관련된 소스 파일만 위키 폴더로 가져온다 (외부 패키지 없음)
// AI는 프로젝트 폴더에 접근하지 않는다. 이 도구가 필요한 파일의 사본을 만들어 주고, AI는 사본만 읽는다.
//
// 실행: 위키 폴더에서
//   node tools/wiki-context.mjs <메뉴 이름 | 메뉴 ID | 화면 주소>   그 메뉴와 관련된 담당 파일을 가져온다
//   node tools/wiki-context.mjs --file BE:src/.../Foo.java         파일 하나를 추가로 가져온다 (여러 번 쓸 수 있다)
//   node tools/wiki-context.mjs <메뉴> --with-outside              담당 밖 파일도 함께 가져온다
//   node tools/wiki-context.mjs --clean                            가져온 사본을 모두 지운다
//
// 프로젝트 폴더는 읽기만 한다. 쓰는 곳은 위키 폴더의 context/ 뿐이다.
// 사본에는 실제 소스가 들어 있다. 위키 폴더 밖으로 내보내지 않는다. 작업이 끝나면 --clean 으로 지운다.
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const ctxRoot = path.join(root, 'context')
const args = process.argv.slice(2)
const flag = (n) => args.includes(n)
const fail = (m) => { console.error(m); process.exit(1) }

if (!fs.existsSync(path.join(root, 'CLAUDE.md')) || !fs.existsSync(path.join(root, 'config.local.md'))) fail('위키 폴더에서 실행한다. (CLAUDE.md 와 config.local.md 가 있는 폴더)')

if (flag('--clean')) {
  fs.rmSync(ctxRoot, { recursive: true, force: true })
  console.log('context/ 의 사본을 모두 지웠다.')
  process.exit(0)
}

// ---------- 설정 ----------
const config = fs.readFileSync(path.join(root, 'config.local.md'), 'utf8')
const section = (title) => (config.split(new RegExp(`^##\\s*${title}.*$`, 'm'))[1] ?? '').split(/^## /m)[0]
const aliases = {}
for (const line of section('소스 위치').split('\n')) {
  const m = line.match(/^\|\s*([A-Z][A-Z0-9]{1,9})\s*\|[^|]*\|\s*([^|]+?)\s*\|\s*$/)
  if (m && !m[2].startsWith('{') && m[2] !== '경로') aliases[m[1]] = path.resolve(root, m[2])
}
const MAX = 1024 * 1024
function copyOne(ref, dir) { // ref: "BE:src/.../Foo.java"
  const m = ref.match(/^([A-Z][A-Z0-9]{1,9}):(.+)$/)
  if (!m || !aliases[m[1]]) return { ref, error: '별칭을 모른다' }
  const from = path.resolve(aliases[m[1]], m[2])
  if (!(from + path.sep).startsWith(aliases[m[1]] + path.sep)) return { ref, error: '소스 위치 밖의 경로다' }
  if (!fs.existsSync(from) || !fs.statSync(from).isFile()) return { ref, error: '파일이 없다' }
  const size = fs.statSync(from).size
  if (size > MAX) return { ref, error: `너무 크다 (${Math.round(size / 1024)}KB)` }
  const to = path.join(dir, m[1], m[2])
  if (!(to + path.sep).startsWith(ctxRoot + path.sep)) return { ref, error: '쓸 수 없는 위치다' }
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.copyFileSync(from, to)
  return { ref, copy: path.relative(root, to).split(path.sep).join('/'), lines: fs.readFileSync(to, 'utf8').split('\n').length }
}

// ---------- 파일 하나 추가 ----------
const fileRefs = args.map((a, i) => (a === '--file' ? args[i + 1] : null)).filter(Boolean)
const query = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--file').join(' ').trim()
if (fileRefs.length && !query) {
  const res = fileRefs.map((r) => copyOne(r, path.join(ctxRoot, '_files')))
  for (const r of res) console.log(r.error ? `가져오지 못함: ${r.ref} — ${r.error}` : `가져옴: ${r.ref} → ${r.copy} (${r.lines}줄)`)
  process.exit(res.some((r) => r.error) ? 1 : 0)
}
if (!query) fail('사용법: node tools/wiki-context.mjs <메뉴 이름 | 메뉴 ID | 화면 주소> [--with-outside] [--file 별칭:경로]')

// ---------- 메뉴 찾기 ----------
const load = (p) => (fs.existsSync(path.join(root, p)) ? JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')) : null)
const nodes = load('data/skeleton-nodes.json'), edges = load('data/skeleton-edges.json')
if (!nodes || !edges) fail('뼈대 데이터가 없다. node tools/wiki-extract.mjs 를 먼저 실행한다.')
const byId = new Map(nodes.map((n) => [n.id, n]))
const starts = nodes.filter((n) => n.type === 'menu' || n.type === 'screen')
const q = query.toLowerCase()
let found = starts.filter((n) => [n.id, n.id.replace(/^\w+:/, ''), n.name, n.route].filter(Boolean).some((v) => v.toLowerCase() === q))
if (!found.length) found = starts.filter((n) => [n.id, n.name, n.route].filter(Boolean).some((v) => v.toLowerCase().includes(q)))
if (!found.length) fail(`"${query}" 에 맞는 메뉴나 화면이 없다. data/skeleton-report.md 의 메뉴 목록을 확인한다.`)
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
for (const id of seen) { const n = byId.get(id); if (n.type !== 'table') add(fileOf(n.source), !!n.outside, n.id) }
for (const e of chain) {
  const o = !!byId.get(e.from).outside
  add(fileOf(e.source), o, `${e.from} → ${e.to}`)
  for (const f of e.files ?? []) add(f, o && !!byId.get(e.to).outside, `${e.from} → ${e.to} 의 경유 파일`)
}
const slug = start.id.replace(/^\w+:/, '').replace(/[^\w가-힣.-]+/g, '-').replace(/^-+|-+$/g, '') || 'menu'
const dir = path.join(ctxRoot, slug)
fs.rmSync(dir, { recursive: true, force: true })
const copied = [], skipped = [], failed = []
for (const [ref, info] of [...files].sort()) {
  if (info.outside && !flag('--with-outside')) { skipped.push(ref); continue }
  const r = copyOne(ref, dir)
  if (r.error) failed.push(`${ref} — ${r.error}`); else copied.push({ ...r, outside: info.outside })
}
for (const r of fileRefs) { const x = copyOne(r, dir); if (x.error) failed.push(`${r} — ${x.error}`); else copied.push({ ...x, extra: true }) }

// ---------- 안내 파일 ----------
const kind = { opens: '열기', uses: '사용', calls: '호출', reads: '조회', writes: '변경' }
const label = (id) => { const n = byId.get(id); return `${id}${n?.outside ? ' (담당 밖)' : ''}` }
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` // 이 컴퓨터의 날짜 (UTC 날짜가 아니다)
const today = localDate()
fs.mkdirSync(dir, { recursive: true })
fs.writeFileSync(path.join(dir, 'README.md'), `# 작업용 소스 사본 — ${start.name}

- 대상: ${start.id}${start.route ? ` (${start.route})` : ''}
- 만든 날: ${today}
- 이 폴더는 도구가 만든 **읽기용 사본**이다. 고치지 않는다. 원본은 프로젝트 폴더에 있고, 이 사본은 그 시점의 복사본이다.
- 사본에는 실제 소스가 들어 있다. 위키 폴더 밖으로 내보내지 않는다. 작업이 끝나면 \`node tools/wiki-context.mjs --clean\` 으로 지운다.

## 출처 쓰는 법

사본의 경로에서 \`context/${slug}/\` 를 떼고, 첫 폴더(별칭) 뒤의 \`/\` 를 \`:\` 로 바꾸면 출처가 된다. 줄 번호는 사본과 원본이 같다.

- 사본: \`context/${slug}/BE/src/main/java/.../Foo.java\` 의 12번째 줄
- 출처: \`BE:src/main/java/.../Foo.java:12\`

## 가져온 파일 (${copied.length}개)

| 출처 (원본) | 사본 | 줄 수 | 비고 |
|---|---|---|---|
${copied.map((c) => `| \`${c.ref}\` | ${c.copy} | ${c.lines} | ${c.extra ? '직접 지정' : c.outside ? '담당 밖' : ''} |`).join('\n')}

## 가져오지 않은 담당 밖 파일 (${skipped.length}개)

담당 밖 소스의 내부는 분석하지 않는다. "담당 밖 ○○를 호출한다"까지만 쓴다. 꼭 필요하면 \`--file\` 로 하나씩 가져온다.

${skipped.map((s) => `- \`${s}\``).join('\n') || '없음'}

${failed.length ? `## 가져오지 못한 파일 (${failed.length}개)\n\n${failed.map((s) => `- ${s}`).join('\n')}\n` : ''}
## 뼈대가 찾은 연결 (${chain.length}개) — 후보다. 사본에서 하나씩 확인한다

| 어디서 | 종류 | 어디로 | 출처 |
|---|---|---|---|
${chain.map((e) => `| ${label(e.from)} | ${kind[e.type] ?? e.type}${e.indirect ? ' (간접)' : ''} | ${label(e.to)} | \`${e.source}\` |`).join('\n')}

## 사본에 없는 파일이 필요하면

뼈대가 놓친 연결(공통 모듈, 상속, 상수 파일 등)은 사본에 없다. 필요한 파일의 출처를 알면 가져온다.

    node tools/wiki-context.mjs --file BE:src/main/java/.../Foo.java

출처를 모르면 사용자에게 "○○ 파일이 필요하다"고 알린다. 프로젝트 폴더를 직접 열지 않는다.
`)

console.log(`== 작업용 사본: ${start.name} (${start.id}) ==`)
console.log(`가져온 파일 ${copied.length}개, 가져오지 않은 담당 밖 파일 ${skipped.length}개${failed.length ? `, 가져오지 못한 파일 ${failed.length}개` : ''}`)
console.log(`위치: context/${slug}/  — 먼저 context/${slug}/README.md 를 읽는다`)
console.log('작업이 끝나면: node tools/wiki-context.mjs --clean')
