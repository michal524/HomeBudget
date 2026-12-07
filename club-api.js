import {accessSchema,registrationInput,recordDeclaration,departmentCatalog,changeAccessRequest} from './database/access-workflow.js';
import {notifyAccess} from './mail/access-notifications.js';
import { installModules, moduleState, canModule, saveModules, restrictWorkspace, routeModule } from './database/modules.js';
import { gmailMailer, emailAddress } from './mail/gmail.js';
import { mailSchema, createMailSecurity } from './database/mail-security.js';
import { accessibilitySchema, saveAccessibility } from './database/accessibility.js';
import { appearanceSchema, saveAppearance } from './database/appearance.js';
import { invoiceSchema, changeInvoice } from './database/invoices.js';
import { localToday, workspaceSchema, saveEvent, saveOwnProfile, enrichWorkspace, markNotifications } from './database/workspace.js';
import { firstPasswordSchema, requiresPasswordChange, clearPasswordChange, accountInput, insertAccount, changeInput } from './database/account-creation.js';
import { installFacultyDashboard, facultyDashboard } from './database/faculty-dashboard.js';
import { documentSchema, attachDocument, readDocument, settleExpense, enrichDocumentState } from './database/documents.js';
import { correctionSchema, correctionInput, correctExpense, allCorrections, ownCorrections, scopedCorrections, departmentCorrections } from './database/corrections.js';
import { categorySchema, catalogQuery, allCategoryTotals, departmentCategoryTotals, resolveCategory, setExpenseCategory, createCategory, changeCategoryLimit } from './database/categories.js';
import { periodSchema, activePeriod, allArchives, departmentArchives, checkPeriod, openPeriod, periodSpec } from './database/periods.js';
import { permissionSchema, permissionQuery, permissionValues, savePermissions, effectivePermissions } from './database/permissions.js';
import { accountSchema, recordCreated, recordLogin, changeBlocked, auditInsert, auditQuery, issueReset, findReset, consumeReset, resetLifetime, validPassword } from './database/account-security.js';
import { directoryQuery, profileSchema, profileValues, saveProfile } from './database/profiles.js';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { promisify } from 'node:util';
import { schema, departmentSchema, departmentChange, departmentQuery, employeeExpenses, allBudgets, decisionHistory, departmentHistory, pendingQueue, addExpense, decideExpense, decisionParams, validRequest } from './database/club.js';

