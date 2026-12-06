export const profileSchema = `CREATE TABLE IF NOT EXISTS member_profiles (
  member_id TEXT PRIMARY KEY REFERENCES members(id),
  first_name TEXT NOT NULL, last_name TEXT NOT NULL, email TEXT NOT NULL, job_title TEXT NOT NULL,
  view_budgets INTEGER NOT NULL CHECK(view_budgets IN (0,1)),
  view_history INTEGER NOT NULL CHECK(view_history IN (0,1))
) STRICT`;

export const directoryQuery = `SELECT m.id,m.login,m.role,a.department_id,p.first_name,p.last_name,
  p.email,p.job_title,p.view_budgets,p.view_history,COALESCE(g.department_budgets,0) department_budgets,COALESCE(g.department_history,0) department_history,COALESCE(g.submit_expenses,1) submit_expenses,COALESCE(g.decide_expenses,1) decide_expenses,COALESCE(s.blocked,0) blocked,s.created_at,s.last_login,CASE WHEN fp.member_id IS NULL THEN 0 ELSE 1 END must_change_password FROM members m
  LEFT JOIN assignments a ON a.member_id=m.id LEFT JOIN member_profiles p ON p.member_id=m.id LEFT JOIN account_state s ON s.member_id=m.id LEFT JOIN member_permissions g ON g.member_id=m.id LEFT JOIN first_password_changes fp ON fp.member_id=m.id ORDER BY m.login`;

export const saveProfile = `INSERT INTO member_profiles(member_id,first_name,last_name,email,job_title,view_budgets,view_history)
  VALUES(?,?,?,?,?,?,?) ON CONFLICT(member_id) DO UPDATE SET first_name=excluded.first_name,last_name=excluded.last_name,
  email=excluded.email,job_title=excluded.job_title,view_budgets=excluded.view_budgets,view_history=excluded.view_history`;

export function profileValues(id, profile) {
  function field(key,max) {
    const value = profile?.[key];
    if (typeof value !== 'string' || value.trim().length > max) throw new Error('Sprawdź dane profilu.');
    return value.trim();
  }
  const email = field('email',254);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) throw new Error('Wpisz poprawny adres e-mail.');
  if (typeof profile.view_budgets !== 'boolean' || typeof profile.view_history !== 'boolean') throw new Error('Sprawdź uprawnienia.');
  return [id,field('first_name',80),field('last_name',100),email,field('job_title',120),Number(profile.view_budgets),Number(profile.view_history)];
}
