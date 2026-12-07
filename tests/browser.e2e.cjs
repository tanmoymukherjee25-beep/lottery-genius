const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml' };
let server, origin;

test.before(async () => {
  server = http.createServer((req,res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const requested = path.resolve(root, '.' + pathname);
    if (pathname !== '/' && !requested.startsWith(root + path.sep)) {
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

test('browser end-to-end: purchase creation/editing, result matching and targeted deletion', async t => {
  const browser = await chromium.launch({ headless:true });
  t.after(async () => browser.close());
  const context = await browser.newContext({ acceptDownloads:true });
  const page = await context.newPage();
  const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(),'lottery-genius-browser-'));
  t.after(async () => fs.promises.rm(tempDir,{recursive:true,force:true}));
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

  // Edit the purchase through the UI and verify the ticket set is replaced, not duplicated.
  await page.locator('[data-edit-purchase]').click();
  await page.locator('#remarks').fill('Edited browser test purchase');
  await page.locator('.ticket-entry').nth(1).locator('[data-main]').fill('23457');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#purchase-form button[type="submit"]').click();
  await page.locator('.history-card').waitFor();
  const editedPurchase = await page.evaluate(async () => {
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('LotteryGenius',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    const tx=db.transaction('records','readonly'),req=tx.objectStore('records').getAll();
    const rows=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    db.close();return {purchases:rows.filter(x=>x.type==='purchase'),tickets:rows.filter(x=>x.type==='ticket')};
  });
  assert.equal(editedPurchase.purchases.length,1);
  assert.equal(editedPurchase.tickets.length,5);
  assert.equal(editedPurchase.tickets.filter(x=>x.main==='23457').length,1);
  assert.equal(editedPurchase.tickets.filter(x=>x.main==='23456').length,0);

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
  assert.match(await page.locator('.match-summary').textContent(), /1\s*Winning tickets/i);

  // Export a real local backup through the UI and inspect its envelope.
  await page.locator('[data-view="backup"]').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#export').click()
  ]);
  const backupPath = path.join(tempDir,'valid-backup.json');
  await download.saveAs(backupPath);
  const backup = JSON.parse(await fs.promises.readFile(backupPath,'utf8'));
  assert.equal(backup.app,'Lottery Genius');
  assert.equal(backup.schemaVersion,1);
  assert.ok(backup.records.some(x=>x.type==='purchase'));
  assert.ok(backup.records.some(x=>x.type==='ticket'));
  assert.ok(backup.records.some(x=>x.type==='result'));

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
    const request=indexedDB.open('LotteryGenius', 1);
    const db=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});
    const tx=db.transaction('records','readonly'), get=tx.objectStore('records').getAll();
    const rows=await new Promise((resolve,reject)=>{get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error)});
    db.close(); return rows;
  });
  assert.equal(stored.filter(x=>x.type==='ticket').length,0);
  assert.equal(stored.filter(x=>x.type==='purchase').length,0);
  assert.equal(stored.filter(x=>x.type==='result').length,1);

  // Restore the exported backup through the UI and verify all records return.
  await page.locator('[data-view="backup"]').click();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#backup-file').setInputFiles(backupPath);
  await page.waitForFunction(() => document.querySelector('#ticket-count')?.textContent.trim()==='5');
  const invalidBackupPath=path.join(tempDir,'invalid-backup.json');
  const invalidBackup={...backup,records:[...backup.records,{...backup.records[0]}]};
  await fs.promises.writeFile(invalidBackupPath,JSON.stringify(invalidBackup));
  await page.locator('#backup-file').setInputFiles(invalidBackupPath);
  await page.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('Backup validation failed'));
  assert.equal(await page.locator('#ticket-count').textContent(), '5');

  // Delete the result independently; the preceding purchase deletion must not have removed it.
  await page.locator('[data-view="results"]').click();
  await page.locator('[data-delete-result]').waitFor();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('[data-delete-result]').click();
  await page.locator('#result-history').getByText('No draw results saved yet.').waitFor();
  const remainingResults = await page.evaluate(async () => {
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('LotteryGenius',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    const tx=db.transaction('records','readonly'),req=tx.objectStore('records').getAll();
    const rows=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    db.close();return rows.filter(x=>x.type==='result').length;
  });
  assert.equal(remainingResults,0);
  assert.deepEqual(pageErrors, []);
  await context.close();
});
