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
console.log(`\n통과 ${pass}건, 실패 ${fail}건`)
process.exit(fail ? 1 : 0)
