-- PostgreSQL: 테이블 정의서를 뽑는 쿼리 (조회만 한다). 결과를 CSV로 저장해 data/raw/ 에 넣는다. 설명은 sql/README.md
-- 바꿀 곳: 'public' = 스키마, 'tb\_shop\_%' = 담당 테이블 이름 조건. 전체를 뽑으려면 LIKE 줄을 지운다.

-- 1) data/raw/columns.csv
SELECT c.relname AS table_name,
       a.attname AS column_name,
       format_type(a.atttypid, a.atttypmod) AS data_type,
       CASE WHEN EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid AND i.indisprimary AND a.attnum = ANY (i.indkey)) THEN 'Y' END AS pk,
       replace(replace(col_description(c.oid, a.attnum), chr(13), ' '), chr(10), ' ') AS comments
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
 WHERE c.relkind IN ('r', 'p', 'v', 'm')
   AND n.nspname = 'public'
   AND c.relname LIKE 'tb\_shop\_%'
 ORDER BY c.relname, a.attnum;

-- 2) data/raw/tables.csv
SELECT c.relname AS table_name,
       replace(replace(obj_description(c.oid, 'pg_class'), chr(13), ' '), chr(10), ' ') AS comments
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind IN ('r', 'p', 'v', 'm')
   AND n.nspname = 'public'
   AND c.relname LIKE 'tb\_shop\_%'
 ORDER BY c.relname;

-- 3) data/raw/fk.csv  (선언된 FK가 없으면 0건이다. 그래도 관계는 소스의 조인에서 찾는다)
SELECT c.relname  AS table_name,
       a.attname  AS column_name,
       rc.relname AS ref_table,
       ra.attname AS ref_column,
       k.conname  AS constraint_name
  FROM pg_constraint k
  JOIN pg_class c      ON c.oid = k.conrelid
  JOIN pg_namespace n  ON n.oid = c.relnamespace
  JOIN pg_class rc     ON rc.oid = k.confrelid
  CROSS JOIN LATERAL unnest(k.conkey, k.confkey) WITH ORDINALITY AS u(col, ref_col, pos)
  JOIN pg_attribute a  ON a.attrelid = k.conrelid  AND a.attnum = u.col
  JOIN pg_attribute ra ON ra.attrelid = k.confrelid AND ra.attnum = u.ref_col
 WHERE k.contype = 'f'
   AND n.nspname = 'public'
   AND c.relname LIKE 'tb\_shop\_%'
 ORDER BY c.relname, k.conname, u.pos;
