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
  const page = await context.newPage();
  const url = process.env.PAGES_TEST_URL || 'http://127.0.0.1:' + server.address().port + '/HomeBudget/';
  await page.goto(url);
  await page.getByLabel('Kwota (zł)').fill('12.34');
  await page.getByLabel('Opis', { exact: true }).fill('Bilet testowy');
  await page.getByLabel('Kategoria').fill('Transport');
  await page.getByRole('button', { name: 'Zapisz transakcję' }).click();
  await page.getByText('Zapisano transakcję na tym urządzeniu.').waitFor();
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto(url);
  await reopened.getByText('Bilet testowy').waitFor();
  assert.match(await reopened.locator('article').first().innerText(), /-12,34/);
  const fresh = await browser.newPage();
  await fresh.goto(url);
  await fresh.getByText('Brak transakcji dla wybranego miesiąca i rodzaju.').waitFor();
  console.log('Potwierdzono zapis, saldo, ponowne otwarcie i odrębne dane w nowym profilu.');
} finally {
  await browser?.close();
  server.close();
}
