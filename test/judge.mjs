// wiki-judge 시험 (외부 패키지 없음). 실행: 저장소 폴더에서  node test/judge.mjs
// 진짜 모델 대신 정해진 답을 돌려주는 가짜 모델로, 도구가 확신하지 못한 연결의 판정이
// 근거가 있을 때만 받아들여지고, 뼈대·미결 목록·그림에 맞게 반영되는지 확인한다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-judge-test-'))
let pass = 0, fail = 0
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m) } }
const run = (cwd, args) => new Promise((res) => execFile(process.execPath, args, { cwd, encoding: 'utf8' }, (e, out, err) => res({ code: e ? e.code ?? 1 : 0, out: String(out) + String(err) })))

// ---------- 가짜 모델 ----------
const asked = []
const answer = (p) => {
  const api = p.match(/^API: (\S+ \S+)/m)?.[1]; asked.push(api ?? 'pick')
  if (api === 'GET /api/biz/g/odd') return p.includes('앞의 답은 받아들이지 못했다')
    ? JSON.stringify({ verdict: 'yes', line: 10, quote: 'request.get("/gw2/api/biz/g/odd")', reason: '요청 도구로 그 주소를 부른다' })
    : JSON.stringify({ verdict: 'yes', line: 10, quote: 'axios.get("/없는/글자")', reason: '지어낸 근거' })            // 소스에 없는 글자 → 받아들이지 않고 다시 묻는다
  if (api === 'GET /api/biz/g/two') return JSON.stringify({ verdict: 'no', line: 1, quote: "invoke('/api/biz/g/two')", reason: '등록 요청으로 보인다' }) // 줄 번호가 틀려도 글자가 있으면 받는다
  if (api === 'POST /api/biz/g/two') return '```json\n{"verdict":"unknown"}\n```'
  return JSON.stringify({ api: 'POST /api/biz/b/dup/save', line: 5, quote: 'http.post(`${LIB.API.BIZ}/dup/save`, {})', reason: '이 화면은 b 모듈이다' })
}
const server = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: answer(JSON.parse(b).messages.at(-1).content) } }] })) }) })
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${server.address().port}/v1`

// ---------- 준비 ----------
const wiki = path.join(tmp, 'wiki'), fe = path.join(repo, 'test/variants/fe'), be = path.join(repo, 'test/variants/be')
ok((await run(repo, ['install.mjs', wiki])).code === 0, '설치 실패')
fs.writeFileSync(path.join(wiki, 'config.local.md'), `## 소스 위치\n| 별칭 | 구분 | 경로 |\n|---|---|---|\n| FE | 프론트 | ${fe} |\n| BE | 백엔드 | ${be} |\n\n## 담당 범위\n| 별칭 | 경로 |\n|---|---|\n| FE | src/modules/biz |\n| BE | src/main/java/com/x/biz |\n| BE | src/main/resources/mapper/biz |\n`)
ok((await run(wiki, ['tools/wiki-extract.mjs'])).code === 0, '추출 실패')
const J = (f) => JSON.parse(fs.readFileSync(path.join(wiki, f), 'utf8'))
const G = 'screen:modules/biz/g/views/GPage.vue', O = 'screen:modules/biz/e/views/EOrphanPage.vue', B = 'screen:modules/biz/b/views/BPopup.vue'
const edge = (from, to) => J('data/skeleton-edges.json').find((e) => e.from === from && e.to === to)
const guessN = () => J('data/skeleton-open.json').filter((o) => o.kind === 'guess').length, missN = () => J('data/skeleton-open.json').filter((o) => o.kind === 'miss').length
const g0 = guessN(), m0 = missN()
ok(edge(G, 'api:GET /api/biz/g/odd')?.why && edge(O, 'api:GET /api/biz/g/two')?.why && !edge(B, 'api:POST /api/biz/b/dup/save'), '시험의 전제가 달라졌다')
const srcBefore = fs.readdirSync(path.join(fe, 'src/modules/biz/g/views')).join()

// ---------- 1. 질문 만들기 ----------
console.log('[1] 질문 만들기')
let r = await run(wiki, ['tools/wiki-judge.mjs', 'start'])
ok(r.code === 0 && /질문 4개/.test(r.out), '질문은 4개여야 한다 (화면→API 추정 3, 후보가 있는 잇지 못한 호출 1): ' + r.out.slice(0, 200))
ok(/서비스 쪽·컴포저블 추정 \d+건/.test(r.out), '묻지 않는 것의 수를 알려야 한다')
ok(fs.existsSync(path.join(wiki, 'context/src/FE/src/modules/biz/g/views/GPage.vue')), '필요한 파일의 사본을 가져오지 않았다')
r = await run(wiki, ['tools/wiki-judge.mjs', 'next'])
ok(/API: GET \/api\/biz\/g\/two \(컨트롤러 GradeController\.twoGet\)/.test(r.out) && /  19\| export const oddTwo/.test(r.out) && r.out.includes('주소 문자열만 보고'), '질문에 API, 줄 번호가 붙은 소스, 추정 이유가 있어야 한다')

