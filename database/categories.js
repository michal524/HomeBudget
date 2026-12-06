import { effectiveCents } from './corrections.js';
import { activePeriod, activePeriodId, inActivePeriod } from './periods.js';

export const categorySchema = `
  CREATE TABLE IF NOT EXISTS expense_category_catalog (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE
  ) STRICT;
  INSERT INTO expense_category_catalog VALUES
    ('uncategorized','Bez kategorii','bez kategorii'),('materials','Materiały','materiały'),
    ('equipment','Sprzęt','sprzęt'),('services','Usługi','usługi'),
    ('travel','Podróże i delegacje','podróże i delegacje'),('other','Pozostałe','pozostałe')
    ON CONFLICT(id) DO NOTHING;
  CREATE TABLE IF NOT EXISTS expense_categories (
    expense_id TEXT PRIMARY KEY REFERENCES expenses(id),
    category_id TEXT NOT NULL REFERENCES expense_category_catalog(id)
  ) STRICT;
  INSERT INTO expense_categories(expense_id,category_id)
    SELECT e.id,'uncategorized' FROM expenses e
    WHERE NOT EXISTS(SELECT 1 FROM expense_categories ec WHERE ec.expense_id=e.id);
  CREATE INDEX IF NOT EXISTS expense_category_index ON expense_categories(category_id,expense_id);
  CREATE TABLE IF NOT EXISTS category_limits (
    period_id TEXT NOT NULL REFERENCES budget_periods(id),
    department_id TEXT NOT NULL REFERENCES departments(id),
    category_id TEXT NOT NULL REFERENCES expense_category_catalog(id),
    limit_cents INTEGER NOT NULL CHECK(limit_cents BETWEEN 0 AND 99999999999),
    PRIMARY KEY(period_id,department_id,category_id)
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS assign_default_category AFTER INSERT ON expenses BEGIN
    INSERT INTO expense_categories VALUES(NEW.id,'uncategorized');
  END;
`;
export const catalogQuery = 'SELECT id,name FROM expense_category_catalog ORDER BY name,id';
export const setExpenseCategory = 'UPDATE expense_categories SET category_id=? WHERE expense_id=?';
export function categoryOf(alias) {
  return `(SELECT category_id FROM expense_categories WHERE expense_id=${alias}.id)`;
}
const spentInCategory = (department,category) => `COALESCE((SELECT SUM(${effectiveCents('prior')}) FROM expenses prior
  JOIN expense_categories pc ON pc.expense_id=prior.id
  WHERE prior.department_id=${department} AND pc.category_id=${category}
    AND prior.status='approved' AND ${inActivePeriod('prior')}),0)`;
export const remainingCategory = alias => `(SELECT l.limit_cents-${spentInCategory('l.department_id','l.category_id')}
  FROM category_limits l WHERE l.period_id=${activePeriodId}
  AND l.department_id=${alias}.department_id AND l.category_id=${categoryOf(alias)})`;
export const categoryApprovalGuard = alias => `NOT EXISTS(SELECT 1 FROM category_limits l
  WHERE l.period_id=${activePeriodId} AND l.department_id=${alias}.department_id
    AND l.category_id=${categoryOf(alias)} AND ${alias}.cents > l.limit_cents-${spentInCategory('l.department_id','l.category_id')})`;

