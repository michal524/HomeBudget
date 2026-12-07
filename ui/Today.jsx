import {calendarKeys} from './Accessibility.jsx';
import React,{useEffect,useState} from 'react';
import namedays from './namedays-pl.json';
import {monthGrid,localDateKey} from './organization.js';
const dateFormat=new Intl.DateTimeFormat('pl-PL',{weekday:'long',year:'numeric',month:'long',day:'numeric'});
const timeFormat=new Intl.DateTimeFormat('pl-PL',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
const monthFormat=new Intl.DateTimeFormat('pl-PL',{month:'long',year:'numeric'});
export function Today({name}){
  const [now,setNow]=useState(()=>new Date());
  const [month,setMonth]=useState(()=>new Date(now.getFullYear(),now.getMonth(),1));
  const [selected,setSelected]=useState(null);
  useEffect(()=>{const timer=setInterval(()=>setNow(new Date()),1000);return()=>clearInterval(timer);},[]);
  const year=month.getFullYear(),index=month.getMonth();
  const day=selected&&selected.getFullYear()===year&&selected.getMonth()===index?selected:null;
  const names=namedays[localDateKey(now)]||[];
  const move=delta=>{setMonth(new Date(year,index+delta,1));setSelected(null);};
  return <section id="today" tabIndex={-1} className="today-panel" aria-label="Strona główna i kalendarz">
    <div className="today-summary">
      <small className="page-eyebrow">Twój dzień w organizacji</small>
      <h2>{name?'Witaj, '+name+'!':'Witaj w swoim budżecie!'}</h2>
      <p className="today-date">{dateFormat.format(now)}</p>
      <time className="today-clock" dateTime={now.toISOString()} aria-label={"Aktualna godzina: "+timeFormat.format(now)} aria-live="off">{timeFormat.format(now)}</time>
      <div className="nameday"><span className="today-label">Dzisiaj imieniny</span><strong>{names.slice(0,5).join(', ')||'Brak wpisów'}</strong>
      {names.length>5&&<details><summary>Pozostałe imiona ({names.length-5})</summary><p>{names.slice(5).join(', ')}</p></details>}</div>
      <small>Data i godzina według urządzenia. Imieniny według tradycyjnego kalendarza; mogą różnić się między źródłami.</small>
    </div>
    <div className="calendar"><div className="calendar-head"><h3>Kalendarz</h3><button type="button" className="secondary" onClick={()=>{setMonth(new Date(now.getFullYear(),now.getMonth(),1));setSelected(null);}}>Dzisiaj</button></div>
      <div className="calendar-month"><button type="button" className="secondary" aria-label="Poprzedni miesiąc" onClick={()=>move(-1)}>‹</button><strong>{monthFormat.format(month)}</strong><button type="button" className="secondary" aria-label="Następny miesiąc" onClick={()=>move(1)}>›</button></div>
      <div className="calendar-grid" onKeyDown={calendarKeys} role="group" aria-label="Dni miesiąca">
      {['Pn','Wt','Śr','Cz','Pt','So','Nd'].map(label=><span className="weekday" key={label}>{label}</span>)}
      {monthGrid(year,index).map((number,i)=>number===null?<span key={'blank'+i}/>:<button type="button" key={number} className={'calendar-day'+(year===now.getFullYear()&&index===now.getMonth()&&number===now.getDate()?' current':'')+(day?.getDate()===number?' chosen':'')} aria-current={year===now.getFullYear()&&index===now.getMonth()&&number===now.getDate()?'date':undefined} aria-pressed={day?.getDate()===number} aria-label={dateFormat.format(new Date(year,index,number))} onClick={()=>setSelected(new Date(year,index,number))}>{number}</button>)}
      </div>
      {day&&<div className="calendar-selection" role="status" aria-atomic="true"><strong>{dateFormat.format(day)}</strong><p>Imieniny: {(namedays[localDateKey(day)]||[]).join(', ')||'Brak wpisów'}</p></div>}
      <small>Wybierz dzień, aby zobaczyć imieniny.</small>
    </div>
  </section>;
}
