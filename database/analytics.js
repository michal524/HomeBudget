import { invoiceTotals } from './invoices.js';
import { effectiveCents } from './corrections.js';

// Only aggregates. Never include purposes, employees, invoices or any additional
// individual expense details. A member can already see the assigned department's
// budget and any explicitly granted budget scope.
export function analyticsSnapshot(rows,result){
 const allocations=new Map();
 const put=(r)=>allocations.set(JSON.stringify([r.period_id,r.department_id]),r);
 if(Array.isArray(result.dashboard)){
  for(const row of result.dashboard)put({period_id:row.period_id,department_id:row.department_id,department:row.department,budget:row.budget_cents,approved:row.approved,pending:row.pending_cents,settled:row.settled_cents});
 }else if(result.role==='member'){
  for(const row of result.archives||[])put({period_id:row.period_id,department_id:row.department_id,department:row.department_name,budget:row.budget_cents,approved:row.spent,pending:0,settled:null});
  const current=new Map((result.budgets||[]).map(r=>[r.id,r]));
  if(result.department)current.set(result.department.id,result.department);
  for(const row of current.values())put({period_id:result.period.id,department_id:row.id,department:row.name,budget:row.budget_cents,approved:row.spent,pending:row.pending,settled:null});
 }
 if(!allocations.size)return undefined;
 const budgetRows=[...allocations.values()];
 const periodIds=new Set(budgetRows.map(r=>r.period_id));
 const allowed=(r)=>allocations.has(JSON.stringify([r.period_id,r.department_id]));
 const periods=rows('SELECT id,label,start_date,end_date,active FROM budget_periods ORDER BY active DESC,start_date DESC,id DESC',[]).filter(p=>periodIds.has(p.id));
 const categories=(result.categoryTotals||[]).filter(allowed).map(r=>({period_id:r.period_id,department_id:r.department_id,category_id:r.category_id,category:r.category,approved:r.spent,pending:r.pending,limit:r.limit_cents}));
 // SQL scope first, then restrict each allocation pair. No unapproved costs.
 const all=result.role==='admin'||result.role==='treasurer'||result.permissions?.budgets==='all';
 const departmentId=result.department?.id;
 const monthly=(!all&&!departmentId?[]:rows(`SELECT ep.period_id,e.department_id,substr(e.decided_at,1,7) month,
  SUM(${effectiveCents('e')}) approved FROM expenses e JOIN expense_periods ep ON ep.expense_id=e.id
  WHERE e.status='approved' AND e.decided_at IS NOT NULL`+(all?'':' AND e.department_id=?')+
  ' GROUP BY ep.period_id,e.department_id,substr(e.decided_at,1,7) ORDER BY month',all?[]:[departmentId])).filter(allowed);
 const invoiceRows=result.ledger?.invoices.filter(allowed).map(r=>({period_id:r.period_id,department_id:r.department_id,cents:r.cents,paid:r.paid,outstanding:r.outstanding,status:r.status,due_date:r.due_date}));
 return {periods,allocations:budgetRows,categories,monthly,invoiceRows,invoiceScope:result.ledger?.scope};
}

