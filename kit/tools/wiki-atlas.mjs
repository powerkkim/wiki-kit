// wiki-atlas v0.15 — 위키의 연결 데이터를 한 장의 화면(atlas.html)으로 만든다 (외부 패키지 없음)
// 실행: 위키 폴더에서  node tools/wiki-atlas.mjs
// 읽는 것: data/skeleton-nodes.json, data/skeleton-edges.json (자동 추출 후보)
//          data/nodes.json, data/edges.json (확인된 것)
//          index.md, menus/*.md, tables/*.md, roles/*.md (화면 안에서 읽을 위키 페이지)
//          data/raw/columns.csv, tables.csv, fk.csv (있으면. DB에서 뽑아 넣은 컬럼·테이블 설명·FK. 뽑는 쿼리는 sql/ 폴더)
// 쓰는 것: atlas.html 하나. 데이터가 파일 안에 들어 있어 인터넷·서버 없이 브라우저로 바로 열린다.
// atlas.html 에는 위키의 실제 내용이 들어간다. 위키 폴더 밖으로 내보내지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadRaw, buildRelations, loadLinks, applyLinks } from './raw.mjs'

const root = process.cwd()
const here = path.dirname(fileURLToPath(import.meta.url))
const load = (p) => {
  const f = path.join(root, p)
  if (!fs.existsSync(f)) return []
  try { const v = JSON.parse(fs.readFileSync(f, 'utf8')); return Array.isArray(v) ? v : [] }
  catch (e) { console.error(`${p}: JSON 형식 오류 — ${e.message}`); process.exit(1) }
}
const nodes = new Map(), edges = new Map()
const key = (e) => `${e.from}|${e.to}|${e.type}`
for (const n of load('data/skeleton-nodes.json')) nodes.set(n.id, { ...n, verified: false })
for (const e of load('data/skeleton-edges.json')) edges.set(key(e), { ...e, verified: false })
// 확인된 데이터가 후보를 덮어쓴다
for (const n of load('data/nodes.json')) nodes.set(n.id, { ...nodes.get(n.id), ...n, verified: true })
for (const e of load('data/edges.json')) edges.set(key(e), { ...edges.get(key(e)), ...e, verified: true })
// 사람이 그림에서 고친 연결: 뼈대에는 이미 적용돼 있다. 확인된 데이터에서 온 연결에도 같게 적용하고, 그림이 "고친 것" 목록을 보여주도록 함께 담는다
const links = loadLinks(root)
if (links.error) console.error(links.error)
applyLinks(edges, (id) => nodes.has(id), links.edits)
for (const v of [...nodes.values(), ...edges.values()]) delete v.auto

if (!nodes.size) {
  console.error('데이터가 없다. node tools/wiki-extract.mjs 를 먼저 실행한다.')
  process.exit(1)
}
// 위키 페이지 (화면 안에서 읽는다)
const pages = {}
const addPage = (p) => { const f = path.join(root, p); if (fs.existsSync(f) && fs.statSync(f).size < 512 * 1024) pages[p] = fs.readFileSync(f, 'utf8') }
addPage('index.md')
for (const dir of ['menus', 'tables', 'roles', 'docs']) if (fs.existsSync(path.join(root, dir))) for (const f of fs.readdirSync(path.join(root, dir))) if (f.endsWith('.md')) addPage(`${dir}/${f}`)
if (fs.existsSync(path.join(root, 'common.md'))) addPage('common.md') // 공통 페이지
for (const e of edges.values()) delete e.files // 화면에서는 쓰지 않는다
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` // 이 컴퓨터의 날짜 (UTC 날짜가 아니다)
// DB에서 뽑아 넣은 목록 (없어도 된다): 컬럼, 테이블 설명, 선언된 FK. 관계는 조인 조건에서 찾은 것과 합친다.
const raw = loadRaw(root)
for (const n of raw.notes) console.error(n)
const columns = raw.columns
const relations = buildRelations([...nodes.values()].filter((n) => n.type === 'sql'), raw)
// 왼쪽 위에 보일 이름: 담당 범위의 폴더 이름 (설정에 없으면 비운다)
let title = ''
try { const cfg = fs.readFileSync(path.join(root, 'config.local.md'), 'utf8').replace(/\r/g, ''); const sec = (cfg.split(/^## 담당 범위.*$/m)[1] ?? '').split(/^## /m)[0]; const names = [...sec.matchAll(/^\|\s*[A-Z][A-Z0-9]*\s*\|\s*([^|\n]+?)\s*\|/gm)].map((m) => m[1].split(/[\\/]/).filter(Boolean).pop()).filter((x) => x && !/^(경로|---)/.test(x)); title = [...new Set(names)].slice(0, 3).join(' · ') } catch { /* 설정이 없으면 이름 없이 */ }
// 도구가 잇지 못한 곳 (추출 도구가 남긴 목록). 추정 연결은 연결 자체에 이유가 붙어 있으므로 여기서는 잇지 못한 곳만 담는다
const open = fs.existsSync(path.join(root, 'data/skeleton-open.json')) ? load('data/skeleton-open.json').filter((o) => o.kind === 'miss') : []
const data = { title, open, generated: localDate(), nodes: [...nodes.values()], edges: [...edges.values()], pages, columns, tables: raw.tables, relations, links: { savedAt: links.savedAt, edits: links.edits } }
const tpl = fs.readFileSync(path.join(here, 'atlas-template.html'), 'utf8')
if (!tpl.includes('/*__DATA__*/')) { console.error('atlas-template.html 에 데이터 자리가 없다.'); process.exit(1) }
// </script> 로 끊기지 않게 < 를 바꿔 넣는다
const json = JSON.stringify(data).replace(/</g, '\\u003c')
fs.writeFileSync(path.join(root, 'atlas.html'), tpl.replace('/*__DATA__*/', () => json))

const c = (t) => data.nodes.filter((n) => n.type === t).length
const ev = data.edges.filter((e) => !(e.why && !e.manual && e.judged !== 'ok')).length
console.log('== 아틀라스 생성 ==')
console.log(`메뉴 ${c('menu')}, 화면 ${c('screen')}, 컴포넌트 ${c('component')}, API ${c('api')}, 서비스 ${c('service')}, SQL ${c('sql')}, 테이블 ${c('table')}, 역할 ${c('role')}`)
console.log(`연결 ${data.edges.length}개 (확실 ${ev}, 추정 ${data.edges.length - ev}), 잇지 못한 곳 ${open.length}개, 위키 페이지 ${Object.keys(pages).length}개, 파일 크기 ${Math.round(Buffer.byteLength(json) / 1024)}KB`)
console.log(`테이블 관계 ${relations.length}개` + (Object.keys(columns).length ? `, 컬럼 정보: 테이블 ${Object.keys(columns).length}개 (data/raw/columns.csv)` : ''))
console.log('결과: atlas.html — 브라우저로 연다. 이 파일은 위키 폴더 밖으로 내보내지 않는다.')
