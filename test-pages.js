import assert from 'node:assert/strict';
import express from 'express';
import { chromium } from 'playwright-core';

const app = express();
app.use('/HomeBudget', express.static('dist'));
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const context = await browser.newContext();
  await context.addInitScript(() => {
    const now = new Date();
    const date = [now.getFullYear(), String(now.getMonth()+1).padStart(2,'0'), '01'].join('-');
    const row = { id: 'legacy-test', date, title: 'Wpis sprzed migracji', category: 'Test', cents: -100 };
    localStorage.setItem('HomeBudget:transactions:v1:' + row.id, JSON.stringify(row));
  });
  const page = await context.newPage();
  const url = process.env.PAGES_TEST_URL || 'http://127.0.0.1:' + server.address().port + '/HomeBudget/';
  await page.goto(url);
  await page.getByLabel('Cel zakupu').fill('Materiały organizacyjne');
  await page.getByLabel('Kwota (zł)').fill('150');
  await page.getByRole('button', { name:'Wyślij zgłoszenie' }).click();
  await page.getByText('Zgłoszenie zapisane. Oczekuje na decyzję skarbnika.').waitFor();
  await page.reload();
  await page.getByText('Materiały organizacyjne').waitFor();
  const metrics = page.locator('.club-metrics');
  assert.match(await metrics.locator('article').first().innerText(), /2\s?000,00/);
  assert.match(await metrics.locator('article').last().innerText(), /150,00/);
  await page.getByLabel('Widok demonstracyjny').selectOption('treasurer');
  await page.getByRole('button',{name:'Zatwierdź'}).click();
  await page.getByText('Zapisano decyzję.').waitFor();
  await page.getByLabel('Widok demonstracyjny').selectOption('member');
  await page.getByText('Wydział Informatyki · Zatwierdzone').waitFor();
  assert.match(await metrics.locator('article').first().innerText(),/1\s?850,00/);
  const personalUrl = new URL('osobisty.html', url).href;
  await page.getByRole('link',{ name:/budżet osobisty/ }).click();
  await page.getByText('Wpis sprzed migracji').waitFor();
  await page.getByLabel('Kwota (zł)').fill('12.34');
  await page.getByLabel('Opis', { exact: true }).fill('Bilet testowy');
  await page.getByLabel('Kategoria').fill('Transport');
  await page.getByRole('button', { name: 'Zapisz transakcję' }).click();
  await page.getByText('Zapisano transakcję na tym urządzeniu.').waitFor();
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto(personalUrl);
  await reopened.getByText('Bilet testowy').waitFor();
  assert.match(await reopened.locator('article').first().innerText(), /-13,34/);
  const signature = await reopened.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('HomeBudget-SQLite');
    open.onsuccess = () => {
      const request = open.result.transaction('files').objectStore('files').get('budget.sqlite');
      request.onsuccess = () => {
        open.result.close();
        resolve(new TextDecoder().decode(request.result.slice(0, 15)));
      };
      request.onerror = () => reject(request.error);
    };
    open.onerror = () => reject(open.error);
  }));
  assert.equal(signature, 'SQLite format 3');
  const fresh = await browser.newPage();
  await fresh.goto(personalUrl);
  await fresh.getByText('Brak transakcji dla wybranego miesiąca i rodzaju.').waitFor();
  console.log('Potwierdzono zapis, saldo, ponowne otwarcie i odrębne dane w nowym profilu.');
} finally {
  await browser?.close();
  server.close();
}
