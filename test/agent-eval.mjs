// 진짜 모델로 에이전트를 돌려 점수를 낸다 (외부 패키지 없음).
// 실행: 저장소 폴더에서
//   node test/agent-eval.mjs --url http://localhost:11434 --model <모델 이름>     (Ollama. 다른 서버는 …/v1 주소)
// 가짜 소스(sample 의 shop 모듈)를 정리하게 하고, 찾아야 할 사실을 얼마나 찾았는지, 틀린 답을 얼마나 냈는지 센다.
// 틀린 답은 에이전트가 걸러서 페이지에는 들어가지 않는다. 여기서는 모델이 얼마나 쓸 만한지를 본다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null }
const url = opt('--url'), model = opt('--model')
if (!url || !model) { console.error('사용법: node test/agent-eval.mjs --url http://localhost:11434 --model <모델 이름> [--key 키]'); process.exit(1) }
const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-agent-eval-'))
const run = (cwd, a) => { try { return execFileSync(process.execPath, a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }) } catch (e) { return String(e.stdout ?? '') + String(e.stderr ?? '') } }
const kit = path.join(tmp, 'wiki-kit'), wiki = path.join(tmp, 'wiki')
fs.cpSync(path.join(repo, 'kit'), path.join(kit, 'kit'), { recursive: true }); fs.copyFileSync(path.join(repo, 'install.mjs'), path.join(kit, 'install.mjs'))
fs.cpSync(path.join(repo, 'sample'), path.join(tmp, 'sample'), { recursive: true })
run(kit, ['install.mjs', wiki])
fs.writeFileSync(path.join(wiki, 'config.local.md'), `## 소스 위치\n| 별칭 | 구분 | 경로 |\n|---|---|---|\n| FE | 프론트 | ${path.join(tmp, 'sample/sample-frontend')} |\n| BE | 백엔드 | ${path.join(tmp, 'sample/sample-backend')} |\n\n## 담당 범위\n| 별칭 | 경로 |\n|---|---|\n| FE | src/modules/shop |\n| BE | src/main/java/com/sample/shop |\n| BE | src/main/resources/mapper/shop |\n`)
run(wiki, ['tools/wiki-extract.mjs']); run(wiki, ['tools/wiki-agent.mjs', 'start', '전체'])
const t0 = Date.now()
const out = run(wiki, ['tools/wiki-agent.mjs', 'run', '--url', url, '--model', model, ...(opt('--key') ? ['--key', opt('--key')] : [])])
const sec = Math.round((Date.now() - t0) / 1000)
if (/모델을 부르지 못했다/.test(out)) { console.log(out.trim()); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(1) }
const states = fs.readdirSync(path.join(wiki, 'agent')).map((f) => JSON.parse(fs.readFileSync(path.join(wiki, 'agent', f), 'utf8')))
const acc = states.flatMap((s) => s.tasks.flatMap((t) => (t.accepted ?? []).map((a) => ({ ...a, kind: t.kind }))))
const rejected = states.reduce((n, s) => n + s.tasks.reduce((m, t) => m + (t.rejected ?? 0), 0), 0), failed = states.reduce((n, s) => n + s.tasks.filter((t) => t.status === 'failed').length, 0)
// 찾아야 할 것: 어느 화면의 어느 동작이 어느 API를 부르는가, 권한 검사
const GOLD = [
  ['삭제 동작 → deleteOrder', (a) => a.kind === 'actions' && a.api === 'POST /api/shop/order/deleteOrder' && a.ref.endsWith('ShopOrderListPage.vue')],
  ['조회 동작 → getOrderPageList', (a) => a.kind === 'actions' && a.api === 'POST /api/shop/order/getOrderPageList'],
  ['저장 동작 → saveOrder', (a) => a.kind === 'actions' && a.api === 'POST /api/shop/order/saveOrder' && a.ref.endsWith('ShopOrderEditPage.vue')],
  ['배송 조회 → getDeliveryList', (a) => a.kind === 'actions' && a.api === 'POST /api/shop/delivery/getDeliveryList'],
  ['권한 코드 SHOP_ORDER_DEL (화면)', (a) => a.kind === 'auth' && a.code === 'SHOP_ORDER_DEL' && a.line === 3],
  ['목적 설명', (a) => a.kind === 'summary' && a.purpose.length > 10],
]
console.log(`== 모델 평가: ${model} ==`)
let hit = 0
for (const [name, f] of GOLD) { const okk = acc.some(f); if (okk) hit++; console.log(`${okk ? '○' : '✗'} ${name}`) }
const calls = (out.match(/모델 호출 (\d+)번/) ?? [])[1] ?? '?'
console.log(`\n찾은 것 ${hit}/${GOLD.length}, 채택 ${acc.length}건, 버린 답 ${rejected}건, 끝내 답을 못 받은 질문 ${failed}개, 모델 호출 ${calls}번, ${sec}초`)
console.log(run(wiki, ['tools/wiki-lint.mjs']).split('\n').slice(2, 3).join(''))
console.log(`\n만들어진 페이지를 보려면: ${path.join(wiki, 'menus')}  (이 임시 폴더는 지우지 않았다)`)
