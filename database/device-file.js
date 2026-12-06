import initSqlJs from 'sql.js';

let engine;

function openStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('HomeBudget-SQLite', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// IndexedDB serializes the whole read-modify-write operation across tabs.
export async function withDeviceFile(filename, operation) {
  engine ??= initSqlJs({ locateFile: file => new URL(file, document.baseURI).href });
  const SQL = await engine;
  const storage = await openStorage();
  try {
    return await new Promise((resolve, reject) => {
      const tx = storage.transaction('files', 'readwrite');
      const files = tx.objectStore('files');
      const request = files.get(filename);
      let value;
      let failure;
      request.onsuccess = () => {
        let db;
        try {
          db = new SQL.Database(request.result);
          const result = operation(db, !request.result);
          value = result.value;
          if (result.changed) files.put(db.export(), filename);
        } catch (error) {
          failure = error;
          tx.abort();
        } finally {
          db?.close();
        }
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(failure || tx.error);
    });
  } finally {
    storage.close();
  }
}
