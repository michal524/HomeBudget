import {accessSchema,registrationInput,recordDeclaration,departmentCatalog} from './access-workflow.js';
import {installModules} from './modules.js';
import { accessibilitySchema } from './accessibility.js';
import { appearanceSchema } from './appearance.js';
import { invoiceSchema } from './invoices.js';
import { workspaceSchema } from './workspace.js';
import { firstPasswordSchema, requiresPasswordChange, clearPasswordChange, accountInput, insertAccount, changeInput } from './account-creation.js';
import { installFacultyDashboard } from './faculty-dashboard.js';
import { documentSchema } from './documents.js';
import { correctionSchema } from './corrections.js';
import { categorySchema } from './categories.js';
import { periodSchema } from './periods.js';
import { permissionSchema } from './permissions.js';
import { accountSchema, recordCreated, recordLogin, issueReset, findReset, consumeReset, auditInsert, resetLifetime, validPassword } from './account-security.js';
import { profileSchema } from './profiles.js';
import { withDeviceFile } from './device-file.js';
import { departmentSchema } from './club.js';

export const inviteSchema = `CREATE TABLE IF NOT EXISTS invitations (
  token TEXT PRIMARY KEY, department_id TEXT NOT NULL REFERENCES departments(id),
  used_by TEXT UNIQUE REFERENCES members(id)
) STRICT`;
const sessionKey = 'HomeBudget:demo-session';
export const demoAccounts = [
  {login:'pracownik@demo',label:'Pracownik',id:'local'},
  {login:'skarbnik@demo',label:'Skarbnik',id:'local-treasurer'},
  {login:'admin@demo',label:'Administrator',id:'local-admin'}
];
export function currentMember(db,allowRestricted=false) {
  const token = sessionStorage.getItem(sessionKey);
  if (!token) return null;
  const row = db.exec('SELECT d.member_id FROM demo_sessions d LEFT JOIN account_state s ON s.member_id=d.member_id WHERE d.token=? AND d.expires>? AND COALESCE(s.blocked,0)=0',[token,Date.now()]);
  const id=row[0]?.values[0][0]??null;
  return id&&!allowRestricted&&db.exec(requiresPasswordChange,[id]).length?null:id;
}
export async function leaveDemo() {
  const token = sessionStorage.getItem(sessionKey);
  await useClubDb(db=>{
    db.run('DELETE FROM demo_sessions WHERE token=?',[token]);
    return {changed:true};
  });
  sessionStorage.removeItem(sessionKey);
}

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
    const installLogin = !has('demo_sessions');
    if (installLogin) {
      db.run('CREATE TABLE demo_sessions(token TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id), expires INTEGER NOT NULL) STRICT');
      db.run("INSERT INTO members(id,login,role) VALUES('local-admin','admin@demo','admin')");
      const hash = 'HomeBudget-public-demo:bdcbe112b974cf829284ade5d3c54f0598b5ff960b46311e18f8f0fd979b9e04';
      db.run("UPDATE members SET password_hash=? WHERE id IN ('local','local-admin','local-treasurer')",[hash]);
    }
    const installProfiles = !has('member_profiles');
    if (installProfiles) db.run(profileSchema);
    const installSecurity = !has('account_state');
    if (installSecurity) db.run(accountSchema);
    const installPermissions = !has('member_permissions');
    if (installPermissions) db.run(permissionSchema);
    const installPeriods = !has('budget_periods');
    if (installPeriods) db.run(periodSchema);
    const installCategories = !has('expense_category_catalog');
    if (installCategories) db.run(categorySchema);
    const installCorrections = !has('expense_corrections');
    if (installCorrections) db.run(correctionSchema);
    const installDocuments = !has('expense_documents');
    if (installDocuments) db.run(documentSchema);
    const installFaculty=installFacultyDashboard((sql,params)=>{let row;db.each(sql,params,value=>{row??=value;});return row;},(sql,params)=>db.run(sql,params),sql=>db.run(sql));
    const installFirstPassword=!has('first_password_changes');
    if(installFirstPassword) db.run(firstPasswordSchema);
    const installWorkspace=!has('organization_events');
    if(installWorkspace) db.run(workspaceSchema);
    const installInvoices=!has('registered_invoices');
    if(installInvoices) db.run(invoiceSchema);
    const installAppearance=!has('member_appearance');
    if(installAppearance) db.run(appearanceSchema);
    const installAccessibility=!has('member_accessibility');
    if(installAccessibility) db.run(accessibilitySchema);
    const installAccess=installModules((sql,params)=>{let r;db.each(sql,params,row=>{r??=row;});return r;},(sql,params)=>db.run(sql,params),sql=>db.run(sql));
    const installWorkflow=!has('department_declarations');
    if(installWorkflow)db.run(accessSchema);
    const result = operation(db);
    return { value:result.value, changed:fresh || old || migrate || installLogin || installProfiles || installSecurity || installPermissions || installPeriods || installCategories || installCorrections || installDocuments || installFaculty || installFirstPassword || installWorkspace || installInvoices || installAppearance || installAccessibility || installAccess || installWorkflow || result.changed };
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
    const actor = currentMember(db);
    if (!actor || !db.exec("SELECT id FROM members WHERE id=? AND role='admin'",[actor]).length)
      throw new Error('Zaloguj się jako administrator.');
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

