-- MySQL / MariaDB: 테이블 정의서를 뽑는 쿼리 (조회만 한다). 결과를 CSV로 저장해 data/raw/ 에 넣는다. 설명은 sql/README.md
-- 바꿀 곳: 'my_db' = DB(스키마) 이름, 'tb\_shop\_%' = 담당 테이블 이름 조건. 전체를 뽑으려면 LIKE 줄을 지운다.

-- 1) data/raw/columns.csv
SELECT c.TABLE_NAME  AS TABLE_NAME,
       c.COLUMN_NAME AS COLUMN_NAME,
       c.COLUMN_TYPE AS DATA_TYPE,
       CASE WHEN c.COLUMN_KEY = 'PRI' THEN 'Y' END AS PK,
       REPLACE(REPLACE(c.COLUMN_COMMENT, CHAR(13), ' '), CHAR(10), ' ') AS COMMENTS
  FROM information_schema.COLUMNS c
 WHERE c.TABLE_SCHEMA = 'my_db'
   AND c.TABLE_NAME LIKE 'tb\_shop\_%'
 ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION;

-- 2) data/raw/tables.csv
SELECT t.TABLE_NAME AS TABLE_NAME,
       REPLACE(REPLACE(t.TABLE_COMMENT, CHAR(13), ' '), CHAR(10), ' ') AS COMMENTS
  FROM information_schema.TABLES t
 WHERE t.TABLE_SCHEMA = 'my_db'
   AND t.TABLE_NAME LIKE 'tb\_shop\_%'
 ORDER BY t.TABLE_NAME;

-- 3) data/raw/fk.csv  (선언된 FK가 없으면 0건이다. 그래도 관계는 소스의 조인에서 찾는다)
SELECT k.TABLE_NAME             AS TABLE_NAME,
       k.COLUMN_NAME            AS COLUMN_NAME,
       k.REFERENCED_TABLE_NAME  AS REF_TABLE,
       k.REFERENCED_COLUMN_NAME AS REF_COLUMN,
       k.CONSTRAINT_NAME        AS CONSTRAINT_NAME
  FROM information_schema.KEY_COLUMN_USAGE k
 WHERE k.TABLE_SCHEMA = 'my_db'
   AND k.REFERENCED_TABLE_NAME IS NOT NULL
   AND k.TABLE_NAME LIKE 'tb\_shop\_%'
 ORDER BY k.TABLE_NAME, k.CONSTRAINT_NAME, k.ORDINAL_POSITION;
