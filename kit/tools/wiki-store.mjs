// wiki-store — atlas.json 에 AI 가 확인한 항목·연결을 넣거나, 상태를 본다 (외부 패키지 없음)
// atlas.json 은 손으로 고치지 않는다. Claude 는 넣을 것을 작은 JSON 파일로 쓰고 이 명령으로 넣는다.
//
//   node tools/wiki-store.mjs put <파일.json>   {"nodes":[...], "edges":[...]} 를 verified 에 합친다 (같은 id·같은 연결은 고쳐 쓴다)
//   node tools/wiki-store.mjs status            칸별 개수
//
// 항목: { id, type, name, source, ... }  연결: { from, to, type, source, ... }  — 형식은 CLAUDE.md "데이터" 를 따른다.
import fs from 'node:fs'
import path from 'node:path'
import { loadStore, updateStore, STORE } from './store.mjs'

const root = process.cwd()
const [cmd, file] = process.argv.slice(2)
const fail = (m) => { console.error(m); process.exit(1) }
if (!fs.existsSync(path.join(root, 'config.local.md'))) fail('위키 폴더에서 실행한다. (config.local.md 가 있는 폴더)')

if (cmd === 'put') {
  if (!file || !fs.existsSync(file)) fail('넣을 JSON 파일을 적는다: node tools/wiki-store.mjs put <파일.json>')
  let add
  try { add = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) } catch (e) { fail(`${file}: JSON 형식 오류 — ${e.message}`) }
  const nodes = Array.isArray(add.nodes) ? add.nodes : [], edges = Array.isArray(add.edges) ? add.edges : []
  const bad = [...nodes.filter((n) => !n?.id || !n.type || !n.name || !n.source).map((n) => `항목 ${n?.id ?? '(id 없음)'}: id · type · name · source 는 필수`),
    ...edges.filter((e) => !e?.from || !e.to || !e.type || !e.source).map((e) => `연결 ${e?.from} → ${e?.to}: from · to · type · source 는 필수`)]
  if (bad.length) fail('넣지 않았다:\n' + bad.map((b) => `- ${b}`).join('\n'))
  const key = (e) => `${e.from}|${e.to}|${e.type}`
  let n1 = 0, n2 = 0
  updateStore(root, (d) => {
    for (const n of nodes) { const i = d.verified.nodes.findIndex((x) => x.id === n.id); if (i >= 0) d.verified.nodes[i] = { ...d.verified.nodes[i], ...n }; else d.verified.nodes.push(n); n1++ }
    for (const e of edges) { const i = d.verified.edges.findIndex((x) => key(x) === key(e)); if (i >= 0) d.verified.edges[i] = { ...d.verified.edges[i], ...e }; else d.verified.edges.push(e); n2++ }
  })
  console.log(`${STORE} 에 넣었다: 항목 ${n1}개, 연결 ${n2}개. 넣은 파일은 지워도 된다.`)
} else if (cmd === 'status') {
  let d
  try { d = loadStore(root) } catch (e) { fail(e.message) }
  const rows = [['뽑은 항목 (graph.nodes)', d.graph.nodes.length], ['뽑은 연결 (graph.edges)', d.graph.edges.length], ['잇지 못한 곳 · 추정 (open)', d.open.length],
    ['사람이 고친 것 (edits)', d.edits.items.length], ['판정 (judged)', d.judged.length], ['AI 가 확인한 항목 (verified.nodes)', d.verified.nodes.length],
    ['AI 가 확인한 연결 (verified.edges)', d.verified.edges.length], ['메뉴 정리 에이전트 (agent)', Object.keys(d.agent).filter((k) => !k.startsWith('_')).length], ['메모 (notes)', Object.keys(d.notes).length]]
  console.log(`${STORE} — 키트 ${d.kit || '?'}, 저장 ${d.savedAt || '없음'}`)
  for (const [k, v] of rows) console.log(`- ${k}: ${v}`)
} else {
  fail('명령: put <파일.json> | status')
}
