// Additive migration: old account settings retain their existing meaning.
export const permissionSchema = `CREATE TABLE IF NOT EXISTS member_permissions (
  member_id TEXT PRIMARY KEY REFERENCES members(id),
  department_budgets INTEGER NOT NULL CHECK(department_budgets IN (0,1)),
  department_history INTEGER NOT NULL CHECK(department_history IN (0,1)),
  submit_expenses INTEGER NOT NULL CHECK(submit_expenses IN (0,1)),
  decide_expenses INTEGER NOT NULL CHECK(decide_expenses IN (0,1))
) STRICT`;
export const permissionQuery = 'SELECT * FROM member_permissions WHERE member_id=?';
export const savePermissions = `INSERT INTO member_permissions(member_id,department_budgets,department_history,submit_expenses,decide_expenses)
  VALUES(?,?,?,?,?) ON CONFLICT(member_id) DO UPDATE SET department_budgets=excluded.department_budgets,
  department_history=excluded.department_history,submit_expenses=excluded.submit_expenses,decide_expenses=excluded.decide_expenses`;
const keys = ['department_budgets','department_history','submit_expenses','decide_expenses'];
export function permissionValues(id,input) {
  if (!input || keys.some(key=>typeof input[key]!=='boolean')) throw new Error('Sprawdź indywidualne uprawnienia.');
  return [id,...keys.map(key=>Number(input[key]))];
}
export function effectivePermissions(role,department,profile,settings) {
  if(role==='manager') return {budgets:department?'department':'none',history:department?'department':'none',submit_expenses:false,decide_expenses:false};
  const scope = (all,own) => role==='treasurer' || all ? 'all' : own && department ? 'department' : 'none';
  return {
    budgets:scope(profile?.view_budgets,settings?.department_budgets),
    history:scope(profile?.view_history,settings?.department_history),
    submit_expenses:role==='member' && Boolean(department) && settings?.submit_expenses!==0,
    decide_expenses:role==='treasurer' && settings?.decide_expenses!==0
  };
}
