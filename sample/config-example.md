# 프로젝트 고유 설정 (샘플용)

위키 폴더에 `config.local.md`라는 이름으로 복사해 쓴다. 경로는 위키 폴더 기준이다.
아래는 위키 폴더를 이 저장소 옆에 `wiki-test`로 만든 경우다.

## 소스 위치

| 별칭 | 구분 | 경로 |
|---|---|---|
| BE | 백엔드 | ../wiki-kit/sample/sample-backend |
| FE | 프론트엔드 | ../wiki-kit/sample/sample-frontend |

## 담당 범위

전체 소스 중 "클레임" 모듈만 담당한다고 가정한 예다. 이 표를 지우면 전체가 담당 범위가 된다.

| 별칭 | 포함 경로 |
|---|---|
| FE | src/modules/claim |
| BE | src/main/java/com/sample/claim |
| BE | src/main/resources/mapper/claim |

## 금지어 (키트에 섞이면 안 되는 단어)

- 없음