export function demoRegistrationDepartments(){return useClubDb(db=>{const value=[];db.each(departmentCatalog,[],r=>value.push(r));return {value};});}
export async function enterDemo(login,password,token,declaration) {
  login = login.trim();
  const sample = !token && demoAccounts.find(account=>account.login===login.toLowerCase());
  if ((!sample && !/^[\p{L}\p{N}_.-]{3,48}$/u.test(login)) || password.length < 8 || password.length > 128)
    throw new Error('Login musi mieć 3–48 znaków, a hasło 8–128 znaków.');
  let id, verifiedHash;
  if (token || declaration) {
    const salt = crypto.randomUUID();
    const hash = await hashPassword(password,salt);
    id = await useClubDb(db=>{
      const department=token?invitation(db,token)[1]:null;
      if (db.exec('SELECT id FROM members WHERE login=?',[login]).length) throw new Error('Login jest już zajęty.');
      const member = crypto.randomUUID();
      db.run('INSERT INTO members(id,login,password_hash) VALUES(?,?,?)',[member,login,salt+':'+hash]);
      db.run(recordCreated,[member]);
      if(token){db.run('INSERT INTO assignments VALUES(?,?)',[member,department]);db.run('UPDATE invitations SET used_by=? WHERE token=?',[member,token]);}
      else{const get=(q,p)=>{let r;db.each(q,p,v=>{r??=v;});return r;};const rec=registrationInput(get,member,declaration);if(!rec)throw Error('Wybierz dział.');recordDeclaration((q,p)=>db.run(q,p),member,rec);db.run(auditInsert,[member,member,'department_declared',JSON.stringify({departmentId:rec.departmentId})]);}
      return {value:member,changed:true};
    });
  } else {
    const record = await useClubDb(db=>({value:db.exec(sample ? 'SELECT id,password_hash FROM members WHERE id=?' : 'SELECT id,password_hash FROM members WHERE login=? AND password_hash IS NOT NULL',[sample ? sample.id : login])[0]?.values[0]}));
    const [salt,expected] = (record?.[1] || ':').split(':');
    if (await hashPassword(password,salt) !== expected || !record) throw new Error('Sprawdź login i hasło.');
    id = record[0];
    verifiedHash = record[1];
  }
  const session = crypto.randomUUID();
  await useClubDb(db=>{
    if (db.exec('SELECT member_id FROM account_state WHERE member_id=? AND blocked=1',[id]).length ||
        (verifiedHash && db.exec('SELECT password_hash FROM members WHERE id=?',[id])[0]?.values[0][0] !== verifiedHash))
      throw new Error('Sprawdź login i hasło.');
    db.run(recordLogin,[id]);
    db.run('DELETE FROM demo_sessions WHERE expires<=? OR token=?',[Date.now(),sessionStorage.getItem(sessionKey) || '']);
    db.run('INSERT INTO demo_sessions VALUES(?,?,?)',[session,id,Date.now()+8*60*60*1000]);
    return {changed:true};
  });
  sessionStorage.setItem(sessionKey,session);
}