// ---------- 2. 손으로 답 넣기: 틀린 답은 버린다 ----------
console.log('[2] 답 검사')
fs.writeFileSync(path.join(wiki, 'a.json'), JSON.stringify({ verdict: 'maybe' }))
r = await run(wiki, ['tools/wiki-judge.mjs', 'submit', 'a.json']); ok(/다시 묻는다/.test(r.out), '형식에 없는 판정은 받아들이지 않아야 한다')
fs.writeFileSync(path.join(wiki, 'a.json'), JSON.stringify({ verdict: 'no', line: 1, quote: "invoke('/api/biz/g/two')", reason: '등록 요청으로 보인다' })) // 줄 번호가 틀려도 글자가 있으면 받는다
r = await run(wiki, ['tools/wiki-judge.mjs', 'submit', 'a.json']); ok(/틀리다/.test(r.out), '근거가 소스에 있는 판정은 받아들여야 한다: ' + r.out)

// ---------- 3. 모델로 끝까지 ----------
console.log('[3] 모델로 끝까지')
r = await run(wiki, ['tools/wiki-judge.mjs', 'run', '--url', url, '--model', 'fake'])
ok(r.code === 0 && /맞다 1, 틀리다 1, 이음 1, 가리지 못함 1, 남음 0/.test(r.out) && /반영했다/.test(r.out), '끝까지 가서 판정 수를 알려야 한다: ' + r.out.slice(-300))
ok(edge(G, 'api:GET /api/biz/g/odd')?.judged === 'ok' && edge(G, 'api:GET /api/biz/g/odd').why, '맞다고 본 연결에 표시가 없다 (이유는 남아야 한다)')
ok(edge(O, 'api:GET /api/biz/g/two')?.judged === 'no', '틀리다고 본 연결은 끊지 않고 표시만 해야 한다')
ok(!edge(O, 'api:POST /api/biz/g/two')?.judged, '가리지 못한 연결에는 표시가 없어야 한다')
ok(edge(B, 'api:POST /api/biz/b/dup/save')?.judged === 'add' && !edge(B, 'api:POST /api/biz/dup/save'), '고른 API로만 이어야 한다')
ok(guessN() === g0 - 1 && missN() === m0 - 1, `맞다·이음은 사람이 볼 목록에서 빠져야 한다 (추정 ${g0}→${guessN()}, 잇지 못한 곳 ${m0}→${missN()})`)
ok(J('data/skeleton-open.json').find((o) => o.to === 'api:GET /api/biz/g/two')?.judged === 'no', '틀리다고 본 것은 미결 목록에 표시와 함께 남아야 한다')
ok(/맞다 1, 틀리다 1, 이음 1/.test(fs.readFileSync(path.join(wiki, 'data/skeleton-report.md'), 'utf8')), '보고서에 에이전트 판정 수가 없다')

// ---------- 4. 다시 해도 같다. 사람이 고친 것이 우선한다 ----------
console.log('[4] 다시 실행, 사람의 고침')
const n = asked.length
r = await run(wiki, ['tools/wiki-judge.mjs', 'start']); ok(/남음 1/.test(r.out) || /남음 0/.test(r.out), '다시 시작해도 이미 판정한 것은 다시 묻지 않아야 한다: ' + r.out.slice(0, 160))
r = await run(wiki, ['tools/wiki-judge.mjs', 'run', '--url', url, '--model', 'fake'])
ok(asked.length - n <= 1 && edge(G, 'api:GET /api/biz/g/odd')?.judged === 'ok' && edge(B, 'api:POST /api/biz/b/dup/save')?.judged === 'add', '다시 돌린 뒤 판정이 달라졌다')
fs.writeFileSync(path.join(wiki, 'data/links.json'), JSON.stringify({ version: 1, savedAt: '2026-12-13T00:00:00.000Z', edits: [{ op: 'cut', from: B, to: 'api:POST /api/biz/b/dup/save', type: 'calls' }, { op: 'ok', from: O, to: 'api:GET /api/biz/g/two', type: 'calls' }] }))
ok((await run(wiki, ['tools/wiki-extract.mjs'])).code === 0, '추출 실패')
ok(!edge(B, 'api:POST /api/biz/b/dup/save') && edge(O, 'api:GET /api/biz/g/two')?.manual === 'ok' && !J('data/skeleton-open.json').some((o) => o.to === 'api:GET /api/biz/g/two'), '사람이 끊거나 확인한 것이 에이전트의 판정보다 우선해야 한다')
ok((await run(wiki, ['tools/wiki-atlas.mjs'])).code === 0 && fs.readFileSync(path.join(wiki, 'atlas.html'), 'utf8').includes('"judged":"ok"'), '그림에 판정이 들어가지 않았다')
ok(fs.readdirSync(path.join(fe, 'src/modules/biz/g/views')).join() === srcBefore && !fs.existsSync(path.join(fe, 'agent')), '프로젝트 폴더에 무엇인가 생겼다')

server.close(); if (process.env.KEEP) console.log(tmp); else fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n통과 ${pass}건, 실패 ${fail}건`)
process.exit(fail ? 1 : 0)
