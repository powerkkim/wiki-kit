// wiki-agent 시험 (외부 패키지 없음). 실행: 저장소 폴더에서  node test/agent.mjs
// 진짜 모델 대신, 정해진 답(맞는 답·틀린 답·형식이 깨진 답)을 돌려주는 가짜 모델 서버를 띄워
// 에이전트가 맞는 것만 받아들이고 틀린 것은 버리는지, 끝까지 가서 페이지가 만들어지는지 확인한다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-agent-test-'))
let pass = 0, fail = 0
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m) } }
const run = (cwd, args) => new Promise((res) => execFile(process.execPath, args, { cwd, encoding: 'utf8' }, (e, out, err) => res({ code: e ? e.code ?? 1 : 0, out: String(out) + String(err) })))

// ---------- 가짜 모델 ----------
const seen = [], native = []
const answer = (prompt) => {
  const file = prompt.match(/^파일: (\S+)/m)?.[1] ?? ''
  seen.push(prompt.includes('"actions"') ? 'actions:' + file : prompt.includes('"checks"') ? 'auth:' + file : prompt.includes('"rules"') ? 'rules:' + file : 'summary')
  if (prompt.includes('"actions"') && file.endsWith('ShopOrderListPage.vue')) return JSON.stringify({ actions: [
    { label: '삭제 버튼', line: 9, quote: '@click="remove"', handler: 'remove', api: 'POST /api/shop/order/deleteOrder' },            // 줄 번호가 틀렸다 → 바로잡아 받아들여야 한다
    { label: '조회', line: 2, quote: '@search="search"', handler: 'search', api: 'POST /api/shop/order/getOrderPageList' },
    { label: '엑셀 내려받기', line: 5, quote: '@click="downloadExcel"', handler: 'downloadExcel', api: null },                       // 소스에 없는 글자 → 버려야 한다
    { label: '저장', line: 3, quote: '@click="remove"', handler: 'remove', api: 'POST /api/shop/order/saveOrder' },                  // 이 파일의 API 목록에 없다 → 버려야 한다
  ] })
  if (prompt.includes('"actions"') && file.endsWith('ShopOrderEditPage.vue')) return '```json\n{"actions":[{"label":"저장 버튼","line":1,"quote":"@click=\\"save\\"","handler":"save","api":"POST /api/shop/order/saveOrder"}]}\n```' // 코드 블록에 싸여 있어도 읽어야 한다
  if (prompt.includes('"checks"') && file.endsWith('ShopOrderListPage.vue')) {
    if (!prompt.includes('앞의 답에서 받아들이지 못한 것')) return '권한 검사는 3번째 줄에 있습니다.'  // JSON 이 아니다 → 다시 물어야 한다
    return JSON.stringify({ checks: [{ line: 3, quote: "hasAuth('SHOP_ORDER_DEL')", code: 'SHOP_ORDER_DEL', target: '삭제 버튼' }] })
  }
  if (prompt.includes('"rules"')) return JSON.stringify({ rules: [{ line: 1, quote: 'if (order.isClosed())', rule: '마감된 주문은 저장할 수 없다' }] }) // 지어낸 규칙 → 버려야 한다
  if (prompt.includes('"purpose"')) return JSON.stringify({ purpose: '주문을 조회하고 삭제하며, 등록·상세 화면에서 주문을 저장한다.' })
  return JSON.stringify({ actions: [], checks: [], rules: [] })
}
const server = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    if (req.url !== '/v1/chat/completions' && req.url !== '/api/chat') { res.writeHead(404); return res.end() }
    const j = JSON.parse(b), content = answer(j.messages.at(-1).content)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    if (req.url === '/api/chat') { native.push(j); return res.end(JSON.stringify({ message: { role: 'assistant', content } })) } // Ollama 방식
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }))
  })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${server.address().port}/v1`

// ---------- 준비: 설치, 설정, 추출 ----------
const kit = path.join(tmp, 'wiki-kit'), wiki = path.join(tmp, 'wiki')
fs.cpSync(path.join(repo, 'kit'), path.join(kit, 'kit'), { recursive: true }); fs.copyFileSync(path.join(repo, 'install.mjs'), path.join(kit, 'install.mjs'))
fs.cpSync(path.join(repo, 'sample'), path.join(tmp, 'sample'), { recursive: true })
ok((await run(kit, ['install.mjs', wiki])).code === 0, '설치 실패')
fs.writeFileSync(path.join(wiki, 'config.local.md'), `## 소스 위치\n| 별칭 | 구분 | 경로 |\n|---|---|---|\n| FE | 프론트 | ${path.join(tmp, 'sample/sample-frontend')} |\n| BE | 백엔드 | ${path.join(tmp, 'sample/sample-backend')} |\n\n## 담당 범위\n| 별칭 | 경로 |\n|---|---|\n| FE | src/modules/shop |\n| BE | src/main/java/com/sample/shop |\n| BE | src/main/resources/mapper/shop |\n`)
ok((await run(wiki, ['tools/wiki-extract.mjs'])).code === 0, '추출 실패')
const page = () => fs.readFileSync(path.join(wiki, 'menus/shop-order-list-page.md'), 'utf8')
const lint = async () => (await run(wiki, ['tools/wiki-lint.mjs'])).out

