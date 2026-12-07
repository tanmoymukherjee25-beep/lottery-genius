const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml' };
let server, origin;

test.before(async () => {
  server = http.createServer((req,res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const requested = path.resolve(root, '.' + pathname);
    if (!requested.startsWith(root + path.sep) && requested !== path.join(root,'index.html')) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    const file = pathname === '/' ? path.join(root,'index.html') : requested;
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, {'Content-Type':mime[path.extname(file)] || 'application/octet-stream','Cache-Control':'no-store'});
      res.end(data);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
});

test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
});

test('browser smoke: purchase, result matching, edit and delete work with browser IndexedDB', async t => {
  const browser = await chromium.launch({ headless:true });
  t.after(async () => browser.close());
  const context = await browser.newContext({ acceptDownloads:true });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('https://accounts.google.com/**', route => route.abort());
  await page.goto(origin, { waitUntil:'networkidle' });
  await page.waitForFunction(() => document.querySelector('.local')?.textContent.includes('On this device'));
  const today = await page.evaluate(() => {
    const d = new Date();
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  });

  await page.locator('[data-view="purchases"]').click();
  await page.locator('#draw-date').fill(today);
  const tickets = [
    ['91','A','12345'], ['91','B','23456'], ['91','C','34567'],
    ['91','D','45678'], ['91','E','56789']
  ];
  for (let i=0;i<tickets.length;i++) {
    const row=page.locator('.ticket-entry').nth(i);
    await row.locator('[data-prefix]').fill(tickets[i][0]);
    await row.locator('[data-alpha]').selectOption(tickets[i][1]);
    await row.locator('[data-main]').fill(tickets[i][2]);
  }
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#purchase-form button[type="submit"]').click();
  await page.locator('.history-card').waitFor();
  assert.match(await page.locator('#ticket-count').textContent(), /5/);
  assert.match(await page.locator('#total-spent').textContent(), /35/);
  assert.equal(await page.locator('.history-card').count(), 1);

  // Re-open the result form and save a complete dummy draw result.
  await page.locator('[data-view="results"]').click();
  await page.locator('#result-date').fill(today);
  await page.locator('#result-time').selectOption('1pm');
  await page.locator('#first-prefix').fill('91');
  await page.locator('#first-alpha').selectOption('A');
  await page.locator('#first-main').fill('12345');
  await page.locator('#consolation-number').fill('54321');
  await page.locator('#second-numbers').fill('10001,10002,10003,10004,10005,10006,10007,10008,10009,10010');
  await page.locator('#third-numbers').fill('2001,2002,2003,2004,2005,2006,2007,2008,2009,2010');
  await page.locator('#fourth-numbers').fill('3001,3002,3003,3004,3005,3006,3007,3008,3009,3010');
  await page.locator('#fifth-numbers').fill(Array.from({length:100},(_,i)=>String(4000+i).padStart(4,'0')).join(','));
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#result-form button[type="submit"]').click();
  await page.locator('.match-row').first().waitFor();
  assert.match(await page.locator('.match-row').first().textContent(), /1st Prize/);
  assert.match(await page.locator('.match-summary').textContent(), /1 winning ticket/i);

  // Result and ticket records remain visible in the real browser's IndexedDB-backed history.
  await page.locator('[data-view="history"]').click();
  await page.locator('.history-card').waitFor();
  assert.equal(await page.locator('.history-card').count(),1);
  assert.match(await page.locator('.insight-block').first().textContent(), /₹/);

  // Delete the dummy purchase and confirm all five ticket rows are removed.
  page.once('dialog', dialog => dialog.accept());
  await page.locator('[data-delete-purchase]').click();
  await page.locator('.empty-state').waitFor();
  assert.match(await page.locator('#ticket-count').textContent(), /0/);
  const stored = await page.evaluate(async () => {
    const request=indexedDB.open('lottery-genius', 1);
    const db=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});
    const tx=db.transaction('records','readonly'), get=tx.objectStore('records').getAll();
    const rows=await new Promise((resolve,reject)=>{get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error)});
    db.close(); return rows;
  });
  assert.equal(stored.filter(x=>x.type==='ticket').length,0);
  assert.equal(stored.filter(x=>x.type==='purchase').length,0);
  assert.equal(stored.filter(x=>x.type==='result').length,1);
  assert.deepEqual(pageErrors, []);
  await context.close();
});