const dayMs=86400000;
function daysBetween(a,b){return (Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/dayMs;}
export function summarize(rows){
 if(!rows.length)return null;
 const sum=k=>rows.reduce((s,r)=>s+r[k],0);
 const budget=sum('budget'),approved=sum('approved'),pending=sum('pending');
 return {budget,approved,pending,available:budget-approved,settled:rows.every(r=>r.settled!==null)?sum('settled'):null,usage:budget>0?approved/budget:null,departments:rows.length};
}
export function forecast(period,totals,today){
 if(!period?.active||!period.start_date||!period.end_date||!totals)return {reason:'Prognoza dotyczy aktywnego okresu z określonymi datami.'};
 const duration=daysBetween(period.start_date,period.end_date);
 const elapsed=daysBetween(period.start_date,today)+1;
 if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(elapsed)||elapsed<=0||elapsed>=duration)return {reason:'Okres nie trwa obecnie lub dobiega końca.'};
 const minimum=Math.min(7,Math.ceil(duration/4));
 if(elapsed<minimum||totals.approved<=0)return {reason:'Za mało danych: potrzeba co najmniej '+minimum+' dni okresu i dodatnich zatwierdzonych wydatków.'};
 const remaining=duration-elapsed,daily=totals.approved/elapsed;
 const scenario=factor=>Math.round(totals.approved+daily*remaining*factor);
 return {elapsed,duration,remaining,daily:Math.round(daily),low:scenario(.8),base:scenario(1),high:scenario(1.2),budget:totals.budget,excess:Math.max(0,scenario(1)-totals.budget)};
}
export function analyticsReport(data,{periodId,comparisonId,departmentId='',year='',today}){
 const scope=r=>!departmentId||r.department_id===departmentId;
 const period=data.periods.find(p=>p.id===periodId),comparison=data.periods.find(p=>p.id===comparisonId);
 const selected=data.allocations.filter(r=>scope(r)&&r.period_id===periodId);
 const previous=data.allocations.filter(r=>scope(r)&&r.period_id===comparisonId);
 const current=summarize(selected),prior=summarize(previous);
 const breakdown=(rows,key,label,value)=>{
  const map=new Map();
  for(const r of rows){const id=r[key];const existing=map.get(id)||{id,label:r[label],amount:0};existing.amount+=r[value];map.set(id,existing);}
  return [...map.values()].sort((a,b)=>b.amount-a.amount||a.label.localeCompare(b.label,'pl'));
 };
 const categoryRows=data.categories.filter(r=>scope(r)&&r.period_id===periodId);
 const categories=breakdown(categoryRows,'category_id','category','approved').filter(r=>r.amount>0);
 const periodMonthly=id=>breakdown(data.monthly.filter(r=>scope(r)&&r.period_id===id),'month','month','approved').sort((a,b)=>a.id.localeCompare(b.id));
 const monthly=periodMonthly(periodId),previousMonthly=periodMonthly(comparisonId);
 const yearRows=y=>data.allocations.filter(r=>scope(r)&&data.periods.some(p=>p.id===r.period_id&&p.start_date?.slice(0,4)===String(y)));
 const years=[...new Set(data.periods.map(p=>p.start_date?.slice(0,4)).filter(Boolean))].sort().reverse();
 const selectedYear=years.includes(year)?year:years[0]||'';
 const annual=(selectedYear?[selectedYear,String(Number(selectedYear)-1)]:[]).map(y=>{
  const rows=yearRows(y);const ids=new Set(rows.map(r=>r.period_id));const totals=summarize(rows);
  return {year:y,periods:ids.size,active:rows.some(r=>data.periods.some(p=>p.id===r.period_id&&p.active)),totals};
 });
 const history=data.periods.map(p=>({period:p,totals:summarize(data.allocations.filter(r=>scope(r)&&r.period_id===p.id))})).filter(r=>r.totals);
 const comparability=current&&prior?{
  difference:current.approved-prior.approved,
  relative:prior.approved>0?(current.approved-prior.approved)/prior.approved:null,
  usageDifference:current.usage!==null&&prior.usage!==null?current.usage-prior.usage:null,
  differentDepartments:selected.map(r=>r.department_id).sort().join('|')!==previous.map(r=>r.department_id).sort().join('|')
 }:null;
 const invoices=data.invoiceRows?invoiceTotals(data.invoiceRows.filter(r=>scope(r)&&r.period_id===periodId),today):null;
 return {period,comparison,current,prior,selected,previous,categories,categoryRows,monthly,previousMonthly,years,selectedYear,annual,history,comparability,invoices,invoiceScope:data.invoiceScope,forecast:forecast(period,current,today)};
}
