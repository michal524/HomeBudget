// Local deployment controller. No application data is stored in the checkout.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, renameSync, rmSync, copyFileSync, openSync, closeSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { homedir } from 'node:os';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
const upstream='https://github.com/michal524/HomeBudget.git';
const launcherNames=['Instaluj.bat','Uruchom.bat','Zatrzymaj.bat','Aktualizuj.bat','Kopia_zapasowa.bat','Przywroc_kopie.bat','Cofnij_aktualizacje.bat','Pierwszy_admin.bat','Informacje.bat'];
const defaultRoot=()=>resolve(process.env.HOMEBUDGET_HOME||join(process.env.LOCALAPPDATA||homedir(),'HomeBudget'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const idPattern=/^[a-f0-9]{40}-[a-f0-9]{8}$/;
const backupPattern=/^[0-9]{8}T[0-9]{9}Z-[a-f0-9]{8}\.sqlite$/;
const nonce=()=>randomBytes(4).toString('hex');
const now=()=>new Date().toISOString().replace(/[-:.]/g,'');
const ensure=(value,message)=>{if(!value)throw new Error(message);};
function command(name,args,options={}){
  const r=spawnSync(name,args,{stdio:'inherit',...options});
  if(r.error)throw r.error;
  ensure(r.status===0,'Polecenie '+name+' zakończyło się błędem.');
  return r.stdout?.toString().trim();
}
function npm(args,options){
  if(process.platform==='win32'){
    const cli=join(dirname(process.execPath),'node_modules','npm','bin','npm-cli.js');
    ensure(existsSync(cli),'Brak npm w instalacji Node.js. Zainstaluj oficjalny Node.js LTS 24.');
    return command(process.execPath,[cli,...args],options);
  }
  return command('npm',args,options);
}
function atomicJson(file,data){
  const temp=file+'.'+nonce()+'.tmp';
  writeFileSync(temp,JSON.stringify(data,null,2)+'\n',{mode:0o600});
  renameSync(temp,file);
}
export function checkDb(path){
  const db=new DatabaseSync(path,{readOnly:true});
  try{ensure(db.prepare('PRAGMA integrity_check').all().every(r=>Object.values(r)[0]==='ok'),'Baza danych nie przeszła kontroli integralności.');}
  finally{db.close();}
}
export function snapshotDb(source,destination){
  ensure(existsSync(source),'Nie ma jeszcze bazy do skopiowania. Uruchom aplikację.');
  ensure(!existsSync(destination),'Kopia już istnieje.');
  const db=new DatabaseSync(source);
  try{db.exec('PRAGMA busy_timeout=10000');db.prepare('VACUUM INTO ?').run(destination);}
  finally{db.close();}
  checkDb(destination);
}
// SQLite's OS-backed exclusive writer reservation is released on process exit,
// including an abrupt crash. Never remove this database to "unlock" it.
export function operationLock(file){
  const guard=new DatabaseSync(file);
  try{guard.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE');}
  catch(error){
    guard.close();
    if(error.errcode===5||error.errcode===6||/database is locked|database table is locked/i.test(error.message))
      throw new Error('Inna operacja HomeBudget jest w toku. Zamknij pozostałe skrypty i spróbuj ponownie.');
    throw error;
  }
  return ()=>{try{guard.exec('ROLLBACK');}finally{guard.close();}};
}
export function controller(root,{remote=upstream,port=3000,openBrowser=true}={}){
  const home=resolve(root),data=join(home,'Dane'),backups=join(home,'Backup'),releases=join(home,'Wersje');
  const dbPath=join(data,'budget.sqlite'),stateFile=join(home,'state.json'),journalFile=join(home,'pending.json'),legacyLock=join(home,'.operation-lock'),lockDb=join(home,'.operation-lock.sqlite'),runningFile=join(home,'server.running');
  const url='http://127.0.0.1:'+port;
  const readState=()=>{
    ensure(existsSync(stateFile),'Najpierw uruchom Instaluj.bat.');
    const s=JSON.parse(readFileSync(stateFile,'utf8'));
    ensure(idPattern.test(s.active)&&/^[a-f0-9]{64}$/.test(s.token),'Nieprawidłowy stan instalacji.');
    return s;
  };
  const pathFor=id=>{ensure(idPattern.test(id),'Nieprawidłowy identyfikator wersji.');return join(releases,id);};
  const backupPath=name=>{ensure(backupPattern.test(name),'Nieprawidłowy identyfikator kopii.');return join(backups,name);};
  const env=(s,db=dbPath)=>({...process.env,PORT:String(port),CLUB_DB_PATH:db,HOMEBUDGET_LOCAL_TOKEN:s.token,HOMEBUDGET_RELEASE:s.active,HOMEBUDGET_RUNNING_FILE:runningFile,HOMEBUDGET_MAIL_CONFIG:join(home,'Poczta.json')});
  async function control(s,action='status'){
    try{
      const response=await fetch(url+'/api/local-control/'+action,{method:action==='stop'?'POST':'GET',headers:{'X-HomeBudget-Control':s.token},signal:AbortSignal.timeout(1500)});
      return {code:response.status,body:action==='status'&&response.ok?await response.json():null};
    }catch{return {code:0};}
  }
  async function portFree(){
    const {createConnection}=await import('node:net');
    return new Promise(resolve=>{
      const socket=createConnection({host:'127.0.0.1',port});
      socket.setTimeout(1000);
      socket.once('connect',()=>{socket.destroy();resolve(false);});
      socket.once('timeout',()=>{socket.destroy();resolve(false);});
      socket.once('error',error=>{socket.destroy();resolve(error.code==='ECONNREFUSED');});
    });
  }
  async function waitFor(test,seconds=25){
    for(let i=0;i<seconds*4;i++){if(await test())return true;await sleep(250);}
    return false;
  }
  function serverExited(){
    let pid;
    try{pid=Number(readFileSync(runningFile,'utf8'));}
    catch(error){if(error.code==='ENOENT')return true;throw error;}
    ensure(Number.isSafeInteger(pid)&&pid>0,'Nieprawidłowa blokada serwera.');
    try{process.kill(pid,0);return false;}catch(error){
      if(error.code!=='ESRCH')return false;
      rmSync(runningFile,{force:true});return true;
    }
  }
  async function stop(s){
    const status=await control(s);
    if(status.code===0&&await portFree()){
      ensure(await waitFor(serverExited),'Serwer jeszcze nie zakończył pracy.');return false;
    }
    ensure(status.body?.ready,'Port jest używany przez inny proces; niczego nie zatrzymano.');
    ensure((await control(s,'stop')).code===204,'Nie udało się bezpiecznie zatrzymać serwera.');
    ensure(await waitFor(async()=>await portFree()&&serverExited()),'Serwer nie zakończył pracy. Nie wykonano zmian w bazie.');
    return true;
  }
  function browser(){
    if(!openBrowser)return;
    if(process.platform==='win32') {
      const child=spawn('explorer.exe',[url],{detached:true,stdio:'ignore',windowsHide:true});child.on('error',()=>{});child.unref();
    }
    console.log('Otwórz '+url);
  }
  async function start(s,{show=false,db=dbPath}={}){
    const status=await control(s);
    if(status.body?.ready){
      ensure(status.body.version===s.active,'Uruchomiona jest inna wersja. Zatrzymaj ją najpierw.');
      if(show)browser();return;
    }
    ensure(serverExited(),'Inny lokalny proces serwera jeszcze pracuje.');
    ensure(await portFree(),'Port '+port+' jest zajęty. Zamknij kolidującą aplikację.');
    const directory=pathFor(s.active);
    ensure(existsSync(join(directory,'server.js')),'Brak plików aktywnej wersji.');
    const log=openSync(join(home,'server.log'),'a');
    let child;
    try{child=spawn(process.execPath,['server.js'],{cwd:directory,env:env(s,db),detached:true,stdio:['ignore',log,log],windowsHide:true});}
    finally{closeSync(log);}
    let launchError,exited=false;child.on('error',e=>{launchError=e;exited=true;});child.on('exit',()=>{exited=true;});
    const ready=await waitFor(async()=>{
      if(exited)return true;
      const response=await control(s);
      return response.body?.ready&&response.body.version===s.active;
    });
    if(!ready||exited){if(!exited){child.kill();await waitFor(()=>exited&&serverExited());}throw new Error('Serwer nie wystartował. Sprawdź server.log. '+(launchError?.message||''));}
    child.unref();
    if(show)browser();
  }
  function backup(){
    const name=now()+'-'+nonce()+'.sqlite';
    snapshotDb(dbPath,backupPath(name));
    console.log('Kopia: '+backupPath(name));
    return name;
  }
  function restore(name){
    const source=backupPath(name);
    checkDb(source);
    const temporary=dbPath+'.restore-'+nonce();
    copyFileSync(source,temporary);
    checkDb(temporary);
    // The managed server is stopped. The current database has already been backed up.
    for(const suffix of ['-wal','-shm','-journal'])rmSync(dbPath+suffix,{force:true});
    renameSync(temporary,dbPath);
  }
  function prepareRelease(active){
    const staging=join(releases,'.stage-'+nonce());
    try{
      command('git',['clone','--depth','1','--single-branch','--branch','main',remote,staging]);
      const sha=command('git',['rev-parse','HEAD'],{cwd:staging,stdio:['ignore','pipe','inherit']});
      ensure(/^[a-f0-9]{40}$/.test(sha),'Nieprawidłowy commit.');
      if(active?.startsWith(sha+'-')){rmSync(staging,{recursive:true,force:true});return null;}
      npm(['ci','--no-audit','--no-fund'],{cwd:staging});
      command(process.execPath,['test-club.js'],{cwd:staging,env:{...process.env,CLUB_DB_PATH:''}});
      const release=sha+'-'+nonce();
      renameSync(staging,pathFor(release));
      return release;
    }catch(error){rmSync(staging,{recursive:true,force:true});throw error;}
  }
  function refreshController(s){
    const source=join(pathFor(s.active),'local','manager.mjs');
    const destination=join(home,'local','manager.mjs');
    ensure(existsSync(source),'Brak aktualizatora w aktywnej wersji.');
    mkdirSync(dirname(destination),{recursive:true});
    const temp=destination+'.'+nonce()+'.tmp';
    try{copyFileSync(source,temp);renameSync(temp,destination);}finally{rmSync(temp,{force:true});}
  }
  async function provision(){
    if(existsSync(stateFile)){console.log('HomeBudget jest już zainstalowany. Użyj Aktualizuj.bat.');return;}
    ensure(!existsSync(dbPath),'Znaleziono istniejącą bazę bez stanu instalacji. Nie zostanie nadpisana.');
    const release=prepareRelease();
    const s={active:release,token:randomBytes(32).toString('hex'),previous:null};
    atomicJson(stateFile,s);
    // Stable launchers outside the checkout; update never overwrites the user's data.
    const app=pathFor(release);
    refreshController(s);
    for(const name of launcherNames)copyFileSync(join(app,name),join(home,name));
    await start(s,{show:true});
    console.log('Instalacja: '+home+'\nZarejestruj własny login, następnie użyj Pierwszy_admin.bat.');
  }
  async function update(){
    const s=readState();
    const release=prepareRelease(s.active);
    if(!release){console.log('Masz najnowszą wersję.');return;}
    await stop(s);
    if(!existsSync(dbPath)){await start(s);await stop(s);}
    const name=backup();
    const next={...s,active:release,previous:{release:s.active,backup:name}};
    atomicJson(journalFile,{old:s,backup:name});
    try{
      await start(next);
      // Startup verifies that the new code can open and migrate the shared database.
      await stop(next);
      checkDb(dbPath);
      atomicJson(stateFile,next);
      await start(next);
      rmSync(journalFile);
      console.log('Aktualizacja zakończona: '+release.slice(0,12));
      browser();
    }catch(error){
      try{await stop(next);restore(name);atomicJson(stateFile,s);await start(s);rmSync(journalFile);}
      catch(recovery){throw new Error('Aktualizacja nieudana. Automatyczny powrót nie został zakończony: '+recovery.message+'. Użyj Cofnij_aktualizacje.bat.');}
      throw new Error('Aktualizacja nieudana. Przywrócono poprzednią wersję i bazę: '+error.message);
    }
    // Update the stable controller only after a fully committed application update.
    // A copy failure must never roll back a successful application/data migration.
    try{refreshController(next);}catch(error){console.warn('Aplikacja zaktualizowana; odśwież aktualizator ręcznie: '+error.message);}
  }
  function backupNames(){return readdirSync(backups).filter(name=>backupPattern.test(name)).sort().reverse();}
  async function restoreBackup(s,choose,confirm){
    const choices=backupNames();
    ensure(choices.length,'Brak kopii zapasowych.');
    console.log(choices.map((name,i)=>(i+1)+'. '+name).join('\n'));
    const selected=Number(await choose('Numer kopii do przywrócenia: '));
    ensure(Number.isSafeInteger(selected)&&selected>=1&&selected<=choices.length,'Nieprawidłowy numer kopii.');
    const name=choices[selected-1];
    checkDb(backupPath(name));
    ensure(await confirm('Zastąpienie bazy wybraną kopią może cofnąć późniejsze zmiany. Bieżące dane zostaną zabezpieczone. Wpisz PRZYWROC: ','PRZYWROC'),'Anulowano.');
    await stop(s);
    const safety=backup();
    atomicJson(journalFile,{old:s,backup:safety});
    try{
      restore(name);
      await start(s);await stop(s);checkDb(dbPath);await start(s);
      rmSync(journalFile);
      console.log('Przywrócono kopię.');browser();
    }catch(error){
      try{await stop(s);restore(safety);await start(s);rmSync(journalFile);}
      catch(recovery){throw new Error('Nie zakończono odzyskiwania. Użyj Cofnij_aktualizacje.bat. '+recovery.message);}
      throw new Error('Nie można przywrócić kopii w tej wersji aplikacji. Przywrócono bieżące dane. '+error.message);
    }
  }
  async function rollback(confirm){
    const s=readState();
    const pending=existsSync(journalFile)?JSON.parse(readFileSync(journalFile,'utf8')):null;
    const target=pending?pending.old:s.previous?{...s,active:s.previous.release,previous:null}:null;
    const name=pending?.backup||s.previous?.backup;
    ensure(target&&name,'Brak poprzedniej wersji do przywrócenia.');
    ensure(existsSync(join(pathFor(target.active),'server.js')),'Brak plików poprzedniej wersji.');
    checkDb(backupPath(name));
    ensure(await confirm('Powrót przywróci także bazę sprzed aktualizacji. Nowsze zmiany zostaną zachowane wyłącznie w osobnej kopii. Wpisz COFNIJ: '),'Anulowano.');
    await stop(s);
    if(existsSync(dbPath))backup();
    atomicJson(journalFile,{old:target,backup:name});
    restore(name);
    atomicJson(stateFile,target);
    await start(target);
    rmSync(journalFile);
    console.log('Przywrócono poprzednią wersję.');browser();
  }
  async function run(action,{confirm=async()=>false,choose=async()=>'',login=''}={}){
    ensure(Number(process.versions.node.split('.')[0])>=24,'Wymagany Node.js 24 lub nowszy.');
    for(const dir of [home,data,backups,releases])mkdirSync(dir,{recursive:true});
    const releaseLock=operationLock(lockDb);
    try{
      // An old controller used a directory with no owner information. Do not
      // guess whether it is stale; require a one-time manual legacy recovery.
      ensure(!existsSync(legacyLock),'Wykryto blokadę starego aktualizatora. Uruchom ponownie komputer, sprawdź czy nie pracuje żaden stary skrypt i usuń tylko katalog .operation-lock. Nie usuwaj pending.json ani .operation-lock.sqlite.');
      if(existsSync(journalFile)&&!['rollback','stop','info','backup'].includes(action))throw new Error('Niedokończona aktualizacja. Użyj Cofnij_aktualizacje.bat.');
      if(action==='install')return await provision();
      if(action==='update')return await update();
      if(action==='rollback')return await rollback(confirm);
      const s=readState();
      if(action==='refresh-controller'){refreshController(s);console.log('Aktualizator odświeżony.');return;}
      if(action==='start'){
        if(existsSync(dbPath)&&!backupNames().some(name=>name.startsWith(now().slice(0,8))))backup();
        return await start(s,{show:true});
      }
      if(action==='restore')return await restoreBackup(s,choose,confirm);
      if(action==='stop'){await stop(s);console.log('Serwer zatrzymany.');return;}
      if(action==='backup'){return backup();} // VACUUM INTO creates a consistent SQLite snapshot even with the server running.
      if(action==='admin'){
        ensure(typeof login==='string'&&/^[\p{L}\p{N}_.-]{3,48}$/u.test(login),'Podaj prawidłowy login zarejestrowanego konta.');
        ensure(existsSync(dbPath),'Najpierw uruchom aplikację i zarejestruj konto.');
        return command(process.execPath,['first-admin.js',login],{cwd:pathFor(s.active),env:env(s)});
      }
      if(action==='recover-mail'){
        ensure(typeof login==='string'&&/^[\p{L}\p{N}_.-]{3,48}$/u.test(login),'Podaj prawidłowy login.');
        ensure(await confirm('Operacja właściciela instalacji: usunie zweryfikowany adres i kody logowania wybranego konta, zakończy sesje i wygeneruje kod resetowania. Wpisz ODZYSKAJ: ','ODZYSKAJ'),'Anulowano.');
        ensure(existsSync(dbPath),'Brak bazy danych.');await stop(s);backup();
        return command(process.execPath,['local/recover-mail.mjs',login],{cwd:pathFor(s.active),env:{...env(s),HOMEBUDGET_OWNER_RECOVERY:'confirmed'}});
      }
      if(action==='info'){console.log('Katalog: '+home+'\nBaza: '+dbPath+'\nWersja: '+s.active+'\nAdres: '+url+'\nSerwer: '+((await control(s)).body?.ready?'działa':'nie działa')+'\nPoprzednia wersja: '+(s.previous?.release||'brak'));return;}
      throw new Error('Nieznane polecenie.');
    }finally{releaseLock();}
  }
  return {run,dbPath,stateFile,backups,url};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const action=process.argv[2]||'info';
  let prompt;
  try{
    if(['rollback','restore','admin','recover-mail'].includes(action))prompt=createInterface({input:stdin,output:stdout});
    const login=action==='admin'?await prompt.question('Login zarejestrowanego administratora: '):action==='recover-mail'?await prompt.question('Login konta do awaryjnego odzyskania: '):'';
    await controller(defaultRoot()).run(action,{login,choose:async question=>prompt.question(question),confirm:async(question,expected='COFNIJ')=>(await prompt.question(question)).trim()===expected});
  }catch(error){console.error('Błąd: '+error.message);process.exitCode=1;}
  finally{prompt?.close();}
}
