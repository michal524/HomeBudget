import React,{useState,useLayoutEffect,useEffect,useRef} from 'react';
import {defaultAccessibility,textScales} from '../database/accessibility.js';
export function useAccessibility(preferences){
 const p=preferences||defaultAccessibility;
 useLayoutEffect(()=>{
  const root=document.documentElement;
  root.dataset.textScale=String(textScales.includes(p.scale)?p.scale:100);
  root.dataset.contrast=p.contrast?'high':'normal';
  root.dataset.strongFocus=p.strongFocus?'true':'false';
  root.dataset.reduceMotion=p.reduceMotion?'true':'false';
 },[p.scale,p.contrast,p.strongFocus,p.reduceMotion]);
}
export function AccessibilitySettings({preferences,save}){
 const saved=preferences||defaultAccessibility;
 const [p,setDraft]=useState(saved);
 const locked=useRef(false);
 useEffect(()=>{setDraft(saved);},[saved.scale,saved.contrast,saved.strongFocus,saved.reduceMotion]);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 async function apply(next){
  if(locked.current)return;
  locked.current=true;setDraft(next);setBusy(true);setMessage('');setError('');
  try{await save(next);setMessage('Zapisano ustawienia dostępności.');}
  catch(e){setDraft(saved);setError(e.message||'Nie udało się zapisać ustawień.');}
  finally{locked.current=false;setBusy(false);}
 }
 return <><section className="request-form accessibility-settings" aria-label="Ustawienia dostępności">
 <h2>Ustawienia dostępności</h2><p>Zmiany są zapisywane automatycznie na Twoim koncie.</p>
 <div className="accessibility-controls"><label>Wielkość tekstu<select aria-label="Wielkość tekstu" value={p.scale} aria-disabled={busy} onChange={e=>apply({...p,scale:Number(e.target.value)})}>{textScales.map(n=><option key={n} value={n}>{n}%</option>)}</select></label>
 <div className="accessibility-checks">{[['contrast','Wysoki kontrast'],['strongFocus','Wyraźniejszy fokus klawiatury'],['reduceMotion','Ograniczenie animacji']].map(([key,label])=><label key={key}><input type="checkbox" checked={p[key]} aria-disabled={busy} onChange={e=>apply({...p,[key]:e.target.checked})}/>{label}</label>)}</div>
 <button type="button" className="secondary" aria-disabled={busy||Object.keys(defaultAccessibility).every(k=>p[k]===defaultAccessibility[k])} onClick={()=>{if(!Object.keys(defaultAccessibility).every(k=>p[k]===defaultAccessibility[k]))apply(defaultAccessibility);}}>Przywróć ustawienia dostępności</button></div>
 <p role="status" aria-atomic="true">{busy?'Zapisywanie…':message}</p><p role="alert">{error}</p></section>
 <section className="request-form accessibility-help" aria-label="Pomoc w korzystaniu z aplikacji"><h2>Jak korzystać z aplikacji bez myszy</h2><p><kbd>Tab</kbd> i <kbd>Shift + Tab</kbd> — przechodzenie między elementami. <kbd>Enter</kbd> — otwarcie odnośnika lub przycisku. <kbd>Spacja</kbd> — zaznaczanie opcji. W kalendarzu użyj strzałek, aby przejść do sąsiednich dni.</p><p>Po naciśnięciu Tab na początku strony pojawia się odnośnik „Przejdź do treści głównej”. W tabelach przewijanych można użyć klawiszy strzałek. Wykresy mają wartości tekstowe, a powiadomienia i błędy są wyświetlane jako tekst.</p><p>Możesz korzystać z czytnika ekranu (np. NVDA lub Narrator Windows) oraz powiększenia przeglądarki. Ustawienia dostępności nie są wymagane, aby korzystać z klawiatury.</p></section></>;
}
// Native calendar buttons remain reachable by Tab. Arrow keys move the focus
// among existing dates, without triggering a selection or trapping the user.
export function calendarKeys(event){
 const current=event.target.closest('button.calendar-day');
 if(!current||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
 const days=Array.from(event.currentTarget.querySelectorAll('button.calendar-day'));
 const index=days.indexOf(current);
 const offsets={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};
 let next=event.key==='Home'?0:event.key==='End'?days.length-1:offsets[event.key]!==undefined?index+offsets[event.key]:null;
 if(next===null)return;
 event.preventDefault();
 days[Math.min(days.length-1,Math.max(0,next))]?.focus();
}
