import { effectiveCents, correctionRevision } from './corrections.js';
// Run outside any existing SQL transaction. Rebuild only the members table,
// preserving its primary keys, credentials, roles and all dependent records.
export function installFacultyDashboard(get,run,exec) {
  const definition=get("SELECT sql FROM sqlite_master WHERE type='table' AND name='members'",[])?.sql;
  const needsRole=definition&&!definition.includes("'manager'");
  const needsUnits=!get("SELECT name FROM sqlite_master WHERE type='table' AND name='faculty_catalog_migration'",[]);
  if(!needsRole&&!needsUnits) return false;
  const foreignKeys=get('PRAGMA foreign_keys',[])?.foreign_keys;
  exec('PRAGMA foreign_keys=OFF');
  exec('BEGIN IMMEDIATE');
  try {
    if(needsRole) {
      exec(`CREATE TABLE members_new (
        id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT, role TEXT NOT NULL DEFAULT 'member'
          CHECK(role IN ('member','treasurer','admin','manager'))
      ) STRICT;
      INSERT INTO members_new(id,login,password_hash,role) SELECT id,login,password_hash,role FROM members;
      DROP TABLE members;
      ALTER TABLE members_new RENAME TO members;`);
    }
    if(needsUnits) {
      const units=[
        ['architecture','Wydział Architektury'],
        ['environment','Wydział Inżynierii Środowiska'],
        ['civil','Wydział Budownictwa'],
        ['electrical','Wydział Elektrotechniki'],
        ['mechanical','Wydział Mechaniczny']
      ];
      for(const [id,name] of units) {
        const key=name.normalize('NFC').toLocaleLowerCase('pl');
        const existing=get('SELECT id FROM departments WHERE id=? OR name=? COLLATE NOCASE OR id=?',[id,name,'dept-'+key]);
        if(!existing) run('INSERT INTO departments(id,name,budget_cents) VALUES(?,?,0)',[id,name]);
      }
      exec('CREATE TABLE faculty_catalog_migration (version INTEGER PRIMARY KEY) STRICT; INSERT INTO faculty_catalog_migration VALUES(1);');
    }
    if(get('PRAGMA foreign_key_check',[])) throw new Error('Migracja wydziałów narusza spójność bazy.');
    exec('COMMIT');
  } catch(error) {exec('ROLLBACK');throw error;}
  finally {exec('PRAGMA foreign_keys='+ (foreignKeys?'ON':'OFF'));}
  return true;
}
const proofCount=`(SELECT COUNT(*) FROM expense_documents doc WHERE doc.expense_id=e.id AND doc.kind<>'quote')`;
const dashboardQuery=`WITH expense_state AS (
  SELECT e.id,e.department_id,ep.period_id,e.status,${effectiveCents('e')} amount,
    ${proofCount} proofs,
    EXISTS(SELECT 1 FROM expense_settlements s WHERE s.expense_id=e.id
      AND s.revision=${correctionRevision('e')} AND s.proof_count=${proofCount}) settled
  FROM expenses e JOIN expense_periods ep ON ep.expense_id=e.id
), totals AS (
  SELECT period_id,department_id,
    SUM(CASE WHEN status='approved' THEN amount ELSE 0 END) approved,
    SUM(CASE WHEN status='approved' AND settled THEN amount ELSE 0 END) settled_cents,
    SUM(CASE WHEN status='pending' THEN amount ELSE 0 END) pending_cents,
    SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) pending_count,
    SUM(CASE WHEN status='approved' AND NOT settled AND proofs=0 THEN 1 ELSE 0 END) missing_count,
    SUM(CASE WHEN status='approved' AND NOT settled AND proofs>0 THEN 1 ELSE 0 END) review_count,
    SUM(CASE WHEN status='approved' AND settled THEN 1 ELSE 0 END) settled_count
  FROM expense_state GROUP BY period_id,department_id
), allocations AS (
  SELECT p.id period_id,p.label period_label,p.active,d.id department_id,d.name department,d.budget_cents
  FROM budget_periods p CROSS JOIN departments d WHERE p.active=1
  UNION ALL
  SELECT p.id,p.label,p.active,a.department_id,a.department_name,a.budget_cents
  FROM archived_budgets a JOIN budget_periods p ON p.id=a.period_id WHERE p.active=0
)
SELECT a.*,COALESCE(t.approved,0) approved,COALESCE(t.settled_cents,0) settled_cents,
  COALESCE(t.pending_cents,0) pending_cents,COALESCE(t.pending_count,0) pending_count,
  COALESCE(t.missing_count,0) missing_count,COALESCE(t.review_count,0) review_count,
  COALESCE(t.settled_count,0) settled_count
FROM allocations a LEFT JOIN totals t USING(period_id,department_id)`;
export function facultyDashboard(rows,role,departmentId) {
  const order=' ORDER BY a.active DESC,a.period_id DESC,a.department';
  if(role==='admin'||role==='treasurer') return rows(dashboardQuery+order,[]);
  if(role==='manager') return departmentId?rows(dashboardQuery+' WHERE a.department_id=?'+order,[departmentId]):[];
  return undefined;
}
