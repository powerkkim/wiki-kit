// atlas.json 시험 (외부 패키지 없음). 실행: 저장소 폴더에서  node test/store.mjs
// 데이터 원본 하나: 다시 뽑아도 사람 · 판정 · 확인 · 에이전트 · 메모가 남는지, 백업, 예전 파일 옮기기,
// 이전 아틀라스 형식의 표, AI 가 확인한 것 넣기(wiki-store put)를 확인한다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-store-test-'))
let pass = 0, fail = 0
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m) } }
const run = (cwd, args) => { try { return { code: 0, out: execFileSync(process.execPath, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } } catch (e) { return { code: e.status ?? 1, out: String(e.stdout ?? '') + String(e.stderr ?? '') } } }
const fe = path.join(repo, 'test/variants/legacy/fe'), be = path.join(repo, 'test/variants/legacy/be')
const install = (name) => {
  const wiki = path.join(tmp, name)
  run(repo, ['install.mjs', wiki])
  fs.writeFileSync(path.join(wiki, 'config.local.md'), `# 설정\n\n## 소스 위치\n\n| 별칭 | 구분 | 경로 |\n|---|---|---|\n| BE | 백엔드 | ${be} |\n| FE | 프론트엔드 | ${fe} |\n\n## 금지어\n\n- 없음\n`)
  return wiki
}
const A = (wiki) => JSON.parse(fs.readFileSync(path.join(wiki, 'atlas.json'), 'utf8'))

// [1] 처음 뽑기: atlas.json 하나, 이전 아틀라스 형식의 표
console.log('[1] 처음 뽑기')
const w1 = install('w1')
ok(run(w1, ['tools/wiki-extract.mjs']).code === 0, '추출 실패')
let a = A(w1)
ok(a.format === 'wiki-kit atlas' && a.version === 1 && /^v\d/.test(a.kit), 'atlas.json 머리가 없다')
ok(a.graph.nodes.length > 10 && a.graph.edges.length > 10, 'graph 가 비었다')
for (const f of ['data/skeleton-nodes.json', 'data/skeleton-edges.json', 'data/skeleton-open.json', 'data/nodes.json', 'data/edges.json']) ok(!fs.existsSync(path.join(w1, f)), `예전 파일이 생겼다: ${f}`)
ok(fs.existsSync(path.join(w1, 'data/skeleton-report.md')), '보고서가 없다')
const doc = a.screens['DocList.vue']
ok(doc && doc.route === '/doc' && doc.title === '문서 목록', '이전 형식: 화면의 라우트 · 제목')
ok(doc?.apis.includes('GET /api/doc') && doc?.apis.includes('GET /api/code/{grpCd}'), '이전 형식: 화면 아래 컴포넌트가 부르는 API 를 화면에 모으지 않았다: ' + JSON.stringify(doc?.apis))
ok(a.apis['POST /api/sign/{id}/approve']?.svc === 'DocService.approve', '이전 형식: API → 서비스')
ok(a.methods['DocService.list']?.calls.includes('DocMapper.selectDocList'), '이전 형식: 서비스 → SQL')
ok(a.queries['DocMapper.insertDoc']?.op === 'C' && a.queries['DocMapper.insertDoc'].tables.includes('TB_DOC'), '이전 형식: SQL 의 op · 테이블')
ok(a.queries['DocMapper.selectDoc']?.tables.length === 2 && a.queries['DocMapper.selectDoc'].tableOps?.TB_SIGN === 'R', '이전 형식: 테이블별 역할')
ok(a.tables.TB_DOC && a.meta.counts.screens === Object.keys(a.screens).length, '이전 형식: 테이블 · 건수')
ok(Array.isArray(a.meta.unmatched.frontendCalls), '이전 형식: meta.unmatched')
ok(!fs.existsSync(path.join(w1, 'backup')) || !fs.readdirSync(path.join(w1, 'backup')).some((n) => n.startsWith('atlas-')), '처음인데 백업이 생겼다')

// [2] 다시 뽑아도 남는 것
console.log('[2] 다시 뽑아도 남는 것')
a.notes = { 'table:TB_DOC': { text: '문서 마스터', at: '2026-12-20' } }
a.agent = { 'doc-list': { menu: 'menu:/doc', tasks: [] } }
a.judged = [{ op: 'ok', from: 'x', to: 'y', type: 'calls' }]
const S = 'screen:doc/DocDetail.vue'
a.edits = { savedAt: '2026-12-20T00:00:00.000Z', items: [{ op: 'cut', from: S, to: 'api:GET /api/doc/{docNo}', type: 'calls', at: '2026-12-20T00:00:00.000Z' }] }
fs.writeFileSync(path.join(w1, 'atlas.json'), JSON.stringify(a))
fs.mkdirSync(path.join(w1, 'data/raw'), { recursive: true }); fs.writeFileSync(path.join(w1, 'data/raw/roles.csv'), 'role,menu,read\nADMIN,/doc,Y\n')
const put = path.join(tmp, 'put.json')
fs.writeFileSync(put, JSON.stringify({ nodes: [{ id: 'role:ADMIN', type: 'role', name: '관리자', source: 'data/raw/roles.csv' }], edges: [{ from: 'role:ADMIN', to: 'menu:/doc', type: 'grants', source: 'data/raw/roles.csv' }] }))
let r = run(w1, ['tools/wiki-store.mjs', 'put', put])
ok(r.code === 0 && /항목 1개, 연결 1개/.test(r.out), 'wiki-store put: ' + r.out)
fs.writeFileSync(put, JSON.stringify({ nodes: [{ id: 'role:X', type: 'role' }] }))
ok(run(w1, ['tools/wiki-store.mjs', 'put', put]).code !== 0, 'wiki-store put: 필수 칸이 없는데 넣었다')
{ // 상태: 에이전트 칸의 공통 페이지 상태(_common)는 메뉴 수에 넣지 않는다
  const st = A(w1); st.agent = { 'doc-list': { menu: 'menu:/doc', tasks: [] }, _common: { pageSum: 'x' } }; fs.writeFileSync(path.join(w1, 'atlas.json'), JSON.stringify(st))
  const s1 = run(w1, ['tools/wiki-store.mjs', 'status']); ok(s1.code === 0 && /메뉴 정리 에이전트 \(agent\): 1\b/.test(s1.out), '상태의 에이전트 메뉴 수가 맞지 않다: ' + s1.out)
}
ok(run(w1, ['tools/wiki-extract.mjs']).code === 0, '다시 추출 실패')
a = A(w1)
ok(a.notes['table:TB_DOC']?.text === '문서 마스터', '메모가 사라졌다')
ok(a.agent['doc-list'], '에이전트 답이 사라졌다')
ok(a.judged.length === 1, '판정이 사라졌다')
ok(a.verified.nodes.some((n) => n.id === 'role:ADMIN') && a.verified.edges.some((e) => e.type === 'grants'), '확인한 것이 사라졌다')
ok(a.edits.items.length === 1 && !a.graph.edges.some((e) => e.from === S && e.to === 'api:GET /api/doc/{docNo}'), '사람이 끊은 연결이 다시 생겼다')
ok(fs.readdirSync(path.join(w1, 'backup')).some((n) => /^atlas-\d{8}-\d{6}/.test(n)), '백업이 없다')
ok(run(w1, ['tools/wiki-atlas.mjs']).code === 0 && fs.readFileSync(path.join(w1, 'atlas.html'), 'utf8').includes('role:ADMIN'), '그림에 확인한 항목이 없다')
{ const l = run(w1, ['tools/wiki-lint.mjs']); ok(l.code === 0, '점검 실패: ' + l.out.slice(-400)) }

// [3] 백업은 10개까지
console.log('[3] 백업 10개')
for (let i = 0; i < 12; i++) run(w1, ['tools/wiki-extract.mjs'])
ok(fs.readdirSync(path.join(w1, 'backup')).filter((n) => n.startsWith('atlas-')).length === 10, '백업이 10개가 아니다')

// [4] 그림을 파일로 열고 고친 것 (받은 편지함 data/links.json)
console.log('[4] 받은 편지함')
fs.writeFileSync(path.join(w1, 'data/links.json'), JSON.stringify({ version: 1, savedAt: '2026-12-21T00:00:00.000Z', edits: [] }))
ok(run(w1, ['tools/wiki-extract.mjs']).code === 0, '추출 실패')
a = A(w1)
ok(a.edits.items.length === 0 && a.graph.edges.some((e) => e.from === S && e.to === 'api:GET /api/doc/{docNo}'), '받은 편지함의 새 목록을 적용하지 않았다')
ok(!fs.existsSync(path.join(w1, 'data/links.json')) && fs.readdirSync(path.join(w1, 'backup')).some((n) => n.startsWith('links-')), '받은 편지함을 치우지 않았다')
fs.writeFileSync(path.join(w1, 'data/links.json'), JSON.stringify({ version: 1, savedAt: '2000-01-01T00:00:00.000Z', edits: [{ op: 'cut', from: S, to: 'api:GET /api/doc/{docNo}', type: 'calls' }] }))
run(w1, ['tools/wiki-extract.mjs']); a = A(w1)
ok(a.edits.items.length === 0, '오래된 받은 편지함이 새 목록을 덮었다')

// [5] 예전 버전(v0.21) 위키 옮기기
console.log('[5] 예전 파일 옮기기')
const w2 = install('w2')
fs.mkdirSync(path.join(w2, 'data'), { recursive: true }); fs.mkdirSync(path.join(w2, 'agent'))
fs.writeFileSync(path.join(w2, 'data/judged.json'), JSON.stringify({ version: 1, items: [{ op: 'no', from: 'a', to: 'b', type: 'calls' }] }))
fs.writeFileSync(path.join(w2, 'data/nodes.json'), JSON.stringify([{ id: 'role:OLD', type: 'role', name: '예전', source: 'data/raw/r.csv:1' }]))
fs.writeFileSync(path.join(w2, 'data/edges.json'), '[]')
fs.writeFileSync(path.join(w2, 'data/skeleton-nodes.json'), '[]')
fs.writeFileSync(path.join(w2, 'agent/doc-list.json'), JSON.stringify({ menu: 'menu:/doc', tasks: [] }))
fs.writeFileSync(path.join(w2, 'agent/judge.json'), JSON.stringify({ tasks: [] }))
r = run(w2, ['tools/wiki-extract.mjs'])
ok(r.code === 0 && /backup\/legacy-|backup\\legacy-/.test(r.out), '예전 파일을 옮겼다는 안내가 없다: ' + r.out.slice(-300))
a = A(w2)
ok(a.judged.length === 1 && a.verified.nodes[0]?.id === 'role:OLD' && a.agent['doc-list'] && a.judge, '예전 파일의 내용을 옮기지 않았다')
ok(!fs.existsSync(path.join(w2, 'agent')) && !fs.existsSync(path.join(w2, 'data/judged.json')) && !fs.existsSync(path.join(w2, 'data/nodes.json')), '예전 파일을 치우지 않았다')
ok(fs.readdirSync(path.join(w2, 'backup')).some((n) => n.startsWith('legacy-')), '예전 파일 보관 폴더가 없다')

// [6] 깨진 atlas.json 은 덮어쓰지 않는다
console.log('[6] 깨진 atlas.json')
fs.writeFileSync(path.join(w2, 'atlas.json'), '{ 깨진')
r = run(w2, ['tools/wiki-extract.mjs'])
ok(r.code !== 0 && /backup/.test(r.out) && fs.readFileSync(path.join(w2, 'atlas.json'), 'utf8') === '{ 깨진', '깨진 atlas.json 을 덮어썼다: ' + r.out.slice(-200))

fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n통과 ${pass}건, 실패 ${fail}건`)
process.exit(fail ? 1 : 0)
