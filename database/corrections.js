// Append-only journal. The original amount and decision are never overwritten.
export const correctionSchema = `
  CREATE TABLE IF NOT EXISTS expense_corrections (
    id INTEGER PRIMARY KEY,
    expense_id TEXT NOT NULL REFERENCES expenses(id),
    revision INTEGER NOT NULL CHECK(revision>0),
    before_cents INTEGER NOT NULL CHECK(before_cents BETWEEN 0 AND 99999999999),
    after_cents INTEGER NOT NULL CHECK(after_cents BETWEEN 0 AND 99999999999 AND after_cents<>before_cents),
    reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 255),
    actor_id TEXT NOT NULL REFERENCES members(id),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(expense_id,revision)
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS correction_no_update BEFORE UPDATE ON expense_corrections
    BEGIN SELECT RAISE(ABORT,'Korekta jest niezmienna'); END;
  CREATE TRIGGER IF NOT EXISTS correction_no_delete BEFORE DELETE ON expense_corrections
    BEGIN SELECT RAISE(ABORT,'Korekta jest niezmienna'); END;
`;
export const effectiveCents = alias => `COALESCE((SELECT ec.after_cents FROM expense_corrections ec
  WHERE ec.expense_id=${alias}.id ORDER BY ec.revision DESC LIMIT 1),${alias}.cents)`;
export const correctionRevision = alias => `COALESCE((SELECT MAX(ec.revision) FROM expense_corrections ec WHERE ec.expense_id=${alias}.id),0)`;
const journal = `SELECT j.id,j.expense_id,j.revision,j.before_cents,j.after_cents,j.reason,j.created_at,
  m.login actor,e.member_id,e.department_id,e.purpose,p.id period_id,p.label period_label
  FROM expense_corrections j JOIN expenses e ON e.id=j.expense_id
  JOIN members m ON m.id=j.actor_id JOIN expense_periods ep ON ep.expense_id=e.id
  JOIN budget_periods p ON p.id=ep.period_id`;
const order=' ORDER BY j.id DESC';
export const allCorrections=journal+order;
export const ownCorrections=journal+' WHERE e.member_id=?'+order;
export const departmentCorrections=journal+' WHERE e.department_id=?'+order;
export const scopedCorrections=journal+' WHERE e.member_id=? OR e.department_id=?'+order;
export function correctionInput(input) {
  const {newCents,expectedRevision,expectedPeriod}=input??{};
  const reason=typeof input?.reason==='string'?input.reason.trim():'';
  if (!Number.isSafeInteger(newCents)||newCents<0||newCents>99999999999 ||
      !Number.isSafeInteger(expectedRevision)||expectedRevision<0||
      typeof expectedPeriod!=='string'||!reason||reason.length>255)
    throw new Error('Podaj nową kwotę, uzasadnienie (do 255 znaków) i aktualną wersję zgłoszenia.');
  return {newCents,expectedRevision,expectedPeriod,reason};
}
export function correctExpense(get,run,id,actor,input) {
  const {newCents,expectedRevision,expectedPeriod,reason}=correctionInput(input);
  const expense=get(`SELECT e.id,e.member_id,e.department_id,e.status,e.cents original_cents,
    ${effectiveCents('e')} current_cents,${correctionRevision('e')} revision,
    p.id period_id,p.active,c.category_id,d.budget_cents
    FROM expenses e JOIN expense_periods ep ON ep.expense_id=e.id
    JOIN budget_periods p ON p.id=ep.period_id
    JOIN expense_categories c ON c.expense_id=e.id JOIN departments d ON d.id=e.department_id
    WHERE e.id=?`,[id]);
  if (!expense||expense.status!=='approved'||!expense.active||expense.period_id!==expectedPeriod)
    throw new Error('Korekta jest możliwa tylko dla zatwierdzonego wydatku w aktualnym okresie.');
  if(expense.member_id===actor) throw new Error('Nie możesz korygować własnego zgłoszenia.');
  if(expense.revision!==expectedRevision) throw new Error('Kwota została już zmieniona. Odśwież panel.');
  if(expense.current_cents===newCents) throw new Error('Nowa kwota musi różnić się od bieżącej.');
  // Registered non-void invoices are commitments within the approved amount.
  const invoiceTable=get("SELECT name FROM sqlite_master WHERE type='table' AND name='registered_invoices'",[]);
  if(invoiceTable&&get('SELECT COALESCE(SUM(cents),0) n FROM registered_invoices WHERE expense_id=? AND void_at IS NULL',[id]).n>newCents)throw new Error('Najpierw uporządkuj zarejestrowane faktury. Nowa kwota nie może być niższa od ich sumy.');
  const delta=newCents-expense.current_cents;
  if(delta>0) {
    const spent=get(`SELECT COALESCE(SUM(${effectiveCents('e')}),0) spent FROM expenses e
      JOIN expense_periods ep ON ep.expense_id=e.id WHERE ep.period_id=? AND e.department_id=? AND e.status='approved'`,
      [expense.period_id,expense.department_id]).spent;
    if(spent+delta>expense.budget_cents) throw new Error('Korekta przekroczyłaby budżet wydziału.');
    const limit=get('SELECT limit_cents FROM category_limits WHERE period_id=? AND department_id=? AND category_id=?',
      [expense.period_id,expense.department_id,expense.category_id]);
    if(limit) {
      const categorySpent=get(`SELECT COALESCE(SUM(${effectiveCents('e')}),0) spent FROM expenses e
        JOIN expense_periods ep ON ep.expense_id=e.id JOIN expense_categories c ON c.expense_id=e.id
        WHERE ep.period_id=? AND e.department_id=? AND c.category_id=? AND e.status='approved'`,
        [expense.period_id,expense.department_id,expense.category_id]).spent;
      if(categorySpent+delta>limit.limit_cents) throw new Error('Korekta przekroczyłaby limit kategorii.');
    }
  }
  run('INSERT INTO expense_corrections(expense_id,revision,before_cents,after_cents,reason,actor_id) VALUES(?,?,?,?,?,?)',
    [id,expense.revision+1,expense.current_cents,newCents,reason,actor]);
  return {expenseId:id,periodId:expense.period_id,departmentId:expense.department_id,revision:expense.revision+1,beforeCents:expense.current_cents,afterCents:newCents};
}
