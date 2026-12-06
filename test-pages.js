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
  let seedDownloads = 0;
  page.on('response',response=>{
    if (new URL(response.url()).pathname.endsWith('/instytucja.sqlite') && response.ok()) seedDownloads++;
  });
  async function login(name,password='BudzetDemo1') {
    await page.getByLabel('Login',{exact:true}).fill(name);
    await page.getByLabel('Hasło',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Zaloguj się',exact:true}).click();
  }
  async function switchAccount(name) {
    await page.getByRole('button',{name:'Wyloguj'}).click();
    await login(name);
  }
  await page.goto(url);
  await page.getByRole('heading',{name:'Zaloguj się'}).waitFor();
  assert.equal(await page.getByLabel('Cel zakupu').count(),0);
  await login('admin@demo','niepoprawne');
  await page.getByText('Sprawdź login i hasło.').waitFor();
  await login('pracownik@demo');
  await page.getByLabel('Cel zakupu').fill('Materiały organizacyjne');
  await page.getByLabel('Kwota (zł)').fill('150');
  await page.getByRole('button', { name:'Wyślij zgłoszenie' }).click();
  await page.getByText('Zgłoszenie zapisane. Oczekuje na decyzję skarbnika.').waitFor();
  await page.reload();
  await page.getByText('Materiały organizacyjne').waitFor();
  const metrics = page.locator('.club-metrics');
  assert.match(await metrics.locator('article').first().innerText(), /2\s?000,00/);
  assert.match(await metrics.locator('article').last().innerText(), /150,00/);
  await switchAccount('skarbnik@demo');
  await page.getByRole('button',{name:'Zatwierdź'}).click();
  await page.getByText('Zapisano decyzję.').waitFor();
  await switchAccount('pracownik@demo');
  await page.getByText('Wydział Informatyki · Zatwierdzone').waitFor();
  assert.match(await metrics.locator('article').first().innerText(),/1\s?850,00/);
  assert.equal(seedDownloads,1);
  await switchAccount('admin@demo');
  const unitName = 'Wydział Fizyki';
  await page.getByRole('button',{name:'Dodaj wydział'}).click();
  await page.getByLabel('Nazwa wydziału').fill(unitName);
  await page.getByLabel('Budżet (zł)',{exact:true}).fill('12000.25');
  await page.getByRole('button',{name:'Utwórz wydział'}).click();
  await page.getByText('Dodano wydział.').waitFor();
  await page.getByRole('button',{name:'Zmień budżet: '+unitName}).click();
  await page.getByLabel('Budżet (zł)',{exact:true}).fill('13000.75');
  await page.getByRole('button',{name:'Zapisz budżet'}).click();
  await page.getByText('Zapisano budżet wydziału.').waitFor();
  const [unitId] = await page.getByLabel('Wydział pracownika').selectOption({label:unitName});
  await page.getByRole('button',{name:'Utwórz zaproszenie'}).click();
  const invitation = page.getByRole('link',{name:'Otwórz zaproszenie'});
  const invitationUrl = await invitation.getAttribute('href');
  await invitation.click();
  await page.getByLabel('Login',{exact:true}).fill('test-pracownik');
  await page.getByLabel('Hasło').fill('lokalne-demo-123');
  await page.getByRole('button',{name:'Utwórz konto'}).click();
  await page.getByRole('heading',{name:unitName}).waitFor();
  await page.getByRole('button',{name:'Wyloguj'}).click();
  await page.getByLabel('Login',{exact:true}).fill('test-pracownik');
  await page.getByLabel('Hasło').fill('lokalne-demo-123');
  await page.getByRole('button',{name:'Zaloguj się'}).click();
  await page.getByRole('heading',{name:unitName}).waitFor();
  await page.goto(invitationUrl);
  await page.getByText('Zaproszenie zostało wykorzystane lub nie istnieje w tej przeglądarce.').waitFor();
  await page.getByRole('button',{name:'Zamknij zaproszenie'}).click();
  assert.equal(seedDownloads,1);
  await switchAccount('admin@demo');
  await page.setViewportSize({width:390,height:844});
  await page.getByLabel('Szukaj użytkownika').fill('test-pracownik');
  const userRow = page.locator('.people li').filter({hasText:'test-pracownik'});
  async function editEmployee(role,department) {
    await userRow.getByRole('button',{name:'Edytuj konto test-pracownik'}).click();
    await userRow.getByLabel('Wydział',{exact:true}).selectOption(department);
    await userRow.getByLabel('Rola',{exact:true}).selectOption(role);
    await userRow.getByRole('button',{name:'Zapisz zmiany'}).click();
    await page.getByText('Zapisano zmiany dla konta test-pracownik.').waitFor();
  }
  await editEmployee('treasurer','it');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
  await page.getByRole('button',{name:'Wyloguj'}).click();
  await login('test-pracownik','lokalne-demo-123');
  await page.getByRole('heading',{name:'Decyzje skarbnika'}).waitFor();
  await switchAccount('admin@demo');
  await editEmployee('member',unitId);
  await page.getByRole('button',{name:'Wyloguj'}).click();
  await login('test-pracownik','lokalne-demo-123');
  await page.getByRole('heading',{name:unitName}).waitFor();
  assert.match(await metrics.locator('article').first().innerText(),/13\s?000,75/);
  await page.setViewportSize({width:1280,height:800});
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
