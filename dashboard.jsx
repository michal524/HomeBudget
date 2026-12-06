import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { deviceRows } from './database/device.js';

const deviceMode = typeof DEVICE_BUDGET !== 'undefined' && DEVICE_BUDGET;
const formatter = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' });
const monthFormatter = new Intl.DateTimeFormat('pl-PL', { month: 'long', year: 'numeric' });
const dayFormatter = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long' });
const money = cents => formatter.format(cents / 100);
const today = new Date();
const localDate = [today.getFullYear(), String(today.getMonth()+1).padStart(2,'0'), String(today.getDate()).padStart(2,'0')].join('-');

function EntryForm({ onSave }) {
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const title = values.get('title').trim();
    const category = values.get('category').trim();
    if (!title || !category) {
      setMessage('Wpisz opis i kategorię transakcji.');
      return;
    }
    const cents = Math.round(form.elements.amount.valueAsNumber * 100);
    const row = { id: crypto.randomUUID(), date: values.get('date'), title, category,
      cents: values.get('kind') === 'expense' ? -cents : cents };
    setSaving(true);
    try {
      await onSave(row);
      form.reset();
      setMessage('Zapisano transakcję na tym urządzeniu.');
    } catch {
      setMessage('Nie udało się potwierdzić zapisu. Sprawdź dostępne miejsce i ustawienia przeglądarki.');
    } finally {
      setSaving(false);
    }
  }
  return <section><h2>Dodaj transakcję</h2><form onSubmit={submit}>
    <label>Rodzaj transakcji<select name="kind"><option value="expense">Wydatek</option><option value="income">Przychód</option></select></label>
    <label>Kwota (zł)<input required type="number" step="0.01" min="0.01" max="999999999.99" name="amount"/></label>
    <label>Data<input required type="date" name="date" min="1000-01-01" max="9999-12-31" defaultValue={localDate}/></label>
    <label>Opis<input required name="title" maxLength="255"/></label>
    <label>Kategoria<input required name="category" maxLength="100"/></label>
    <button disabled={saving}>Zapisz transakcję</button>
    </form><p role="status">{message}</p></section>;
}

function Dashboard() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState('Wszystkie');
  const [month, setMonth] = useState(deviceMode ? localDate.slice(0,7) : '2026-12');
  useEffect(() => {
    if (deviceMode) {
      const channel = new BroadcastChannel('HomeBudget:sqlite');
      const refresh = async () => {
        try { setRows(await deviceRows()); setError(false); }
        catch { setError(true); }
      };
      refresh();
      channel.onmessage = refresh;
      return () => channel.close();
    }
    fetch('/api/demo').then(response => {
      if (!response.ok) throw new Error();
      return response.json();
    }).then(setRows).catch(() => setError(true));
  }, []);
  const monthly = (rows || []).filter(row => row.date.startsWith(month + '-'));
  const visible = monthly.filter(row => filter === 'Wszystkie' || (filter === 'Przychody' ? row.cents > 0 : row.cents < 0));
  const income = monthly.reduce((sum, row) => sum + Math.max(0, row.cents), 0);
  const expenses = monthly.reduce((sum, row) => sum - Math.min(0, row.cents), 0);
  return <><header><strong>HomeBudget</strong><span>{deviceMode ? 'Zapis w tej przeglądarce' : 'Wersja demonstracyjna'}</span></header>
    <main><p className="period">{monthFormatter.format(new Date(month + '-01T12:00:00')).toLocaleUpperCase('pl-PL')}</p><h1>Przegląd budżetu</h1>
    {deviceMode && <label className="month">Miesiąc <input type="month" value={month} onChange={event => { if (event.target.value) setMonth(event.target.value); }}/></label>}
    {error || !rows ? <p role="status">{error ? 'Nie udało się odczytać transakcji. Sprawdź ustawienia przeglądarki i odśwież stronę.' : 'Wczytywanie transakcji…'}</p> :
    <><section className="metrics" aria-label="Podsumowanie miesiąca">
      {[['Saldo miesiąca', income-expenses], ['Przychody', income], ['Wydatki', expenses]].map(([label, amount]) =>
        <article key={label}><h2>{label}</h2><b>{money(amount)}</b></article>)}</section>
    {deviceMode && <EntryForm onSave={async row => {
      setRows(await deviceRows(row));
      setMonth(row.date.slice(0,7));
      setFilter('Wszystkie');
      const channel = new BroadcastChannel('HomeBudget:sqlite');
      channel.postMessage('saved');
      channel.close();
    }}/>}
    <section><div className="section-head"><h2>Transakcje</h2><label>Rodzaj <select value={filter} onChange={event => setFilter(event.target.value)}>
      {['Wszystkie','Przychody','Wydatki'].map(option => <option key={option}>{option}</option>)}</select></label></div>
    {!visible.length && <p>Brak transakcji dla wybranego miesiąca i rodzaju.</p>}
    <ul>{visible.map(row =>
      <li key={row.id}><div><strong>{row.title}</strong><small>{row.category} · <time dateTime={row.date}>{dayFormatter.format(new Date(row.date + 'T12:00:00'))}</time></small></div>
      <b className={row.cents > 0 ? 'income' : ''}>{row.cents > 0 ? '+' : ''}{money(row.cents)}</b></li>)}</ul></section></>}</main></>;
}
createRoot(document.getElementById('root')).render(<Dashboard/>);
