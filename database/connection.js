import mysql from 'mysql2/promise';
import { readFileSync } from 'node:fs';

export const demoEmail = 'demo@homebudget.invalid';
export const connectionOptions = {
  host: process.env.DB_HOST || '127.0.0.1',
  socketPath: process.env.DB_SOCKET,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME || 'homebudget',
  user: process.env.DB_USER || 'homebudget',
  password: process.env.DB_PASSWORD,
  serverPublicKey: process.env.DB_PUBLIC_KEY_FILE ? readFileSync(process.env.DB_PUBLIC_KEY_FILE, 'utf8') : undefined,
  charset: 'utf8mb4',
  dateStrings: true
};
export const pool = mysql.createPool({ ...connectionOptions, connectionLimit: 5 });
