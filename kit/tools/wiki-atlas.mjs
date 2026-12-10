// wiki-atlas v0.10 — 위키의 연결 데이터를 한 장의 화면(atlas.html)으로 만든다 (외부 패키지 없음)
// 실행: 위키 폴더에서  node tools/wiki-atlas.mjs
// 읽는 것: data/skeleton-nodes.json, data/skeleton-edges.json (자동 추출 후보)
//          data/nodes.json, data/edges.json (확인된 것)
//          index.md, menus/*.md, tables/*.md, roles/*.md (화면 안에서 읽을 위키 페이지)
//          data/raw/columns.csv (있으면. 머리줄: table,column,type,pk,comment — 테이블의 컬럼 정보)
// 쓰는 것: atlas.html 하나. 데이터가 파일 안에 들어 있어 인터넷·서버 없이 브라우저로 바로 열린다.
// atlas.html 에는 위키의 실제 내용이 들어간다. 위키 폴더 밖으로 내보내지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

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
for (const v of [...nodes.values(), ...edges.values()]) delete v.auto

if (!nodes.size) {
  console.error('데이터가 없다. node tools/wiki-extract.mjs 를 먼저 실행한다.')
  process.exit(1)
}
// 위키 페이지 (화면 안에서 읽는다)
const pages = {}
const addPage = (p) => { const f = path.join(root, p); if (fs.existsSync(f) && fs.statSync(f).size < 512 * 1024) pages[p] = fs.readFileSync(f, 'utf8') }
addPage('index.md')
for (const dir of ['menus', 'tables', 'roles']) if (fs.existsSync(path.join(root, dir))) for (const f of fs.readdirSync(path.join(root, dir))) if (f.endsWith('.md')) addPage(`${dir}/${f}`)
for (const e of edges.values()) delete e.files // 화면에서는 쓰지 않는다
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` // 이 컴퓨터의 날짜 (UTC 날짜가 아니다)
// 테이블의 컬럼 정보 (사람이 DB에서 뽑아 넣은 것. 없어도 된다)
const columns = {}
{
  const f = path.join(root, 'data/raw/columns.csv')
  if (fs.existsSync(f)) {
    const rows = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim()).map((l) => { const out = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++ } else if (ch === '"') q = false; else cur += ch } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = '' } else cur += ch } out.push(cur); return out.map((x) => x.trim()) })
    const head = (rows.shift() || []).map((h) => h.toLowerCase()), ix = (k) => head.indexOf(k)
    if (ix('table') < 0 || ix('column') < 0) console.error('data/raw/columns.csv: 머리줄에 table, column 이 있어야 한다. 건너뛴다.')
    else for (const r of rows) { const t = (r[ix('table')] || '').toUpperCase(), c = (r[ix('column')] || '').toUpperCase(); if (t && c) (columns[t] ??= []).push({ name: c, type: r[ix('type')] || '', pk: /^(y|yes|true|1|pk|p)$/i.test(r[ix('pk')] || ''), comment: r[ix('comment')] || '' }) }
  }
}
const data = { generated: localDate(), nodes: [...nodes.values()], edges: [...edges.values()], pages, columns }
const tpl = fs.readFileSync(path.join(here, 'atlas-template.html'), 'utf8')
if (!tpl.includes('/*__DATA__*/')) { console.error('atlas-template.html 에 데이터 자리가 없다.'); process.exit(1) }
// </script> 로 끊기지 않게 < 를 바꿔 넣는다
const json = JSON.stringify(data).replace(/</g, '\\u003c')
fs.writeFileSync(path.join(root, 'atlas.html'), tpl.replace('/*__DATA__*/', () => json))

const c = (t) => data.nodes.filter((n) => n.type === t).length
const ev = data.edges.filter((e) => e.verified).length
console.log('== 아틀라스 생성 ==')
console.log(`메뉴 ${c('menu')}, 화면 ${c('screen')}, 컴포넌트 ${c('component')}, API ${c('api')}, 서비스 ${c('service')}, SQL ${c('sql')}, 테이블 ${c('table')}, 역할 ${c('role')}`)
console.log(`연결 ${data.edges.length}개 (확인됨 ${ev}, 후보 ${data.edges.length - ev}), 위키 페이지 ${Object.keys(pages).length}개, 파일 크기 ${Math.round(Buffer.byteLength(json) / 1024)}KB`)
if (Object.keys(columns).length) console.log(`컬럼 정보: 테이블 ${Object.keys(columns).length}개 (data/raw/columns.csv)`)
console.log('결과: atlas.html — 브라우저로 연다. 이 파일은 위키 폴더 밖으로 내보내지 않는다.')
