export const schema = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT, role TEXT NOT NULL DEFAULT 'member'
      CHECK(role IN ('member','treasurer','admin'))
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
export const departmentQuery = `SELECT d.*, COALESCE(SUM(CASE WHEN e.status='approved' THEN e.cents END),0) spent,
  COALESCE(SUM(CASE WHEN e.status='pending' THEN e.cents END),0) pending
  FROM departments d LEFT JOIN expenses e ON e.department_id=d.id WHERE d.id=? GROUP BY d.id`;
export const employeeExpenses = `SELECT e.*,d.name department FROM expenses e JOIN departments d ON d.id=e.department_id
  WHERE member_id=? ORDER BY e.created_at DESC,e.rowid DESC`;
export const pendingQueue = `SELECT e.id,e.purpose,e.cents,d.name department,m.login employee,
  d.budget_cents - COALESCE((SELECT SUM(cents) FROM expenses WHERE department_id=d.id AND status='approved'),0) available
  FROM expenses e JOIN departments d ON d.id=e.department_id JOIN members m ON m.id=e.member_id
  WHERE e.status='pending' ORDER BY e.created_at,e.rowid`;
export const addExpense = 'INSERT INTO expenses(id,department_id,member_id,purpose,cents) VALUES(?,?,?,?,?)';
export const decideExpense = `UPDATE expenses SET status=?,reason=?,decided_by=?,decided_at=CURRENT_TIMESTAMP
  WHERE id=? AND status='pending' AND ( ?='rejected' OR cents <= (
    SELECT budget_cents FROM departments WHERE id=expenses.department_id
  ) - COALESCE((SELECT SUM(prior.cents) FROM expenses prior WHERE prior.department_id=expenses.department_id
      AND prior.status='approved'),0))`;
export function decisionParams(input, actor, id) {
  const status = input?.status;
  const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
  if (!['approved','rejected'].includes(status) || (status === 'rejected' && !reason) || reason.length > 255) return null;
  return [status,status === 'rejected' ? reason : null,actor,id,status];
}
