import { effectiveCents, correctionRevision } from './corrections.js';
import { remainingCategory, categoryApprovalGuard } from './categories.js';
import { inActivePeriod } from './periods.js';
export const schema = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT, role TEXT NOT NULL DEFAULT 'member'
      CHECK(role IN ('member','treasurer','admin','manager'))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, budget_cents INTEGER NOT NULL CHECK(budget_cents >= 0)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id),
    member_id TEXT NOT NULL REFERENCES members(id), purpose TEXT NOT NULL,
    cents INTEGER NOT NULL CHECK(cents BETWEEN 1 AND 99999999999),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  INSERT INTO events VALUES ('workshop','Warsztaty studenckie',100000),
    ('conference','Konferencja koła',250000) ON CONFLICT(id) DO NOTHING;
`;
export function validRequest(input) {
  return typeof input?.purpose === 'string' &&
    input.purpose.trim().length > 0 && input.purpose.trim().length <= 255 &&
    Number.isSafeInteger(input.cents) && input.cents > 0 && input.cents <= 99999999999;
}
export const departmentSchema = `
  CREATE TABLE IF NOT EXISTS departments (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, budget_cents INTEGER NOT NULL CHECK(budget_cents >= 0)
  ) STRICT;
  INSERT INTO departments VALUES ('it','Wydział Informatyki',200000),('management','Wydział Zarządzania',300000)
    ON CONFLICT(id) DO NOTHING;
  CREATE TABLE IF NOT EXISTS assignments (
    member_id TEXT PRIMARY KEY REFERENCES members(id), department_id TEXT NOT NULL REFERENCES departments(id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY, department_id TEXT NOT NULL REFERENCES departments(id),
    member_id TEXT NOT NULL REFERENCES members(id), purpose TEXT NOT NULL,
    cents INTEGER NOT NULL CHECK(cents BETWEEN 1 AND 99999999999),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
    reason TEXT, decided_by TEXT REFERENCES members(id), decided_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
`;
const departmentTotals = `SELECT d.*, COALESCE(SUM(CASE WHEN e.status='approved' THEN ${effectiveCents('e')} END),0) spent,
  COALESCE(SUM(CASE WHEN e.status='pending' THEN e.cents END),0) pending
  FROM departments d LEFT JOIN expenses e ON e.department_id=d.id AND ${inActivePeriod('e')}`;
export const departmentQuery = departmentTotals + ' WHERE d.id=? GROUP BY d.id';
export const allBudgets = departmentTotals + ' GROUP BY d.id ORDER BY d.name,d.id';
export const decisionHistory = `SELECT e.id,e.member_id,e.department_id,d.name department,e.purpose,${effectiveCents('e')} cents,e.cents original_cents,${correctionRevision('e')} correction_revision,e.status,
  e.reason,e.decided_at,employee.login employee,reviewer.login reviewer,p.id period_id,p.label period_label,ec.category_id,c.name category
  FROM expenses e JOIN departments d ON d.id=e.department_id
  JOIN expense_periods ep ON ep.expense_id=e.id JOIN budget_periods p ON p.id=ep.period_id
  JOIN expense_categories ec ON ec.expense_id=e.id JOIN expense_category_catalog c ON c.id=ec.category_id
  JOIN members employee ON employee.id=e.member_id LEFT JOIN members reviewer ON reviewer.id=e.decided_by
  WHERE e.status IN ('approved','rejected') ORDER BY e.decided_at DESC,e.rowid DESC`;
export const departmentHistory = decisionHistory.replace("WHERE e.status IN", "WHERE e.department_id=? AND e.status IN");
export const employeeExpenses = `SELECT e.id,e.department_id,e.member_id,e.purpose,${effectiveCents('e')} cents,e.cents original_cents,${correctionRevision('e')} correction_revision,e.status,e.reason,e.decided_by,e.decided_at,e.created_at,d.name department,p.id period_id,p.label period_label,ec.category_id,c.name category FROM expenses e JOIN departments d ON d.id=e.department_id
  JOIN expense_periods ep ON ep.expense_id=e.id JOIN budget_periods p ON p.id=ep.period_id
  JOIN expense_categories ec ON ec.expense_id=e.id JOIN expense_category_catalog c ON c.id=ec.category_id
  WHERE member_id=? ORDER BY e.created_at DESC,e.rowid DESC`;
export const pendingQueue = `SELECT e.id,e.member_id,e.purpose,e.cents,d.name department,m.login employee,ec.category_id,c.name category,
  ${remainingCategory('e')} category_available,
  d.budget_cents - COALESCE((SELECT SUM(${effectiveCents('prior')}) FROM expenses prior WHERE prior.department_id=d.id AND prior.status='approved' AND ${inActivePeriod('prior')}),0) available
  FROM expenses e JOIN departments d ON d.id=e.department_id JOIN members m ON m.id=e.member_id
  JOIN expense_categories ec ON ec.expense_id=e.id JOIN expense_category_catalog c ON c.id=ec.category_id
  WHERE e.status='pending' AND ${inActivePeriod('e')} ORDER BY e.created_at,e.rowid`;
export const addExpense = 'INSERT INTO expenses(id,department_id,member_id,purpose,cents) VALUES(?,?,?,?,?)';
export const decideExpense = `UPDATE expenses SET status=?,reason=?,decided_by=?,decided_at=CURRENT_TIMESTAMP
  WHERE id=? AND status='pending' AND member_id<>? AND ${inActivePeriod('expenses')} AND ( ?='rejected' OR (cents <= (
    SELECT budget_cents FROM departments WHERE id=expenses.department_id
  ) - COALESCE((SELECT SUM(${effectiveCents('prior')}) FROM expenses prior WHERE prior.department_id=expenses.department_id
      AND prior.status='approved' AND ${inActivePeriod('prior')}),0) AND ${categoryApprovalGuard('expenses')}))`;
export function decisionParams(input, actor, id) {
  const status = input?.status;
  const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
  if (!['approved','rejected'].includes(status) || (status === 'rejected' && !reason) || reason.length > 255) return null;
  return [status,status === 'rejected' ? reason : null,actor,id,actor,status];
}
export function departmentChange(input, id) {
  const cents = input?.budgetCents;
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > 99999999999)
    throw new Error('Podaj budżet od 0 do 999 999 999,99 zł.');
  if (id !== undefined) return {
    sql: `UPDATE departments SET budget_cents=? WHERE id=? AND ? >=
      (SELECT COALESCE(SUM(${effectiveCents('e')}),0) FROM expenses e WHERE e.department_id=? AND e.status='approved' AND ${inActivePeriod('e')})`,
    params:[cents,id,cents,id],
    conflict:'Nie znaleziono wydziału lub kwota jest niższa od zatwierdzonych wydatków.'
  };
  const name = typeof input.name === 'string' ? input.name.normalize('NFC').trim().replace(/\s+/gu,' ') : '';
  if (!name || name.length > 100) throw new Error('Podaj nazwę wydziału (do 100 znaków).');
  return {
    sql: `INSERT INTO departments(id,name,budget_cents)
      SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM departments WHERE name=? COLLATE NOCASE)
      ON CONFLICT(id) DO NOTHING`,
    params:['dept-'+name.toLocaleLowerCase('pl'),name,cents,name],
    conflict:'Wydział o tej nazwie już istnieje.'
  };
}