const derive = promisify(scrypt);
export function clubRouter({mailer=gmailMailer()}={}) {
  const directory = new URL('./.club-data/', import.meta.url);
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(process.env.CLUB_DB_PATH || new URL('budget.sqlite', directory));
  db.exec(schema + departmentSchema + ';' + profileSchema + ';' + accountSchema + ';' + permissionSchema);
  installFacultyDashboard((sql,params)=>db.prepare(sql).get(...params),(sql,params)=>db.prepare(sql).run(...params),sql=>db.exec(sql));
  db.exec('BEGIN IMMEDIATE');
  try { db.exec(periodSchema); db.exec(categorySchema); db.exec(correctionSchema); db.exec(documentSchema); db.exec('COMMIT'); } catch(error) { db.exec('ROLLBACK'); throw error; }
  db.exec('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id), expires INTEGER NOT NULL) STRICT');
  db.exec(firstPasswordSchema);
  db.exec(workspaceSchema);
  db.exec(invoiceSchema);
  db.exec(appearanceSchema);
  db.exec(accessibilitySchema);
  db.exec(mailSchema);
  db.exec('BEGIN IMMEDIATE');
  try{installModules((sql,params)=>db.prepare(sql).get(...params),(sql,params)=>db.prepare(sql).run(...params),sql=>db.exec(sql));db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
  db.exec(accessSchema);
  db.exec('DELETE FROM mail_challenges');
  const mail=createMailSecurity(db,mailer);
  const app = express.Router();
  const smallJson=express.json({limit:'8kb'});
  app.use((req,res,next)=>req.method==='POST' && /^\/requests\/[^/]+\/documents\/?$/i.test(req.path)?next():smallJson(req,res,next));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'POST' && !req.is('application/json')) return res.sendStatus(415);
    next();
  });
  const digest = token => createHash('sha256').update(token).digest('hex');
  function sessionKey(req) {
    const value = req.headers.cookie?.match(/(?:^|;\s*)club_session=([a-f0-9]{64})(?:;|$)/);
    return digest(value?.[1] || '');
  }
  const blocked = id => Boolean(db.prepare('SELECT blocked FROM account_state WHERE member_id=?').get(id)?.blocked);
  const audit = (actor,target,action,details) => db.prepare(auditInsert).run(actor,target,action,JSON.stringify(details));
  function atomic(operation) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = operation(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  // Limit expensive password operations per IP; do not trust caller-supplied forwarding headers.
  const attempts = new Map();
  const windowMs = 15 * 60 * 1000;
  function throttle(req,res,next) {
    const now = Date.now();
    for (const [key,value] of attempts) if (value.until <= now) attempts.delete(key);
    const key = req.ip;
    let entry = attempts.get(key);
    if (!entry) {
      if (attempts.size >= 10000) return res.status(429).json({error:'Spróbuj ponownie później.'});
      entry = {count:0,until:now+windowMs}; attempts.set(key,entry);
    }
    if (++entry.count > 20) {
      res.set('Retry-After',String(Math.ceil((entry.until-now)/1000)));
      return res.status(429).json({error:'Zbyt wiele prób. Spróbuj ponownie później.'});
    }
    next();
  }
  const mustChange=id=>Boolean(db.prepare(requiresPasswordChange).get(id));
  const moduleGet=(sql,params)=>db.prepare(sql).get(...params),moduleRows=(sql,params)=>db.prepare(sql).all(...params),moduleRun=(sql,params)=>db.prepare(sql).run(...params);
  const access=member=>({...member,modules:moduleState(moduleGet,moduleRows,member.id,member.role)});
  function snapshot(member) {
    if(mustChange(member.id)) return {id:member.id,login:member.login,mustChangePassword:true};
    const {role} = db.prepare('SELECT role FROM members WHERE id=?').get(member.id);
    const dept = db.prepare('SELECT department_id FROM assignments WHERE member_id=?').get(member.id);
    const result = { id:member.id,login:member.login,role,department:dept ? db.prepare(departmentQuery).get(dept.department_id) : null,
      requests:db.prepare(employeeExpenses).all(member.id),
      legacy:db.prepare('SELECT purpose,cents,status FROM requests WHERE member_id=?').all(member.id) };
    result.own = db.prepare('SELECT * FROM member_profiles WHERE member_id=?').get(member.id);
    const permissions = effectivePermissions(role,dept?.department_id,result.own,db.prepare(permissionQuery).get(member.id));
    result.permissions = permissions;
    result.period = db.prepare(activePeriod).get();
    result.dashboard=facultyDashboard((sql,params)=>db.prepare(sql).all(...params),role,dept?.department_id);
    result.categories = db.prepare(catalogQuery).all();
    if (role==='admin' || permissions.budgets==='all') result.categoryTotals=db.prepare(allCategoryTotals).all();
    else if(dept && (role==='member' || permissions.budgets==='department')) result.categoryTotals=db.prepare(departmentCategoryTotals).all(dept.department_id);
    if (role==='admin' || permissions.budgets==='all') result.archives = db.prepare(allArchives).all();
    else if (dept && (role==='member' || permissions.budgets==='department')) result.archives = db.prepare(departmentArchives).all(dept.department_id);
    if (permissions.decide_expenses) result.queue = db.prepare(pendingQueue).all();
    if (permissions.budgets === 'all') result.budgets = db.prepare(allBudgets).all();
    else if (permissions.budgets === 'department') result.budgets = db.prepare(departmentQuery).all(dept.department_id);
    if (permissions.history === 'all') result.history = db.prepare(decisionHistory).all();
    else if (permissions.history === 'department') result.history = db.prepare(departmentHistory).all(dept.department_id);
    if(role==='manager') result.requests=[];
    if(role==='manager') result.legacy=[];
    result.corrections = role==='manager' ? (dept?db.prepare(departmentCorrections).all(dept.department_id):[]) : role==='admin' || permissions.history==='all' ? db.prepare(allCorrections).all() : permissions.history==='department' && dept ? db.prepare(scopedCorrections).all(member.id,dept.department_id) : db.prepare(ownCorrections).all(member.id);
    if (role === 'admin') {
      result.departments = db.prepare('SELECT id,name,budget_cents FROM departments ORDER BY name').all();
      result.users = db.prepare(directoryQuery).all().map(user=>({...user,mailVerified:Boolean(mail.account(user.id)),declared_department_id:moduleGet('SELECT department_id FROM department_declarations WHERE member_id=?',[user.id])?.department_id,modules:moduleState(moduleGet,moduleRows,user.id,user.role)}));
      result.audit = db.prepare(auditQuery).all();
    }
    const get=(sql,params)=>db.prepare(sql).get(...params),rows=(sql,params)=>db.prepare(sql).all(...params),actor=access({id:member.id,role,permissions});
    result.mailSecurity=mail.status(member.id);
    return restrictWorkspace(enrichWorkspace(get,rows,actor,enrichDocumentState(get,rows,actor,result)),actor);
  }
  function issueSession(req,res,member){
      db.prepare(recordLogin).run(member.id);
      const token = randomBytes(32).toString('hex');
      const lifetime = 8 * 60 * 60 * 1000;
      db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(Date.now(), sessionKey(req));
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), member.id, Date.now()+lifetime);
      res.cookie('club_session', token, { httpOnly:true, sameSite:'strict', secure:!!process.env.CODESPACES || req.secure,
        path:'/api/club', maxAge:lifetime }).json(snapshot(member));
  }
  app.post('/login-code',throttle,(req,res)=>{
    const {challenge,code,recovery}=req.body||{};
    if(typeof recovery!=='boolean')return res.status(400).json({error:'Nieprawidłowa próba logowania.'});
    const id=atomic(()=>mail.loginFinish(challenge,code,recovery));
    if(!id)return res.status(401).json({error:'Kod jest nieprawidłowy, wykorzystany lub wygasł. Zaloguj się od nowa po pięciu próbach.'});
    const member=db.prepare('SELECT id,login FROM members WHERE id=?').get(id);
    audit(id,id,recovery?'mail_recovery_used':'mail_login_verified',{});
    issueSession(req,res,member);
  });
  // Password-reset requests always return the same answer, including nonexistent
  // accounts. Delivery is bounded and occurs after the generic response.
  let pendingMail=0;
  app.post('/email-reset',throttle,(req,res)=>{
    const login=typeof req.body?.login==='string'?req.body.login.trim():'',email=emailAddress(req.body?.email);
    const member=email&&db.prepare('SELECT m.id FROM members m JOIN member_mail_security s ON s.member_id=m.id WHERE m.login=? AND s.email=?').get(login,email);
    res.status(202).json({message:'Jeżeli konto i zweryfikowany adres są poprawne, otrzymasz kod resetowania. W razie problemu skontaktuj się z administratorem.'});
    if(!member||blocked(member.id)||!mailer.configured||pendingMail>=5)return;
    const token=randomBytes(32).toString('hex');
    try{atomic(()=>{mail.cooldown(member.id,'reset');db.prepare(issueReset).run(digest(token),member.id,Date.now()+resetLifetime);});}
    catch{return;}
    pendingMail++;
    Promise.resolve().then(()=>mailer.send(email,'Resetowanie hasła','Kod resetowania hasła (ważny 15 minut):\n'+token+'\nJeśli nie prosiłeś o zmianę, zignoruj wiadomość.')).catch(()=>{
      try{db.prepare('DELETE FROM password_resets WHERE digest=?').run(digest(token));}catch{}
    }).finally(()=>{pendingMail--;});
  });
  app.get('/registration-departments',(_req,res)=>res.json(db.prepare(departmentCatalog).all()));
  for (const action of ['register', 'login']) {
    app.post('/' + action, throttle, async (req, res) => {
      const login = req.body?.login?.trim?.();
      const password = req.body?.password;
      if (typeof login !== 'string' || !/^[\p{L}\p{N}_.-]{3,48}$/u.test(login) ||
          typeof password !== 'string' || password.length < 8 || password.length > 128)
        return res.status(400).json({error:'Login musi mieć 3–48 znaków, a hasło 8–128 znaków.'});
      let member = db.prepare('SELECT * FROM members WHERE login=?').get(login);
      const salt = action === 'login' && member?.password_hash ? member.password_hash.split(':')[0] : randomBytes(16).toString('hex');
      const hash = await derive(password, salt, 64);
      if (action === 'register') {
        member = { id: randomUUID(), login };
        let declaration;
        try{declaration=registrationInput(moduleGet,member.id,req.body);}catch(e){return res.status(e.status||400).json({error:e.message});}
        const added = atomic(() => {
          const result = db.prepare('INSERT INTO members(id,login,password_hash) VALUES(?,?,?) ON CONFLICT(login) DO NOTHING')
            .run(member.id, login, salt + ':' + hash.toString('hex'));
          if (result.changes){db.prepare(recordCreated).run(member.id);recordDeclaration(moduleRun,member.id,declaration);if(declaration)audit(member.id,member.id,'department_declared',{departmentId:declaration.departmentId});}
          return result;
        });
        if (!added.changes) return res.status(409).json({error:'Ten login jest już zajęty.'});
        if(declaration)await notifyAccess(moduleRows,moduleRun,mailer,{action:'register',departmentId:declaration.departmentId}).catch(()=>null);
        if(blocked(member.id))return res.status(403).json({error:'Konto jest niedostępne.'});
      } else if (!member?.password_hash || blocked(member.id) || !timingSafeEqual(hash, Buffer.from(member.password_hash.split(':')[1], 'hex'))) {
        return res.status(401).json({error:'Sprawdź login i hasło.'});
      }
      // Re-read after the asynchronous scrypt operation in case an admin changed the account.
      if (action === 'login' && (blocked(member.id) || db.prepare('SELECT password_hash FROM members WHERE id=?').get(member.id)?.password_hash !== member.password_hash))
        return res.status(401).json({error:'Sprawdź login i hasło.'});
      if(action==='login'&&mail.account(member.id)?.login_codes){
        let challenge;
        try{challenge=atomic(()=>mail.loginStart(member.id));}catch(error){return res.status(error.status||429).json({error:error.message});}
        db.prepare('DELETE FROM sessions WHERE token=?').run(sessionKey(req));
        res.clearCookie('club_session',{path:'/api/club'});
        const sent=await mail.deliver(challenge,'login');
        return res.json({mailChallenge:true,challenge:challenge.challenge,sent});
      }
      issueSession(req,res,member);
    });
  }
  app.post('/reset-password', throttle, async (req,res) => {
    const {token,password} = req.body ?? {};
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || !validPassword(password))
      return res.status(400).json({error:'Sprawdź kod i nowe hasło (8–128 znaków).'});
    const salt = randomBytes(16).toString('hex');
    const hash = await derive(password,salt,64);
    const changed = atomic(() => {
      const match = db.prepare(findReset).get(digest(token),Date.now());
      if (!match) return false;
      db.prepare('UPDATE members SET password_hash=? WHERE id=?').run(salt+':'+hash.toString('hex'),match.member_id);
      db.prepare(consumeReset).run(match.member_id);
      mail.invalidate(match.member_id);
      db.prepare('DELETE FROM sessions WHERE member_id=?').run(match.member_id);
      audit(match.member_id,match.member_id,'password_reset_completed',{});
      return true;
    });
    if (!changed) return res.status(400).json({error:'Kod jest nieprawidłowy lub wygasł.'});
    res.sendStatus(204);
  });
  app.post('/logout', (req,res) => {
    db.prepare('DELETE FROM sessions WHERE token=?').run(sessionKey(req));
    res.clearCookie('club_session',{path:'/api/club'}).sendStatus(204);
  });
  app.use((req,res,next) => {
    req.member = db.prepare('SELECT m.id,m.login,m.role FROM members m JOIN sessions s ON s.member_id=m.id WHERE s.token=? AND s.expires>?')
      .get(sessionKey(req),Date.now());
    if (!req.member || blocked(req.member.id)) return res.status(401).json({error:'Zaloguj się do budżetu koła.'});
    next();
  });
  // A restricted session may only read the minimal login state, log out, or change its password.
  app.post('/change-password',throttle,async(req,res)=>{
    let input;
    try{input=changeInput(req.body);}catch(error){return res.status(400).json({error:error.message});}
    const id=req.member.id;
    const previous=db.prepare('SELECT password_hash FROM members WHERE id=?').get(id)?.password_hash;
    if(!previous) return res.status(401).json({error:'Zaloguj się ponownie.'});
    const [oldSalt,oldHash]=previous.split(':');
    const verified=await derive(input.currentPassword,oldSalt,64);
    if(!timingSafeEqual(verified,Buffer.from(oldHash,'hex'))) return res.status(403).json({error:'Nieprawidłowe dotychczasowe hasło.'});
    const salt=randomBytes(16).toString('hex'),hash=await derive(input.newPassword,salt,64);
    const changed=atomic(()=>{
      const active=db.prepare('SELECT member_id FROM sessions WHERE token=? AND expires>?').get(sessionKey(req),Date.now());
      if(active?.member_id!==id||blocked(id)||db.prepare('SELECT password_hash FROM members WHERE id=?').get(id)?.password_hash!==previous) return false;
      db.prepare('UPDATE members SET password_hash=? WHERE id=?').run(salt+':'+hash.toString('hex'),id);
      db.prepare(clearPasswordChange).run(id);
      db.prepare(consumeReset).run(id);
      mail.invalidate(id);
      db.prepare('DELETE FROM sessions WHERE member_id=?').run(id);
      audit(id,id,'password_changed',{});
      return true;
    });
    if(!changed) return res.status(409).json({error:'Sesja lub hasło zostały zmienione. Zaloguj się ponownie.'});
    res.clearCookie('club_session',{path:'/api/club'}).sendStatus(204);
  });
  app.use((req,res,next)=>{
    if(mustChange(req.member.id)&&!(req.method==='GET'&&req.path==='/'))
      return res.status(403).json({error:'Najpierw zmień hasło tymczasowe.',mustChangePassword:true});
    next();
  });
  app.use((req,res,next)=>{
    const actor=access(req.member),key=routeModule(req.path,req.body);
    if(key&&(!canModule(actor,key)||(key==='corrections'&&!canModule(actor,'decision-history'))))return res.status(403).json({error:'Administrator nie przyznał dostępu do tego modułu.'});
    next();
  });
  app.get('/', (req,res) => res.json(snapshot(req.member)));
  app.post('/access-workflow',async(req,res)=>{
    let change;
    try{change=atomic(()=>{
      const result=changeAccessRequest(moduleGet,moduleRows,moduleRun,access(req.member),randomUUID(),req.body);
      audit(req.member.id,result.targetId,'access_'+result.action,{requestId:result.id,departmentId:result.departmentId,status:result.status});
      if(result.change)audit(req.member.id,result.targetId,'modules_changed',result.change);
      return result;
    });}catch(e){return res.status(e.status||400).json({error:e.message});}
    const delivery=await notifyAccess(moduleRows,moduleRun,mailer,change).catch(()=>({sent:0,failed:1,skipped:0}));
    // Do not return privileged snapshots after an asynchronous mail operation if the session changed.
    const current=db.prepare('SELECT m.id,m.login,m.role FROM members m JOIN sessions s ON s.member_id=m.id WHERE s.token=? AND s.expires>?').get(sessionKey(req),Date.now());
    if(!current||blocked(current.id))return res.status(401).json({error:'Zaloguj się ponownie.'});
    res.json({...snapshot(current),workflowMail:delivery});
  });
  app.post('/users/:id/modules',(req,res)=>{
    if(req.member.role!=='admin')return res.status(403).json({error:'Wymagane konto administratora.'});
    try{atomic(()=>{const change=saveModules(moduleGet,moduleRows,moduleRun,req.params.id,req.body);audit(req.member.id,req.params.id,'modules_changed',change);});}
    catch(e){return res.status(e.status||400).json({error:e.message});}
    res.json(snapshot(req.member));
  });
  app.post('/mail/start',throttle,async(req,res)=>{
    const {purpose,email,currentPassword}=req.body||{},id=req.member.id;
    if(typeof currentPassword!=='string'||currentPassword.length<8||currentPassword.length>128)return res.status(400).json({error:'Podaj aktualne hasło.'});
    const previous=db.prepare('SELECT password_hash FROM members WHERE id=?').get(id)?.password_hash;
    if(!previous)return res.sendStatus(401);
    const [salt,h]=previous.split(':'),verified=await derive(currentPassword,salt,64);
    if(!timingSafeEqual(verified,Buffer.from(h,'hex')))return res.status(403).json({error:'Nieprawidłowe hasło.'});
    const session=sessionKey(req);
    let challenge;
    try{challenge=atomic(()=>{
      const active=db.prepare('SELECT member_id FROM sessions WHERE token=? AND expires>?').get(session,Date.now());
      if(active?.member_id!==id||blocked(id)||mustChange(id)||db.prepare('SELECT password_hash FROM members WHERE id=?').get(id)?.password_hash!==previous)throw Object.assign(Error('Zaloguj się ponownie.'),{status:401});
      return mail.prepare(id,purpose,email,session);
    });}catch(error){return res.status(error.status||400).json({error:error.message});}
    const sent=await mail.deliver(challenge,purpose);
    if(!sent){db.prepare('DELETE FROM mail_challenges WHERE digest=?').run(digest(challenge.challenge));return res.status(503).json({error:'Nie udało się wysłać wiadomości. Sprawdź połączenie i konfigurację poczty; spróbuj po minucie.'});}
    res.json({challenge:challenge.challenge});
  });
  app.post('/mail/finish',throttle,(req,res)=>{
    const {purpose,challenge,code}=req.body||{};
    if(!['verify','enable','disable'].includes(purpose))return res.status(400).json({error:'Nieprawidłowa operacja.'});
    const id=req.member.id,session=sessionKey(req);
    const result=atomic(()=>{
      const change=mail.finish(id,purpose,challenge,code,session);
      if(change){
        audit(id,id,'mail_'+purpose,{});
        // Existing sessions other than the confirmed session must not bypass the new protection.
        db.prepare('DELETE FROM sessions WHERE member_id=? AND token<>?').run(id,session);
      }
      return change;
    });
    if(!result)return res.status(400).json({error:'Kod nieprawidłowy lub wygasł. Po pięciu próbach rozpocznij od nowa.'});
    res.json({data:snapshot(req.member),recoveryCodes:result.codes});
  });
  function workspaceAction(req,res,operation){
    try{
      atomic(()=>{
        const get=(sql,params)=>db.prepare(sql).get(...params),run=(sql,params)=>db.prepare(sql).run(...params);
        const actor={id:req.member.id,role:req.member.role,departmentId:get('SELECT department_id FROM assignments WHERE member_id=?',[req.member.id])?.department_id??null};
        if(operation==='event'){
          const change=saveEvent(get,run,actor,randomUUID(),req.body);
          if(change.scope!=='personal')audit(actor.id,null,'calendar_'+change.action,{scope:change.scope,departmentId:change.departmentId});
        }else if(operation==='profile'){
          saveOwnProfile(get,run,actor.id,req.body);audit(actor.id,actor.id,'profile_updated',{});
        }else if(operation==='appearance'){
          saveAppearance(run,actor.id,req.body);
        }else if(operation==='accessibility'){
          saveAccessibility(run,actor.id,req.body);
        }else markNotifications(run,actor,snapshot(req.member).notifications,req.body);
      });
      res.json(snapshot(req.member));
    }catch(error){res.status(error.status||400).json({error:error.message});}
  }
  app.post('/invoices',(req,res)=>{
    try{
      atomic(()=>{
        const get=(sql,params)=>db.prepare(sql).get(...params),run=(sql,params)=>db.prepare(sql).run(...params);
        const actor={id:req.member.id,role:req.member.role,permissions:effectivePermissions(req.member.role,null,null,get(permissionQuery,[req.member.id]))};
        const change=changeInvoice(get,run,actor,randomUUID(),req.body,localToday());
        audit(actor.id,null,change.action,change);
      });
      res.json(snapshot(req.member));
    }catch(error){res.status(error.status||400).json({error:error.message});}
  });
  app.post('/calendar',(req,res)=>workspaceAction(req,res,'event'));
  app.post('/profile',(req,res)=>workspaceAction(req,res,'profile'));
  app.post('/appearance',(req,res)=>workspaceAction(req,res,'appearance'));
  app.post('/accessibility',(req,res)=>workspaceAction(req,res,'accessibility'));
  app.post('/notifications/read',(req,res)=>workspaceAction(req,res,'read'));
  app.post('/requests', (req,res) => {
    const input = req.body;
    const assigned = db.prepare('SELECT department_id FROM assignments WHERE member_id=?').get(req.member.id);
    if (req.member.role !== 'member' || !assigned) return res.status(403).json({error:'Wymagane przypisanie pracownika do wydziału.'});
    if (db.prepare(permissionQuery).get(req.member.id)?.submit_expenses === 0) return res.status(403).json({error:'Nie masz uprawnienia do zgłaszania wydatków.'});
    if (!validRequest(input)) return res.status(400).json({error:'Sprawdź kwotę i cel zakupu.'});
    let category;
    try { category=resolveCategory((sql,params)=>db.prepare(sql).get(...params),input.categoryId); }
    catch(error) { return res.status(400).json({error:error.message}); }
    try { atomic(() => {
      checkPeriod((sql,params)=>db.prepare(sql).get(...params),input.expectedPeriod);
      const id=randomUUID();
      db.prepare(addExpense).run(id,assigned.department_id,req.member.id,input.purpose.trim(),input.cents);
      db.prepare(setExpenseCategory).run(category,id);
    }); } catch (error) { return res.status(409).json({error:error.message}); }
    res.status(201).json(snapshot(req.member));
  });
  function saveDepartment(req,res) {
    if (req.member.role !== 'admin') return res.status(403).json({error:'Wymagane konto administratora.'});
    let change;
    try { change = departmentChange(req.body,req.params.id); }
    catch (error) { return res.status(400).json({error:error.message}); }
    let changed;
    try { changed = atomic(() => {
      checkPeriod((sql,params)=>db.prepare(sql).get(...params),req.body.expectedPeriod);
      const result = db.prepare(change.sql).run(...change.params).changes;
      if (result) audit(req.member.id,null,'department_change',{id:req.params.id ?? null,name:req.body.name ?? null,budgetCents:req.body.budgetCents});
      return result;
    }); } catch(error) { return res.status(409).json({error:error.message}); }
    if (!changed) return res.status(409).json({error:change.conflict});
    res.status(req.params.id ? 200 : 201).json(snapshot(req.member));
  }
  app.post('/categories', (req,res) => {
    if(req.member.role!=='admin') return res.status(403).json({error:'Wymagane konto administratora.'});
    try {
      atomic(()=>{
        const change=createCategory((sql,params)=>db.prepare(sql).get(...params),(sql,params)=>db.prepare(sql).run(...params),req.body);
        audit(req.member.id,null,'category_created',change);
      });
    } catch(error) { return res.status(400).json({error:error.message}); }
    res.status(201).json(snapshot(req.member));
  });
  app.post('/category-limits', (req,res) => {
    if(req.member.role!=='admin') return res.status(403).json({error:'Wymagane konto administratora.'});
    try {
      atomic(()=>{
        const change=changeCategoryLimit((sql,params)=>db.prepare(sql).get(...params),(sql,params)=>db.prepare(sql).run(...params),req.body);
        audit(req.member.id,null,'category_limit_changed',change);
      });
    } catch(error) { return res.status(409).json({error:error.message}); }
    res.json(snapshot(req.member));
  });
  app.post('/periods', (req,res) => {
    if (req.member.role !== 'admin') return res.status(403).json({error:'Wymagane konto administratora.'});
    try { periodSpec(req.body); } catch(error) { return res.status(400).json({error:error.message}); }
    try {
      atomic(() => {
        const change=openPeriod((sql,params)=>db.prepare(sql).get(...params),(sql,params)=>db.prepare(sql).run(...params),req.body);
        audit(req.member.id,null,'period_opened',change);
      });
    } catch(error) { return res.status(409).json({error:error.message}); }
    res.status(201).json(snapshot(req.member));
  });
  app.post('/departments',saveDepartment);
  app.post('/departments/:id',saveDepartment);
  app.post('/users/:id/status', (req,res) => {
    if (req.member.role !== 'admin') return res.status(403).json({error:'Wymagane konto administratora.'});
    const id = req.params.id, value = req.body?.blocked;
    if (id === req.member.id || typeof value !== 'boolean' || !db.prepare('SELECT id FROM members WHERE id=?').get(id))
      return res.status(400).json({error:'Nie można zmienić statusu tego konta.'});
    atomic(() => {
      db.prepare(changeBlocked).run(id,Number(value));
      if (value) {
        db.prepare('DELETE FROM sessions WHERE member_id=?').run(id);
        db.prepare(consumeReset).run(id);
        mail.invalidate(id);
      }
      audit(req.member.id,id,value?'account_blocked':'account_unblocked',{});
    });
    res.json(snapshot(req.member));
  });
  app.post('/users/:id/reset', async (req,res) => {
    if (req.member.role !== 'admin') return res.status(403).json({error:'Wymagane konto administratora.'});
    const id = req.params.id;
    if (!db.prepare('SELECT id FROM members WHERE id=?').get(id) || blocked(id))
      return res.status(400).json({error:'Konto nie istnieje lub jest zablokowane.'});
    const sendEmail=req.body?.sendEmail===true;
    const address=mail.account(id)?.email;
    if(sendEmail&&(!mailer.configured||!address))return res.status(409).json({error:'Brak zweryfikowanego adresu lub konfiguracji poczty.'});
    const token=randomBytes(32).toString('hex');
    try{atomic(()=>{
      if(sendEmail)mail.cooldown(id,'reset');
      db.prepare(issueReset).run(digest(token),id,Date.now()+resetLifetime);
      audit(req.member.id,id,'password_reset_issued',{emailDelivery:sendEmail});
    });}catch(error){return res.status(error.status||400).json({error:error.message});}
    if(sendEmail){
      try{await mailer.send(address,'Resetowanie hasła','Kod resetowania hasła (ważny 15 minut):\n'+token+'\nJeśli nie prosiłeś o zmianę, skontaktuj się z administratorem.');}
      catch{db.prepare('DELETE FROM password_resets WHERE digest=?').run(digest(token));return res.status(503).json({error:'Nie udało się wysłać kodu. Spróbuj po minucie lub użyj awaryjnej procedury.'});}
      return res.json({sent:true,data:snapshot(req.member)});
    }
    res.json({token,data:snapshot(req.member)});
  });
  app.post('/users',async(req,res)=>{
    if(req.member.role!=='admin') return res.status(403).json({error:'Wymagane konto administratora.'});
    const id=randomUUID();
    let account;
    try{account=accountInput(req.body,id);}catch(error){return res.status(400).json({error:error.message});}
    const salt=randomBytes(16).toString('hex'),hash=await derive(account.password,salt,64);
    try {
      const created=atomic(()=>{
        const actor=db.prepare("SELECT m.id,m.role FROM members m JOIN sessions s ON s.member_id=m.id WHERE s.token=? AND s.expires>?").get(sessionKey(req),Date.now());
        if(actor?.id!==req.member.id||actor.role!=='admin'||blocked(actor.id)||mustChange(actor.id)) return false;
        const details=insertAccount((sql,params)=>db.prepare(sql).get(...params),(sql,params)=>db.prepare(sql).run(...params),id,account,salt+':'+hash.toString('hex'));
        audit(actor.id,id,'user_created',details);
        return true;
      });
      if(!created) return res.status(403).json({error:'Brak aktywnego uprawnienia administratora.'});
    }catch(error){return res.status(409).json({error:error.message});}
    res.status(201).json(snapshot(req.member));
  });
  app.post('/users/:id', (req,res) => {
    if (req.member.role !== 'admin') return res.status(403).json({error:'Wymagane konto administratora.'});
    const { role,departmentId } = req.body ?? {};
    const target = db.prepare('SELECT role FROM members WHERE id=?').get(req.params.id);
    if (role==='manager' && !departmentId) return res.status(400).json({error:'Kierownik musi mieć przypisany wydział.'});
    if (!target || (req.params.id === req.member.id && role !== 'admin') || !['member','treasurer','admin','manager'].includes(role) ||
        (departmentId !== null && (typeof departmentId !== 'string' || !db.prepare('SELECT id FROM departments WHERE id=?').get(departmentId))))
      return res.status(400).json({error:'Wybierz konto, rolę i wydział.'});
    let values, grants;
    try {
      if (req.body.profile !== undefined) values = profileValues(req.params.id,req.body.profile);
      if (req.body.permissions !== undefined) grants = permissionValues(req.params.id,req.body.permissions);
    }
    catch (error) { return res.status(400).json({error:error.message}); }
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE members SET role=? WHERE id=?').run(role,req.params.id);
      if (values) db.prepare(saveProfile).run(...values);
      if (grants) db.prepare(savePermissions).run(...grants);
      if (departmentId === null) db.prepare('DELETE FROM assignments WHERE member_id=?').run(req.params.id);
      else db.prepare('INSERT INTO assignments VALUES(?,?) ON CONFLICT(member_id) DO UPDATE SET department_id=excluded.department_id')
        .run(req.params.id,departmentId);
      audit(req.member.id,req.params.id,'user_updated',{role,departmentId,profileChanged:Boolean(values),viewBudgets:values ? Boolean(values[5]) : undefined,viewHistory:values ? Boolean(values[6]) : undefined,permissions:grants ? req.body.permissions : undefined});
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    res.json(snapshot(req.member));
  });
  const get=(sql,params)=>db.prepare(sql).get(...params);
  const run=(sql,params)=>db.prepare(sql).run(...params);
  function documentActor(member) {
    const dept=get('SELECT department_id FROM assignments WHERE member_id=?',[member.id]);
    return access({...member,permissions:effectivePermissions(member.role,dept?.department_id,get('SELECT * FROM member_profiles WHERE member_id=?',[member.id]),get(permissionQuery,[member.id]))});
  }
  function documentFailure(res,error) { return res.status(error.status||500).json({error:error.status?error.message:'Nie udało się wykonać operacji na dokumentach.'}); }
  app.post('/requests/:id/documents',express.json({limit:'4200kb'}),(req,res)=>{
    try { atomic(()=>{const change=attachDocument(get,run,documentActor(req.member),req.params.id,randomUUID(),req.body);audit(req.member.id,null,'document_attached',change);}); }
    catch(error){return documentFailure(res,error);}
    res.status(201).json(snapshot(req.member));
  });
  app.get('/documents/:id',(req,res)=>{
    try {res.json(readDocument(get,documentActor(req.member),req.params.id));}
    catch(error){return documentFailure(res,error);}
  });
  app.post('/requests/:id/settlement',(req,res)=>{
    try { atomic(()=>{const change=settleExpense(get,run,documentActor(req.member),req.params.id,req.body);audit(req.member.id,null,'expense_settled',change);});}
    catch(error){return documentFailure(res,error);}
    res.status(201).json(snapshot(req.member));
  });
  app.post('/requests/:id/corrections', (req,res) => {
    if(req.member.role!=='treasurer'||db.prepare(permissionQuery).get(req.member.id)?.decide_expenses===0)
      return res.status(403).json({error:'Wymagane uprawnienie skarbnika do podejmowania decyzji.'});
    try { correctionInput(req.body); } catch(error) { return res.status(400).json({error:error.message}); }
    if(db.prepare('SELECT member_id FROM expenses WHERE id=?').get(req.params.id)?.member_id===req.member.id)
      return res.status(403).json({error:'Nie możesz korygować własnego zgłoszenia.'});
    try {
      atomic(()=>{
        const change=correctExpense((sql,params)=>db.prepare(sql).get(...params),(sql,params)=>db.prepare(sql).run(...params),req.params.id,req.member.id,req.body);
        audit(req.member.id,null,'expense_corrected',change);
      });
    } catch(error) { return res.status(409).json({error:error.message}); }
    res.status(201).json(snapshot(req.member));
  });
  app.post('/requests/:id/decision', (req,res) => {
    if (req.member.role !== 'treasurer') return res.status(403).json({error:'Wymagane konto skarbnika.'});
    if (db.prepare(permissionQuery).get(req.member.id)?.decide_expenses === 0) return res.status(403).json({error:'Nie masz uprawnienia do podejmowania decyzji.'});
    const params = decisionParams(req.body, req.member.id, req.params.id);
    if (!params) return res.status(400).json({error:'Odrzucenie wymaga podania powodu (do 255 znaków).'});
    if (db.prepare('SELECT member_id FROM expenses WHERE id=?').get(req.params.id)?.member_id===req.member.id)
      return res.status(403).json({error:'Nie możesz rozpatrzyć własnego zgłoszenia.'});
    if (!db.prepare(decideExpense).run(...params).changes)
      return res.status(409).json({error:'Zgłoszenie jest rozstrzygnięte, niedostępne lub brakuje środków w budżecie albo limicie kategorii.'});
    res.json(snapshot(req.member));
  });
  app.use((error,req,res,next)=>{
    if(error.type==='entity.too.large') return res.status(413).json({error:'Plik lub zgłoszenie przekracza dozwolony rozmiar.'});
    if(error.type==='entity.parse.failed') return res.status(400).json({error:'Nieprawidłowe dane JSON.'});
    next(error);
  });
  app.closeDatabase = () => db.close();
  return app;
}
