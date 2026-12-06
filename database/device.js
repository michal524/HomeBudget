import { withDeviceFile } from './device-file.js';
const legacyPrefix = 'HomeBudget:transactions:v1:';
const insert = 'INSERT INTO transactions (id, date, title, category, cents) VALUES (?, ?, ?, ?, ?)';

function insertRow(db, row) {
  db.run(insert, [row.id, row.date, row.title, row.category, row.cents]);
}

function initialize(db) {
  db.run(`CREATE TABLE transactions (
    id TEXT PRIMARY KEY NOT NULL, date TEXT NOT NULL, title TEXT NOT NULL,
    category TEXT NOT NULL, cents INTEGER NOT NULL CHECK (cents <> 0)
  ) STRICT`);
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(legacyPrefix)) insertRow(db, JSON.parse(localStorage.getItem(key)));
  }
}

export function deviceRows(newRow) {
  return withDeviceFile('budget.sqlite', (db, fresh) => {
    if (fresh) initialize(db);
    if (newRow) insertRow(db, newRow);
    const rows = [];
    db.each('SELECT id, date, title, category, cents FROM transactions ORDER BY date DESC, id DESC',
      row => rows.push(row));
    return { value: rows, changed: fresh || Boolean(newRow) };
  });
}
