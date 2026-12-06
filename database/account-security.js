// Separate tables keep existing installations compatible without destructive migrations.
export const accountSchema = `
  CREATE TABLE IF NOT EXISTS account_state (
    member_id TEXT PRIMARY KEY REFERENCES members(id),
    blocked INTEGER NOT NULL DEFAULT 0 CHECK(blocked IN (0,1)),
    created_at TEXT, last_login TEXT
  ) STRICT;
  CREATE TABLE IF NOT EXISTS admin_audit (
    id INTEGER PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES members(id),
    target_id TEXT REFERENCES members(id), action TEXT NOT NULL,
    details TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE TABLE IF NOT EXISTS password_resets (
    digest TEXT PRIMARY KEY, member_id TEXT NOT NULL UNIQUE REFERENCES members(id),
    expires INTEGER NOT NULL
  ) STRICT;
`;
export const recordCreated = "INSERT INTO account_state(member_id,created_at) VALUES(?,CURRENT_TIMESTAMP) ON CONFLICT(member_id) DO NOTHING";
export const recordLogin = "INSERT INTO account_state(member_id,last_login) VALUES(?,CURRENT_TIMESTAMP) ON CONFLICT(member_id) DO UPDATE SET last_login=excluded.last_login";
export const changeBlocked = "INSERT INTO account_state(member_id,blocked) VALUES(?,?) ON CONFLICT(member_id) DO UPDATE SET blocked=excluded.blocked";
export const auditInsert = "INSERT INTO admin_audit(actor_id,target_id,action,details) VALUES(?,?,?,?)";
export const auditQuery = `SELECT a.id,a.action,a.details,a.created_at,actor.login actor,target.login target
  FROM admin_audit a JOIN members actor ON actor.id=a.actor_id
  LEFT JOIN members target ON target.id=a.target_id ORDER BY a.id DESC LIMIT 200`;
export const resetLifetime = 15 * 60 * 1000;
export const issueReset = "INSERT INTO password_resets(digest,member_id,expires) VALUES(?,?,?) ON CONFLICT(member_id) DO UPDATE SET digest=excluded.digest,expires=excluded.expires";
export const findReset = "SELECT r.member_id FROM password_resets r LEFT JOIN account_state s ON s.member_id=r.member_id WHERE r.digest=? AND r.expires>? AND COALESCE(s.blocked,0)=0";
export const consumeReset = "DELETE FROM password_resets WHERE member_id=?";
export const validPassword = password => typeof password === 'string' && password.length >= 8 && password.length <= 128;
// Report scope: independent read permissions, with no implied authority to approve.
export const reportScope = value => value === 'department' || value === 'all';
