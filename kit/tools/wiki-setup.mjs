// wiki-setup v0.15 — 설정 화면을 이 컴퓨터 안에서만 여는 작은 서버 (외부 패키지 없음)
// 실행: 위키 폴더에서  node tools/wiki-setup.mjs      (키트 저장소에서는  node setup.mjs)
// 옵션: --no-open  브라우저를 자동으로 열지 않는다 / --port <번호>
//
// 하는 일      : 폴더 이름 보여주기(경로를 클릭으로 고르게), 경로 확인, config.local.md 저장,
//               정해진 도구(설치, 뼈대 추출, 그림 생성, 형식 점검) 실행
// 하지 않는 일 : 프로젝트 파일의 내용 읽기, 위키 폴더 밖에 쓰기, 정해진 도구 외의 명령 실행, 외부 접속
// 보호        : 127.0.0.1 에만 연다. 실행할 때마다 바뀌는 열쇠가 맞아야 동작한다.
//               다른 웹 페이지에서 온 요청은 거절한다. 30분 동안 쓰지 않으면 스스로 끝난다.
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { saveLinks } from './raw.mjs'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url)) // .../tools
const base = path.dirname(here)                           // 키트의 kit 폴더, 또는 설치된 위키 폴더
const argv = process.argv.slice(2)
const flagVal = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null }
const positional = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--port')
// 키트 저장소에서 열었으면(설치 원본이 옆에 있으면) 위키 폴더를 새로 설치할 수 있다
const kitRepo = process.env.WIKI_KIT_DIR ? path.resolve(process.env.WIKI_KIT_DIR) : fs.existsSync(path.join(base, '..', 'install.mjs')) ? path.dirname(base) : null
let wikiDir = positional[0] ? path.resolve(positional[0]) : kitRepo ? path.join(path.dirname(kitRepo), 'wiki') : base
const token = crypto.randomBytes(18).toString('hex') // 실행할 때마다 새로 만드는 열쇠다. 저장된 값이 아니다. wiki-scan:ignore
const IDLE_MS = 30 * 60 * 1000
let port = 0

