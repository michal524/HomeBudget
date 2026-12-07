import React,{useEffect,useState} from 'react';
import {employeeModules,statusLabels} from '../database/access-workflow.js';
import {moduleGroups,moduleLabels} from '../database/modules.js';
import {unitName} from './organization.js';
import {renderReportPdf,downloadReport} from './report-export.js';

const labels=ids=>ids?.map(k=>moduleLabels[k]||k).join(', ')||'Brak modułów';
const when=v=>v?String(v).replace('T',' ').slice(0,19)+' UTC':'—';
const shortId=id=>id.slice(0,8).toUpperCase();
const actionLabels={create:'Utworzenie wniosku',save:'Zapis zmian',submit:'Przekazanie do administratora',approve:'Zatwierdzenie',return:'Zwrot do poprawy',reject:'Odrzucenie'};
export function RegistrationFields({load}){
 const [departments,setDepartments]=useState([]),[error,setError]=useState('');
 useEffect(()=>{let active=true;load().then(rows=>{if(active)setDepartments(rows);}).catch(()=>{if(active)setError('Nie udało się pobrać listy działów. Odśwież stronę.');});return()=>{active=false;};},[load]);
 return <><div className="auth-section-title">Dane pracownika</div><label>Imię<input name="first_name" autoComplete="given-name" maxLength={80} required/></label>
 <label>Nazwisko<input name="last_name" autoComplete="family-name" maxLength={100} required/></label>
 <label>Adres e-mail<input name="email" type="email" autoComplete="email" maxLength={254} required/></label>
 <label>Stanowisko<input name="job_title" maxLength={120} required/></label>
 <label className="auth-full">Deklarowany dział / wydział<select name="departmentId" defaultValue="" required><option value="" disabled>Wybierz dział</option>{departments.map(d=><option key={d.id} value={d.id}>{unitName(d.name)}</option>)}</select></label>
 <p className="role-notice auth-full">Wybrany dział wymaga potwierdzenia przez administratora. Adres bezpieczeństwa zweryfikujesz później w profilu.</p>{error&&<p role="alert">{error}</p>}</>;
}
function GrantList({grants,setGrants,busy}){
 return <fieldset className="access-grants"><legend>Docelowa lista modułów pracownika</legend><p>Niezaznaczone moduły zostaną odebrane po zatwierdzeniu. Formularz nie zmienia roli.</p>
 <div className="tool-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setGrants([...employeeModules])}>Zaznacz wszystkie dostępne</button><button type="button" className="secondary" disabled={busy} onClick={()=>setGrants([])}>Odznacz wszystkie</button><span>{grants.length} / {employeeModules.length}</span></div>
 <div className="module-access-grid">{moduleGroups.map(([group,items])=><fieldset key={group}><legend>{group}</legend>{items.filter(([id])=>employeeModules.includes(id)).map(([id,label])=><label key={id}><input type="checkbox" checked={grants.includes(id)} disabled={busy} onChange={e=>setGrants(old=>e.target.checked?[...old,id]:old.filter(k=>k!==id))}/>{label}</label>)}</fieldset>)}</div></fieldset>;
}
function exportRequest(r,today){
 const columns=[{label:'Pole',type:'text',width:30},{label:'Treść',type:'text',width:100}];
 const doc={title:'Wniosek o dostęp do modułów',subtitle:'WNU / '+shortId(r.id),today,scope:unitName(r.department),period:'Nie dotyczy',comparison:'Nie dotyczy',sections:[
  {title:'Wniosek i decyzja',columns,rows:[['Identyfikator',r.id],['Pracownik',r.target_login],['Dział',unitName(r.department)],['Wnioskodawca',r.author_login],['Status',statusLabels[r.status]],['Utworzono',when(r.created_at)],['Zaktualizowano',when(r.updated_at)],['Wnioskowane moduły',labels(r.proposed)],['Zatwierdzone moduły',r.approved===null?'Brak decyzji zatwierdzającej':labels(r.approved)]],notes:['Uzasadnienie wniosku: '+r.reason,'Uzasadnienie decyzji: '+(r.decision_reason||'—'),'Dokument wygenerowany z aktualnego zapisu aplikacji; nie jest kwalifikowanym podpisem elektronicznym.']},
  {title:'Historia wniosku',columns:[{label:'Data i osoba',width:38,type:'text'},{label:'Operacja',width:30,type:'text'},{label:'Moduły',width:80,type:'text'}],rows:r.history.map(h=>[when(h.created_at)+' · '+h.actor,actionLabels[h.action]+' · '+statusLabels[h.status],labels(h.grants)]),notes:r.history.map(h=>when(h.created_at)+' · '+h.actor+' · '+actionLabels[h.action]+': '+h.reason)}
 ]};
 downloadReport(renderReportPdf(doc),'Wniosek-'+shortId(r.id)+'.pdf','application/pdf');
}
function NewRequest({people,save,busy}){
 const [target,setTarget]=useState(''),[grants,setGrants]=useState([]),[reason,setReason]=useState('');
 const selected=people.find(p=>p.id===target);
 async function submit(e){e.preventDefault();await save({action:'create',targetId:target,grants,reason},()=>{setTarget('');setGrants([]);setReason('');});}
 return <section className="request-form" aria-label="Nowy wniosek o dostęp"><h2>Nowy wniosek o dostęp</h2>{!people.length?<p>Brak pracowników bez otwartego wniosku.</p>:<form className="access-workflow-form" onSubmit={submit}>
 <label>Pracownik<select aria-label="Pracownik" required value={target} onChange={e=>{const id=e.target.value;setTarget(id);setGrants((people.find(p=>p.id===id)?.modules.grants||[]).filter(k=>employeeModules.includes(k)));}}><option value="">Wybierz pracownika</option>{people.map(p=><option key={p.id} value={p.id}>{[p.first_name,p.last_name].filter(Boolean).join(' ')||p.login} ({p.login}) – {unitName(p.department)}{!p.assigned_department?' – deklaracja':''}</option>)}</select></label>
 {selected&&<><p><strong>{selected.job_title||'Nie podano stanowiska'}</strong> · {selected.assigned_department?'Przypisany do działu':'Deklaracja do zatwierdzenia'} · Aktualne moduły: {labels(selected.modules.grants)}</p><GrantList grants={grants} setGrants={setGrants} busy={busy}/><label>Uzasadnienie wniosku<textarea required maxLength={1000} rows={4} value={reason} onChange={e=>setReason(e.target.value)}/></label><button disabled={busy}>Utwórz wniosek roboczy</button></>}
 </form>}</section>;
}
function RequestEditor({r,person,admin,save,busy}){
 const draft=['draft','returned'].includes(r.status);
 const [grants,setGrants]=useState(r.proposed),[reason,setReason]=useState(draft?r.reason:''),[decision,setDecision]=useState('');
 const action=e=>e.nativeEvent.submitter?.value;
 return <>{draft&&person&&<form className="access-workflow-form" onSubmit={e=>{e.preventDefault();save({action:action(e)||'save',id:r.id,expectedRevision:r.revision,expectedModuleRevision:person.modules.revision,grants,reason});}}>
 <p>Aktualny dostęp pracownika: {labels(person.modules.grants)}. Zweryfikuj całą listę przed przekazaniem.</p>
 <GrantList grants={grants} setGrants={setGrants} busy={busy}/><label>Uzasadnienie wniosku<textarea required maxLength={1000} rows={4} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <div className="tool-actions"><button className="secondary" disabled={busy} value="save">Zapisz wniosek</button><button disabled={busy} value="submit">Przekaż administratorowi</button></div></form>}
 {admin&&(r.status==='pending'||draft)&&<form className="access-workflow-form" onSubmit={e=>{e.preventDefault();save({action:action(e),id:r.id,expectedRevision:r.revision,grants,reason:decision});}}>
 {r.status==='pending'&&<><p>Administrator może zmienić listę przed zatwierdzeniem. Decyzja zostanie zapisana wraz z oryginalnym wnioskiem.</p>{person&&<p>Aktualne moduły: {labels(person.modules.grants)}</p>}<GrantList grants={grants} setGrants={setGrants} busy={busy}/></>}
 <label>Uzasadnienie decyzji<textarea required maxLength={1000} rows={4} value={decision} onChange={e=>setDecision(e.target.value)}/></label>
 <div className="tool-actions">{r.status==='pending'&&<><button disabled={busy||!person} value="approve">Zatwierdź i nadaj dostęp</button><button className="secondary" disabled={busy} value="return">Zwróć do poprawy</button></>}<button className="secondary" disabled={busy} value="reject">Odrzuć wniosek</button></div></form>}</>;
}
export function AccessWorkflow({data,save,refresh,local}){
 const w=data.accessWorkflow,[filter,setFilter]=useState('all'),[limit,setLimit]=useState(20),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const people=w.people.filter(p=>!w.requests.some(r=>r.target_id===p.id&&['draft','returned','pending'].includes(r.status)));
 async function apply(input,after){setBusy(true);setError('');setMessage('');try{await save(input);after?.();setMessage('Zapisano wniosek.');}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function reload(){setBusy(true);setError('');try{await refresh();setMessage('Odświeżono dane.');}catch(e){setError(e.message);}finally{setBusy(false);}}
 const visible=w.requests.filter(r=>filter==='all'||r.status===filter);
 return <><section className="request-form" aria-label="Obieg wniosków"><div className="tool-heading"><h2>Obieg wniosków o dostęp</h2><button className="secondary" disabled={busy} onClick={reload}>Odśwież wnioski</button></div>
 <p>{w.canPropose?'Wniosek określa pełną listę modułów. Kierownik proponuje, administrator zatwierdza.': 'Tutaj sprawdzisz stan własnego wniosku i decyzję administratora.'}</p>
 {w.declaration&&<p className="role-notice">Deklarowany dział: <strong>{unitName(w.declaration.name)}</strong>. Czekasz na potwierdzenie przypisania przez administratora.</p>}
 {w.canPropose&&<p>Deklaracje bez przypisania: {w.people.filter(p=>!p.assigned_department).length} · Wnioski oczekujące: {w.requests.filter(r=>r.status==='pending').length}</p>}
 {local?<p className="role-notice">Demo: powiadomienia wewnętrzne, bez wysyłania e-maili.</p>:data.workflowMail&&<p role="status">Ostatnia próba poczty: wysłane {data.workflowMail.sent}, nieudane {data.workflowMail.failed}, pominięte {data.workflowMail.skipped}. Zapis wniosku nie zależy od poczty.</p>}
 <p role="status">{message}</p><p role="alert">{error}</p></section>
 {w.canPropose&&<NewRequest people={people} save={apply} busy={busy}/>}
 <section className="request-form access-workflow-list" aria-label="Rejestr wniosków"><h2>Rejestr i historia wniosków</h2><label>Status wniosku<select value={filter} onChange={e=>{setFilter(e.target.value);setLimit(20);}}><option value="all">Wszystkie statusy</option>{Object.entries(statusLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 {!visible.length&&<p>Brak wniosków w tym zakresie.</p>}
 {visible.slice(0,limit).map(r=><details key={r.id} className="access-request"><summary><strong>WNU/{shortId(r.id)} · {r.target_login}</strong> <span className={'workflow-state '+r.status}>{statusLabels[r.status]}</span><small>{unitName(r.department)} · {when(r.updated_at)}</small></summary>
 <p>Wnioskodawca: {r.author_login}</p><p>Wnioskowane moduły: {labels(r.proposed)}</p><p className="access-reason">Uzasadnienie: {r.reason}</p>
 {r.approved!==null&&<p>Zatwierdzone moduły: {labels(r.approved)}</p>}{r.decision_reason&&<p className="access-reason">Uzasadnienie decyzji: {r.decision_reason}</p>}
 <button type="button" className="secondary" onClick={()=>{try{exportRequest(r,data.calendarToday);}catch(e){setError('Nie udało się wygenerować PDF.');}}}>Pobierz wniosek PDF</button>
 {w.canPropose&&<RequestEditor key={r.id+'-'+r.revision+'-'+(w.people.find(p=>p.id===r.target_id)?.modules.revision??'x')} r={r} person={w.people.find(p=>p.id===r.target_id)} admin={w.canDecide} save={apply} busy={busy}/>}
 <h3>Historia</h3><ol className="access-history workflow-timeline">{r.history.map(h=><li key={h.id}><strong>{actionLabels[h.action]} · {statusLabels[h.status]}</strong><small>{h.actor} · {when(h.created_at)}</small><p>{labels(h.grants)}</p><p className="access-reason">{h.reason}</p></li>)}</ol>
 </details>)}
 {visible.length>limit&&<button className="secondary" onClick={()=>setLimit(n=>n+20)}>Pokaż więcej wniosków</button>}</section></>;
}