// Limits and actual use share the same period/department/category key. Archived
// rows retain the exact historical caps, rather than inheriting new-period caps.
const categoryTotals = `WITH usage AS (
  SELECT ep.period_id,e.department_id,ec.category_id,
    SUM(CASE WHEN e.status='approved' THEN ${effectiveCents('e')} ELSE 0 END) spent,
    SUM(CASE WHEN e.status='pending' THEN e.cents ELSE 0 END) pending
  FROM expenses e JOIN expense_periods ep ON ep.expense_id=e.id
  JOIN expense_categories ec ON ec.expense_id=e.id
  GROUP BY ep.period_id,e.department_id,ec.category_id
), combinations AS (
  SELECT period_id,department_id,category_id FROM usage
  UNION SELECT period_id,department_id,category_id FROM category_limits
)
SELECT k.period_id,p.label period_label,p.active,k.department_id,d.name department,
  k.category_id,c.name category,l.limit_cents,COALESCE(u.spent,0) spent,COALESCE(u.pending,0) pending
FROM combinations k JOIN budget_periods p ON p.id=k.period_id
JOIN departments d ON d.id=k.department_id JOIN expense_category_catalog c ON c.id=k.category_id
LEFT JOIN usage u USING(period_id,department_id,category_id)
LEFT JOIN category_limits l USING(period_id,department_id,category_id)`;
const ordering=' ORDER BY p.active DESC,p.start_date DESC,p.id DESC,d.name,c.name';
export const allCategoryTotals=categoryTotals+ordering;
export const departmentCategoryTotals=categoryTotals+' WHERE k.department_id=?'+ordering;

export function resolveCategory(get,id) {
  const value=id===undefined?'uncategorized':id;
  if (typeof value!=='string' || value.length>100 || !get('SELECT id FROM expense_category_catalog WHERE id=?',[value]))
    throw new Error('Wybierz istniejącą kategorię wydatku.');
  return value;
}
export function createCategory(get,run,input) {
  const name=typeof input?.name==='string'?input.name.normalize('NFC').trim().replace(/\s+/gu,' '):'';
  if (!name || name.length>70) throw new Error('Podaj nazwę kategorii (do 70 znaków).');
  const key=name.toLocaleLowerCase('pl');
  if (get('SELECT id FROM expense_category_catalog WHERE name_key=?',[key])) throw new Error('Kategoria o tej nazwie już istnieje.');
  const id='category-'+key;
  run('INSERT INTO expense_category_catalog VALUES(?,?,?)',[id,name,key]);
  return {id,name};
}
export function changeCategoryLimit(get,run,input) {
  const {departmentId,categoryId,limitCents,expectedPeriod}=input??{};
  const current=get(activePeriod,[]);
  if (!current || expectedPeriod!==current.id) throw new Error('Okres budżetowy został zmieniony. Odśwież panel.');
  if (typeof departmentId!=='string' || !get('SELECT id FROM departments WHERE id=?',[departmentId]))
    throw new Error('Wybierz istniejący wydział.');
  if (categoryId===undefined) throw new Error('Wybierz kategorię.');
  const category=resolveCategory(get,categoryId);
  if (limitCents!==null && (!Number.isSafeInteger(limitCents) || limitCents<0 || limitCents>99999999999))
    throw new Error('Podaj limit od 0 do 999 999 999,99 zł albo wybierz brak limitu.');
  const args=[current.id,departmentId,category];
  const previous=get('SELECT limit_cents FROM category_limits WHERE period_id=? AND department_id=? AND category_id=?',args)?.limit_cents??null;
  if (limitCents===null) run('DELETE FROM category_limits WHERE period_id=? AND department_id=? AND category_id=?',args);
  else {
    const spent=get(`SELECT COALESCE(SUM(${effectiveCents('e')}),0) spent FROM expenses e
      JOIN expense_categories ec ON ec.expense_id=e.id
      WHERE e.department_id=? AND ec.category_id=? AND e.status='approved' AND ${inActivePeriod('e')}`,[departmentId,category]).spent;
    if (limitCents<spent) throw new Error('Limit nie może być niższy od zatwierdzonych wydatków kategorii.');
    run(`INSERT INTO category_limits VALUES(?,?,?,?) ON CONFLICT(period_id,department_id,category_id)
      DO UPDATE SET limit_cents=excluded.limit_cents`,[...args,limitCents]);
  }
  return {periodId:current.id,departmentId,categoryId:category,previousLimitCents:previous,limitCents};
}