// ---------- 1. 모델 없이: 뼈대만으로 초안 ----------
console.log('[1] 모델 없이 시작')
let r = await run(wiki, ['tools/wiki-agent.mjs', 'start', '전체'])
ok(r.code === 0 && /질문 \d+개 대기/.test(r.out), '시작 실패: ' + r.out.slice(0, 300))
ok(fs.existsSync(path.join(wiki, 'menus/shop-order-list-page.md')) && fs.existsSync(path.join(wiki, 'menus/shop-delivery-list-page.md')), '초안 페이지가 없다')
ok(page().includes('| POST | /api/shop/order/deleteOrder | ShopOrderController.deleteOrder | ShopOrderService.deleteOrder → ShopOrderTxService.deleteOrderTx |'), 'API 표가 뼈대로 채워지지 않았다')
ok(page().includes('TB_SHOP_ORDER_ITEM (W)') && page().includes('| 딸린 화면 | src/modules/shop/order/views/ShopOrderEditPage.vue'), '흐름·화면 표가 채워지지 않았다')
ok(/오류 0건/.test(await lint()), '모델 없이 만든 초안이 점검을 통과하지 못했다')
ok(fs.readFileSync(path.join(wiki, 'index.md'), 'utf8').includes('menus/shop-order-list-page.md'), '목차에 없다')

// ---------- 2. next / submit (사람이나 다른 AI가 답을 넣는 길) ----------
console.log('[2] next, submit')
r = await run(wiki, ['tools/wiki-agent.mjs', 'next'])
ok(r.out.includes('removeOrder( ) 를 부르면 호출된다') && r.out.includes('   3|   <button'), '질문에 소스와 API 목록이 없다')
fs.writeFileSync(path.join(wiki, 'ans.json'), 'JSON 이 아닌 답')
r = await run(wiki, ['tools/wiki-agent.mjs', 'submit', 'ans.json'])
ok(/채택 0건, 버림 1건 — 다시 묻는다/.test(r.out), '깨진 답을 다시 묻지 않았다: ' + r.out)
r = await run(wiki, ['tools/wiki-agent.mjs', 'next'])
ok(r.out.includes('앞의 답에서 받아들이지 못한 것'), '다시 물을 때 이유를 알려주지 않았다')

