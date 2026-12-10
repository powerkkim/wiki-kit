// wiki-scan v0.5 — 밖으로 내보낼 파일에 고유 정보·개인 정보가 섞였는지 검사한다 (외부 패키지 없음)
// 실행:  node tools/wiki-scan.mjs <파일 또는 폴더> [--words <금지어 파일>]
//   --words 를 생략하면 현재 폴더의 config.local.md 의 "금지어" 항목을 쓴다 (있을 때).
//   금지어 파일은 한 줄에 단어 하나, 또는 "- 단어" 형식. # 으로 시작하는 줄은 무시한다.
// 읽기만 한다. 1건이라도 나오면 종료 코드 1.
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const wi = args.indexOf('--words')
const wordsFile = wi >= 0 ? args[wi + 1] : fs.existsSync('config.local.md') ? 'config.local.md' : null
const target = args.filter((a, i) => !a.startsWith('--') && !(wi >= 0 && i === wi + 1))[0]
if (!target || !fs.existsSync(target)) {
  console.error('사용법: node tools/wiki-scan.mjs <파일 또는 폴더> [--words <금지어 파일>]')
  process.exit(2)
}

// 금지어
let words = []
if (wordsFile && fs.existsSync(wordsFile)) {
  let text = fs.readFileSync(wordsFile, 'utf8')
  if (path.basename(wordsFile) === 'config.local.md') text = text.split(/^## 금지어.*$/m)[1]?.split(/^## /m)[0] ?? ''
  words = text.split('\n').map((l) => l.replace(/^\s*[-*]\s*/, '').trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('{') && !/^없음/.test(l))
    .flatMap((l) => l.split(/\s*,\s*/)).filter((w) => w.length >= 2)
}

// 형태로 찾는 것
const RULES = [
  ['이메일 주소', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g],
  ['IP 주소', /\b(?:\d{1,3}\.){3}\d{1,3}\b/g],
  ['접속 문자열', /\bjdbc:[a-z0-9]+:\S+/gi],
  ['비밀번호·키 값', /\b(?:password|passwd|pwd|secret|api[_-]?key|token)\b\s*[=:]\s*["']?[^\s"'{}<>]{4,}/gi],
  ['전화번호', /\b0\d{1,2}[-.\s]\d{3,4}[-.\s]\d{4}\b/g],
  ['주민등록번호 형태', /\b\d{6}[-\s][1-4]\d{6}\b/g],
  ['사설 인증 키', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
  ['내부망 주소로 보이는 URL', /\bhttps?:\/\/[^\s/"'`)]*\.(?:local|internal|corp|intra|lan)\b[^\s"'`)]*/gi],
  ['윈도우 사용자 경로', /\b[A-Za-z]:\\Users\\[^\\\s"'`]+/g],
  ['홈 폴더 경로', /(?:\/home\/|\/Users\/)[A-Za-z0-9._-]+/g],
]
// 예시로 써도 되는 값 (문서·도구 안의 설명용)
const ALLOW = [/^noreply@/i, /@users\.noreply\.github\.com$/i, /@example\.(com|org)$/i, /^127\.0\.0\.1$/, /^0\.0\.0\.0$/]

const SKIP_DIR = new Set(['.git', 'node_modules', 'target', 'dist', 'build'])
const TEXT_EXT = /\.(md|mjs|js|ts|vue|json|java|xml|sql|csv|txt|ya?ml|properties|html|css|gitignore)$/i
function files(p, out = []) {
  const st = fs.statSync(p)
  if (st.isFile()) out.push(p)
  else for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name)) files(path.join(p, e.name), out) }
    else out.push(path.join(p, e.name))
  }
  return out
}

const hits = []
const self = path.basename(new URL(import.meta.url).pathname)
for (const f of files(target)) {
  if (!TEXT_EXT.test(f) && path.basename(f) !== '.gitignore') { hits.push(`${f}: 글자 파일이 아니다. 내용을 검사하지 못했다`); continue }
  const isSelf = path.basename(f) === self
  fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    const at = `${f}:${i + 1}`
    for (const w of words) if (line.toLowerCase().includes(w.toLowerCase())) hits.push(`${at}: 금지어 "${w}"`)
    if (isSelf || line.includes('wiki-scan:ignore')) return // 규칙을 정의하는 줄은 형태 검사에서 뺀다 (금지어 검사는 한다)
    for (const [name, re] of RULES) {
      for (const m of line.matchAll(re)) if (!ALLOW.some((a) => a.test(m[0]))) hits.push(`${at}: ${name} → ${m[0].slice(0, 60)}`)
    }
  })
}

console.log('== 내보내기 전 검사 ==')
console.log(`대상: ${target} / 금지어 ${words.length}개${wordsFile ? ` (${wordsFile})` : ' (금지어 파일 없음)'}`)
console.log(`발견 ${hits.length}건`)
for (const h of hits) console.log(h)
if (!hits.length) console.log('형태 검사와 금지어 검사를 통과했다. 그래도 내보내기 전에 사람이 한 번 읽는다.')
process.exit(hits.length ? 1 : 0)
