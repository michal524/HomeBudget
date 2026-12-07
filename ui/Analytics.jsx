import React,{useMemo,useState} from 'react';
import {analyticsReport} from '../database/analytics.js';
import {InvoiceMetrics} from './Invoices.jsx';
import {reportDocument,workbookBytes,renderReportPdf,downloadReport} from './report-export.js';
const currency=new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'});
const percent=new Intl.NumberFormat('pl-PL',{style:'percent',maximumFractionDigits:1});
const money=n=>n==null?'—':currency.format(n/100);
const pct=n=>n==null?'—':percent.format(n);
const delta=n=>n==null?'—':(n>0?'+':'')+money(n);
const points=n=>n==null?'—':(n>0?'+':'')+new Intl.NumberFormat('pl-PL',{maximumFractionDigits:1}).format(n*100)+' p.p.';
function Totals({totals}){
 if(!totals)return <p>Brak danych dla wybranego zakresu.</p>;
 const values=[['Budżet',money(totals.budget)],['Zatwierdzone wydatki',money(totals.approved)],['Dostępne środki',money(totals.available)],['Oczekujące decyzje',money(totals.pending)],['Rozliczone dokumenty',money(totals.settled)],['Wykorzystanie',pct(totals.usage)]];
 return <div className="analytics-metrics">{values.map(([label,value])=><div key={label} className="analytics-metric"><small>{label}</small><strong>{value}</strong></div>)}</div>;
}
function Bars({rows,comparison=false}){
 if(!rows.length)return <p>Brak zatwierdzonych wydatków do przedstawienia.</p>;
 const maximum=Math.max(1,...rows.flatMap(r=>[r.amount,r.previous??0]));
 return <div className="analytics-bars" role="list" aria-label="Wartości wykresu">{rows.map(r=><div key={r.id} className="analytics-bar" role="listitem"><strong>{r.label}</strong><div><div className="analytic-track" aria-hidden="true"><span style={{width:100*r.amount/maximum+'%'}}/></div><small>{comparison&&"Wybrany okres: "}{money(r.amount)}</small>{comparison&&<><div className="analytic-track previous" aria-hidden="true"><span style={{width:100*(r.previous??0)/maximum+'%'}}/></div><small>Okres porównawczy: {money(r.previous??0)}</small></>}</div></div>)}</div>;
}
function Comparison({report}){
 const c=report.comparability;
 return <section className="request-form analytics-comparison" aria-label="Porównanie okresów"><h2>Porównanie okresów budżetowych</h2>
 {c?<><div className="analytics-metrics"><div className="analytics-metric"><small>Zmiana wydatków</small><strong>{delta(c.difference)}</strong></div><div className="analytics-metric"><small>Zmiana procentowa</small><strong>{pct(c.relative)}</strong></div><div className="analytics-metric"><small>Różnica wykorzystania</small><strong>{points(c.usageDifference)}</strong></div></div><Bars rows={[{id:'allocated',label:'Budżet',amount:report.current.budget,previous:report.prior.budget},{id:'approved',label:'Zatwierdzone',amount:report.current.approved,previous:report.prior.approved}]} comparison/><p className="analytics-legend"><span>Wybrany okres</span><span>Okres porównawczy</span></p>{c.differentDepartments&&<p className="role-notice">Uwaga: porównywane okresy mają różny skład działów.</p>}</>:<p>Wybierz drugi okres z dostępnymi danymi.</p>}
 <small>Wartości nominalne: okresy mogą mieć różną długość, a aktywny okres jest niezamknięty. Brak danych nie jest równy zeru.</small></section>;
}
function Forecast({report}){
 const f=report.forecast;
 return <section className="request-form" aria-label="Prognoza budżetu"><h2>Prognoza budżetu</h2>{f.reason?<p className="role-notice">{f.reason}</p>:<><p>Upłynęło {f.elapsed} z {f.duration} dni · Średnio {money(f.daily)} dziennie.</p><div className="analytics-metrics">{[['Oszczędny (-20%)',f.low],['Bazowy',f.base],['Podwyższony (+20%)',f.high]].map(([label,value])=><div className={'analytics-metric'+(value>f.budget?' at-risk':'')} key={label}><small>{label}</small><strong>{money(value)}</strong><small>{value>f.budget?'Przekroczenie o '+money(value-f.budget):'Zapas '+money(f.budget-value)}</small></div>)}</div><Bars rows={[{id:'budget',label:'Przydzielony budżet',amount:f.budget},{id:'base',label:'Prognoza bazowa',amount:f.base}]}/><small>Prosta ekstrapolacja tempa zatwierdzonych wydatków na pozostałe dni. Scenariusze zmieniają tempo przyszłych wydatków, nie koszty już zatwierdzone. Nie obejmuje oczekujących zgłoszeń. To szacunek, nie gwarancja.</small></>}</section>;
}
export function Analytics({data}){
 const a=data.analytics,periods=a.periods;
 const [periodId,setPeriod]=useState(data.period.id),[comparisonId,setComparison]=useState(periods.find(p=>p.id!==data.period.id)?.id||''),[departmentId,setDepartment]=useState(''),[year,setYear]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const currentId=periods.some(p=>p.id===periodId)?periodId:periods[0]?.id||'';
 const previousId=periods.some(p=>p.id===comparisonId&&p.id!==currentId)?comparisonId:'';
 const depts=[...new Map(a.allocations.map(r=>[r.department_id,r.department])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'pl'));
 const currentDepartment=depts.some(([id])=>id===departmentId)?departmentId:'';
 const report=useMemo(()=>analyticsReport(a,{periodId:currentId,comparisonId:previousId,departmentId:currentDepartment,year,today:data.calendarToday}),[a,currentId,previousId,currentDepartment,year,data.calendarToday]);
 const scope=currentDepartment?depts.find(([id])=>id===currentDepartment)?.[1]:'Wszystkie dostępne działy';
 async function exportFile(kind){
  setBusy(true);setMessage('');
  try{
   // Yield once so the busy state is visible before local report generation.
   await new Promise(resolve=>setTimeout(resolve,0));
   const doc=reportDocument(report,{scope,today:data.calendarToday});
   const bytes=kind==='xlsx'?workbookBytes(doc):renderReportPdf(doc);
   downloadReport(bytes,'Raport-budzet-'+data.calendarToday+'.'+kind,kind==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/pdf');
   setMessage('Wygenerowano raport '+kind.toUpperCase()+'.');
  }catch(error){setMessage('Nie udało się wygenerować raportu: '+error.message);}finally{setBusy(false);}
 }
 return <><section className="request-form analytics-controls" aria-label="Filtry i eksport analityki"><div className="tool-heading"><h2>Zakres raportu</h2><div className="tool-actions"><button type="button" disabled={busy||!report.current} onClick={()=>exportFile('xlsx')}>Pobierz Excel (.xlsx)</button><button type="button" className="secondary" disabled={busy||!report.current} onClick={()=>exportFile('pdf')}>Pobierz PDF</button></div></div>
 <div className="history-filters"><label>Okres analizy<select value={currentId} onChange={e=>{setPeriod(e.target.value);if(e.target.value===comparisonId)setComparison(currentId);}}>{periods.map(p=><option key={p.id} value={p.id}>{p.label}{p.active?' (aktywny)':''}</option>)}</select></label>
 <label>Okres porównania<select value={previousId} onChange={e=>setComparison(e.target.value)}><option value="">Bez porównania</option>{periods.filter(p=>p.id!==currentId).map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
 <label>Dział analizy<select value={currentDepartment} onChange={e=>setDepartment(e.target.value)}><option value="">Wszystkie dostępne działy</option>{depts.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label></div>
 <p role="status">{busy?'Generowanie raportu…':message}</p><small>Eksport obejmuje wybrany dział, okres i porównanie oraz dostępne zestawienia historyczne. Raport nie zawiera danych indywidualnych pracowników ani załączników. Kwoty w PLN.</small></section>
 <section className="request-form" aria-label="Podsumowanie analityki"><h2>{report.period?.label||'Brak okresu'}</h2><Totals totals={report.current}/><small>Zatwierdzone wydatki po korektach. Oczekujące nie rezerwują środków; rozliczenie dokumentów nie jest płatnością.</small></section>
 {report.invoices&&<section className="request-form" aria-label="Analiza faktur i płatności"><h2>Faktury i płatności w wybranym okresie</h2><InvoiceMetrics totals={report.invoices}/><small>{report.invoiceScope==='own'?'Tylko faktury własnych wydatków, niezależnie od szerszego podglądu budżetu. ':''}Stan rejestru na dzień raportu; faktury i płatności nie zwiększają zatwierdzonych wydatków. Anulowane faktury są pomijane.</small></section>}
 <Comparison report={report}/>
 <section className="request-form" aria-label="Wydatki według kategorii"><h2>Struktura wydatków</h2><Bars rows={report.categories}/>{report.categories.length>0&&<div className="budget-scroll" tabIndex="0" role="region" aria-label="Wydatki według kategorii"><table><caption className="sr-only">Wydatki według kategorii</caption><thead><tr><th scope="col">Kategoria</th><th scope="col">Wydatki</th><th scope="col">Udział</th></tr></thead><tbody>{report.categories.map(r=><tr key={r.id}><th scope="row">{r.label}</th><td>{money(r.amount)}</td><td>{pct(report.current?.approved?r.amount/report.current.approved:null)}</td></tr>)}</tbody></table></div>}</section>
 <section className="request-form" aria-label="Miesięczne wydatki"><h2>Wydatki według miesiąca decyzji</h2><Bars rows={report.monthly}/><small>Miesiąc zatwierdzenia (UTC), nie miesiąc płatności. Korekty zmieniają kwotę pierwotnego miesiąca. Miesiące bez wydatków nie są wyświetlane.</small>{report.previousMonthly.length>0&&<><h3>Okres porównawczy: {report.comparison?.label}</h3><Bars rows={report.previousMonthly}/></>}</section>
 <section className="request-form" aria-label="Porównanie roczne"><h2>Porównanie roczne</h2>{report.years.length?<><label>Rok analizy<select value={report.selectedYear} onChange={e=>setYear(e.target.value)}>{report.years.map(y=><option key={y} value={y}>{y}</option>)}</select></label><div className="budget-scroll" tabIndex="0" role="region" aria-label="Porównanie roczne"><table><caption className="sr-only">Porównanie roczne</caption><thead><tr><th scope="col">Rok</th><th scope="col">Okresy</th><th scope="col">Budżet</th><th scope="col">Zatwierdzone</th><th scope="col">Dostępne</th><th scope="col">Wykorzystanie</th></tr></thead><tbody>{report.annual.map(r=><tr key={r.year}><th scope="row">{r.year}{r.active?' (niezamknięty)':''}</th><td>{r.periods}</td><td>{money(r.totals?.budget)}</td><td>{money(r.totals?.approved)}</td><td>{money(r.totals?.available)}</td><td>{pct(r.totals?.usage)}</td></tr>)}</tbody></table></div></>:<p>Brak okresów z datami do porównania rocznego.</p>}<small>Sumowane są tylko zarejestrowane, niepokrywające się okresy z danego roku. Okres początkowy bez dat jest pomijany. Brakujące miesiące nie są traktowane jako zerowe budżety.</small></section>
 <Forecast report={report}/>
 <section className="request-form" aria-label="Analiza działów"><h2>Porównanie działów</h2><div className="budget-scroll" tabIndex="0" role="region" aria-label="Analiza działów"><table><caption className="sr-only">Analiza działów</caption><thead><tr>{['Dział','Budżet','Zatwierdzone','Dostępne','Oczekujące','Wykorzystanie'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{report.selected.map(r=><tr key={r.department_id}><th scope="row">{r.department}</th><td>{money(r.budget)}</td><td>{money(r.approved)}</td><td>{money(r.budget-r.approved)}</td><td>{money(r.pending)}</td><td>{pct(r.budget?r.approved/r.budget:null)}</td></tr>)}</tbody></table></div>{!report.selected.length&&<p>Brak danych dla tego działu w wybranym okresie.</p>}</section>
 <section className="request-form" aria-label="Historia okresów analityki"><h2>Historia okresów</h2><div className="budget-scroll" tabIndex="0" role="region" aria-label="Historia okresów"><table><caption className="sr-only">Historia okresów</caption><thead><tr>{['Okres','Budżet','Zatwierdzone','Dostępne','Wykorzystanie'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{report.history.map(r=><tr key={r.period.id}><th scope="row">{r.period.label}</th><td>{money(r.totals.budget)}</td><td>{money(r.totals.approved)}</td><td>{money(r.totals.available)}</td><td>{pct(r.totals.usage)}</td></tr>)}</tbody></table></div></section></>;
}