// ---------- 작은 도우미 ----------
const isDir = (p) => { try { return fs.statSync(p).isDirectory() } catch { return false } }
const norm = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p))
const inside = (child, parent) => { const c = norm(child), p = norm(parent); return c === p || c.startsWith(p.endsWith(path.sep) ? p : p + path.sep) } // 같거나 그 안
const versionOf = (dir) => { try { return fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8').match(/키트 버전:\s*(.+)/)?.[1]?.trim() ?? null } catch { return null } }
const installed = (dir) => fs.existsSync(path.join(dir, 'CLAUDE.md')) && fs.existsSync(path.join(dir, 'tools', 'wiki-extract.mjs'))
const marks = (p) => { const has = (f) => fs.existsSync(path.join(p, f)); return { front: has('package.json'), back: has('pom.xml') || has('build.gradle') || has('build.gradle.kts'), git: has('.git'), src: has('src') } }
const readText = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n?/g, '\n') // 줄 끝이 CRLF인 파일도 같게 읽는다 (윈도우의 git, 편집기)
const clean = (v) => String(v ?? '').replace(/[|\r\n]/g, ' ').trim()
const relSlash = (v) => clean(v).replace(/\\/g, '/').replace(/^\.?\/+|\/+$/g, '')
const ALIAS = /^[A-Z][A-Z0-9]{1,9}$/

// ---------- 설정 파일 읽기와 쓰기 ----------
const CORE = { '소스 위치': '## 소스 위치', '담당 범위': '## 담당 범위', '공통 범위': '## 공통 범위', '금지어': '## 금지어 (키트에 섞이면 안 되는 단어)' } // 공통 범위는 적었을 때만 파일에 넣는다
function readConfig(dir) {
  const f = path.join(dir, 'config.local.md')
  if (!fs.existsSync(f)) return { exists: false, sources: [], scope: [], common: [], words: [] }
  const text = readText(f)
  const section = (t) => (text.split(new RegExp(`^##\\s*${t}.*$`, 'm'))[1] ?? '').split(/^## /m)[0]
  const sources = [], scope = [], common = []
  for (const l of section('공통 범위').split('\n')) { const m = l.match(/^\|\s*([A-Z][A-Z0-9]{1,9})\s*\|\s*([^|]+?)\s*\|\s*$/); if (m && !m[2].startsWith('{')) common.push({ alias: m[1], path: m[2] }) }
  for (const l of section('소스 위치').split('\n')) { const m = l.match(/^\|\s*([A-Z][A-Z0-9]{1,9})\s*\|\s*([^|]*?)\s*\|\s*([^|]+?)\s*\|\s*$/); if (m && !m[3].startsWith('{') && m[3] !== '경로') sources.push({ alias: m[1], kind: m[2], path: m[3] }) }
  for (const l of section('담당 범위').split('\n')) { const m = l.match(/^\|\s*([A-Z][A-Z0-9]{1,9})\s*\|\s*([^|]+?)\s*\|\s*$/); if (m && !m[2].startsWith('{')) scope.push({ alias: m[1], path: m[2] }) }
  const words = section('금지어').split('\n').map((l) => l.match(/^\s*[-*]\s+(.+)$/)?.[1]?.trim()).filter((w) => w && !w.startsWith('{') && !/^없음/.test(w))
  return { exists: true, sources, scope, common, words }
}
function coreBodies(sources, scope, words, common = null) { // common: null 이면 공통 범위 절을 건드리지 않는다
  const src = ['프로젝트의 최상위 폴더다. 여기에 경로로만 적는다. VS Code로 열거나 작업 영역에 추가하지 않는다.', '', '| 별칭 | 구분 | 경로 |', '|---|---|---|', ...sources.map((s) => `| ${s.alias} | ${s.kind || '-'} | ${s.path} |`)].join('\n')
  const scp = scope.length
    ? ['전체 소스 중 내가 정리할 부분이다. 경로는 위 "소스 위치"의 경로를 기준으로 한 상대 경로다.', '', '| 별칭 | 포함 경로 |', '|---|---|', ...scope.map((s) => `| ${s.alias} | ${s.path} |`)].join('\n')
    : ['비워 두었다. "소스 위치" 전체가 담당 범위다.', '', '| 별칭 | 포함 경로 |', '|---|---|'].join('\n')
  const com = common == null ? null : ['담당 범위 안에서, 어느 메뉴에서나 부르는 공통(코드 목록, 권한 확인 등)이 있는 폴더다. 공통의 안쪽은 공통 페이지 한 장에 정리하고 메뉴에는 "공통 ○○를 부른다"까지만 적는다. 비워 두면 공통을 나누지 않는다.', '', '| 별칭 | 공통 경로 |', '|---|---|', ...common.map((s) => `| ${s.alias} | ${s.path} |`)].join('\n')
  return { '소스 위치': src, '담당 범위': scp, ...(com == null ? {} : { '공통 범위': com }), '금지어': (words.length ? words : ['없음']).map((w) => `- ${w}`).join('\n') }
}
function buildConfig(old, bodies, example) {
  let text = old
  if (!text) { // 새 파일: 예시의 나머지 항목(기술 구성 등)을 가져와 진단이 채울 자리를 만든다
    const rest = (example ?? '').split(/^(?=## )/m).filter((p) => p.startsWith('## ') && !Object.keys(CORE).some((k) => p.slice(3).trimStart().startsWith(k))).join('')
    text = `# 프로젝트 고유 설정\n\n이 파일은 이 컴퓨터 밖으로 내보내지 않는다.\n\n${CORE['소스 위치']}\n\n${CORE['담당 범위']}\n\n${rest}\n${CORE['금지어']}\n`.replace(/^## 공통 범위[\s\S]*?(?=^## )/m, '') // 예시의 공통 범위 절은 가져오지 않는다 (적었을 때만 넣는다)
  }
  const parts = text.split(/^(?=## )/m), seen = new Set()
  const out = parts.map((p) => {
    if (!p.startsWith('## ')) return p
    const k = Object.keys(CORE).find((key) => p.slice(3).trimStart().startsWith(key))
    if (!k || bodies[k] == null) return p
    seen.add(k)
    return `${p.split('\n')[0]}\n\n${bodies[k]}\n\n`
  })
  const missing = Object.keys(CORE).filter((k) => !seen.has(k) && bodies[k] != null)
  const lead = missing.filter((k) => k !== '금지어' && k !== '공통 범위').map((k) => `${CORE[k]}\n\n${bodies[k]}\n\n`)
  if (lead.length) out.splice(out[0]?.startsWith('## ') ? 0 : 1, 0, ...lead)
  if (missing.includes('공통 범위')) { const at = out.findIndex((p) => p.startsWith('## ') && p.slice(3).trimStart().startsWith('담당 범위')); out.splice(at + 1, 0, `${CORE['공통 범위']}\n\n${bodies['공통 범위']}\n\n`) } // 담당 범위 바로 뒤에
  if (missing.includes('금지어')) out.push(`\n${CORE['금지어']}\n\n${bodies['금지어']}\n`)
  return out.join('').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}

// ---------- 경로 확인 ----------
function check(body) {
  const sources = [], scope = [], common = [], byAlias = {}, errors = []
  for (const s of body.sources ?? []) {
    const r = { alias: clean(s.alias), kind: clean(s.kind), path: clean(s.path), ok: false, warn: false, msg: '' }
    if (!ALIAS.test(r.alias)) r.msg = '별칭은 영문 대문자로 시작하는 2~10자다 (예: FE, BE, BE2)'
    else if (byAlias[r.alias]) r.msg = '별칭이 겹친다'
    else if (!r.path) r.msg = '경로를 넣는다'
    else {
      const abs = path.resolve(wikiDir, r.path)
      if (!isDir(abs)) r.msg = '폴더가 없다'
      else if (path.dirname(abs) === abs) r.msg = '드라이브 전체는 넣을 수 없다. 프로젝트의 최상위 폴더를 고른다'
      else if (Object.values(byAlias).some((x) => norm(x) === norm(abs))) r.msg = '다른 줄과 같은 폴더다. 한 줄만 남긴다'
      else if (inside(wikiDir, abs)) r.msg = '위키 폴더가 이 폴더 안에 있다. 위키는 프로젝트 바깥에 둔다'
      else if (inside(abs, wikiDir)) r.msg = '위키 폴더 안의 폴더다. 프로젝트 폴더를 넣는다'
      else {
        r.ok = true; byAlias[r.alias] = abs; r.marks = marks(abs)
        if (!r.marks.front && !r.marks.back && !r.marks.src) { r.warn = true; r.msg = '프로젝트 최상위 폴더가 맞는지 확인한다 (package.json, pom.xml, build.gradle, src 가 보이지 않는다)' }
        else r.msg = [r.marks.front && 'package.json', r.marks.back && '빌드 파일', r.marks.src && 'src', r.marks.git && '.git'].filter(Boolean).join(', ') + ' 확인'
      }
    }
    sources.push(r)
  }
  for (const s of body.scope ?? []) {
    const r = { alias: clean(s.alias), path: relSlash(s.path), ok: false, msg: '' }
    if (!byAlias[r.alias]) r.msg = '소스 위치에 없는(또는 경로가 잘못된) 별칭이다'
    else if (!r.path) r.msg = '경로를 넣는다. 전체가 담당이면 이 줄을 지운다'
    else {
      const abs = path.resolve(byAlias[r.alias], r.path)
      if (!inside(abs, byAlias[r.alias])) r.msg = '소스 위치 밖의 경로다'
      else if (!isDir(abs)) r.msg = '폴더가 없다'
      else if (scope.some((x) => x.alias === r.alias && x.path === r.path)) r.msg = '같은 줄이 이미 있다'
      else { r.ok = true; r.msg = '확인'; r.has = kindsIn(abs); const k = [r.has.vue && '화면(.vue)', r.has.java && '자바', r.has.xml && '매퍼(XML)'].filter(Boolean); if (k.length) r.msg = '확인 — ' + k.join(', ') }
    }
    scope.push(r)
  }
  // 공통 폴더 (없어도 된다): 담당 범위 안이어야 한다
  for (const s of body.common ?? []) {
    const r = { alias: clean(s.alias), path: relSlash(s.path), ok: false, msg: '' }
    if (!byAlias[r.alias]) r.msg = '소스 위치에 없는(또는 경로가 잘못된) 별칭이다'
    else if (!r.path) r.msg = '경로를 넣는다. 공통을 나누지 않으려면 이 줄을 지운다'
    else {
      const abs = path.resolve(byAlias[r.alias], r.path), mine = scope.filter((x) => x.ok && x.alias === r.alias)
      if (!inside(abs, byAlias[r.alias])) r.msg = '소스 위치 밖의 경로다'
      else if (!isDir(abs)) r.msg = '폴더가 없다'
      else if (body.partial && !mine.some((x) => r.path === x.path || r.path.startsWith(x.path + '/'))) r.msg = '담당 범위 밖이다. 담당 밖의 공통은 적지 않는다 (지금처럼 담당 밖으로 다룬다)'
      else if (common.some((x) => x.alias === r.alias && x.path === r.path)) r.msg = '같은 줄이 이미 있다'
      else { r.ok = true; r.msg = '확인' }
    }
    common.push(r)
  }
  // 공통 후보: 담당 폴더 아래의 common·shared 폴더 (두 단계까지). 고르는 것은 사람이다
  const commonCands = []
  for (const sc of scope.filter((x) => x.ok)) { const base = path.resolve(byAlias[sc.alias], sc.path); const look = (dir, rel, depth) => { let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of list) { if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue; const r2 = rel ? `${rel}/${e.name}` : e.name; if (/^(common|shared|cmm|comm)$/i.test(e.name)) { const p2 = `${sc.path}/${r2}`; if (!common.some((x) => x.alias === sc.alias && x.path === p2) && commonCands.length < 12) commonCands.push({ alias: sc.alias, path: p2 }) } else if (depth < 2) look(path.join(dir, e.name), r2, depth + 1) } }; look(base, '', 1) }
  if (!sources.length) errors.push('소스 위치를 하나 이상 넣는다')
  if (body.partial && !scope.length) errors.push('담당 폴더를 하나 이상 넣는다. 전체가 담당이면 "전체가 담당"을 고른다')
  // 담당 범위에 빠진 것이 있어 보이면 알린다 (저장은 막지 않는다)
  const warnings = []
  if (body.partial && scope.some((s) => s.ok)) for (const src of sources.filter((s) => s.ok)) {
    const rows = scope.filter((s) => s.ok && s.alias === src.alias), any = (k) => rows.some((r) => r.has?.[k])
    if (!rows.length) { warnings.push(`소스 위치 ${src.alias} 에는 담당 폴더가 없다. 이대로면 ${src.alias} 의 화면·API·SQL은 모두 "담당 밖"으로 나온다. ${src.alias} 에 담당하는 폴더가 있으면 아래에 넣는다.`); continue }
    if (src.marks?.back && any('xml') && !any('java')) warnings.push(`${src.alias}: 매퍼(XML) 폴더만 있고 자바 폴더가 없다. 이대로면 담당 API와 서비스가 0개로 나온다. 컨트롤러·서비스가 있는 자바 패키지 폴더도 넣는다.`)
    if (src.marks?.back && any('java') && !any('xml')) warnings.push(`${src.alias}: 자바 폴더만 있고 매퍼(XML) 폴더가 없다. SQL을 XML로 쓰는 프로젝트라면 매퍼 폴더도 넣는다.`)
  }
  return { ok: !errors.length && sources.every((s) => s.ok) && scope.every((s) => s.ok) && common.every((s) => s.ok), sources, scope, common, commonCands, errors, warnings }
}
function kindsIn(dir) { // 이 폴더에 어떤 소스가 있는지 (파일 이름만 본다. 많으면 중간에 그만둔다)
  const has = { vue: false, java: false, xml: false }
  const st = [dir]; let n = 0
  while (st.length && n < 20000 && !(has.vue && has.java && has.xml)) {
    const d = st.pop(); let ents = []
    try { ents = fs.readdirSync(d, { withFileTypes: true }) } catch { continue }
    for (const e of ents) { n++; if (e.isDirectory()) { if (!SKIP_FIND.has(e.name)) st.push(path.join(d, e.name)) } else if (e.name.endsWith('.vue')) has.vue = true; else if (e.name.endsWith('.java')) has.java = true; else if (e.name.endsWith('.xml')) has.xml = true }
  }
  return has
}

// ---------- 폴더 목록 (이름만) ----------
const HIDE = new Set(['node_modules', '$RECYCLE.BIN', 'System Volume Information', 'Config.Msi', 'Recovery'])
const SKIP_FIND = new Set(['node_modules', '.git', 'target', 'build', 'dist', 'out', 'bin', '.gradle', '.idea', '.vscode', 'coverage', '.nuxt', '.output', '.svn'])
function subdirs(p) {
  return fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory() && !HIDE.has(e.name) && !e.name.startsWith('.') && !e.name.startsWith('$')).map((e) => e.name).sort((a, b) => a.localeCompare(b, 'ko'))
}
async function driveRoots() { // 윈도우는 드라이브 목록. 끊긴 네트워크 드라이브에서 멈추지 않게 1.5초만 기다린다
  if (process.platform !== 'win32') return ['/']
  const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => `${l}:\\`)
  const probe = (d) => Promise.race([fs.promises.stat(d).then((s) => s.isDirectory(), () => false), new Promise((r) => setTimeout(() => r(false), 1500))])
  const ok = await Promise.all(letters.map(probe))
  return letters.filter((d, i) => ok[i])
}
async function list(body) {
  const within = body.within ? path.resolve(wikiDir, String(body.within)) : null
  if (!body.dir && !within) {
    const roots = await driveRoots()
    return { path: null, parent: null, rel: null, marks: null, dirs: roots.map((d) => ({ name: d, path: d })), home: os.homedir(), near: path.dirname(wikiDir) }
  }
  const p = body.dir ? path.resolve(wikiDir, String(body.dir)) : within
  if (!isDir(p)) throw new Error(`폴더가 없다: ${p}`)
  if (within && !inside(p, within)) throw new Error('소스 위치 밖으로는 나갈 수 없다')
  let names
  try { names = subdirs(p) } catch { throw new Error(`이 폴더는 읽을 수 없다: ${p}`) }
  const up = path.dirname(p)
  return {
    path: p, rel: within ? path.relative(within, p).split(path.sep).join('/') : null, marks: marks(p),
    parent: within ? (norm(p) === norm(within) ? null : up) : up === p ? '' : up, // '' 는 최상위 목록으로
    dirs: names.slice(0, 600).map((n) => { const full = path.join(p, n); const m = within ? null : marks(full); return { name: n, path: full, tag: m ? [m.front && '프론트', m.back && '백엔드', m.git && 'git'].filter(Boolean).join(' · ') : '' } }),
    truncated: names.length > 600, home: os.homedir(), near: path.dirname(wikiDir),
  }
}
function find(body) { // 모듈 이름과 같은 이름의 폴더를 소스 위치 안에서 찾는다
  const want = clean(body.name).toLowerCase()
  if (want.length < 2) throw new Error('찾을 이름을 두 글자 이상 넣는다')
  const t0 = Date.now(), results = []
  let visited = 0, partial = false
  for (const s of body.sources ?? []) {
    const root = path.resolve(wikiDir, clean(s.path)), alias = clean(s.alias)
    if (!ALIAS.test(alias) || !isDir(root)) continue
    const queue = [root]
    while (queue.length) {
      if (visited > 200000 || Date.now() - t0 > 8000 || results.length >= 200) { partial = true; break }
      const d = queue.shift(); visited++
      let names
      try { names = fs.readdirSync(d, { withFileTypes: true }) } catch { continue }
      for (const e of names) {
        if (!e.isDirectory() || SKIP_FIND.has(e.name)) continue
        const full = path.join(d, e.name), low = e.name.toLowerCase()
        if (body.contains ? low.includes(want) : low === want) results.push({ alias, path: path.relative(root, full).split(path.sep).join('/') })
        else queue.push(full)
      }
    }
  }
  return { results, partial, visited }
}

// ---------- 도구 실행 (정해진 것만) ----------
// pages: 전체 담당 메뉴의 위키 페이지를 뼈대로 만든다 (모델 없이. 사실 부분). 뼈대에 경고가 있으면 만들지 않는다
const TOOLS = { extract: ['wiki-extract.mjs'], pages: ['wiki-agent.mjs', 'start', 'all'], atlas: ['wiki-atlas.mjs'], lint: ['wiki-lint.mjs'] }
function runNode(script, args, cwd) {
  return new Promise((resolve) => {
    const t0 = Date.now()
    let out = ''
    const child = spawn(process.execPath, [script, ...args], { cwd, windowsHide: true })
    const timer = setTimeout(() => { out += '\n15분이 지나 중단했다.'; child.kill() }, 15 * 60 * 1000)
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { out += d })
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, out: String(e.message || e), ms: Date.now() - t0 }) })
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out: out.slice(-30000), ms: Date.now() - t0 }) })
  })
}
function result() {
  const f = path.join(wikiDir, 'data', 'skeleton-nodes.json')
  const out = { hasSkeleton: fs.existsSync(f), hasAtlas: fs.existsSync(path.join(wikiDir, 'atlas.html')), counts: {}, menus: [], warnings: [] }
  { const md = path.join(wikiDir, 'menus'); out.pages = fs.existsSync(md) ? fs.readdirSync(md).filter((x) => x.endsWith('.md') && !x.startsWith('_')).length : 0 }
  const rep = path.join(wikiDir, 'data', 'skeleton-report.md')
  const section = (text, head) => (text.split(new RegExp(`^## ${head}.*$`, 'm'))[1] ?? '').split(/^## /m)[0].split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2).replace(/\*\*/g, '').replace(/`/g, ''))
  out.infos = []; out.links = 0; out.loose = 0; out.grade = null
  if (fs.existsSync(rep)) { const t = readText(rep); out.warnings = section(t, '경고'); out.infos = section(t, '알림'); out.loose = Number(t.match(/주소 문자열로 이은 연결 \| (\d+)/)?.[1] ?? 0)
    const g = (k) => t.match(new RegExp(`^\\| ${k} \\| (\\d+)(?: \\(([\\d.]+%)\\))?`, 'm')); if (g('확실')) out.grade = { sure: Number(g('확실')[1]), pct: g('확실')[2] ?? '', guess: Number(g('추정')?.[1] ?? 0), miss: Number(g('잇지 못한 곳')?.[1] ?? 0) } }
  { const lf = path.join(wikiDir, 'data', 'links.json'); if (fs.existsSync(lf)) try { out.links = (JSON.parse(readText(lf)).edits ?? []).length } catch { out.links = 0 } }
  if (out.hasSkeleton) {
    const nodes = JSON.parse(fs.readFileSync(f, 'utf8'))
    for (const n of nodes) if (!n.outside) out.counts[n.type] = (out.counts[n.type] ?? 0) + 1
    out.menus = nodes.filter((n) => n.type === 'menu' && !n.outside).map((n) => ({ id: n.id.slice(5), name: n.name, route: n.route ?? '' })).sort((a, b) => a.name.localeCompare(b.name, 'ko')).slice(0, 500)
  }
  return out
}
const state = () => ({
  live: true, kitVersion: versionOf(kitRepo ? path.join(kitRepo, 'kit') : base), wikiDir, installed: installed(wikiDir), installedVersion: versionOf(wikiDir),
  canInstall: !!kitRepo, kitDir: kitRepo, platform: process.platform, node: process.version, config: installed(wikiDir) ? readConfig(wikiDir) : { exists: false, sources: [], scope: [], common: [], words: [] }, result: installed(wikiDir) ? result() : null,
})
const needWiki = () => { if (!installed(wikiDir)) throw new Error('위키 폴더에 키트가 설치되어 있지 않다. 먼저 설치한다') }

const API = {
  state: () => state(),
  wiki: (b) => { // 위키 폴더 위치 바꾸기 (키트 저장소에서 열었을 때만)
    if (!kitRepo) throw new Error('이 화면은 위키 폴더에서 열었다. 위키 폴더를 바꿀 수 없다')
    const d = clean(b.dir)
    if (!path.isAbsolute(d)) throw new Error('전체 경로로 넣는다 (예: d:\\work_wiki\\wiki)')
    wikiDir = path.resolve(d)
    return state()
  },
  install: async () => {
    if (!kitRepo) throw new Error('설치 원본이 없다. 키트 저장소에서 node setup.mjs 로 연다')
    const r = await runNode(path.join(kitRepo, 'install.mjs'), [wikiDir], kitRepo)
    return { ...r, state: state() }
  },
  list, find, check,
  save: (b) => {
    needWiki()
    const c = check(b)
    if (!c.ok) return { ok: false, check: c }
    const f = path.join(wikiDir, 'config.local.md'), ex = path.join(wikiDir, 'config.local.example.md')
    const words = String(b.words ?? '').split(/[\n,]/).map(clean).filter((w) => w.length >= 2 && !/^없음/.test(w))
    const had = fs.existsSync(f) && /^##\s*공통 범위/m.test(readText(f))
    const bodies = coreBodies(c.sources, c.scope, [...new Set(words)], c.common.length || had ? c.common : null) // 공통 범위는 적었거나 이미 있을 때만 쓴다
    fs.writeFileSync(f, buildConfig(fs.existsSync(f) ? readText(f) : null, bodies, fs.existsSync(ex) ? readText(ex) : null))
    return { ok: true, file: f, check: c }
  },
  // 그림에서 끊고·잇고·확인한 연결을 저장한다 (data/links.json). 다음 추출부터 적용된다
  links: async (b) => {
    needWiki()
    return { saved: saveLinks(wikiDir, b.edits) }
  },
  run: async (b) => {
    needWiki()
    if (!Object.hasOwn(TOOLS, b.tool)) throw new Error('실행할 수 없는 도구다')
    if (b.tool === 'pages') {
      const cur = result()
      if (!cur.hasSkeleton) return { code: 2, out: '뼈대가 아직 없다. 먼저 뼈대를 뽑는다.', ms: 0, result: cur }
      if (cur.warnings.length) return { code: 2, out: `뼈대에 경고가 ${cur.warnings.length}건 있어 위키 페이지를 만들지 않았다. 틀린 뼈대로 페이지를 만들지 않기 위해서다. 경고를 먼저 해결한다.\n` + cur.warnings.map((w) => '- ' + w).join('\n'), ms: 0, result: cur }
      if (!cur.menus.length) return { code: 2, out: '담당 메뉴가 없어 만들 페이지가 없다.', ms: 0, result: cur }
    }
    const [script, ...args] = TOOLS[b.tool]
    const r = await runNode(path.join(wikiDir, 'tools', script), args, wikiDir)
    return { ...r, result: result() }
  },
  result: () => { needWiki(); return result() },
  stop: () => { setTimeout(() => process.exit(0), 150); return { ok: true } },
}

// ---------- 서버 ----------
const HEAD = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' }
// 화면은 바깥 주소로 아무것도 요청하지 못한다 (글꼴, 스크립트, 그림 모두 파일 안에 있다)
const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'"
function send(res, code, body, type = 'application/json; charset=utf-8') {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
  res.writeHead(code, { ...HEAD, 'Content-Type': type, 'Content-Length': buf.length, ...(type.startsWith('text/html') ? { 'Content-Security-Policy': CSP } : {}) })
  res.end(buf)
}
const okHost = (req) => [`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host ?? '')
const okOrigin = (req) => !req.headers.origin || [`http://127.0.0.1:${port}`, `http://localhost:${port}`].includes(req.headers.origin)
const okToken = (t) => typeof t === 'string' && t.length === token.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(token))
const readBody = (req) => new Promise((resolve, reject) => {
  let size = 0; const chunks = []
  req.on('data', (c) => { size += c.length; if (size > 256 * 1024) { reject(new Error('요청이 너무 크다')); req.destroy() } else chunks.push(c) })
  req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')) } catch { reject(new Error('요청 형식이 잘못됐다')) } })
  req.on('error', reject)
})
let idle = null
const touch = () => { clearTimeout(idle); idle = setTimeout(() => { console.log('30분 동안 쓰지 않아 설정 화면을 끝낸다.'); process.exit(0) }, IDLE_MS) }

const server = http.createServer(async (req, res) => {
  touch()
  try {
    if (!okHost(req)) return send(res, 403, { error: '허용되지 않은 접근이다' })
    const url = new URL(req.url, `http://127.0.0.1:${port}`)
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) return send(res, 200, fs.readFileSync(path.join(base, 'setup.html')), 'text/html; charset=utf-8')
    if (req.method === 'GET' && url.pathname === '/atlas') {
      if (!okToken(url.searchParams.get('t'))) return send(res, 403, { error: '열쇠가 맞지 않는다. 설정 화면에서 다시 연다' })
      const f = path.join(wikiDir, 'atlas.html')
      return fs.existsSync(f) ? send(res, 200, fs.readFileSync(f), 'text/html; charset=utf-8') : send(res, 404, { error: 'atlas.html 이 아직 없다' })
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
      if (!okOrigin(req) || !okToken(req.headers['x-wiki-token'])) return send(res, 403, { error: '열쇠가 맞지 않는다. 터미널에 나온 주소로 다시 연다' })
      if (!/^application\/json/.test(req.headers['content-type'] ?? '')) return send(res, 415, { error: '요청 형식이 잘못됐다' })
      const name = url.pathname.slice(5)
      if (!Object.hasOwn(API, name)) return send(res, 404, { error: '없는 기능이다' })
      return send(res, 200, await API[name](await readBody(req)))
    }
    send(res, 404, { error: '없는 주소다' })
  } catch (e) { send(res, 400, { error: String(e?.message ?? e) }) }
})
server.on('error', (e) => { console.error(`설정 화면을 열지 못했다: ${e.message}`); process.exit(1) })
server.listen(Number(flagVal('--port')) || 0, '127.0.0.1', () => {
  port = server.address().port
  const url = `http://127.0.0.1:${port}/?t=${token}`
  console.log('== wiki-kit 설정 화면 ==')
  console.log(`위키 폴더: ${wikiDir}${installed(wikiDir) ? '' : '  (아직 설치 전)'}`)
  console.log(`주소: ${url}`)
  console.log('브라우저가 열리지 않으면 위 주소를 복사해 브라우저 주소창에 붙여 넣는다.')
  console.log('이 컴퓨터 안에서만 열린다. 끝내려면 화면의 "설정 화면 끝내기"를 누르거나 여기서 Ctrl+C 를 누른다.')
  touch()
  if (argv.includes('--no-open')) return
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]
  try { spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => console.log('브라우저를 자동으로 열지 못했다. 위 주소를 브라우저에 붙여 넣는다.')).unref() } catch { console.log('브라우저를 자동으로 열지 못했다. 위 주소를 브라우저에 붙여 넣는다.') }
})
