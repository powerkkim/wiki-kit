// 설정 화면 서버 시험 (외부 패키지 없음). 실행: 저장소 폴더에서  node test/setup.mjs   (test/run.mjs 가 함께 돌린다)
// [저장하고 실행] 한 번이 하는 일(뼈대 → 전체 메뉴 페이지 → 그림 → 점검)을 서버 기능으로 확인한다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-kit-setup-'))
let pass = 0, fail = 0
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m) } }
const config = (scope) => `## 소스 위치\n| 별칭 | 구분 | 경로 |\n|---|---|---|\n| FE | 프론트 | ${path.join(repo, 'sample/sample-frontend')} |\n| BE | 백엔드 | ${path.join(repo, 'sample/sample-backend')} |\n\n## 담당 범위\n| 별칭 | 경로 |\n|---|---|\n${scope.map(([a, p]) => `| ${a} | ${p} |`).join('\n')}\n`
async function open(wiki) {
  const child = spawn(process.execPath, ['tools/wiki-setup.mjs', '--no-open'], { cwd: wiki })
  const url = await new Promise((res, rej) => { let out = ''; const t = setTimeout(() => rej(new Error('설정 화면이 열리지 않았다: ' + out)), 15000); child.stdout.on('data', (d) => { out += d; const m = out.match(/주소: (\S+)/); if (m) { clearTimeout(t); res(new URL(m[1])) } }) })
  const api = async (name, body = {}) => { const r = await fetch(`${url.origin}/api/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wiki-Token': url.searchParams.get('t') }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) } }
  return { api, close: () => child.kill() }
}
const pages = (wiki) => (fs.existsSync(path.join(wiki, 'menus')) ? fs.readdirSync(path.join(wiki, 'menus')).filter((f) => f.endsWith('.md') && !f.startsWith('_')) : [])

// ---------- 1. 정상: 한 번에 끝까지 ----------
{
  const wiki = path.join(tmp, 'w1')
  execFileSync(process.execPath, ['install.mjs', wiki], { cwd: repo, stdio: 'ignore' })
  fs.writeFileSync(path.join(wiki, 'config.local.md'), config([['FE', 'src/modules/shop'], ['BE', 'src/main/java/com/sample/shop'], ['BE', 'src/main/resources/mapper/shop']]))
  const s = await open(wiki)
  try {
    let r = await s.api('run', { tool: 'pages' })
    ok(r.code !== 0 && /뼈대/.test(r.out), '뼈대가 없는데 페이지 만들기를 막지 않았다: ' + JSON.stringify(r).slice(0, 200))
    r = await s.api('run', { tool: 'extract' }); ok(r.code === 0 && r.result.menus.length === 2 && r.result.warnings.length === 0, '뼈대 추출: ' + String(r.out).slice(-200))
    ok(Array.isArray(r.result.infos) && typeof r.result.links === 'number' && typeof r.result.loose === 'number', '결과에 알림·고친 수·추정 수가 없다')
    ok(r.result.grade && r.result.grade.sure > 0 && typeof r.result.grade.guess === 'number' && typeof r.result.grade.miss === 'number' && /%$/.test(r.result.grade.pct), '결과에 연결의 등급이 없다: ' + JSON.stringify(r.result.grade))
    r = await s.api('run', { tool: 'pages' })
    ok(r.code === 0 && r.result.pages === 2 && pages(wiki).length === 2, `전체 메뉴 페이지가 만들어지지 않았다 (${r.result?.pages}): ` + String(r.out).slice(-300))
    r = await s.api('run', { tool: 'atlas' }); ok(r.code === 0 && fs.readFileSync(path.join(wiki, 'atlas.html'), 'utf8').includes('menus/'), '그림에 페이지가 들어가지 않았다')
    r = await s.api('run', { tool: 'lint' }); ok(r.code === 0 && /오류 0건/.test(r.out), '점검: ' + String(r.out).slice(-200))
    // 다시 실행해도 같은 결과이고, 손으로 고친 페이지는 덮어쓰지 않는다
    if (pages(wiki).length === 2) {
    const p = path.join(wiki, 'menus', pages(wiki)[0]); fs.appendFileSync(p, '\n손으로 더한 줄\n')
    const other = path.join(wiki, 'menus', pages(wiki)[1]), before = fs.readFileSync(other, 'utf8')
    r = await s.api('run', { tool: 'pages' })
    ok(r.code === 0 && fs.readFileSync(p, 'utf8').includes('손으로 더한 줄') && /덮어쓰지 않/.test(r.out), '손으로 고친 페이지를 덮어썼다: ' + String(r.out).slice(-300))
    ok(fs.readFileSync(other, 'utf8') === before && r.result.pages === 2, '다시 실행했을 때 결과가 달라졌다')
    }
    r = await s.api('run', { tool: 'nope' }); ok(r.status === 400, '정해지지 않은 도구를 거절하지 않았다')
    // 그림에서 고친 연결을 저장한다
    const E = JSON.parse(fs.readFileSync(path.join(wiki, 'data/skeleton-edges.json'), 'utf8')), e0 = E.find((e) => e.type === 'calls' && e.from.startsWith('screen:'))
    r = await s.api('links', { edits: [{ op: 'cut', from: e0.from, to: e0.to, type: e0.type, edge: e0 }] })
    ok(r.status === 200 && r.saved === 1 && JSON.parse(fs.readFileSync(path.join(wiki, 'data/links.json'), 'utf8')).edits.length === 1, '고친 연결을 저장하지 못했다: ' + JSON.stringify(r).slice(0, 200))
    r = await s.api('links', { edits: [{ op: 'drop', from: 'a', to: 'b', type: 'calls' }] }); ok(r.status === 400, '정해지지 않은 동작을 거절하지 않았다')
    r = await s.api('links', { edits: 'x' }); ok(r.status === 400, '형식이 틀린 요청을 거절하지 않았다')
    r = await s.api('run', { tool: 'extract' }); ok(r.code === 0 && !JSON.parse(fs.readFileSync(path.join(wiki, 'data/skeleton-edges.json'), 'utf8')).some((e) => e.from === e0.from && e.to === e0.to), '저장한 고침이 다음 추출에 적용되지 않았다')
    r = await s.api('links', { edits: [{ op: 'add', from: 'screen:none.vue', to: 'api:GET /none', type: 'calls' }] }); r = await s.api('run', { tool: 'extract' })
    ok(r.result.infos.some((x) => /적용하지 못했다/.test(x)) && r.result.warnings.length === 0 && r.result.links === 1, '적용하지 못한 고침이 알림으로 나오지 않았다: ' + JSON.stringify(r.result.infos))
    r = await s.api('links', { edits: [] }); ok(r.status === 200 && r.saved === 0, '고친 것을 모두 취소하지 못했다')
  } finally { s.close() }
}
// ---------- 2. 경고가 있으면(담당 메뉴 0개) 페이지를 만들지 않는다 ----------
{
  const wiki = path.join(tmp, 'w2')
  execFileSync(process.execPath, ['install.mjs', wiki], { cwd: repo, stdio: 'ignore' })
  fs.writeFileSync(path.join(wiki, 'config.local.md'), config([['BE', 'src/main/resources/mapper/shop']]))
  const s = await open(wiki)
  try {
    let r = await s.api('run', { tool: 'extract' }); ok(r.code === 0 && r.result.warnings.length > 0, '경고가 나와야 하는 설정이다')
    r = await s.api('run', { tool: 'pages' })
    ok(r.code !== 0 && /경고/.test(r.out) && pages(wiki).length === 0, '경고가 있는데 페이지를 만들었다: ' + String(r.out).slice(-200))
  } finally { s.close() }
}
fs.rmSync(tmp, { recursive: true, force: true })
// ---------- 공통 폴더: 확인, 후보, 저장 ----------
{
  const wiki = path.join(tmp, 'wc'), fe = path.join(repo, 'test/variants/fe'), be = path.join(repo, 'test/variants/be')
  execFileSync(process.execPath, ['install.mjs', wiki], { cwd: repo, stdio: 'ignore' })
  const s = await open(wiki)
  try {
    const base = { sources: [{ alias: 'FE', kind: '프론트', path: fe }, { alias: 'BE', kind: '백엔드', path: be }], partial: true, words: '', scope: [{ alias: 'FE', path: 'src/modules/biz' }, { alias: 'BE', path: 'src/main/java/com/x/biz' }, { alias: 'BE', path: 'src/main/resources/mapper/biz' }] }
    let r = await s.api('check', { ...base, common: [] })
    ok(r.ok && ['FE: src/modules/biz/common', 'BE: src/main/java/com/x/biz/common', 'BE: src/main/resources/mapper/biz/common'].every((x) => r.commonCands.some((c) => `${c.alias}: ${c.path}` === x)), '담당 폴더 아래의 common 폴더를 공통 후보로 보여주지 않았다: ' + JSON.stringify(r.commonCands))
    r = await s.api('save', { ...base, common: [] })
    ok(r.ok && !fs.readFileSync(path.join(wiki, 'config.local.md'), 'utf8').includes('공통 범위'), '공통 폴더를 넣지 않았는데 설정에 공통 범위 절이 생겼다')
    r = await s.api('check', { ...base, common: [{ alias: 'FE', path: 'src/router' }, { alias: 'BE', path: 'src/main/java/com/x/biz/none' }] })
    ok(!r.ok && /담당 범위 밖/.test(r.common[0].msg) && /폴더가 없다/.test(r.common[1].msg), '담당 범위 밖이거나 없는 공통 폴더를 막지 않았다: ' + JSON.stringify(r.common))
    r = await s.api('save', { ...base, common: [{ alias: 'FE', path: 'src/modules/biz/common' }, { alias: 'BE', path: 'src/main/java/com/x/biz/common' }, { alias: 'BE', path: 'src/main/resources/mapper/biz/common' }] })
    const cfg = fs.readFileSync(path.join(wiki, 'config.local.md'), 'utf8')
    ok(r.ok && /## 담당 범위[\s\S]*## 공통 범위[\s\S]*\| FE \| src\/modules\/biz\/common \|[\s\S]*## /.test(cfg), '공통 범위가 설정에 저장되지 않았다')
    r = await s.api('state'); ok(r.config?.common?.length === 3, '저장한 공통 폴더를 다시 읽지 못했다')
    r = await s.api('run', { tool: 'extract' })
    ok(r.code === 0 && JSON.parse(fs.readFileSync(path.join(wiki, 'data/skeleton-nodes.json'), 'utf8')).some((n) => n.id === 'api:POST /api/biz/common/codes' && n.common), '설정 화면에서 저장한 공통 범위로 추출했는데 공통 표시가 없다: ' + String(r.out).slice(-200))
    r = await s.api('save', { ...base, common: [] })
    ok(r.ok && /## 공통 범위/.test(fs.readFileSync(path.join(wiki, 'config.local.md'), 'utf8')) && !/\| FE \| src\/modules\/biz\/common \|/.test(fs.readFileSync(path.join(wiki, 'config.local.md'), 'utf8')), '공통 폴더를 모두 지우고 저장했는데 설정에 남아 있다')
  } finally { s.close() }
}

console.log(`\n통과 ${pass}건, 실패 ${fail}건`)
process.exit(fail ? 1 : 0)
