// wiki-kit 설정 화면을 연다 — 위키 폴더 설치, 소스 위치와 담당 범위 지정, 뼈대 추출, 그림 생성까지 화면에서 한다
// 실행:  node setup.mjs [위키 폴더]      위키 폴더를 생략하면 이 저장소 옆의 wiki 폴더
// 옵션:  --no-open   브라우저를 자동으로 열지 않는다 (터미널에 나온 주소를 직접 연다)
//
// 이 컴퓨터 안(127.0.0.1)에서만 열리는 화면이다. 자세한 것은 kit/tools/wiki-setup.mjs 의 머리말을 본다.
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
process.env.WIKI_KIT_DIR = here
await import(pathToFileURL(path.join(here, 'kit', 'tools', 'wiki-setup.mjs')).href)
