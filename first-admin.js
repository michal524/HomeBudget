import { DatabaseSync } from 'node:sqlite';
const login = process.argv[2];
if (!login) throw new Error('Podaj login zarejestrowanego konta administratora.');
const db = new DatabaseSync(process.env.CLUB_DB_PATH || new URL('./.club-data/budget.sqlite', import.meta.url));
try {
  const updated = db.prepare("UPDATE members SET role='admin' WHERE login=? AND NOT EXISTS (SELECT 1 FROM members WHERE role='admin')").run(login);
  if (!updated.changes) throw new Error('Sprawdź login. Pierwszego administratora można wyznaczyć tylko raz.');
  console.log('Przypisano rolę administratora.');
} finally { db.close(); }
