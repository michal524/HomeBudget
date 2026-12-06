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
export const eventsQuery = `
  SELECT e.id, e.name, e.budget_cents,
    COALESCE(SUM(CASE WHEN r.status='approved' THEN r.cents ELSE 0 END),0) AS spent,
    COALESCE(SUM(CASE WHEN r.status='pending' THEN r.cents ELSE 0 END),0) AS pending
  FROM events e LEFT JOIN requests r ON r.event_id=e.id GROUP BY e.id ORDER BY e.budget_cents, e.id`;
export const requestsQuery = `SELECT id, event_id, purpose, cents, status FROM requests
  WHERE member_id=? ORDER BY created_at DESC, rowid DESC`;
export const insertRequest = 'INSERT INTO requests(id,event_id,member_id,purpose,cents) VALUES(?,?,?,?,?)';

export function validRequest(input) {
  return typeof input?.eventId === 'string' && typeof input.purpose === 'string' &&
    input.purpose.trim().length > 0 && input.purpose.trim().length <= 255 &&
    Number.isSafeInteger(input.cents) && input.cents > 0 && input.cents <= 99999999999;
}
