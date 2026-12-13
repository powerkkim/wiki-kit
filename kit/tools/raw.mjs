// raw.mjs — DB에서 뽑아 data/raw/ 에 넣은 목록(columns.csv, tables.csv, fk.csv)을 읽고, 테이블 사이의 관계 목록을 만든다.
// wiki-extract 와 wiki-atlas 가 함께 쓴다. 외부 패키지 없음.
import fs from 'node:fs'
import path from 'node:path'

// 엑셀·DB 도구가 저장한 파일을 그대로 읽는다: UTF-8, UTF-16, 한글 윈도우(CP949) / 쉼표·탭·세미콜론 / 따옴표 안의 줄바꿈
function decode(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2))
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { /* UTF-8 이 아니다 */ }
  try { return new TextDecoder('euc-kr').decode(buf) } catch { return buf.toString('latin1') }
}
export function readCsv(file) {
  const text = decode(fs.readFileSync(file)).replace(/^\uFEFF/, '')
  const first = text.split(/\r?\n/)[0] || ''
  const count = (ch) => first.split(ch).length - 1
  const sep = [',', '\t', ';'].sort((a, b) => count(b) - count(a))[0]
  const rows = []
  let row = [], cur = '', q = false
  const cell = () => { row.push(cur.replace(/\s*\r?\n\s*/g, ' ').trim()); cur = '' }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++ } else if (ch === '"') q = false; else cur += ch }
    else if (ch === '"' && !cur.trim()) { q = true; cur = '' }
    else if (ch === sep) cell()
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; cell(); if (row.some((x) => x)) rows.push(row); row = [] }
    else cur += ch
  }
  cell(); if (row.some((x) => x)) rows.push(row)
  const head = (rows.shift() || []).map((h) => h.toLowerCase().replace(/\s+/g, '_'))
  return { head, rows }
}
// 머리줄 이름은 DB 도구마다 다르다. 아는 이름은 모두 받는다.
const NAMES = {
  table: ['table', 'table_name', 'tablename', '테이블', '테이블명'],
  column: ['column', 'column_name', 'columnname', '컬럼', '컬럼명'],
  type: ['type', 'data_type', 'column_type', '타입'],
  pk: ['pk', 'primary_key', 'is_pk', 'column_key'],
  comment: ['comment', 'comments', 'column_comment', 'table_comment', 'description', '설명', '코멘트'],
  ref_table: ['ref_table', 'ref_table_name', 'referenced_table_name', 'r_table_name'],
  ref_column: ['ref_column', 'ref_column_name', 'referenced_column_name', 'r_column_name'],
  name: ['name', 'constraint_name'],
}
function table(root, file, need, notes) {
  const f = path.join(root, 'data/raw', file)
  if (!fs.existsSync(f)) return []
  const { head, rows } = readCsv(f)
  const ix = Object.fromEntries(Object.entries(NAMES).map(([k, names]) => [k, head.findIndex((h) => names.includes(h))]))
  const miss = need.filter((k) => ix[k] < 0)
  if (miss.length) { notes.push(`data/raw/${file}: 머리줄에 ${miss.join(', ')} 이(가) 없다. 이 파일은 건너뛴다. (지금 머리줄: ${head.join(', ') || '없음'})`); return [] }
  const up = (k, r) => (ix[k] < 0 ? '' : (r[ix[k]] || '')).toUpperCase().split('.').pop()
  const raw = (k, r) => (ix[k] < 0 ? '' : r[ix[k]] || '')
  return rows.map((r) => ({ table: up('table', r), column: up('column', r), type: raw('type', r), pk: /^(y|yes|true|1|pk|p|pri)$/i.test(raw('pk', r)), comment: raw('comment', r), ref_table: up('ref_table', r), ref_column: up('ref_column', r), name: raw('name', r) }))
}
// -> { columns: { T: [{ name, type, pk, comment }] }, tables: { T: 설명 }, fks: [{ table, column, ref_table, ref_column, name }], notes: [읽지 못한 이유] }
export function loadRaw(root) {
  const notes = [], columns = {}, tables = {}, fks = []
  for (const r of table(root, 'columns.csv', ['table', 'column'], notes)) if (r.table && r.column && !(columns[r.table] ??= []).some((c) => c.name === r.column)) columns[r.table].push({ name: r.column, type: r.type, pk: r.pk, comment: r.comment })
  for (const r of table(root, 'tables.csv', ['table'], notes)) if (r.table && r.comment) tables[r.table] = r.comment
  for (const r of table(root, 'fk.csv', ['table', 'column', 'ref_table', 'ref_column'], notes)) if (r.table && r.column && r.ref_table && r.ref_column) fks.push({ table: r.table, column: r.column, ref_table: r.ref_table, ref_column: r.ref_column, name: r.name })
  return { columns, tables, fks, notes }
}
// 테이블 사이의 관계: SQL의 조인 조건에서 찾은 것 + DB에 선언된 것(fk.csv). DB에 FK가 없어도 조인만으로 나온다.
// 방향(어느 쪽이 참조하는가): DB 선언이 있으면 그대로, 없으면 기본 키 정보(columns.csv)로 정한다. 둘 다 없으면 모름.
// -> [{ from: [테이블, 컬럼], to: [테이블, 컬럼], dir: 'fk' | '1:1' | 'unknown', basis: 'db' | 'join' | 'db+join', sqls: [sql id], name? }]   (from 이 to 를 참조한다)
export function buildRelations(sqlNodes, raw) {
  const M = new Map()
  const get = (p, q) => { const [a, b] = [p, q].sort(); const k = `${a}=${b}`; return M.get(k) ?? M.set(k, { a: a.split('.'), b: b.split('.'), sqls: [], db: null }).get(k) }
  for (const n of sqlNodes) for (const j of n.joins || []) get(j[0], j[1]).sqls.push(n.id)
  for (const f of raw.fks) get(`${f.table}.${f.column}`, `${f.ref_table}.${f.ref_column}`).db = f
  const wholePk = ([t, c]) => { const pk = (raw.columns[t] || []).filter((x) => x.pk); return pk.length === 1 && pk[0].name === c }
  const out = []
  for (const r of M.values()) {
    let from = r.a, to = r.b, dir = 'unknown'
    if (r.db) { from = [r.db.table, r.db.column]; to = [r.db.ref_table, r.db.ref_column]; dir = 'fk' }
    else { const pa = wholePk(r.a), pb = wholePk(r.b); if (pa && pb) dir = '1:1'; else if (pa) { from = r.b; to = r.a; dir = 'fk' } else if (pb) dir = 'fk' }
    out.push({ from, to, dir, basis: r.db ? (r.sqls.length ? 'db+join' : 'db') : 'join', sqls: [...new Set(r.sqls)], ...(r.db?.name ? { name: r.db.name } : {}) })
  }
  return out.sort((x, y) => x.from.join('.').localeCompare(y.from.join('.')) || x.to.join('.').localeCompare(y.to.join('.')))
}
export function relationsCsv(rels, nameOf) {
  const q = (v) => (/[",\r\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))
  return ['table,column,ref_table,ref_column,direction,basis,sql_count,sql_examples', ...rels.map((r) => [r.from[0], r.from[1], r.to[0], r.to[1], r.dir, r.basis, r.sqls.length, r.sqls.slice(0, 3).map(nameOf).join(' | ')].map(q).join(','))].join('\n') + '\n'
}

// ---------- 사람이 그림에서 고친 연결 (data/links.json) ----------
// 그림에서 끊고(cut)·잇고(add)·추정을 맞다고 확인한(ok) 것. 뼈대는 뽑을 때마다 새로 만들므로, 고친 것은 따로 두고 그 위에 다시 적용한다.
// { version: 1, savedAt, edits: [{ op, from, to, type, note?, edge? }] }   edge: 끊을 때의 연결 사본 (취소하면 되살리는 데 쓴다)
export const LINK_OPS = ['cut', 'add', 'ok'], LINK_TYPES = ['opens', 'uses', 'calls', 'reads', 'writes']
export function checkEdits(edits) { // 형식이 맞는 것만 돌려준다. 틀리면 이유를 던진다
  if (!Array.isArray(edits)) throw new Error('고친 목록의 형식이 틀리다')
  if (edits.length > 5000) throw new Error('고친 것이 너무 많다')
  const str = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max
  return edits.map((e) => {
    if (!e || !LINK_OPS.includes(e.op)) throw new Error(`고친 동작을 알 수 없다: ${String(e?.op).slice(0, 20)}`)
    if (!str(e.from, 600) || !str(e.to, 600) || !LINK_TYPES.includes(e.type)) throw new Error('고친 연결의 양 끝이나 종류가 틀리다')
    const out = { op: e.op, from: e.from, to: e.to, type: e.type }
    if (str(e.note, 300)) out.note = e.note
    if (str(e.at, 40)) out.at = e.at
    if (e.op === 'cut' && e.edge && typeof e.edge === 'object') { const g = {}; for (const k of ['source', 'fn', 'loose', 'indirect', 'sub', 'at']) if (['string', 'boolean'].includes(typeof e.edge[k])) g[k] = e.edge[k]; out.edge = g }
    return out
  })
}
export function loadLinks(root) { // -> { edits, savedAt, error? }
  const f = path.join(root, 'data/links.json')
  if (!fs.existsSync(f)) return { edits: [], savedAt: '' }
  try { const v = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); return { edits: checkEdits(v.edits ?? []), savedAt: String(v.savedAt ?? '') } }
  catch (e) { return { edits: [], savedAt: '', error: `data/links.json 을 읽지 못해 고친 연결을 적용하지 않았다 (${e.message}). 그림에서 다시 저장하면 새로 쓴다.` } }
}
export function saveLinks(root, edits) {
  const clean = checkEdits(edits)
  fs.mkdirSync(path.join(root, 'data'), { recursive: true })
  fs.writeFileSync(path.join(root, 'data/links.json'), JSON.stringify({ version: 1, savedAt: new Date().toISOString(), edits: clean }, null, 2) + '\n')
  return clean.length
}
// edges: Map("from|to|type" -> 연결). 그 자리에서 고친다. hasNode(id): 그 항목이 있는가
// -> { cut, add, ok, stale: [{ edit, why }] }
// 추정 이유(why)는 지우지 않는다. 사람이 확인한 연결(manual)은 이유가 남아 있어도 확실한 것으로 본다 — 확인을 취소하면 다시 추정이 된다
export function applyLinks(edges, hasNode, edits) {
  const r = { cut: 0, add: 0, ok: 0, stale: [] }
  for (const ed of edits) {
    const k = `${ed.from}|${ed.to}|${ed.type}`
    if (ed.op === 'cut') { if (edges.delete(k)) r.cut++; else r.stale.push({ edit: ed, why: '끊을 연결이 이제 없다 (소스가 바뀌었거나 도구가 더는 잇지 않는다)' }) }
    else if (ed.op === 'add') {
      if (!hasNode(ed.from) || !hasNode(ed.to)) { r.stale.push({ edit: ed, why: `이을 항목이 없다: ${!hasNode(ed.from) ? ed.from : ed.to}` }); continue }
      const cur = edges.get(k)
      if (cur) { delete cur.loose; cur.manual ??= 'ok' } else edges.set(k, { from: ed.from, to: ed.to, type: ed.type, source: '사람이 이음', auto: true, manual: 'add', ...(ed.note ? { note: ed.note } : {}) })
      r.add++
    } else { const cur = edges.get(k); if (cur) { delete cur.loose; cur.manual = 'ok'; r.ok++ } else r.stale.push({ edit: ed, why: '확인한 연결이 이제 없다' }) }
  }
  return r
}
