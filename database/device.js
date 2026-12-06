import initSqlJs from 'sql.js';

const legacyPrefix = 'HomeBudget:transactions:v1:';
const insert = 'INSERT INTO transactions (id, date, title, category, cents) VALUES (?, ?, ?, ?, ?)';
let engine;

function openStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('HomeBudget-SQLite', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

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

// Keep the read, SQL update and file replacement in one IndexedDB transaction
// so concurrent tabs cannot overwrite one another's changes.
export async function deviceRows(newRow) {
  engine ??= initSqlJs({ locateFile: file => new URL(file, document.baseURI).href });
  const SQL = await engine;
  const storage = await openStorage();
  try {
    return await new Promise((resolve, reject) => {
      const tx = storage.transaction('files', 'readwrite');
      const files = tx.objectStore('files');
      const request = files.get('budget.sqlite');
      let rows;
      let failure;
      request.onsuccess = () => {
        let db;
        try {
          db = new SQL.Database(request.result);
          if (!request.result) initialize(db);
          if (newRow) insertRow(db, newRow);
          rows = [];
          db.each('SELECT id, date, title, category, cents FROM transactions ORDER BY date DESC, id DESC',
            row => rows.push(row));
          if (!request.result || newRow) files.put(db.export(), 'budget.sqlite');
        } catch (error) {
          failure = error;
          tx.abort();
        } finally {
          db?.close();
        }
      };
      tx.oncomplete = () => resolve(rows);
      tx.onabort = () => reject(failure || tx.error);
    });
  } finally {
    storage.close();
  }
}
