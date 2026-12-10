// wiki-kit 설치 — kit/ 폴더의 내용을 위키 폴더에 복사한다 (외부 패키지 없음)
// 실행:  node install.mjs <위키 폴더>
// 이미 있는 위키 내용(페이지, 목차, 기록, 설정, 데이터)은 건드리지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const kit = path.join(here, 'kit')
const target = process.argv[2] && path.resolve(process.argv[2])
if (!target) { console.error('사용법: node install.mjs <위키 폴더>'); process.exit(2) }
const low = (p) => (process.platform === 'win32' ? p.toLowerCase() : p)
if (low(target + path.sep).startsWith(low(here + path.sep))) {
  console.error('위키 폴더는 wiki-kit 저장소 밖에 만든다. (회사 내용이 저장소 폴더에 섞이지 않게)')
  process.exit(2)
}

// 소스 프로젝트 폴더에는 설치하지 않는다 (실수로 프로젝트 폴더를 지정하는 것을 막는다)
// 상위 폴더는 확실한 표시(빌드 파일, .git)만 본다. src 같은 흔한 이름은 지정한 폴더 자신에서만 본다
const PROJECT_MARKS = ['package.json', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle', '.git']
for (let dir = target; ; dir = path.dirname(dir)) {
  const found = [...PROJECT_MARKS, ...(dir === target ? ['src', 'node_modules'] : [])].filter((m) => fs.existsSync(path.join(dir, m)))
  if (found.length) {
    console.error(`설치하지 않았다. ${dir} 는 소스 프로젝트로 보인다 (${found.join(', ')} 이 있다).`)
    console.error('위키 폴더는 소스 프로젝트의 바깥에 만든다. 프로젝트 폴더 안에는 아무것도 만들지 않는다.')
    process.exit(2)
  }
  if (path.dirname(dir) === dir) break
}

// 이미 있으면 그대로 두는 파일 (위키 내용이 담기는 파일)
const KEEP = new Set(['index.md', 'log.md', 'data/nodes.json', 'data/edges.json'])
const result = { 새로: [], 덮어씀: [], 그대로: [] }
function copy(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const from = path.join(dir, e.name)
    if (e.isDirectory()) { copy(from); continue }
    const rel = path.relative(kit, from).split(path.sep).join('/')
    const to = path.join(target, rel)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    if (fs.existsSync(to)) {
      if (KEEP.has(rel)) { result.그대로.push(rel); continue }
      if (fs.readFileSync(to).equals(fs.readFileSync(from))) continue
      result.덮어씀.push(rel)
    } else result.새로.push(rel)
    fs.copyFileSync(from, to)
  }
}
copy(kit)
for (const d of ['menus', 'tables', 'roles', 'data/raw']) fs.mkdirSync(path.join(target, d), { recursive: true })

const version = fs.readFileSync(path.join(kit, 'CLAUDE.md'), 'utf8').match(/키트 버전:\s*(.+)/)?.[1] ?? '?'
console.log(`== wiki-kit ${version} 설치 ==`)
console.log(`위키 폴더: ${target}`)
for (const [k, v] of Object.entries(result)) console.log(`${k} ${v.length}개${v.length ? ': ' + v.join(', ') : ''}`)
console.log('\n다음: 위키 폴더에서  node tools/wiki-setup.mjs  로 설정 화면을 열어 소스 위치와 담당 범위를 정한다.')
console.log('      (위키 폴더의 setup.html 을 더블클릭하면 안내만 볼 수 있다. VS Code로는 위키 폴더만 연다.)')
