import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { connectionOptions, demoEmail } from './connection.js';

// Multiple statements are enabled only for the two SQL files shipped with the project.
const db = await mysql.createConnection({ ...connectionOptions, multipleStatements: true });
const sqlFile = name => readFile(new URL(name, import.meta.url), 'utf8');
try {
  const [[{ locked }]] = await db.query("SELECT GET_LOCK('homebudget:db-init', 30) AS locked");
  if (locked !== 1) throw new Error('Baza jest zajęta. Ponów inicjalizację.');
  await db.query(await sqlFile('schema.sql'));
  await db.beginTransaction();
  const [accounts] = await db.execute('SELECT role FROM users WHERE email = ?', [demoEmail]);
  if (accounts.length === 0) await db.query(await sqlFile('seed.sql'));
  else if (accounts[0].role !== 'demo') throw new Error('Adres demonstracyjny jest już zajęty.');
  await db.commit();
  console.log('Schemat i dane demonstracyjne HomeBudget są gotowe.');
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
