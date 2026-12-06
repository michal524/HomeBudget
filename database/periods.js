import { effectiveCents } from './corrections.js';
// An explicit period is an independent allocation, never a calendar-time guess.
export const periodSchema = `
  CREATE TABLE IF NOT EXISTS budget_periods (
    id TEXT PRIMARY KEY, label TEXT NOT NULL, start_date TEXT, end_date TEXT,
    active INTEGER NOT NULL CHECK(active IN (0,1)),
    opened_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, closed_at TEXT
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS one_active_budget_period ON budget_periods(active) WHERE active=1;
  INSERT INTO budget_periods(id,label,active)
    SELECT 'legacy','Okres początkowy',1 WHERE NOT EXISTS (SELECT 1 FROM budget_periods);
  CREATE TABLE IF NOT EXISTS expense_periods (
    expense_id TEXT PRIMARY KEY REFERENCES expenses(id), period_id TEXT NOT NULL REFERENCES budget_periods(id)
  ) STRICT;
  INSERT INTO expense_periods(expense_id,period_id)
    SELECT e.id,'legacy' FROM expenses e WHERE NOT EXISTS(SELECT 1 FROM expense_periods ep WHERE ep.expense_id=e.id);
  CREATE INDEX IF NOT EXISTS expense_period_index ON expense_periods(period_id,expense_id);
  CREATE TABLE IF NOT EXISTS archived_budgets (
    period_id TEXT NOT NULL REFERENCES budget_periods(id), department_id TEXT NOT NULL REFERENCES departments(id),
    department_name TEXT NOT NULL, budget_cents INTEGER NOT NULL, spent INTEGER NOT NULL,
    PRIMARY KEY(period_id,department_id)
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS assign_expense_period AFTER INSERT ON expenses BEGIN
    INSERT INTO expense_periods VALUES(NEW.id,(SELECT id FROM budget_periods WHERE active=1));
  END;
`;
export const activePeriod = 'SELECT * FROM budget_periods WHERE active=1';
export const activePeriodId = '(SELECT id FROM budget_periods WHERE active=1)';
export const inActivePeriod = alias => `EXISTS(SELECT 1 FROM expense_periods ep WHERE ep.expense_id=${alias}.id AND ep.period_id=${activePeriodId})`;
export const archiveQuery = `SELECT a.*,p.label period_label,p.closed_at FROM archived_budgets a
  JOIN budget_periods p ON p.id=a.period_id WHERE p.active=0`;
export const allArchives = archiveQuery+' ORDER BY p.closed_at DESC,p.id DESC,a.department_name';
export const departmentArchives = archiveQuery+' AND a.department_id=? ORDER BY p.closed_at DESC,p.id DESC';
export function periodSpec(input) {
  const year=input?.year, month=input?.month;
  if (!Number.isInteger(year) || year<2000 || year>9998 || (month!==null && (!Number.isInteger(month) || month<1 || month>12)))
    throw new Error('Wybierz prawidłowy rok i miesiąc albo cały rok.');
  const pad=n=>String(n).padStart(2,'0');
  const id=month===null?String(year):year+'-'+pad(month);
  const start=year+'-'+pad(month??1)+'-01';
  const end=month===null || month===12?(year+1)+'-01-01':year+'-'+pad(month+1)+'-01';
  return {id,label:month===null?'Rok '+year:id,start,end};
}
export function checkPeriod(get,expected) {
  if (expected !== undefined && get(activePeriod,[])?.id!==expected)
    throw new Error('Okres budżetowy został zmieniony. Odśwież panel.');
}
export function openPeriod(get,run,input) {
  const next=periodSpec(input);
  const current=get(activePeriod,[]);
  if (!current || input.expectedPeriod!==current.id) throw new Error('Okres budżetowy został zmieniony. Odśwież panel.');
  if (get("SELECT id FROM expenses WHERE status='pending' LIMIT 1",[]))
    throw new Error('Najpierw rozpatrz wszystkie oczekujące zgłoszenia.');
  if (get('SELECT id FROM budget_periods WHERE id=? OR (end_date IS NOT NULL AND end_date>?) LIMIT 1',[next.id,next.start]))
    throw new Error('Nowy okres musi następować po poprzednim i nie może się z nim pokrywać.');
  run(`INSERT INTO archived_budgets(period_id,department_id,department_name,budget_cents,spent)
    SELECT ?,d.id,d.name,d.budget_cents,COALESCE((SELECT SUM(${effectiveCents('e')}) FROM expenses e
      WHERE e.department_id=d.id AND e.status='approved' AND ${inActivePeriod('e')}),0) FROM departments d`,[current.id]);
  run("UPDATE budget_periods SET active=0,closed_at=CURRENT_TIMESTAMP WHERE id=?",[current.id]);
  run('INSERT INTO budget_periods(id,label,start_date,end_date,active) VALUES(?,?,?,?,1)',[next.id,next.label,next.start,next.end]);
  run('UPDATE departments SET budget_cents=0',[]);
  return {previous:current.id,next:next.id};
}
