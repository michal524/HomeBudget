import { withDeviceFile } from './device-file.js';
import { departmentSchema } from './club.js';

export const inviteSchema = `CREATE TABLE IF NOT EXISTS invitations (
  token TEXT PRIMARY KEY, department_id TEXT NOT NULL REFERENCES departments(id),
  used_by TEXT UNIQUE REFERENCES members(id)
) STRICT`;
export const sessionKey = 'HomeBudget:demo-employee';

export function useClubDb(operation) {
  return withDeviceFile('club.sqlite', (db, fresh) => {
    db.run('PRAGMA foreign_keys=ON');
    const has = name => db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name=?", [name]).length > 0;
    const old = !has('expenses');
    if (old) {
      db.run(departmentSchema);
      db.run("INSERT INTO assignments VALUES('local','it')");
      db.run("INSERT INTO members(id,login,role) VALUES('local-treasurer','Skarbnik demo','treasurer')");
    }
    const migrate = !has('invitations');
    if (migrate) db.run(inviteSchema);
    const result = operation(db);
    return { value:result.value, changed:fresh || old || migrate || result.changed };
  }, './instytucja.sqlite');
}

function invitation(db, token) {
  const match = db.exec('SELECT d.name,i.department_id FROM invitations i JOIN departments d ON d.id=i.department_id WHERE token=? AND used_by IS NULL',[token]);
  if (!match.length) throw new Error('Zaproszenie zostało wykorzystane lub nie istnieje w tej przeglądarce.');
  return match[0].values[0];
}

export function inviteDepartment(token) {
  return useClubDb(db=>({value:invitation(db,token)[0]}));
}

export function issueInvite(departmentId) {
  return useClubDb(db=>{
    const token = crypto.randomUUID();
    db.run('INSERT INTO invitations(token,department_id) VALUES(?,?)',[token,departmentId]);
    const link = new URL(location.pathname, location.origin);
    link.searchParams.set('zaproszenie', token);
    return {value:link.href,changed:true};
  });
}

async function hashPassword(password,salt) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(salt),iterations:600000,hash:'SHA-256'},key,256);
  return Array.from(new Uint8Array(bits), b=>b.toString(16).padStart(2,'0')).join('');
}

export async function enterDemo(login,password,token) {
  login = login.trim();
  if (!/^[\p{L}\p{N}_.-]{3,48}$/u.test(login) || password.length < 8 || password.length > 128)
    throw new Error('Login musi mieć 3–48 znaków, a hasło 8–128 znaków.');
  let id;
  if (token) {
    const salt = crypto.randomUUID();
    const hash = await hashPassword(password,salt);
    id = await useClubDb(db=>{
      const [,department] = invitation(db,token);
      if (db.exec('SELECT id FROM members WHERE login=?',[login]).length) throw new Error('Login jest już zajęty.');
      const member = crypto.randomUUID();
      db.run('INSERT INTO members(id,login,password_hash) VALUES(?,?,?)',[member,login,salt+':'+hash]);
      db.run('INSERT INTO assignments VALUES(?,?)',[member,department]);
      db.run('UPDATE invitations SET used_by=? WHERE token=?',[member,token]);
      return {value:member,changed:true};
    });
  } else {
    const record = await useClubDb(db=>({value:db.exec('SELECT id,password_hash FROM members WHERE login=? AND password_hash IS NOT NULL',[login])[0]?.values[0]}));
    const [salt,expected] = (record?.[1] || ':').split(':');
    if (await hashPassword(password,salt) !== expected || !record) throw new Error('Sprawdź login i hasło.');
    id = record[0];
  }
  sessionStorage.setItem(sessionKey,id);
}
