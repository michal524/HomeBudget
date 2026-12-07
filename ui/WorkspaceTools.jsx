import {calendarKeys} from './Accessibility.jsx';
import React,{useState} from 'react';
import {monthGrid} from './organization.js';
const kinds={meeting:'Spotkanie',deadline:'Termin',reminder:'Przypomnienie',other:'Inne'};
const scopes={personal:'Prywatne',department:'Dział',organization:'Cała organizacja'};
const dateFmt=new Intl.DateTimeFormat('pl-PL',{day:'numeric',month:'long',year:'numeric'});
const monthFmt=new Intl.DateTimeFormat('pl-PL',{month:'long',year:'numeric'});
const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const dateObj=s=>new Date(s+'T12:00:00');
const dateText=s=>dateFmt.format(dateObj(s));
function EventLine({row,edit,remove,busy=false}){
 return <li className="calendar-event"><span className={'event-dot '+row.kind} aria-hidden="true"/><div className="event-info"><strong>{row.title}</strong><small>{dateText(row.event_date)} · {row.event_time||'Cały dzień'} · {kinds[row.kind]} · {row.source==='invoice'?'Faktura · '+(row.department_name||'Dział'):row.scope==='department'?row.department_name||'Dział':scopes[row.scope]}</small>{row.note&&<p>{row.note}</p>}</div>{row.canEdit&&edit&&<div className="event-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>edit(row)}>Edytuj</button><button type="button" className="secondary reject-action" disabled={busy} onClick={()=>remove(row)}>Usuń</button></div>}</li>;
}
export function UpcomingEvents({events=[],today,navigate}){
 const next=events.filter(e=>e.event_date>=today).slice(0,4);
 return <section className="request-form upcoming-events" aria-label="Nadchodzące wydarzenia"><div className="tool-heading"><h2>Nadchodzące wydarzenia</h2><button className="secondary" type="button" onClick={()=>navigate('calendar')}>Otwórz kalendarz</button></div>{next.length?<ul>{next.map(row=><EventLine key={row.id} row={row}/>)}</ul>:<p>Nie masz nadchodzących wydarzeń. Dodaj spotkanie lub termin w kalendarzu.</p>}</section>;
}
export function EventCalendar({data,save}){
 const today=data.calendarToday;
 const [selected,setSelected]=useState(today),[month,setMonth]=useState(()=>new Date(dateObj(today).getFullYear(),dateObj(today).getMonth(),1));
 const [scopeFilter,setScopeFilter]=useState(''),[editing,setEditing]=useState(null),[formScope,setFormScope]=useState('personal'),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(null);
 const departmentOptions=data.role==='admin'?data.departments:data.department?[data.department]:[];
 const allowedScopes=['personal',...(data.role==='admin'||(data.role==='manager'&&data.department)?['department']:[]),...(data.role==='admin'?['organization']:[])];
 const events=(data.events||[]).filter(row=>!scopeFilter||row.scope===scopeFilter);
 const year=month.getFullYear(),index=month.getMonth(),prefix=dateKey(month).slice(0,7);
 const dayRows=events.filter(row=>row.event_date===selected),upcoming=events.filter(row=>row.event_date>=today).slice(0,12);
 function choose(value){setSelected(value);setMonth(new Date(dateObj(value).getFullYear(),dateObj(value).getMonth(),1));}
 function move(delta){const next=new Date(year,index+delta,1);setMonth(next);setSelected(dateKey(next));}
 function start(row=null){setEditing(row||{event_date:selected,event_time:'',kind:'meeting',title:'',note:''});setFormScope(row?.scope||'personal');setMessage('');setConfirm(null);}
 async function submit(e){
  e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));
  setBusy(true);setMessage('');
  try{
   await save({action:editing.id?'update':'create',...(editing.id?{id:editing.id,expectedRevision:editing.revision}:{}),title:values.title,note:values.note,date:values.date,time:values.time,kind:values.kind,scope:formScope,departmentId:formScope==='department'?(editing.id?editing.department_id:values.departmentId):null});
   choose(values.date);setEditing(null);setMessage('Zapisano wydarzenie.');
  }catch(error){setMessage(error.message);}finally{setBusy(false);}
 }
 async function remove(){setBusy(true);setMessage('');try{await save({action:'delete',id:confirm.id,expectedRevision:confirm.revision});setConfirm(null);setEditing(null);setMessage('Usunięto wydarzenie.');}catch(error){setMessage(error.message);}finally{setBusy(false);}}
 return <><section className="request-form event-calendar" aria-label="Kalendarz wydarzeń">
 <div className="tool-heading"><h2>Kalendarz wydarzeń</h2><button type="button" onClick={()=>start()}>Dodaj wydarzenie</button></div>
 <p>Wydarzenia organizacji i Twoje terminy. Daty przypomnień według czasu polskiego.</p>
 <div className="calendar-toolbar"><label>Zakres kalendarza<select value={scopeFilter} onChange={e=>setScopeFilter(e.target.value)}><option value="">Wszystkie dostępne</option>{Object.entries(scopes).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><button type="button" className="secondary" onClick={()=>choose(today)}>Dzisiaj</button></div>
 <div className="event-calendar-layout"><div className="calendar"><div className="calendar-month"><button className="secondary" type="button" aria-label="Poprzedni miesiąc wydarzeń" onClick={()=>move(-1)}>‹</button><strong aria-live="polite" aria-atomic="true">{monthFmt.format(month)}</strong><button className="secondary" type="button" aria-label="Następny miesiąc wydarzeń" onClick={()=>move(1)}>›</button></div>
 <div className="calendar-grid" onKeyDown={calendarKeys} role="group" aria-label="Daty wydarzeń">{['Pn','Wt','Śr','Cz','Pt','So','Nd'].map(d=><span className="weekday" key={d}>{d}</span>)}{monthGrid(year,index).map((day,i)=>{if(day===null)return <span key={'blank'+i}/>;const date=prefix+'-'+String(day).padStart(2,'0'),count=events.filter(e=>e.event_date===date).length;return <button key={date} type="button" className={'calendar-day event-day'+(date===today?' current':'')+(date===selected?' chosen':'')} aria-current={date===today?'date':undefined} aria-pressed={date===selected} aria-label={dateText(date)+(count?', wydarzenia: '+count:'')} onClick={()=>setSelected(date)}>{day}{count>0&&<small>{count}</small>}</button>;})}</div></div>
 <div className="selected-events"><h3 aria-live="polite" aria-atomic="true">{dateText(selected)}</h3>{dayRows.length?<ul>{dayRows.map(row=><EventLine key={row.id} row={row} edit={start} remove={setConfirm} busy={busy}/>)}</ul>:<p>Brak wydarzeń w tym dniu.</p>}</div></div>
 {confirm&&<div className="event-confirm"><p>Usunąć wydarzenie „{confirm.title}”?</p><button disabled={busy} onClick={remove}>Potwierdź usunięcie</button> <button className="secondary" disabled={busy} onClick={()=>setConfirm(null)}>Anuluj</button></div>}
 {editing&&<form key={editing.id||'new'} className="event-form" onSubmit={submit}><h3>{editing.id?'Edytuj wydarzenie':'Nowe wydarzenie'}</h3>
 <label>Tytuł wydarzenia<input name="title" required maxLength="100" defaultValue={editing.title}/></label>
 <label>Data wydarzenia<input type="date" name="date" required min="2000-01-01" max="9998-12-31" defaultValue={editing.event_date}/></label>
 <label>Godzina wydarzenia<input type="time" name="time" defaultValue={editing.event_time}/></label>
 <label>Rodzaj wydarzenia<select name="kind" defaultValue={editing.kind}>{Object.entries(kinds).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 <label>Widoczność wydarzenia<select value={formScope} disabled={Boolean(editing.id)} onChange={e=>setFormScope(e.target.value)}>{allowedScopes.map(id=><option key={id} value={id}>{scopes[id]}</option>)}</select></label>
 {formScope==='department'&&<label>Dział wydarzenia<select name="departmentId" required disabled={Boolean(editing.id)} defaultValue={editing.department_id||departmentOptions[0]?.id}>{departmentOptions.map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label>}
 <label className="wide-field">Opis wydarzenia<textarea name="note" maxLength="500" rows="3" defaultValue={editing.note}/></label><button disabled={busy}>Zapisz wydarzenie</button><button type="button" className="secondary" disabled={busy} onClick={()=>setEditing(null)}>Anuluj edycję</button></form>}
 <p role="status">{message}</p></section>
 <section className="request-form" aria-label="Lista nadchodzących wydarzeń"><h2>Najbliższe terminy</h2>{upcoming.length?<ul>{upcoming.map(row=><EventLine key={row.id} row={row}/>)}</ul>:<p>Brak nadchodzących wydarzeń.</p>}</section></>;
}
const notifyTypes={account:'Nowe konta',invoice:'Faktury',expense:'Wydatki',document:'Dokumenty',budget:'Budżet',event:'Kalendarz'};
export function Notifications({items=[],mark,refresh,navigate}){
 const [filter,setFilter]=useState('all'),[type,setType]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[limit,setLimit]=useState(25);
 const unread=items.filter(i=>!i.read).length,visible=items.filter(i=>(filter!=='unread'||!i.read)&&(!type||i.type===type));
 async function act(key,route){setBusy(true);setMessage('');try{await mark({key});if(route)navigate(route);}catch(error){setMessage(error.message);}finally{setBusy(false);}}
 async function reload(){setBusy(true);setMessage('');try{await refresh();setMessage('Powiadomienia odświeżone.');}catch(error){setMessage(error.message);}finally{setBusy(false);}}
 return <section className="request-form notifications" aria-label="Centrum powiadomień"><div className="tool-heading"><h2>Powiadomienia <span className="audit-count">{unread} nowych</span></h2><div className="tool-actions"><button type="button" className="secondary" disabled={busy} onClick={reload}>Odśwież</button><button type="button" className="secondary" disabled={busy||!unread} onClick={()=>act('all')}>Oznacz wszystkie jako przeczytane</button></div></div>
 <p>Bieżące informacje na podstawie dostępnych wydatków, dokumentów, budżetów i terminów. Lista zmienia się wraz z danymi.</p><div className="history-filters"><label>Widok powiadomień<select value={filter} onChange={e=>{setFilter(e.target.value);setLimit(25);}}><option value="all">Wszystkie</option><option value="unread">Nieprzeczytane</option></select></label><label>Rodzaj powiadomienia<select value={type} onChange={e=>{setType(e.target.value);setLimit(25);}}><option value="">Wszystkie rodzaje</option>{Object.entries(notifyTypes).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label></div>
 {visible.length?<ul>{visible.slice(0,limit).map(item=><li key={item.key} className={'notification-item'+(item.read?'':' unread')}><div><small>{notifyTypes[item.type]} · {item.read?'Przeczytane':'Nowe'}</small><strong>{item.title}</strong><p>{item.detail}</p></div><div className="tool-actions"><button className="secondary" disabled={busy} onClick={()=>act(item.key,item.route)}>Otwórz</button>{!item.read&&<button className="secondary" disabled={busy} onClick={()=>act(item.key)}>Oznacz jako przeczytane</button>}</div></li>)}</ul>:<p>Brak powiadomień pasujących do filtrów.</p>}
 {visible.length>limit&&<button className="secondary" onClick={()=>setLimit(n=>n+25)}>Pokaż więcej</button>}<p role="status">{message}</p></section>;
}
export function Profile({data,roleLabel,save,changePassword}){
 const own=data.own||{},name=[own.first_name,own.last_name].filter(Boolean).join(' ')||data.login;
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[passwordMessage,setPasswordMessage]=useState('');
 const stamp=value=>value?new Intl.DateTimeFormat('pl-PL',{dateStyle:'medium',timeStyle:'short'}).format(new Date(value.replace(' ','T')+'Z')):'Brak danych';
 async function submit(e){e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));setBusy(true);setMessage('');try{await save(values);setMessage('Zapisano profil.');}catch(error){setMessage(error.message);}finally{setBusy(false);}}
 async function password(e){e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget));if(v.newPassword!==v.repeat){setPasswordMessage('Hasła muszą być identyczne.');return;}setBusy(true);setPasswordMessage('');try{await changePassword({currentPassword:v.currentPassword,newPassword:v.newPassword});}catch(error){setPasswordMessage(error.message);}finally{setBusy(false);}}
 return <><section className="request-form profile-card" aria-label="Dane mojego profilu"><div className="profile-identity"><span className="profile-avatar" aria-hidden="true">{(own.first_name?.[0]||data.login[0]||'')+(own.last_name?.[0]||'')}</span><div><h2>{name}</h2><p>{roleLabel} · {data.department?.name||'Bez przypisania do działu'}</p></div></div>
 <dl className="audit-facts"><div><dt>Login</dt><dd>{data.login}</dd></div><div><dt>Stanowisko</dt><dd>{own.job_title||'Nie określono'}</dd></div><div><dt>Utworzenie konta</dt><dd>{stamp(data.account?.created_at)}</dd></div><div><dt>Ostatnie logowanie</dt><dd>{stamp(data.account?.last_login)}</dd></div></dl>
 <h3>Dane kontaktowe</h3><form onSubmit={submit}><label>Imię w profilu<input name="first_name" maxLength="80" defaultValue={own.first_name||''}/></label><label>Nazwisko w profilu<input name="last_name" maxLength="100" defaultValue={own.last_name||''}/></label><label>E-mail w profilu<input type="email" name="email" maxLength="254" defaultValue={own.email||''}/></label><label>Telefon w profilu<input type="tel" name="phone" maxLength="40" defaultValue={data.contact?.phone||''}/></label><button disabled={busy}>Zapisz profil</button></form><p role="status">{message}</p><small>Rola, login, dział i stanowisko są zarządzane przez administratora.</small></section>
 <section className="request-form" aria-label="Zmiana hasła w profilu"><h2>Bezpieczeństwo konta</h2><p>Po zmianie hasła wszystkie sesje zostaną zakończone. Zaloguj się ponownie.</p><form onSubmit={password}><label>Dotychczasowe hasło<input type="password" name="currentPassword" autoComplete="current-password" required maxLength="128"/></label><label>Nowe hasło<input type="password" name="newPassword" autoComplete="new-password" required minLength="12" maxLength="128"/></label><label>Powtórz hasło<input type="password" name="repeat" autoComplete="new-password" required minLength="12" maxLength="128"/></label><button disabled={busy}>Zmień hasło</button></form><p role="status">{passwordMessage}</p></section></>;
}
