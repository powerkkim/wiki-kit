# 테이블 정의서를 DB에서 뽑는 쿼리

소스에는 컬럼의 타입·설명·기본 키가 없다. DB에서 한 번 뽑아 넣으면 그림(atlas)의 "테이블 영향도"와 "데이터 구조"에 나온다.
넣지 않아도 도구는 돈다. 그때는 SQL에 나온 컬럼만 보인다.

## 순서

1. 쓰는 DB에 맞는 파일을 연다: `oracle.sql`, `postgresql.sql`, `mysql.sql`, `sqlserver.sql`
2. 파일 맨 위의 **스키마 이름**과 **테이블 이름 조건**을 자기 것으로 바꾼다. 담당 테이블만 뽑아도 되고 전체를 뽑아도 된다.
3. 쿼리를 하나씩 DB 도구(DBeaver, SQL Developer, Toad, SSMS 등)에서 실행하고, 결과를 CSV로 저장한다. 머리줄(컬럼 이름)을 포함해 저장한다.
4. 저장한 파일을 위키 폴더의 `data/raw/` 에 아래 이름으로 넣는다.
5. `node tools/wiki-extract.mjs` 와 `node tools/wiki-atlas.mjs` 를 다시 실행한다.

| 쿼리 | 저장할 파일 | 들어 있는 것 | 꼭 필요한가 |
|---|---|---|---|
| 1 | `data/raw/columns.csv` | 테이블별 컬럼, 타입, 기본 키, 컬럼 설명 | 권장 |
| 2 | `data/raw/tables.csv` | 테이블 설명 | 선택 |
| 3 | `data/raw/fk.csv` | DB에 선언된 FK | 선택. FK를 선언하지 않는 DB라면 결과가 0건이다. 그래도 된다 |

## FK가 없어도 관계는 나온다

FK를 DB에 선언하지 않는 시스템이 많다. 도구는 소스의 SQL에서 조인 조건(`A.X = B.Y`, `USING`, `IN (SELECT ...)`)을 읽어 테이블 사이의 관계를 찾는다.
결과는 `data/skeleton-relations.csv` 에 있고, 추출을 다시 하면 새로 만든다. `fk.csv` 를 넣으면 선언된 것과 합쳐 보여준다.

관계의 방향(어느 쪽이 참조하는가)은 `fk.csv` 나 `columns.csv` 의 기본 키 정보가 있을 때만 정한다. 없으면 "방향 모름"으로 둔다. 추측하지 않는다.

## 파일 형식

도구는 아래를 모두 읽는다. 저장한 그대로 넣으면 된다.

- 글자: UTF-8, UTF-16, 한글 윈도우 엑셀이 저장하는 CP949
- 구분: 쉼표, 탭, 세미콜론
- 머리줄 이름: `TABLE_NAME` / `table`, `COLUMN_NAME` / `column`, `DATA_TYPE` / `type`, `PK`, `COMMENTS` / `comment`, `REF_TABLE`, `REF_COLUMN`, `CONSTRAINT_NAME` / `name` (대소문자 구분 없음)
- 설명 안의 쉼표와 줄바꿈 (따옴표로 감싸져 있으면 된다)

머리줄을 읽지 못하면 추출 결과의 "경고"에 이유가 나온다.

## 주의

- 이 파일들에는 실제 테이블 이름과 설명이 들어간다. 위키 폴더 밖으로 내보내지 않는다.
- 쿼리는 조회만 한다. DB를 바꾸지 않는다.
- 사전 뷰(`ALL_TAB_COLUMNS`, `information_schema` 등)를 볼 권한이 없으면 결과가 비어 있을 수 있다. Oracle은 파일 안의 `USER_` 뷰 안내를 본다.
