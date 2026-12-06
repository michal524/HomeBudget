import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

const formatter = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' });
const money = cents => formatter.format(cents / 100);
function Dashboard() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState('Wszystkie');
  useEffect(() => {
    fetch('/api/demo').then(response => {
      if (!response.ok) throw new Error();
      return response.json();
    }).then(setRows).catch(() => setError(true));
  }, []);
  const income = (rows || []).reduce((sum, row) => sum + Math.max(0, row.cents), 0);
  const expenses = (rows || []).reduce((sum, row) => sum - Math.min(0, row.cents), 0);
  return <><header><strong>HomeBudget</strong><span>Wersja demonstracyjna</span></header>
    <main><p className="period">GRUDZIEŃ 2026</p><h1>Przegląd budżetu</h1>
    {!rows ? <p role="status">{error ? 'Nie udało się pobrać transakcji. Odśwież stronę, aby spróbować ponownie.' : 'Wczytywanie transakcji…'}</p> :
    <><section className="metrics" aria-label="Podsumowanie miesiąca">
      {[['Saldo miesiąca', income-expenses], ['Przychody', income], ['Wydatki', expenses]].map(([label, amount]) =>
        <article key={label}><h2>{label}</h2><b>{money(amount)}</b></article>)}</section>
    <section><div className="section-head"><h2>Transakcje</h2><label>Rodzaj <select value={filter} onChange={event => setFilter(event.target.value)}>
      {['Wszystkie','Przychody','Wydatki'].map(option => <option key={option}>{option}</option>)}</select></label></div>
    <ul>{rows.filter(row => filter === 'Wszystkie' || (filter === 'Przychody' ? row.cents > 0 : row.cents < 0)).map(row =>
      <li key={row.title}><div><strong>{row.title}</strong><small>{row.category} · <time dateTime={row.date}>{row.date.slice(8)} grudnia</time></small></div>
      <b className={row.cents > 0 ? 'income' : ''}>{row.cents > 0 ? '+' : ''}{money(row.cents)}</b></li>)}</ul></section></>}</main></>;
}
createRoot(document.getElementById('root')).render(<Dashboard/>);
