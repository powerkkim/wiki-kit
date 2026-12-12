// wiki-kit 회귀 시험 (외부 패키지 없음). 실행: 저장소 폴더에서  node test/run.mjs
// 가짜 소스(sample/, test/variants/)로 설치 → 추출 → 사본 → 그림 → 점검을 돌려, 기대한 연결이 나오는지 확인한다.
// 줄 끝이 CRLF인 경우(윈도우의 git 기본값)도 같은 기대값으로 한 번 더 돌린다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-kit-test-'))
let fail = 0, pass = 0
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  ✗ ' + msg) } }
const run = (cwd, args) => { try { return { code: 0, out: execFileSync(process.execPath, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } } catch (e) { return { code: e.status ?? 1, out: String(e.stdout ?? '') + String(e.stderr ?? '') } } }
function copyTree(from, to, crlf) {
  fs.mkdirSync(to, { recursive: true })
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name)
    if (e.isDirectory()) copyTree(a, b, crlf)
    else { const buf = fs.readFileSync(a); fs.writeFileSync(b, crlf && !buf.includes(0) ? buf.toString('utf8').replace(/\r\n/g, '\n').replace(/\n/g, '\r\n') : buf) }
  }
}
const CASES = [
  { name: 'claim (샘플 기본)', fe: 'sample/sample-frontend', be: 'sample/sample-backend', scope: [['FE', 'src/modules/claim'], ['BE', 'src/main/java/com/sample/claim'], ['BE', 'src/main/resources/mapper/claim']],
    menus: 2, has: [], not: [], rate: 100 },
  { name: 'shop (변수로 받은 라우트, 지역 객체 주소)', fe: 'sample/sample-frontend', be: 'sample/sample-backend', scope: [['FE', 'src/modules/shop'], ['BE', 'src/main/java/com/sample/shop'], ['BE', 'src/main/resources/mapper/shop']],
    menus: 2, rate: 100, context: 'shopOrderListPage',
    has: ['menu:/app/shop/order>screen:modules/shop/order/views/ShopOrderListPage.vue', 'menu:/app/shop/order>screen:modules/shop/order/views/ShopOrderEditPage.vue',
      'ShopOrderListPage.vue>api:POST /api/shop/order/getOrderPageList', 'ShopOrderListPage.vue>api:POST /api/shop/order/deleteOrder', 'ShopOrderEditPage.vue>api:POST /api/shop/order/getOrderDetail', 'ShopOrderEditPage.vue>api:POST /api/shop/order/saveOrder',
      'DeliveryListPage.vue>api:POST /api/shop/delivery/getDeliveryList', 'ShopOrderListPage.vue>component:modules/shop/order/components/OrderStatusRenderer.vue', 'service:ShopOrderService.saveOrder>service:ShopOrderTxService.saveOrderTx'],
    not: ['ShopOrderListPage.vue>api:POST /api/shop/order/saveOrder', 'ShopOrderEditPage.vue>api:POST /api/shop/order/deleteOrder'] },
  { name: 'variants (여러 작성 방식)', fe: 'test/variants/fe', be: 'test/variants/be', scope: [['FE', 'src/modules/biz'], ['BE', 'src/main/java/com/x/biz'], ['BE', 'src/main/resources/mapper/biz']],
    menus: 4, menuNames: ['에이 목록', 'bList', 'cList', 'dList'], context: '에이 목록',
    has: ['menu:/biz/a>screen:modules/biz/a/views/AEditPage.vue', 'menu:/biz/b>screen:modules/biz/b/views/BPopup.vue', 'menu:/biz/c>screen:modules/biz/c/views/CDetailPage.vue', 'menu:/biz/d>screen:modules/biz/d/views/DListPage.vue',
      'AListPage.vue>api:POST /api/biz/a/getList', 'AListPage.vue>component:modules/biz/a/components/AGrid.vue', 'AGrid.vue>component:modules/biz/a/components/ARenderer.vue',
      'AEditPage.vue>api:POST /api/biz/a/save', 'AEditPage.vue>api:GET /api/biz/a/getDetail/{id}', 'BListPage.vue>api:GET /api/biz/b/list', 'CListPage.vue>api:GET /api/biz/c/list', 'api:POST /api/biz/a/save>service:BizService.save'],
    not: ['AListPage.vue>api:GET /api/biz/a/getDetail/{id}', 'AEditPage.vue>api:DELETE /api/biz/a/remove', 'BListPage.vue>api:POST /api/biz/b/dup/save', 'BPopup.vue>api:POST /api/biz/dup/save', 'BPopup.vue>api:POST /api/biz/b/dup/save'],
    report: ['2개라 고르지 못했다', 'refid="Missing.frag"'], reportNot: ['CommonMapper.paging'] },
]
for (const crlf of [false, true]) {
  const base = path.join(tmp, crlf ? 'crlf' : 'lf'), kit = path.join(base, 'wiki-kit')
  copyTree(path.join(repo, 'kit'), path.join(kit, 'kit'), crlf); fs.copyFileSync(path.join(repo, 'install.mjs'), path.join(kit, 'install.mjs'))
  for (const d of ['sample/sample-frontend', 'sample/sample-backend', 'test/variants/fe', 'test/variants/be']) copyTree(path.join(repo, d), path.join(base, 'src', d), crlf)
  const before = JSON.stringify(listAll(path.join(base, 'src')))
  CASES.forEach((c, i) => {
    console.log(`[${crlf ? 'CRLF' : 'LF'}] ${c.name}`)
    const wiki = path.join(base, 'wiki' + i)
    ok(run(kit, ['install.mjs', wiki]).code === 0, '설치 실패')
    fs.writeFileSync(path.join(wiki, 'config.local.md'), `## 소스 위치\n| 별칭 | 구분 | 경로 |\n|---|---|---|\n| FE | 프론트 | ${path.join(base, 'src', c.fe)} |\n| BE | 백엔드 | ${path.join(base, 'src', c.be)} |\n\n## 담당 범위\n| 별칭 | 경로 |\n|---|---|\n${c.scope.map(([a, p]) => `| ${a} | ${p} |`).join('\n')}\n`.replace(/\n/g, crlf ? '\r\n' : '\n'))
    const ex = run(wiki, ['tools/wiki-extract.mjs'])
    ok(ex.code === 0, '추출 실패: ' + ex.out.slice(0, 300))
    if (ex.code !== 0) return
    const N = JSON.parse(fs.readFileSync(path.join(wiki, 'data/skeleton-nodes.json'), 'utf8')), E = JSON.parse(fs.readFileSync(path.join(wiki, 'data/skeleton-edges.json'), 'utf8'))
    const rep = fs.readFileSync(path.join(wiki, 'data/skeleton-report.md'), 'utf8')
    const mine = N.filter((n) => n.type === 'menu' && !n.outside)
    ok(mine.length === c.menus, `담당 메뉴 ${c.menus}개를 기대했는데 ${mine.length}개`)
    for (const nm of c.menuNames ?? []) ok(mine.some((m) => m.name === nm), `메뉴 이름 없음: ${nm}`)
    const edge = (spec) => { const [f, t] = spec.split('>'); return E.some((e) => e.from.endsWith(f) && e.to === t) }
    for (const h of c.has) ok(edge(h), `연결이 있어야 한다: ${h}`)
    for (const h of c.not) ok(!edge(h), `연결이 없어야 한다: ${h}`)
    if (c.rate) ok(new RegExp(`담당 화면 중 API 호출을 찾은 화면 \\| ${c.rate}%`).test(rep), `화면→API ${c.rate}% 가 아니다`)
    for (const r of c.report ?? []) ok(rep.includes(r), `보고서에 있어야 한다: ${r}`)
    for (const r of c.reportNot ?? []) ok(!rep.includes(r), `보고서에 없어야 한다: ${r}`)
    ok(!/\r/.test(JSON.stringify(N) + JSON.stringify(E)), '데이터에 CR 문자가 섞였다')
    ok(run(wiki, ['tools/wiki-atlas.mjs']).code === 0 && fs.existsSync(path.join(wiki, 'atlas.html')), '그림 생성 실패')
    const lint = run(wiki, ['tools/wiki-lint.mjs']); ok(/오류 0건/.test(lint.out), '점검 오류: ' + lint.out.slice(-200))
    const ag = run(wiki, ['tools/wiki-agent.mjs', 'start', '전체']); ok(ag.code === 0, '에이전트 시작 실패: ' + ag.out.slice(0, 300))
    const l2 = run(wiki, ['tools/wiki-lint.mjs']); ok(/오류 0건/.test(l2.out) && new RegExp(`menus: 전체 ${c.menus} `).test(l2.out), '에이전트가 뼈대로 만든 초안이 점검을 통과하지 못했다: ' + l2.out.slice(0, 400))
    if (c.context) {
      const c1 = run(wiki, ['tools/wiki-context.mjs', c.context]); ok(c1.code === 0 && /볼 파일 \d+개/.test(c1.out), '사본 실패: ' + c1.out.slice(0, 200))
      const n1 = listAll(path.join(wiki, 'context/src')).length
      const c2 = run(wiki, ['tools/wiki-context.mjs', c.context, '--file', 'pom.xml', '--file', 'NoSuchFile.java'])
      ok(c2.code === 1 && c2.out.includes('NoSuchFile.java') && /새로 복사 1개/.test(c2.out), '파일 더하기·없는 파일 알림 실패: ' + c2.out.slice(0, 300))
      const c3 = run(wiki, ['tools/wiki-context.mjs', c.context]); ok(/새로 복사 0개/.test(c3.out) && /직접 더한 것 1개/.test(c3.out), '누적·중복 방지 실패: ' + c3.out.slice(0, 200))
      ok(listAll(path.join(wiki, 'context/src')).length === n1 + 1, '사본 수가 맞지 않다')
      ok(run(wiki, ['tools/wiki-context.mjs', '--file', 'BE:../../x']).code === 1, '소스 위치 밖 경로를 거부하지 않았다')
    }
  })
  ok(JSON.stringify(listAll(path.join(base, 'src'))) === before, '소스 폴더가 바뀌었다 (도구는 읽기만 해야 한다)')
}
function listAll(dir) { const out = []; const st = [dir]; while (st.length) { const d = st.pop(); if (!fs.existsSync(d)) continue; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) st.push(p); else { const s = fs.statSync(p); out.push([path.relative(dir, p), s.size, s.mtimeMs]) } } } return out.sort() }
fs.rmSync(tmp, { recursive: true, force: true })
// 에이전트 시험도 함께 돌린다
{ console.log('[에이전트] test/agent.mjs'); const a = run(repo, ['test/agent.mjs']); const m = a.out.match(/통과 (\d+)건, 실패 (\d+)건/); if (m) { pass += Number(m[1]); fail += Number(m[2]) } else fail++; if (!m || Number(m[2])) console.log(a.out.split('\n').filter((l) => l.includes('✗')).join('\n') || a.out.slice(-300)) }
console.log(`\n통과 ${pass}건, 실패 ${fail}건`)
process.exit(fail ? 1 : 0)
