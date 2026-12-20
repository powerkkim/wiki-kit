// wiki-kit 회귀 시험 (외부 패키지 없음). 실행: 저장소 폴더에서  node test/run.mjs
// 가짜 소스(sample/, test/variants/)로 설치 → 추출 → 사본 → 그림 → 점검을 돌려, 기대한 연결이 나오는지 확인한다.
// 줄 끝이 CRLF인 경우(윈도우의 git 기본값)도 같은 기대값으로 한 번 더 돌린다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-kit-test-'))
if (process.env.KEEP) console.log("임시 폴더:", tmp)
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
  { name: '담당 범위 없이 전체', fe: 'sample/sample-frontend', be: 'sample/sample-backend', scope: [], menus: 7, has: [], not: [], idNot: ['menu:@layouts/MainLayout', 'menu:@App', 'screen:layouts/MainLayout.vue'] },
  { name: 'shop (변수로 받은 라우트, 지역 객체 주소)', fe: 'sample/sample-frontend', be: 'sample/sample-backend', scope: [['FE', 'src/modules/shop'], ['BE', 'src/main/java/com/sample/shop'], ['BE', 'src/main/resources/mapper/shop']],
    menus: 2, rate: 100, context: 'shopOrderListPage',
    has: ['menu:/app/shop/order>screen:modules/shop/order/views/ShopOrderListPage.vue', 'menu:/app/shop/order>screen:modules/shop/order/views/ShopOrderEditPage.vue',
      'ShopOrderListPage.vue>api:POST /api/shop/order/getOrderPageList', 'ShopOrderListPage.vue>api:POST /api/shop/order/deleteOrder', 'ShopOrderEditPage.vue>api:POST /api/shop/order/getOrderDetail', 'ShopOrderEditPage.vue>api:POST /api/shop/order/saveOrder',
      'DeliveryListPage.vue>api:POST /api/shop/delivery/getDeliveryList', 'ShopOrderListPage.vue>component:modules/shop/order/components/OrderStatusRenderer.vue', 'service:ShopOrderService.saveOrder>service:ShopOrderTxService.saveOrderTx'],
    not: ['ShopOrderListPage.vue>api:POST /api/shop/order/saveOrder', 'ShopOrderEditPage.vue>api:POST /api/shop/order/deleteOrder'] },
  { name: 'variants (여러 작성 방식)', fe: 'test/variants/fe', be: 'test/variants/be', scope: [['FE', 'src/modules/biz'], ['BE', 'src/main/java/com/x/biz'], ['BE', 'src/main/resources/mapper/biz']],
    menus: 8, menuNames: ['에이 목록', 'bList', 'cList', 'dList', 'e/EOrphanPage', '재고 화면', 'g/GPage', 'h/HHome'], context: '에이 목록',
    noRoute: ['menu:@modules/biz/e/views/EOrphanPage>screen:modules/biz/e/views/EOrphanPage.vue', 'menu:@modules/biz/e/views/stock>screen:modules/biz/e/views/stock/index.vue'],
    has: ['menu:/biz/a>screen:modules/biz/a/views/AEditPage.vue', 'menu:/biz/b>screen:modules/biz/b/views/BPopup.vue', 'menu:/biz/c>screen:modules/biz/c/views/CDetailPage.vue', 'menu:/biz/d>screen:modules/biz/d/views/DListPage.vue',
      'AListPage.vue>api:POST /api/biz/a/getList', 'AListPage.vue>component:modules/biz/a/components/AGrid.vue', 'AGrid.vue>component:modules/biz/a/components/ARenderer.vue',
      'AEditPage.vue>api:POST /api/biz/a/save', 'AEditPage.vue>api:GET /api/biz/a/getDetail/{id}', 'BListPage.vue>api:GET /api/biz/b/list', 'CListPage.vue>api:GET /api/biz/c/list', 'CListPage.vue>api:POST /api/biz/a/save', 'CListPage.vue>api:POST /api/biz/a/getList', 'CListPage.vue>api:GET /api/biz/b/list', 'CListPage.vue>api:PUT /api/biz/c/edit', 'DListPage.vue>api:PUT /api/biz/c/edit', 'CListPage.vue>api:POST /api/biz/c/avatar', 'CListPage.vue>api:POST /api/biz/b/dup/save', 'CListPage.vue>api:DELETE /api/biz/a/remove', 'CListPage.vue>api:GET /api/biz/a/getDetail/{id}', 'DListPage.vue>api:GET /api/biz/c/{id}', 'DListPage.vue>api:POST /api/biz/c/avatar', 'DListPage.vue>api:GET /api/biz/c/list', 'DListPage.vue>api:POST /api/biz/b/update/status/{id}', 'api:POST /api/biz/b/update/status/{id}>service:BizService.save', 'DListPage.vue>api:POST /api/biz/a/save', 'DListPage.vue>api:DELETE /api/biz/a/remove', 'api:POST /api/biz/a/save>service:BizService.save'],
    not: ['EOrphanPage.vue>api:GET /api/biz/b/list', 'EOrphanPage.vue>api:POST /api/biz/b/dup/save', 'EOrphanPage.vue>api:GET /api/biz/c/{id}', 'api:POST /api/biz/b/update/{id}>service:BizService.save', 'AListPage.vue>api:GET /api/biz/a/getDetail/{id}', 'AEditPage.vue>api:DELETE /api/biz/a/remove', 'BListPage.vue>api:POST /api/biz/b/dup/save', 'BPopup.vue>api:POST /api/biz/dup/save', 'BPopup.vue>api:POST /api/biz/b/dup/save'],
    report: ['2개라 고르지 못했다', 'refid="Missing.frag"'], reportNot: ['CommonMapper.paging'],
    joins: ['TB_CUST.ID=TB_ORD.CUST_ID', 'TB_ORD.ID=TB_ORD_ITEM.ORD_ID', 'TB_DEPT.DEPT_CD=TB_ORD.DEPT_CD', 'TB_FILE.FILE_GRP_ID=TB_ORD.FILE_GRP_ID', 'TB_CUST.GRADE_CD=TB_GRADE.CD', 'TB_MEMO.CUST_ID=TB_VIP.ID',
      'TB_ORD.REG_ID=TB_USER.USER_ID', 'TB_CODE.CD=TB_ORD.ST', 'TB_CODE.GRP=TB_ORD.KIND', 'TB_DEPT.DEPT_CD=TB_DEPT.UP_DEPT_CD', 'TB_ORD.ID=TB_SHIP.ORD_ID', 'TB_ORD.ID=TB_PAY.ORD_ID',
      'TB_REF.XA_ID=TB_XA.ID', 'TB_REF.XB_ID=TB_XB.ID', 'TB_MAIN.ID=TB_SUB.MAIN_ID', 'TB_NAME.ID=TB_SUB.NAME_ID', 'TB_ORD.ID=TB_TAG.ORD_ID', 'TB_CD_A.ID=TB_CD_B.A_ID', 'TB_MG_S.T_ID=TB_MG_T.ID', 'TB_UP_A.B_ID=TB_UP_B.ID', 'TB_UP_C.ID=TB_UP_D.C_ID', 'TB_NA_A.B_ID=TB_NA_B.ID', 'TB_NA_S.T_ID=TB_NA_T.ID'],
    loose: ['EOrphanPage.vue>api:POST /api/biz/a/getList', 'EOrphanPage.vue>api:POST /api/biz/a/save', 'EOrphanPage.vue>api:GET /api/biz/a/getDetail/{id}', 'EOrphanPage.vue>api:DELETE /api/biz/a/remove', 'EOrphanPage.vue>api:POST /api/biz/c/avatar', 'EOrphanPage.vue>api:PUT /api/biz/c/edit', 'EOrphanPage.vue>api:GET /api/biz/g/two', 'EOrphanPage.vue>api:POST /api/biz/g/two'],
    looseNot: ['CListPage.vue>api:POST /api/biz/a/save', 'EOrphanPage.vue>api:GET /api/biz/c/list', 'AListPage.vue>api:POST /api/biz/a/getList'],
    // 등급: 양 끝이 하나로 정해진 연결은 확실, 아니면 이유와 함께 추정
    guess: ['api:GET /api/biz/g/pay>service:PayGate.pay=구현 클래스가 2개', 'service:OverSvc.calc>sql:BizMapper.updateOne=이름이 같고 하는 일이 다름',
      'GPage.vue>api:GET /api/biz/g/odd=주소의 뒷부분만 같다', 'EOrphanPage.vue>api:GET /api/biz/g/two=주소 문자열만 보고', 'EOrphanPage.vue>api:POST /api/biz/g/two=주소 문자열만 보고',
      'service:PayGate.pay>sql:BizMapper.selectList=구현 클래스가 2개', 'service:PayGate.pay>sql:BizMapper.updateOne=구현 클래스가 2개'],
    srcOf: ['service:PayGate.pay=PayGate.java'],
    sure: ['api:GET /api/biz/g/one>service:OneGate.run', 'api:GET /api/biz/g/over>service:OverSvc.calc', 'service:OverSvc.same>sql:BizMapper.selectList', 'service:OverSvc.calc>sql:BizMapper.selectList', 'GPage.vue>api:GET /api/biz/g/pay', 'GPage.vue>api:GET /api/biz/g/one', 'GPage.vue>api:GET /api/biz/g/over', 'GPage.vue>api:GET /api/biz/g/same', 'EOrphanPage.vue>api:POST /api/biz/a/save',
      'AListPage.vue>api:POST /api/biz/a/getList', 'menu:/biz/a>screen:modules/biz/a/views/AEditPage.vue', 'service:BizService.list>sql:BizMapper.selectList'],
    open: ['RelMapper.dynTable', '2개라 고르지 못했다'], openNot: ['RelMapper.dynWhere'],
    // 과연결: 화면이 컴포저블에서 꺼내 쓴 함수의 API만 잇는다 (회사 보고 2026-12-14). H 는 바깥 컴포저블이 안쪽 컴포저블을 통째로 받아 쓰는 구조
    over: ['HListPage.vue>api:POST /api/biz/h/remove', 'HEditPage.vue>api:POST /api/biz/h/save', 'HAliasPage.vue>api:POST /api/biz/h/remove', 'HSpreadPage.vue>api:POST /api/biz/h/list',
      'H2DeepPage.vue>api:POST /api/biz/h/remove', 'H2ObjPage.vue>api:POST /api/biz/h/list', 'H2PickPage.vue>api:POST /api/biz/h/audit', 'H2WritePage.vue>api:POST /api/biz/h/save', 'H2StorePage.vue>api:POST /api/biz/h/save', 'H2StorePage.vue>api:POST /api/biz/h/audit'], // 저장소의 동작이 this 로 다른 동작을 부른다(오픈소스에서 찾은 형태). 세 단계, 객체 API, 풀어서 받기, 함수 선언
    overNot: ['H2StorePage.vue>api:POST /api/biz/h/list', 'H2DeepPage.vue>api:POST /api/biz/h/save', 'H2DeepPage.vue>api:POST /api/biz/h/list', 'H2DeepPage.vue>api:POST /api/biz/h/audit', 'H2ObjPage.vue>api:POST /api/biz/h/save', 'H2ObjPage.vue>api:POST /api/biz/h/audit', 'H2PickPage.vue>api:POST /api/biz/h/save', 'H2PickPage.vue>api:POST /api/biz/h/list', 'H2WritePage.vue>api:POST /api/biz/h/audit', 'H2WritePage.vue>api:POST /api/biz/h/remove',
      'HListPage.vue>api:POST /api/biz/h/save', 'HListPage.vue>api:POST /api/biz/h/list', 'HListPage.vue>api:POST /api/biz/h/audit', 'HEditPage.vue>api:POST /api/biz/h/remove', 'HEditPage.vue>api:POST /api/biz/h/list', 'HEditPage.vue>api:POST /api/biz/h/audit',
      'HAliasPage.vue>api:POST /api/biz/h/save', 'HSpreadPage.vue>api:POST /api/biz/h/save', 'HSpreadPage.vue>api:POST /api/biz/h/remove', 'HSpreadPage.vue>api:POST /api/biz/h/audit'],
    // 좁히지 못하는 형태는 연결을 끊지 않고 모두 이은 뒤 추정으로 매긴다
    wide: ['HStatePage.vue>api:POST /api/biz/h/list', 'HSyncPage.vue>api:POST /api/biz/h/list', 'HSyncPage.vue>api:POST /api/biz/h/audit'],
    ops: ['RelMapper.insKey=insert', 'RelMapper.mergeUsing=merge', 'RelMapper.ansi=select'],
    fns: ['CListPage.vue>api:GET /api/biz/b/list=wrapB', 'CListPage.vue>api:POST /api/biz/b/dup/save=delWrap', 'CListPage.vue>api:POST /api/biz/a/getList=saveOrUpdate', 'CListPage.vue>api:POST /api/biz/c/avatar=exp'],
    tables: ['TB_CD_A', 'TB_CD_B', 'TB_MG_S', 'TB_MG_T', 'TB_NA_B', 'TB_NA_S'], tablesNot: ['RECENT', 'C'], writes: ['RelMapper.updJoin>TB_UP_C.NM'],
    joinsNot: ['TB_REF.XA_ID=TB_XB.ID', 'TB_REF.XB_ID=TB_XA.ID', 'TB_MAIN.ID=TB_SUB.NAME_ID', 'TB_NAME.ID=TB_SUB.MAIN_ID', 'TB_ORD.AMT=TB_ORD.TAX', 'RECENT.CUST_ID=TB_CUST.ID', 'TB_CUST.ID=TB_ORD.ID', 'TB_MG_S.NM=TB_MG_T.NM', 'TB_UP_A.B_NM=TB_UP_B.NM'],
    joinCount: 23, colsNot: ['TB_ORD.RECENT', 'TB_ORD.TB_CUST', 'TB_ORD.C', 'TB_NA_A.B'], raw: true },
  { name: 'legacy (이전 atlas 예제와 같은 작성 방식: axios 기본 주소, 한 줄 객체 내보내기, 컴포저블)', fe: 'test/variants/legacy/fe', be: 'test/variants/legacy/be', scope: [],
    menus: 2, menuNames: ['문서 목록', '문서 상세'], rate: 100,
    has: ['DocList.vue>api:GET /api/doc', 'CodeSelect.vue>api:GET /api/code/{grpCd}', 'DocForm.vue>api:POST /api/doc', 'DocDetail.vue>api:GET /api/doc/{docNo}', 'DocDetail.vue>api:POST /api/sign/{id}/approve', 'DocList.vue>component:components/common/CodeSelect.vue'],
    sure: ['DocList.vue>api:GET /api/doc', 'DocForm.vue>api:POST /api/doc', 'DocDetail.vue>api:POST /api/sign/{id}/approve', 'CodeSelect.vue>api:GET /api/code/{grpCd}'],
    not: ['DocDetail.vue>api:POST /api/sign/{id}/reject', 'DocList.vue>api:POST /api/doc'], report: ['프론트 기본 주소 | /api'] },
  { name: 'legacy, 메뉴 방식 단순 (라우트 하나 = 메뉴 하나)', fe: 'test/variants/legacy/fe', be: 'test/variants/legacy/be', scope: [], config: '## 메뉴 방식\n\n- 단순\n',
    menus: 3, menuNames: ['문서 목록', '문서 작성', '문서 상세'], rate: 100, has: ['menu:/doc/new>screen:doc/DocForm.vue'], not: [] },
]
for (const crlf of [false, true]) {
  const base = path.join(tmp, crlf ? 'crlf' : 'lf'), kit = path.join(base, 'wiki-kit')
  copyTree(path.join(repo, 'kit'), path.join(kit, 'kit'), crlf); fs.copyFileSync(path.join(repo, 'install.mjs'), path.join(kit, 'install.mjs'))
  for (const d of ['sample/sample-frontend', 'sample/sample-backend', 'test/variants/fe', 'test/variants/be', 'test/variants/legacy/fe', 'test/variants/legacy/be']) copyTree(path.join(repo, d), path.join(base, 'src', d), crlf)
  const before = JSON.stringify(listAll(path.join(base, 'src')))
  CASES.forEach((c, i) => {
    console.log(`[${crlf ? 'CRLF' : 'LF'}] ${c.name}`)
    const wiki = path.join(base, 'wiki' + i)
    ok(run(kit, ['install.mjs', wiki]).code === 0, '설치 실패')
    if (i === 0) for (const f of ['README.md', 'oracle.sql', 'postgresql.sql', 'mysql.sql', 'sqlserver.sql']) { // 테이블 정의서를 뽑는 쿼리: 설치되고, 세 개씩 있고, 조회만 한다
      const fp = path.join(wiki, 'sql', f), t = fs.existsSync(fp) ? fs.readFileSync(fp, 'utf8') : ''
      ok(t.length > 0, `sql/${f} 이 설치되지 않았다`)
      if (f.endsWith('.sql')) { const code = t.replace(/--[^\n]*/g, ''); ok((code.match(/;/g) || []).length === 3 && !/\b(INSERT|UPDATE|DELETE|MERGE|DROP|ALTER|CREATE|TRUNCATE|GRANT|EXEC)\b/i.test(code), `sql/${f}: 쿼리가 3개가 아니거나 조회가 아닌 문장이 있다`) }
    }
    fs.writeFileSync(path.join(wiki, 'config.local.md'), `## 소스 위치\n| 별칭 | 구분 | 경로 |\n|---|---|---|\n| FE | 프론트 | ${path.join(base, 'src', c.fe)} |\n| BE | 백엔드 | ${path.join(base, 'src', c.be)} |\n\n## 담당 범위\n| 별칭 | 경로 |\n|---|---|\n${c.scope.map(([a, p]) => `| ${a} | ${p} |`).join('\n')}\n${c.config ? '\n' + c.config : ''}`.replace(/\n/g, crlf ? '\r\n' : '\n'))
    if (c.noRoute) { fs.mkdirSync(path.join(wiki, 'data/raw'), { recursive: true }); fs.writeFileSync(path.join(wiki, 'data/raw/menus.csv'), ['route,name,component', '/biz/a,에이 목록,', ',재고 화면,e/views/stock/index', ''].join(crlf ? '\r\n' : '\n')) } // 메뉴가 DB에 있는 경우: 화면 파일로 이름을 준다
    if (c.raw) { // DB에서 뽑아 넣는 파일: 엑셀로 저장한 것(CP949, 따옴표 안의 줄바꿈)과 다른 구분자·머리줄 이름도 읽어야 한다
      const raw = path.join(wiki, 'data/raw'); fs.mkdirSync(raw, { recursive: true })
      const nl = crlf ? '\r\n' : '\n'
      fs.writeFileSync(path.join(raw, 'columns.csv'), Buffer.concat([Buffer.from(['TABLE_NAME,COLUMN_NAME,DATA_TYPE,PK,COMMENTS', 'TB_ORD,ID,NUMBER(10),Y,"'].join(nl)), Buffer.from([0xc1, 0xd6, 0xb9, 0xae]), Buffer.from(['', 'ID, key"', 'TB_ORD,CUST_ID,NUMBER(10),,', 'TB_CUST,ID,NUMBER(10),Y,', 'tb_ord_item,ord_id,NUMBER(10),Y,', 'tb_ord_item,seq,NUMBER(3),Y,', 'TB_PAY,ORD_ID,NUMBER(10),Y,', ''].join(nl))]))
      fs.writeFileSync(path.join(raw, 'fk.csv'), ['table_name\tcolumn_name\tref_table\tref_column\tname', 'TB_ORD\tCUST_ID\tTB_CUST\tID\tFK_ORD_CUST', 'TB_ORD\tWH_ID\tTB_WH\tID\tFK_ORD_WH', ''].join(nl))
      fs.writeFileSync(path.join(raw, 'tables.csv'), '\uFEFF' + ['table;comment', 'TB_ORD;주문 머리', ''].join(nl))
    }
    const ex = run(wiki, ['tools/wiki-extract.mjs'])
    ok(ex.code === 0, '추출 실패: ' + ex.out.slice(0, 300))
    if (ex.code !== 0) return
    const N = JSON.parse(fs.readFileSync(path.join(wiki, 'atlas.json'), 'utf8')).graph.nodes, E = JSON.parse(fs.readFileSync(path.join(wiki, 'atlas.json'), 'utf8')).graph.edges
    const rep = fs.readFileSync(path.join(wiki, 'data/skeleton-report.md'), 'utf8')
    const mine = N.filter((n) => n.type === 'menu' && !n.outside)
    ok(mine.length === c.menus, `담당 메뉴 ${c.menus}개를 기대했는데 ${mine.length}개`)
    for (const nm of c.menuNames ?? []) ok(mine.some((m) => m.name === nm), `메뉴 이름 없음: ${nm}`)
    const edge = (spec) => { const [f, t] = spec.split('>'); return E.some((e) => e.from.endsWith(f) && e.to === t) }
    for (const x of c.idNot ?? []) ok(!N.some((n) => n.id === x), `틀(레이아웃)이나 앱 파일은 화면 항목이 아니다: ${x}`)
    for (const h of c.has) ok(edge(h), `연결이 있어야 한다: ${h}`)
    const edgeOf = (h) => { const [f, to] = h.split('>'); return E.find((e) => (e.from === f || e.from.endsWith('/' + f)) && e.to === to) }
    for (const x of c.guess ?? []) { const [h, w] = x.split('='); ok(edgeOf(h)?.why?.includes(w), `추정 등급과 이유가 붙어야 한다: ${x} (지금: ${edgeOf(h) ? edgeOf(h).why ?? '확실' : '연결 없음'})`) }
    for (const h of c.over ?? []) ok(edgeOf(h) && !edgeOf(h).why, `꺼내 쓴 함수의 API는 확실한 연결로 있어야 한다: ${h} (지금: ${edgeOf(h) ? edgeOf(h).why : '연결 없음'})`)
    for (const h of c.overNot ?? []) ok(!edgeOf(h), `꺼내 쓰지 않은 함수의 API가 이어졌다 (과연결): ${h}`)
    for (const h of c.wide ?? []) ok(edgeOf(h)?.why?.includes('좁히지 못'), `좁히지 못한 연결은 있어야 하고 추정이어야 한다: ${h} (지금: ${edgeOf(h) ? edgeOf(h).why ?? '확실' : '연결 없음'})`)
    for (const x of c.srcOf ?? []) { const [id, f] = x.split('='); ok(N.find((n) => n.id === id)?.source.includes(f), `구현이 여럿인 서비스의 출처는 인터페이스여야 한다: ${x} (지금: ${N.find((n) => n.id === id)?.source})`) }
    for (const h of c.sure ?? []) ok(edgeOf(h) && !edgeOf(h).why, `확실한 연결에는 추정 이유가 없어야 한다: ${h} (지금: ${edgeOf(h) ? edgeOf(h).why : '연결 없음'})`)
    if (c.guess) {
      const open = JSON.parse(fs.readFileSync(path.join(wiki, 'atlas.json'), 'utf8')).open, g = E.filter((e) => e.why && !e.manual && !N.find((n) => n.id === e.from)?.outside)
      ok(open.filter((o) => o.kind === 'guess').length === g.length && open.filter((o) => o.kind === 'guess').every((o) => o.why && o.at && o.from && o.to), '미결 목록의 추정 연결 수가 뼈대와 다르거나 이유·위치가 빠졌다')
      for (const w of c.open ?? []) ok(open.some((o) => o.kind === 'miss' && o.text.includes(w) && o.at), `미결 목록에 잇지 못한 곳이 위치와 함께 있어야 한다: ${w}`)
      for (const w of c.openNot ?? []) ok(!open.some((o) => (o.text ?? '').includes(w)), `미결 목록에 없어야 한다: ${w}`)
      ok(new RegExp(`\\| 추정 \\| ${g.length} \\|`).test(rep) && /\| 확실 \| \d+ \(\d+(\.\d)?%\)/.test(rep), '보고서에 등급별 수가 없다')
    }
    for (const h of c.loose ?? []) ok(edgeOf(h)?.loose === true, `호출 형태를 몰라도 주소 문자열로 이어져야 한다 (추정 표시): ${h} (지금: ${edgeOf(h) ? '추정 표시 없음' : '연결 없음'})`)
    for (const h of c.looseNot ?? []) ok(edgeOf(h) && !edgeOf(h).loose, `정밀하게 읽은 연결은 추정 표시가 없어야 한다: ${h}`)
    if (c.loose) ok(new RegExp(`주소 문자열로 이은 연결 \\| ${c.loose.length}`).test(rep), '보고서에 주소 문자열로 이은 연결 수가 없다')
    for (const x of c.fns ?? []) { const [h, fn] = x.split('='), [f, to] = h.split('>'); const e = E.find((e) => (e.from === f || e.from.endsWith('/' + f)) && e.to === to); ok(e?.fn === fn, `화면이 부르는 함수 이름이 붙어야 한다: ${x} (지금: ${e?.fn})`) }
    for (const h of c.noRoute ?? []) { const [m] = h.split('>'); ok(edge(h) && N.find((n) => n.id === m)?.noRoute === true && N.find((n) => n.id === m)?.route === undefined, `라우트에 없는 화면이 화면 단위 항목으로 들어가야 한다: ${h}`) }
    if (c.noRoute) { ok(/## 경고 \(0건\)/.test(rep), '라우트에 없는 화면이 있다고 경고(진행을 막는 것)로 올리면 안 된다'); ok(/## 알림 \(1건\)/.test(rep) && /라우트에 없는 담당 화면 4개/.test(rep), '보고서의 알림에 라우트 없는 화면 수가 없다'); ok(/담당 화면 중 메뉴\(라우트\)에서 닿는 화면 \| 64% \(7\/11\)/.test(rep), '라우트로 닿는 화면 비율은 라우트 없는 항목을 빼고 세어야 한다: ' + (rep.match(/담당 화면 중 메뉴.*$/m) || [''])[0]) }
    for (const h of c.not) ok(!edge(h), `연결이 없어야 한다: ${h}`)
    if (c.rate) ok(new RegExp(`담당 화면 중 API 호출을 찾은 화면 \\| ${c.rate}%`).test(rep), `화면→API ${c.rate}% 가 아니다`)
    for (const r of c.report ?? []) ok(rep.includes(r), `보고서에 있어야 한다: ${r}`)
    for (const r of c.reportNot ?? []) ok(!rep.includes(r), `보고서에 없어야 한다: ${r}`)
    ok(!/\r/.test(JSON.stringify(N) + JSON.stringify(E)), '데이터에 CR 문자가 섞였다')
    if (c.joins) {
      const J = new Set(N.filter((n) => n.type === 'sql').flatMap((n) => (n.joins || []).map((j) => j.join('='))))
      for (const j of c.joins) ok(J.has(j), `관계가 있어야 한다: ${j}`)
      for (const j of c.joinsNot) ok(!J.has(j), `관계가 없어야 한다: ${j}`)
      for (const t of c.tablesNot ?? []) ok(!N.some((n) => n.id === 'table:' + t), `테이블이 아니다 (WITH 이름이나 별칭): ${t}`)
      for (const w of c.writes ?? []) { const [q, tc] = w.split('>'), [t, col] = tc.split('.'); const n = N.find((x) => x.type === 'sql' && x.name === q); ok(n?.cols?.[t]?.w?.includes(col) && E.some((e) => e.from === n.id && e.to === 'table:' + t && e.type === 'writes'), `값을 쓰는 컬럼으로 잡혀야 한다: ${w}`) }
      for (const x of c.colsNot ?? []) { const [t, col] = x.split('.'); ok(!N.some((n) => n.type === 'sql' && [...(n.cols?.[t]?.r ?? []), ...(n.cols?.[t]?.w ?? [])].includes(col)), `컬럼이 아니다: ${x}`) }
      for (const x of c.ops ?? []) { const [q, op] = x.split('='); ok(N.find((n) => n.type === 'sql' && n.name === q)?.op === op, `SQL의 종류가 맞아야 한다: ${x} (지금: ${N.find((n) => n.type === 'sql' && n.name === q)?.op})`) }
      for (const t of c.tables ?? []) ok(E.some((e) => e.to === 'table:' + t && e.from.startsWith('sql:')), `SQL이 쓰는 테이블로 잡혀야 한다: ${t}`)
      ok(J.size === c.joinCount, `관계 ${c.joinCount}개를 기대했는데 ${J.size}개: ${[...J].filter((j) => !c.joins.includes(j)).join(', ')}`)
      const rc = path.join(wiki, 'data/skeleton-relations.csv'), rel = fs.existsSync(rc) ? fs.readFileSync(rc, 'utf8') : ''
      ok(rel.startsWith('table,column,ref_table,ref_column,direction,basis,sql_count,sql_examples'), '관계 목록 파일(data/skeleton-relations.csv)이 없거나 머리줄이 다르다')
      const line = (re) => rel.split(/\r?\n/).some((l) => re.test(l))
      ok(line(/^TB_ORD,CUST_ID,TB_CUST,ID,fk,db\+join,1,/), 'DB에 선언되고 조인에도 나온 관계: ' + rel.slice(0, 300))
      ok(line(/^TB_ORD,WH_ID,TB_WH,ID,fk,db,0,/), 'DB에만 선언된 관계가 빠졌다')
      ok(line(/^TB_ORD_ITEM,ORD_ID,TB_ORD,ID,fk,join,1,/), '기본 키로 방향을 정한 관계(자식→부모)가 아니다')
      ok(line(/^TB_ORD,ID,TB_PAY,ORD_ID,1:1,join,1,/), '양쪽이 모두 기본 키인 관계는 1:1 이어야 한다')
      ok(line(/^TB_CUST,GRADE_CD,TB_GRADE,CD,unknown,join,1,/), '기본 키 정보가 없는 관계는 방향 모름이어야 한다')
      ok(/관계 후보 \| 24/.test(rep), '보고서에 관계 수가 없다')
    }
    ok(run(wiki, ['tools/wiki-atlas.mjs']).code === 0 && fs.existsSync(path.join(wiki, 'atlas.html')), '그림 생성 실패')
    if (c.raw) { const html = fs.readFileSync(path.join(wiki, 'atlas.html'), 'utf8'); ok(html.includes('주문 ID, key') && html.includes('주문 머리') && html.includes('"relations":[') && html.includes('FK_ORD_WH'), 'DB에서 뽑은 컬럼 설명·테이블 설명·관계가 그림에 들어가지 않았다') }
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
if (!process.env.KEEP) fs.rmSync(tmp, { recursive: true, force: true })
// 에이전트 시험도 함께 돌린다
{ console.log('[에이전트] test/agent.mjs'); const a = run(repo, ['test/agent.mjs']); const m = a.out.match(/통과 (\d+)건, 실패 (\d+)건/); if (m) { pass += Number(m[1]); fail += Number(m[2]) } else fail++; if (!m || Number(m[2])) console.log(a.out.split('\n').filter((l) => l.includes('✗')).join('\n') || a.out.slice(-300)) }
// 안전망만으로도 이어지는지: 호출 형태 읽기를 끈 채(WIKI_PRECISE=off) 뽑아도 화면과 API가 이어져야 한다
{
  console.log('[안전망] 호출 형태 읽기를 끈 상태')
  const wiki = path.join(tmp, 'net'); const c = CASES.find((x) => x.loose)
  ok(run(repo, ['install.mjs', wiki]).code === 0, '설치 실패')
  fs.writeFileSync(path.join(wiki, 'config.local.md'), `## 소스 위치\n| 별칭 | 구분 | 경로 |\n|---|---|---|\n| FE | 프론트 | ${path.join(repo, c.fe)} |\n| BE | 백엔드 | ${path.join(repo, c.be)} |\n\n## 담당 범위\n| 별칭 | 경로 |\n|---|---|\n${c.scope.map(([a, p]) => `| ${a} | ${p} |`).join('\n')}\n`)
  const r = spawnSync(process.execPath, ['tools/wiki-extract.mjs'], { cwd: wiki, encoding: 'utf8', env: { ...process.env, WIKI_PRECISE: 'off' } })
  ok(r.status === 0, '추출 실패: ' + (r.stderr || '').slice(-200))
  const E = JSON.parse(fs.readFileSync(path.join(wiki, 'atlas.json'), 'utf8')).graph.edges
  const calls = E.filter((e) => e.type === 'calls' && e.from.startsWith('screen:') || e.type === 'calls' && e.from.startsWith('component:'))
  ok(calls.length > 0 && calls.every((e) => e.loose), '호출 형태 읽기를 껐으면 모든 화면→API 연결이 추정이어야 한다')
  for (const h of ['CListPage.vue>api:POST /api/biz/a/save', 'CListPage.vue>api:DELETE /api/biz/a/remove', 'DListPage.vue>api:POST /api/biz/c/avatar', 'EOrphanPage.vue>api:DELETE /api/biz/a/remove']) { const [f, to] = h.split('>'); ok(E.some((e) => e.from.endsWith('/' + f) && e.to === to), `안전망만으로 이어져야 한다: ${h}`) }
}
// 공통 범위: 공통 항목에 표시만 붙이고 연결은 빼지 않는다. 메뉴 페이지는 공통의 안쪽을 풀지 않고, 공통 페이지가 한 장 생긴다. 비우면 전과 같다
{
  console.log('[공통 범위] config.local.md 의 공통 범위')
  const c = CASES.find((x) => x.loose), mk = (name, withCommon) => {
    const wiki = path.join(tmp, name); ok(run(repo, ['install.mjs', wiki]).code === 0, '설치 실패')
    fs.writeFileSync(path.join(wiki, 'config.local.md'), `## 소스 위치\n| 별칭 | 구분 | 경로 |\n|---|---|---|\n| FE | 프론트 | ${path.join(repo, c.fe)} |\n| BE | 백엔드 | ${path.join(repo, c.be)} |\n\n## 담당 범위\n| 별칭 | 경로 |\n|---|---|\n| FE | src/modules/biz |\n| BE | src/main/java/com/x/biz |\n| BE | src/main/resources/mapper/biz |\n${withCommon ? '\n## 공통 범위\n| 별칭 | 공통 경로 |\n|---|---|\n| FE | src/modules/biz/common |\n| BE | src/main/java/com/x/biz/common |\n| BE | src/main/resources/mapper/biz/common |\n' : ''}`)
    const x = run(wiki, ['tools/wiki-extract.mjs']); ok(x.code === 0, '추출 실패: ' + x.out.slice(-200))
    const a = run(wiki, ['tools/wiki-agent.mjs', 'start', 'all']); ok(a.code === 0, '페이지 생성 실패: ' + a.out.slice(-300))
    const J = (f) => JSON.parse(fs.readFileSync(path.join(wiki, f), 'utf8'))
    return { wiki, N: J('atlas.json').graph.nodes, E: J('atlas.json').graph.edges, page: (f) => (fs.existsSync(path.join(wiki, f)) ? fs.readFileSync(path.join(wiki, f), 'utf8') : null), rep: fs.readFileSync(path.join(wiki, 'data/skeleton-report.md'), 'utf8') }
  }
  const off = mk('common-off', false), on = mk('common-on', true)
  const n = (id) => on.N.find((x) => x.id === id)
  // 비우면: 표시도 공통 페이지도 없다
  ok(!off.N.some((x) => x.common) && off.page('common.md') === null && !off.rep.includes('## 공통\n'), '공통 범위를 비웠는데 공통 표시나 공통 페이지가 생겼다')
  // 적으면: 연결은 그대로, 표시만 붙는다
  const strip = (N) => JSON.stringify(N.map(({ common, ...x }) => x))
  ok(JSON.stringify(on.E) === JSON.stringify(off.E) && strip(on.N) === strip(off.N), '공통 범위를 적었더니 연결이나 항목이 달라졌다 (표시만 붙어야 한다)')
  for (const id of ['api:POST /api/biz/common/codes', 'service:CommonService.codes', 'sql:CommonMapper.selectCodes', 'table:TB_CM_CODE', 'table:TB_CM_USE_LOG']) ok(n(id)?.common === true, `공통 표시가 있어야 한다: ${id}`)
  for (const id of ['table:TB_ORD', 'api:POST /api/biz/h/list', 'service:OverSvc.calc', 'screen:modules/biz/g/views/GPage.vue']) ok(n(id) && !n(id).common, `공통 표시가 없어야 한다: ${id}`) // TB_ORD 는 메뉴 쪽 SQL도 쓴다
  ok(on.E.some((e) => e.from === 'screen:modules/biz/g/views/GPage.vue' && e.to === 'api:POST /api/biz/common/codes'), '화면 → 공통 API 연결이 사라졌다')
  ok(/## 공통\n/.test(on.rep) && /\| POST \/api\/biz\/common\/codes \| 2 \| 0 \|/.test(on.rep) && /\| POST \/api\/biz\/common\/log \| 1 \| 1 \|/.test(on.rep), '보고서의 공통 절에 공통 API와 부르는 메뉴 수·변경하는 테이블 수가 없다')
  // 메뉴 페이지: 공통은 부른다는 사실만
  const g = on.page('menus/modules-biz-g-views-gpage.md') ?? '', g0 = off.page('menus/modules-biz-g-views-gpage.md') ?? ''
  ok(g.includes('POST /api/biz/common/codes (공통)') && g.includes('[공통](../common.md)'), '메뉴 페이지에 공통 API가 (공통) 표시와 공통 페이지 링크로 있어야 한다')
  ok(!g.includes('CommonMapper.selectCodes') && !g.includes('TB_CM_CODE') && g0.includes('CommonMapper.selectCodes') && g0.includes('TB_CM_CODE'), '메뉴 페이지에 공통으로만 닿는 SQL·테이블이 풀려 있다 (공통 범위를 비우면 풀려 있어야 한다)')
  ok(g.includes('TB_CM_USE_LOG (W, 공통 경유)') && /\| TB_CM_USE_LOG \(공통\) \|  \| O \(공통 경유\) \|/.test(g), '공통 API가 변경하는 테이블은 메뉴 페이지에 "공통 경유"로 남아야 한다')
  const h = on.page('menus/modules-biz-h-views-hhome.md') ?? '', h0 = off.page('menus/modules-biz-h-views-hhome.md') ?? ''
  const rel = (x) => x.split(/^## 8\. 관련 메뉴$/m)[1]?.split(/^## 9/m)[0] ?? ''
  ok(rel(h0).includes('TB_CM_CODE') && !rel(h).includes('TB_CM_CODE') && rel(h).includes('TB_BIZ'), '공통 테이블을 함께 쓴다는 이유만으로 관련 메뉴에 나온다 (비우면 나와야 하고, 메뉴 쪽 테이블은 남아야 한다)')
  // 공통 페이지
  const cp = on.page('common.md') ?? ''
  ok(/\| POST \/api\/biz\/common\/codes \| CommonController\.codes \| CommonService\.codes \| CommonMapper\.selectCodes \| TB_CM_CODE \(R\) \|/.test(cp), '공통 페이지에 공통 API의 안쪽이 없다')
  ok(/\| POST \/api\/biz\/common\/codes \| \[g\/GPage\]\(menus\/modules-biz-g-views-gpage\.md\) \| GPage\.vue \|/.test(cp) && /\| POST \/api\/biz\/common\/codes \| \[h\/HHome\]\(menus\/modules-biz-h-views-hhome\.md\) \| HListPage\.vue \|/.test(cp), '공통 페이지에 쓰는 메뉴와 화면이 없다')
  ok(/\| TB_CM_CODE \| O \|  \| O \|/.test(cp) && /\| TB_ORD \| O \|  \|  \|/.test(cp) && cp.includes('변경하는 테이블이 있다: TB_CM_USE_LOG'), '공통 페이지의 테이블 표나 주의사항이 맞지 않다')
  ok(fs.readFileSync(path.join(on.wiki, 'index.md'), 'utf8').includes('(common.md)'), '목차에 공통 페이지가 없다')
  const lint = run(on.wiki, ['tools/wiki-lint.mjs']); ok(/오류 0건/.test(lint.out), '공통 범위를 적은 위키가 점검을 통과하지 못했다: ' + lint.out.split('\n').filter((l) => l.includes('오류')).slice(0, 4).join(' / '))
  // 사람이 고친 공통 페이지는 덮어쓰지 않는다
  { const st = JSON.parse(fs.readFileSync(path.join(on.wiki, 'atlas.json'), 'utf8')); ok(st.agent?._common?.pageSum && !fs.existsSync(path.join(on.wiki, 'agent')), '공통 페이지의 상태가 atlas.json 에 없거나 예전 agent 폴더가 생겼다') }
  fs.appendFileSync(path.join(on.wiki, 'common.md'), '\n사람이 적은 줄\n'); run(on.wiki, ['tools/wiki-agent.mjs', 'start', 'all'])
  ok(fs.readFileSync(path.join(on.wiki, 'common.md'), 'utf8').includes('사람이 적은 줄'), '사람이 고친 공통 페이지를 덮어썼다')
  // 공통 범위가 담당 범위 밖이면 멈춘다
  fs.writeFileSync(path.join(on.wiki, 'config.local.md'), fs.readFileSync(path.join(on.wiki, 'config.local.md'), 'utf8').replace('| FE | src/modules/biz/common |', '| FE | src/router |'))
  const bad = run(on.wiki, ['tools/wiki-extract.mjs']); ok(bad.code !== 0 && /공통 범위 FE: src\/router 가 담당 범위 밖이다/.test(bad.out), '담당 범위 밖의 공통 경로를 막지 않았다')
}

// 그림에서 끊고·잇고·확인한 것(data/links.json)이 다시 뽑아도 유지되는지
{
  console.log('[고친 연결] data/links.json')
  const wiki = path.join(tmp, 'links'); const c = CASES.find((x) => x.loose)
  ok(run(repo, ['install.mjs', wiki]).code === 0, '설치 실패')
  fs.writeFileSync(path.join(wiki, 'config.local.md'), `## 소스 위치\n| 별칭 | 구분 | 경로 |\n|---|---|---|\n| FE | 프론트 | ${path.join(repo, c.fe)} |\n| BE | 백엔드 | ${path.join(repo, c.be)} |\n\n## 담당 범위\n| 별칭 | 경로 |\n|---|---|\n${c.scope.map(([a, p]) => `| ${a} | ${p} |`).join('\n')}\n`)
  ok(run(wiki, ['tools/wiki-extract.mjs']).code === 0, '추출 실패')
  const read = () => JSON.parse(fs.readFileSync(path.join(wiki, 'atlas.json'), 'utf8')).graph.edges
  const S = 'screen:modules/biz/e/views/EOrphanPage.vue', find = (E, to, type = 'calls') => E.find((e) => e.from === S && e.to === to && e.type === type)
  const before = read()
  ok(find(before, 'api:POST /api/biz/c/avatar')?.loose && find(before, 'api:DELETE /api/biz/a/remove')?.loose && !find(before, 'api:GET /api/biz/b/list'), '시험의 전제가 달라졌다 (고치기 전 연결)')
  const edits = [
    { op: 'cut', from: S, to: 'api:POST /api/biz/c/avatar', type: 'calls' },
    { op: 'ok', from: S, to: 'api:DELETE /api/biz/a/remove', type: 'calls' },
    { op: 'add', from: S, to: 'api:GET /api/biz/b/list', type: 'calls', note: '실행 중에 조립하는 주소' },
    { op: 'add', from: 'sql:BizMapper.selectA', to: 'table:TB_NEW_BY_HAND', type: 'reads' },
    { op: 'cut', from: S, to: 'api:GET /api/biz/none', type: 'calls' },
  ]
  fs.writeFileSync(path.join(wiki, 'data/links.json'), JSON.stringify({ version: 1, savedAt: '2026-12-13T00:00:00.000Z', edits }, null, 2))
  for (const round of [1, 2]) { // 두 번 돌려도 같아야 한다
    const ex = run(wiki, ['tools/wiki-extract.mjs']); ok(ex.code === 0, '고친 뒤 추출 실패: ' + ex.out.slice(-200))
    const E = read(), rep = fs.readFileSync(path.join(wiki, 'data/skeleton-report.md'), 'utf8')
    ok(!find(E, 'api:POST /api/biz/c/avatar'), `끊은 연결이 다시 나왔다 (${round}회)`)
    ok(find(E, 'api:DELETE /api/biz/a/remove') && !find(E, 'api:DELETE /api/biz/a/remove').loose && find(E, 'api:DELETE /api/biz/a/remove').manual === 'ok', `확인한 추정 연결의 표시가 바뀌지 않았다 (${round}회)`)
    ok(find(E, 'api:GET /api/biz/b/list')?.manual === 'add', `이은 연결이 없다 (${round}회)`)
    { const open = JSON.parse(fs.readFileSync(path.join(wiki, 'atlas.json'), 'utf8')).open, g2 = find(E, 'api:GET /api/biz/g/two')
      ok(g2?.why && open.some((o) => o.kind === 'guess' && o.to === g2.to), '시험의 전제가 달라졌다 (추정 연결)') }
    ok(E.filter((e) => e.from === S && e.to === 'api:GET /api/biz/b/list').length === 1, '이은 연결이 겹쳐 들어갔다')
    ok(/끊음 \| 1/.test(rep) && /이음 \| 1/.test(rep) && /확인 \| 1/.test(rep) && /적용하지 못한 것 \| 2/.test(rep) && rep.includes('TB_NEW_BY_HAND') && rep.includes('/api/biz/none'), '보고서에 고친 연결과 적용하지 못한 것이 없다')
    ok(/## 경고 \(0건\)/.test(rep), '적용하지 못한 고침은 경고(진행을 막는 것)가 아니라 알림이어야 한다')
  }
  { // 추정 연결을 사람이 확인하면 확실한 것이 되어 미결 목록에서 빠지고, 이유는 남는다
    const n0 = JSON.parse(fs.readFileSync(path.join(wiki, 'atlas.json'), 'utf8')).open.filter((o) => o.kind === 'guess').length
    fs.writeFileSync(path.join(wiki, 'data/links.json'), JSON.stringify({ version: 1, savedAt: '2026-12-13T00:00:01.000Z', edits: [...edits, { op: 'ok', from: S, to: 'api:GET /api/biz/g/two', type: 'calls' }] }, null, 2))
    ok(run(wiki, ['tools/wiki-extract.mjs']).code === 0, '추출 실패')
    const open = JSON.parse(fs.readFileSync(path.join(wiki, 'atlas.json'), 'utf8')).open.filter((o) => o.kind === 'guess'), e = find(read(), 'api:GET /api/biz/g/two')
    ok(open.length === n0 - 1 && !open.some((o) => o.from === S && o.to === 'api:GET /api/biz/g/two') && e.manual === 'ok' && e.why, `사람이 확인한 추정 연결이 미결 목록에 남았다 (${n0} → ${open.length})`)
  }
  fs.mkdirSync(path.join(wiki, 'docs'), { recursive: true }); fs.writeFileSync(path.join(wiki, 'docs/업무-설명.md'), '# 업무 설명 시험\n\n사람이 적은 업무 지식\n')
  ok(run(wiki, ['tools/wiki-agent.mjs', 'start', 'all']).code === 0 && run(wiki, ['tools/wiki-atlas.mjs']).code === 0, '페이지·그림 생성 실패')
  const html = fs.readFileSync(path.join(wiki, 'atlas.html'), 'utf8'), pg = fs.readFileSync(path.join(wiki, 'menus', fs.readdirSync(path.join(wiki, 'menus')).find((f) => /orphan/i.test(f))), 'utf8')
  ok(html.includes('"links":{') && html.includes('실행 중에 조립하는 주소'), '그림에 고친 목록이 들어가지 않았다')
  ok(html.includes('사람이 적은 업무 지식') && html.includes('docs/업무-설명.md'), '업무 설명 문서(docs 폴더)가 그림에 들어가지 않았다')
  ok(/"title":"biz"/.test(html) && html.includes('id="nav"') && html.includes('data-nav'), '그림에 담당 모듈 이름이나 왼쪽 메뉴가 없다')
  ok(pg.includes('/api/biz/b/list') && !pg.includes('/api/biz/c/avatar'), '위키 페이지에 고친 연결이 반영되지 않았다')
  const lint = run(wiki, ['tools/wiki-lint.mjs']); ok(/오류 0건/.test(lint.out), '고친 뒤 점검 오류: ' + lint.out.slice(-200))
  fs.writeFileSync(path.join(wiki, 'data/links.json'), '{ 깨진 파일')
  const bad = run(wiki, ['tools/wiki-extract.mjs']); ok(bad.code === 0 && /links\.json/.test(fs.readFileSync(path.join(wiki, 'data/skeleton-report.md'), 'utf8')), '깨진 links.json 에서 멈추거나 알리지 않았다')
}
// 설정 화면 서버 시험도 함께 돌린다
{ console.log('[설정 화면] test/setup.mjs'); const a = run(repo, ['test/setup.mjs']); const m = a.out.match(/통과 (\d+)건, 실패 (\d+)건/); if (m) { pass += Number(m[1]); fail += Number(m[2]) } else fail++; if (!m || Number(m[2])) console.log(a.out.split('\n').filter((l) => l.includes('✗')).join('\n') || a.out.slice(-300)) }
{ console.log('[데이터 원본] test/store.mjs'); const a = run(repo, ['test/store.mjs']); const m = a.out.match(/통과 (\d+)건, 실패 (\d+)건/); if (m) { pass += Number(m[1]); fail += Number(m[2]) } else fail++; if (!m || Number(m[2])) console.log(a.out.split('\n').filter((l) => l.includes('✗')).join('\n') || a.out.slice(-300)) }
{ console.log('[판정] test/judge.mjs'); const a = run(repo, ['test/judge.mjs']); const m = a.out.match(/통과 (\d+)건, 실패 (\d+)건/); if (m) { pass += Number(m[1]); fail += Number(m[2]) } else fail++; if (!m || Number(m[2])) console.log(a.out.split('\n').filter((l) => l.includes('✗')).join('\n') || a.out.slice(-300)) }
console.log(`\n통과 ${pass}건, 실패 ${fail}건`)
process.exit(fail ? 1 : 0)