// ---------- 3. run (가짜 모델로 끝까지) ----------
console.log('[3] run')
r = await run(wiki, ['tools/wiki-agent.mjs', 'run', '--url', url, '--model', 'fake'])
ok(r.code === 0 && /오류 0건/.test(r.out), 'run 실패: ' + r.out.slice(-400))
const p = page()
ok(p.includes('| 삭제 버튼 | remove | POST /api/shop/order/deleteOrder | `FE:src/modules/shop/order/views/ShopOrderListPage.vue:3` |'), '맞는 동작(줄 번호 바로잡기 포함)을 받아들이지 않았다')
ok(p.includes('| 조회 | search | POST /api/shop/order/getOrderPageList |'), '조회 동작이 없다')
ok(p.includes('| 저장 버튼 | save | POST /api/shop/order/saveOrder | `FE:src/modules/shop/order/views/ShopOrderEditPage.vue:1` |'), '코드 블록에 싸인 답을 읽지 못했다')
ok(!p.includes('엑셀') && !p.includes('downloadExcel'), '소스에 없는 동작을 받아들였다')
ok(!/\| 저장 \| remove/.test(p), '목록에 없는 API를 받아들였다')
ok(!p.includes('마감된 주문'), '지어낸 규칙을 받아들였다')
ok(p.includes("| 삭제 버튼 | SHOP_ORDER_DEL |  | `FE:src/modules/shop/order/views/ShopOrderListPage.vue:3` |"), '권한 검사가 없다 (JSON 이 아닌 답 뒤에 다시 물어 받아야 한다)')
ok(p.includes('API(컨트롤러)에서는 권한 검사를 찾지 못했다'), '화면과 API의 권한 차이를 알리지 않았다')
ok(p.includes('주문을 조회하고 삭제하며'), '목적이 없다')
ok(/\| 삭제 버튼 \| ShopOrderListPage\.vue \| POST \/api\/shop\/order\/deleteOrder/.test(p), '흐름 요약의 동작이 채워지지 않았다')
ok(/오류 0건/.test(await lint()), '끝난 뒤 점검 오류')
r = await run(wiki, ['tools/wiki-agent.mjs', 'status'])
ok(/shopOrderListPage: 질문 \d+개 중 (\d+)개 끝/.test(r.out) && !/중 0개 끝/.test(r.out), '상태가 맞지 않다: ' + r.out)

// ---------- 4. 다시 시작해도 이미 받은 답은 다시 묻지 않는다 ----------
console.log('[4] 이어 하기')
const before = seen.length
r = await run(wiki, ['tools/wiki-agent.mjs', 'start', 'shopOrderListPage'])
r = await run(wiki, ['tools/wiki-agent.mjs', 'run', '--url', url, '--model', 'fake'])
ok(seen.length - before === 1 && seen.at(-1) === 'summary', `이미 끝난 질문을 다시 물었다 (${seen.slice(before).join(', ')})`)

// ---------- 4-2. Ollama 방식 주소 (/v1 이 없는 주소): 생각 과정을 끄고 문맥 길이를 보낸다 ----------
r = await run(wiki, ['tools/wiki-agent.mjs', 'start', 'shopOrderListPage'])
r = await run(wiki, ['tools/wiki-agent.mjs', 'run', '--url', url.replace(/\/v1$/, ''), '--model', 'fake'])
ok(r.code === 0 && native.length === 1 && native[0].think === false && native[0].format === 'json' && native[0].options.num_ctx === 8192, 'Ollama 방식 호출이 맞지 않다: ' + JSON.stringify(native[0] ?? r.out.slice(-200)).slice(0, 200))

// ---------- 5. 프로젝트 폴더는 그대로, 모델에 보낸 글에는 사본만 ----------
ok(!fs.existsSync(path.join(tmp, 'sample/sample-frontend/agent')) && !fs.existsSync(path.join(tmp, 'sample/sample-backend/agent')), '소스 폴더에 파일이 생겼다')
r = await run(wiki, ['tools/wiki-agent.mjs', 'run', '--url', 'http://127.0.0.1:1/v1', '--model', 'x'])
ok(r.code === 0, '남은 질문이 없을 때 run 이 실패했다')

server.close()
fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n통과 ${pass}건, 실패 ${fail}건`)
process.exit(fail ? 1 : 0)
