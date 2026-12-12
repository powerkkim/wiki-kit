-- SQL Server: 테이블 정의서를 뽑는 쿼리 (조회만 한다). 결과를 CSV로 저장해 data/raw/ 에 넣는다. 설명은 sql/README.md
-- 바꿀 곳: 'dbo' = 스키마, 'TB[_]SHOP[_]%' = 담당 테이블 이름 조건. 전체를 뽑으려면 LIKE 줄을 지운다.

-- 1) data/raw/columns.csv
SELECT t.name AS TABLE_NAME,
       c.name AS COLUMN_NAME,
       ty.name
         + CASE WHEN ty.name IN ('varchar', 'char', 'varbinary') THEN '(' + CASE WHEN c.max_length = -1 THEN 'max' ELSE CAST(c.max_length AS varchar(10)) END + ')'
                WHEN ty.name IN ('nvarchar', 'nchar') THEN '(' + CASE WHEN c.max_length = -1 THEN 'max' ELSE CAST(c.max_length / 2 AS varchar(10)) END + ')'
                WHEN ty.name IN ('decimal', 'numeric') THEN '(' + CAST(c.precision AS varchar(10)) + ',' + CAST(c.scale AS varchar(10)) + ')'
                ELSE '' END AS DATA_TYPE,
       CASE WHEN pk.column_id IS NOT NULL THEN 'Y' END AS PK,
       REPLACE(REPLACE(CAST(ep.value AS nvarchar(4000)), CHAR(13), ' '), CHAR(10), ' ') AS COMMENTS
  FROM sys.tables t
  JOIN sys.schemas s ON s.schema_id = t.schema_id
  JOIN sys.columns c ON c.object_id = t.object_id
  JOIN sys.types ty  ON ty.user_type_id = c.user_type_id
  LEFT JOIN (SELECT ic.object_id, ic.column_id
               FROM sys.indexes i
               JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
              WHERE i.is_primary_key = 1) pk
    ON pk.object_id = c.object_id AND pk.column_id = c.column_id
  LEFT JOIN sys.extended_properties ep
    ON ep.major_id = c.object_id AND ep.minor_id = c.column_id AND ep.class = 1 AND ep.name = 'MS_Description'
 WHERE s.name = 'dbo'
   AND t.name LIKE 'TB[_]SHOP[_]%'
 ORDER BY t.name, c.column_id;

-- 2) data/raw/tables.csv
SELECT t.name AS TABLE_NAME,
       REPLACE(REPLACE(CAST(ep.value AS nvarchar(4000)), CHAR(13), ' '), CHAR(10), ' ') AS COMMENTS
  FROM sys.tables t
  JOIN sys.schemas s ON s.schema_id = t.schema_id
  LEFT JOIN sys.extended_properties ep
    ON ep.major_id = t.object_id AND ep.minor_id = 0 AND ep.class = 1 AND ep.name = 'MS_Description'
 WHERE s.name = 'dbo'
   AND t.name LIKE 'TB[_]SHOP[_]%'
 ORDER BY t.name;

-- 3) data/raw/fk.csv  (선언된 FK가 없으면 0건이다. 그래도 관계는 소스의 조인에서 찾는다)
SELECT pt.name AS TABLE_NAME,
       pc.name AS COLUMN_NAME,
       rt.name AS REF_TABLE,
       rc.name AS REF_COLUMN,
       fk.name AS CONSTRAINT_NAME
  FROM sys.foreign_keys fk
  JOIN sys.foreign_key_columns fc ON fc.constraint_object_id = fk.object_id
  JOIN sys.tables pt  ON pt.object_id = fk.parent_object_id
  JOIN sys.schemas s  ON s.schema_id = pt.schema_id
  JOIN sys.columns pc ON pc.object_id = fc.parent_object_id AND pc.column_id = fc.parent_column_id
  JOIN sys.tables rt  ON rt.object_id = fk.referenced_object_id
  JOIN sys.columns rc ON rc.object_id = fc.referenced_object_id AND rc.column_id = fc.referenced_column_id
 WHERE s.name = 'dbo'
   AND pt.name LIKE 'TB[_]SHOP[_]%'
 ORDER BY pt.name, fk.name, fc.constraint_column_id;
