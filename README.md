# wiki-kit

업무 시스템의 소스를 AI가 위키로 정리하고, 그 위키를 근거로 질문에 답하게 하는 틀이다.
Claude Code(터미널 또는 VS Code 플러그인)에서 쓴다.

- 키트 버전: v0.5 (2026-12-10)
- 대상: Spring(컨트롤러·서비스) + MyBatis XML + Vue 3 구성의 프로젝트. 다른 구성은 도구가 일부를 놓친다.
- 필요한 것: Claude Code, Node.js 18 이상(도구 실행용. 없어도 절차는 진행된다)

이 저장소에는 틀과 가짜 샘플만 있다. 실제 시스템의 정보는 여기에 두지 않는다.

## 생각하는 방식

- 위키의 중심은 **메뉴(기능)** 다. 메뉴 하나를 화면 → API → 서비스 → SQL → 테이블 → 권한까지 따라간다.
- 기계적으로 뽑을 수 있는 것은 도구가 뽑는다(뼈대). AI는 그 뼈대를 출발점으로 소스에서 **확인한 것만** 페이지로 쓴다.
- 모든 사실에 출처(`별칭:경로:줄`)를 붙인다. 확인하지 못한 것은 `확인 필요`로 남긴다.
- 소스는 읽기만 한다. 위키는 소스 폴더 밖의 별도 폴더에 만든다.

## 설치

1. 이 저장소를 내려받는다. (git clone 또는 ZIP)
2. 소스 폴더 밖에, 그리고 이 저장소 폴더 밖에 위키 폴더를 정한다.
3. 설치한다.

       node install.mjs <위키 폴더>

   Node.js가 없으면 `kit/` 폴더의 내용을 위키 폴더에 그대로 복사한다. (숨김 폴더 `.claude` 포함)
4. VS Code에서 위키 폴더를 열고, 소스 폴더를 같은 작업 영역에 추가한다.
5. Claude Code에서 `/wiki-diagnose`를 실행한다.

키트를 새 버전으로 올릴 때도 같은 명령을 다시 실행한다. 이미 만든 페이지·목차·기록·설정·데이터는 건드리지 않는다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `/wiki-diagnose` | 소스 구조를 파악해 `config.local.md`를 만든다. 처음 한 번 |
| `/wiki-extract` | 소스 전체에서 뼈대(메뉴·화면·API·SQL·테이블 연결)를 도구로 뽑는다 |
| `/wiki-menu 메뉴이름` | 메뉴 1개를 끝까지 확인해 페이지를 만든다 |
| `/wiki-roles` | 사람이 뽑아 둔 권한 데이터(CSV)로 역할 페이지를 만든다 |
| `/wiki-atlas` | 연결 데이터를 한 장짜리 시각화 화면(`atlas.html`)으로 만든다 |
| `/wiki-check` | 빠진 것, 확인 필요, 낡은 페이지를 찾는다 |
| `/wiki-report` | 키트 개선점을 밖으로 가져갈 수 있는 보고 파일로 만든다 |
| 그냥 질문 | 위키를 근거로 답한다 |

명령이 인식되지 않으면 "`.claude/skills/wiki-diagnose/SKILL.md`대로 진행해줘"처럼 파일을 가리켜 말한다.

## 도구

위키 폴더에서 실행한다.

| 도구 | 하는 일 |
|---|---|
| `node tools/wiki-extract.mjs` | 뼈대 추출. `data/skeleton-*.json`, `data/skeleton-report.md`를 만든다 |
| `node tools/wiki-lint.mjs` | 형식 점검. 양식 항목, 출처 파일과 줄, JSON, 링크, 목차 |
| `node tools/wiki-atlas.mjs` | 시각화 화면 생성. `atlas.html` 하나를 만든다. 브라우저로 바로 열린다 |
| `node tools/wiki-scan.mjs <파일>` | 밖으로 내보낼 파일에 고유 정보가 섞였는지 검사 |

## 폴더

    kit/        위키 폴더에 설치되는 파일 (규칙, 양식, 절차, 도구)
    sample/     가짜 백엔드·프론트. 키트를 시험하는 용도. 빌드·실행되지 않는다
                atlas-sample.html 은 이 샘플로 만든 시각화 화면이다. 내려받아 브라우저로 열어 본다
    install.mjs 설치 스크립트

## 샘플로 써 보기

    node install.mjs ../wiki-test
    cd ../wiki-test

`config.local.md`를 만들고 "소스 위치" 표에 `sample/sample-backend`(BE)와 `sample/sample-frontend`(FE)의 경로를 적은 뒤:

    node tools/wiki-extract.mjs
    node tools/wiki-lint.mjs

또는 Claude Code에서 `/wiki-diagnose`부터 실행한다.

## 밖으로 나가는 정보

위키의 내용(페이지, 데이터, 설정, `atlas.html`)은 위키 폴더 밖으로 내보내지 않는다.
키트를 고치기 위해 나가는 것은 `/wiki-report`가 만든 보고 파일 하나이며,
`tools/wiki-scan.mjs` 검사를 통과하고 사람이 직접 읽은 뒤에만 내보낸다.

## 한계

- 도구는 정규식 기반이다. 공통 호출 함수, 주소 상수, DB로만 관리하는 메뉴, JPA·어노테이션 SQL, 스토어를 거치는 호출은 놓친다. 놓친 것은 보고서의 "직접 확인할 것" 목록과 진단 결과로 드러난다.
- AI가 쓴 페이지는 초안이다. 사람이 확인해 상태를 `확인됨`으로 바꾼다.

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v0.5 | 2026-12-10 | 시각화 화면: `wiki-atlas.mjs`, `/wiki-atlas`. 메뉴 흐름, 테이블 영향 범위, 메뉴×테이블 표 |
| v0.4 | 2026-12-10 | 저장소 형태로 재구성. `install.mjs`, 내보내기 전 검사 도구 `wiki-scan.mjs`, `/wiki-report` 추가. 개인 정보·고유 정보 규칙 강화 |
| v0.3 | 2026-12-10 | 뼈대 추출 도구 `wiki-extract.mjs`, `/wiki-extract` |
| v0.2 | 2026-12-10 | 출처 형식, 항목 id 규칙, 흐름 요약, 동작별 권한 검사 위치, `/wiki-roles`, 점검 도구 `wiki-lint.mjs` |
| v0.1 | 2026-12-10 | 첫 버전 |