async function digestToken(token) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function issueDemoReset(id) {
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  const digest = await digestToken(token);
  return useClubDb(db=>{
    const actor = currentMember(db);
    if (!actor || !db.exec("SELECT id FROM members WHERE id=? AND role='admin'",[actor]).length ||
        !db.exec('SELECT id FROM members WHERE id=?',[id]).length ||
        db.exec('SELECT member_id FROM account_state WHERE member_id=? AND blocked=1',[id]).length)
      throw new Error('Konto nie istnieje, jest zablokowane lub brakuje uprawnień.');
    db.run(issueReset,[digest,id,Date.now()+resetLifetime]);
    db.run(auditInsert,[actor,id,'password_reset_issued','{}']);
    return {value:token,changed:true};
  });
}
export async function resetDemoPassword(token,password) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || !validPassword(password))
    throw new Error('Sprawdź kod i nowe hasło (8–128 znaków).');
  const digest = await digestToken(token), salt = crypto.randomUUID();
  const hash = await hashPassword(password,salt);
  return useClubDb(db=>{
    const id = db.exec(findReset,[digest,Date.now()])[0]?.values[0][0];
    if (!id) throw new Error('Kod jest nieprawidłowy lub wygasł.');
    db.run('UPDATE members SET password_hash=? WHERE id=?',[salt+':'+hash,id]);
    db.run(consumeReset,[id]);
    db.run('DELETE FROM demo_sessions WHERE member_id=?',[id]);
    return {changed:true};
  });
}

// Capture the session before asynchronous hashing and check it again inside the write transaction.
export async function createDemoAccount(input) {
  const id=crypto.randomUUID(),account=accountInput(input,id),session=sessionStorage.getItem(sessionKey);
  const salt=crypto.randomUUID(),hash=await hashPassword(account.password,salt);
  return useClubDb(db=>{
    const actor=currentMember(db);
    if(session!==sessionStorage.getItem(sessionKey)||!actor||!db.exec("SELECT id FROM members WHERE id=? AND role='admin'",[actor]).length)
      throw new Error('Zaloguj się jako administrator.');
    const get=(sql,params)=>{let row;db.each(sql,params,value=>{row??=value;});return row;};
    const details=insertAccount(get,(sql,params)=>db.run(sql,params),id,account,salt+':'+hash);
    db.run(auditInsert,[actor,id,'user_created',JSON.stringify(details)]);
    return {changed:true};
  });
}
export async function changeDemoPassword(input) {
  const {currentPassword,newPassword}=changeInput(input),session=sessionStorage.getItem(sessionKey);
  const record=await useClubDb(db=>{
    const id=currentMember(db,true);
    if(!id) throw new Error('Zaloguj się ponownie.');
    return {value:{id,hash:db.exec('SELECT password_hash FROM members WHERE id=?',[id])[0]?.values[0][0]}};
  });
  const [oldSalt,oldHash]=(record.hash||':').split(':');
  if(await hashPassword(currentPassword,oldSalt)!==oldHash) throw new Error('Nieprawidłowe dotychczasowe hasło.');
  const salt=crypto.randomUUID(),hash=await hashPassword(newPassword,salt);
  await useClubDb(db=>{
    if(session!==sessionStorage.getItem(sessionKey)||currentMember(db,true)!==record.id||
      db.exec('SELECT password_hash FROM members WHERE id=?',[record.id])[0]?.values[0][0]!==record.hash)
      throw new Error('Sesja lub hasło zostały zmienione. Zaloguj się ponownie.');
    db.run('UPDATE members SET password_hash=? WHERE id=?',[salt+':'+hash,record.id]);
    db.run(clearPasswordChange,[record.id]);
    db.run(consumeReset,[record.id]);
    db.run('DELETE FROM demo_sessions WHERE member_id=?',[record.id]);
    db.run(auditInsert,[record.id,record.id,'password_changed','{}']);
    return {changed:true};
  });
  if(sessionStorage.getItem(sessionKey)===session) sessionStorage.removeItem(sessionKey);
}
