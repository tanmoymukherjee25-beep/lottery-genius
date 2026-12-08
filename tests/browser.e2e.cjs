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

  // Edit the saved result. Wait for the async edit form to load its existing values
  // before typing; the non-edit form remains visible until its IndexedDB read completes.
  await page.locator('#back-result-history').click();
  await page.locator('[data-edit-result]').waitFor();
  const originalResultId = await page.locator('[data-edit-result]').getAttribute('data-edit-result');
  await page.locator('[data-edit-result]').click();
  await page.waitForFunction(() =>
    document.querySelector('#first-main')?.value==='12345' &&
    document.querySelector('#consolation-number')?.value==='54321'
  );
  await page.locator('#result-draw-name').fill('Edited Test Draw');
  assert.equal(await page.locator('#result-draw-name').inputValue(),'Edited Test Draw');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#result-form button[type="submit"]').click();
  await page.waitForFunction(() => document.querySelector('.match-summary h3')?.textContent==='Edited Test Draw');
  const editedResult = await page.evaluate(async () => {
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('LotteryGenius',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    const tx=db.transaction('records','readonly'),req=tx.objectStore('records').getAll();
    const rows=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    db.close();return rows.filter(x=>x.type==='result');
  });
  assert.equal(editedResult.length,1);
  assert.equal(String(editedResult[0].id),originalResultId);
  assert.equal(editedResult[0].drawName,'Edited Test Draw');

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

  // Verify the installed service worker can reopen the cached app shell offline.
  await page.evaluate(async()=>{await navigator.serviceWorker.ready});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('[data-view="purchases"]').waitFor();
  assert.equal(await page.title(),'Lottery Genius');
  await context.setOffline(false);

  assert.deepEqual(pageErrors, []);
  await context.close();
});


test('browser integration: Google Drive backup and restore use validated app-data backups', async t => {
  const browser=await chromium.launch({headless:true});
  t.after(async()=>browser.close());
  const context=await browser.newContext();
  const page=await context.newPage();
  const pageErrors=[];
  let uploadBody='',uploadAuthorization='',downloadedFileId='';
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.addInitScript(()=>{
    window.google={accounts:{oauth2:{initTokenClient:({callback})=>({
      requestAccessToken:()=>callback({access_token:'lottery-genius-test-token',expires_in:3600})
    })}}};
  });
  await page.route('https://accounts.google.com/**',route=>route.abort());
  const today='2026-12-08';
  await page.route('https://www.googleapis.com/**',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.pathname==='/upload/drive/v3/files'&&request.method()==='POST'){
      uploadBody=request.postData()||'';
      uploadAuthorization=request.headers()['authorization']||'';
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({id:'uploaded-test-backup',name:'lottery-genius-backup-test.json',mimeType:'application/json'})});
      return;
    }
    if(url.pathname==='/drive/v3/files'&&request.method()==='GET'){
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({files:[
        {id:'unrelated',name:'notes.json',mimeType:'application/json',modifiedTime:'2026-12-08T12:00:00.000Z'},
        {id:'wrong-type',name:'lottery-genius-backup-invalid.json',mimeType:'text/plain',modifiedTime:'2026-12-08T11:00:00.000Z'},
        {id:'valid-old',name:'lottery-genius-backup-old.json',mimeType:'application/json',modifiedTime:'2026-12-07T12:00:00.000Z'},
        {id:'valid-latest',name:'lottery-genius-backup-latest.json',mimeType:'application/json',modifiedTime:'2026-12-08T10:00:00.000Z'}
      ]})});
      return;
    }
    if(url.pathname==='/drive/v3/files/valid-latest'&&url.searchParams.get('alt')==='media'){
      downloadedFileId='valid-latest';
      const date=today||'2026-12-08';
      const records=[
        {id:41,type:'purchase',lottery:'dear',drawDate:date,drawTime:'1pm',drawName:'Drive Restore Test',quantity:1,unitPrice:7,amount:7,createdAt:new Date().toISOString()},
        {id:42,type:'ticket',purchaseId:41,lottery:'dear',drawDate:date,drawTime:'1pm',drawName:'Drive Restore Test',ticketIndex:1,prefix:'91',alphabet:'A',main:'76543'}
      ];
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({app:'Lottery Genius',schemaVersion:1,exportedAt:new Date().toISOString(),records})});
      return;
    }
    await route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({error:{message:'Unexpected test request '+request.url()}})});
  });
  await page.goto(origin,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>document.querySelector('.local')?.textContent.includes('On this device'));
  await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('LotteryGenius',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('records','readwrite'),store=tx.objectStore('records');
      store.add({id:1,type:'purchase',lottery:'dear',drawDate:'2026-12-08',drawTime:'1pm',drawName:'Local Drive Test',quantity:1,amount:7,createdAt:new Date().toISOString()});
      store.add({id:2,type:'ticket',purchaseId:1,lottery:'dear',drawDate:'2026-12-08',drawTime:'1pm',drawName:'Local Drive Test',ticketIndex:1,prefix:'91',alphabet:'A',main:'12345'});
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });
    db.close();
  });
  await page.locator('[data-view="backup"]').click();
  await page.locator('#drive-connect').click();
  await page.getByText('Google Drive connected for this session.').waitFor();
  await page.locator('#drive-backup').click();
  await page.waitForFunction(()=>document.querySelector('#drive-status')?.textContent.includes('Backup saved'));
  assert.match(uploadAuthorization,/Bearer lottery-genius-test-token/);
  assert.match(uploadBody,/Lottery Genius/);
  assert.match(uploadBody,/12345/);

  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#drive-restore').click();
  await page.waitForFunction(()=>document.querySelector('#ticket-count')?.textContent.trim()==='1');
  assert.equal(downloadedFileId,'valid-latest');
  assert.equal(await page.locator('#total-spent').textContent(),'₹7');
  const restored=await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('LotteryGenius',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    const tx=db.transaction('records','readonly'),req=tx.objectStore('records').getAll();
    const rows=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    db.close();return rows;
  });
  assert.deepEqual(restored.map(x=>x.id).sort((a,b)=>a-b),[41,42]);
  assert.equal(restored.find(x=>x.type==='ticket').main,'76543');
  assert.deepEqual(pageErrors,[]);
  await context.close();
});

test('browser result verification blocks incomplete data and never auto-saves OCR/manual entries', async t => {
  const browser=await chromium.launch({headless:true});
  t.after(async()=>browser.close());
  const context=await browser.newContext();
  const page=await context.newPage();
  const pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.route('https://accounts.google.com/**',route=>route.abort());
  await page.goto(origin,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>document.querySelector('.local')?.textContent.includes('On this device'));
  await page.locator('[data-view="results"]').click();
  const saveButton=page.locator('#result-form button[type="submit"]');
  assert.equal(await saveButton.isDisabled(),true,'save starts disabled until the result is complete');
  await page.locator('#first-prefix').fill('91');
  await page.locator('#first-alpha').selectOption('A');
  await page.locator('#first-main').fill('04321');
  await page.locator('#consolation-number').fill('01234');
  await page.locator('#second-numbers').fill('00001,00002,00003,00004,00005,00006,00007,00008,00009');
  await page.locator('#third-numbers').fill(Array.from({length:10},(_,i)=>String(i+1).padStart(4,'0')).join(','));
  await page.locator('#fourth-numbers').fill(Array.from({length:10},(_,i)=>String(i+11).padStart(4,'0')).join(','));
  await page.locator('#fifth-numbers').fill(Array.from({length:100},(_,i)=>String(i).padStart(4,'0')).join(','));
  await page.waitForFunction(()=>document.querySelector('#result-count-summary')?.textContent.includes('2nd prize: 9 / 10'));
  assert.equal(await saveButton.isDisabled(),true,'a missing prize number keeps save disabled');
  await page.locator('#result-form').evaluate(form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  await page.waitForFunction(()=>document.querySelector('#result-error')?.textContent.includes('2nd prize: 9 of 10'));
  const resultCount=await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('LotteryGenius',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    const tx=db.transaction('records','readonly'),req=tx.objectStore('records').getAll();
    const rows=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    db.close();return rows.filter(x=>x.type==='result').length;
  });
  assert.equal(resultCount,0,'incomplete result must not be saved');
  await page.locator('#second-numbers').fill('00001,00002,00003,00004,00005,00006,00007,00008,00009,00010');
  await page.waitForFunction(()=>document.querySelector('#result-validation')?.dataset.complete==='true');
  assert.equal(await saveButton.isDisabled(),false,'all valid required entries enable save');
  await page.locator('#second-numbers').fill('00001,00002,00003,00004,00005,00006,00007,00008,00009,00009');
  await page.waitForFunction(()=>document.querySelector('#result-count-summary')?.textContent.includes('duplicate'));
  assert.equal(await saveButton.isDisabled(),true,'a duplicate immediately disables save again');
  await page.locator('#result-form').evaluate(form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  await page.waitForFunction(()=>document.querySelector('#result-error')?.textContent.includes('duplicate'));
  assert.deepEqual(pageErrors,[]);
  await context.close();
});


test('browser image-level OCR preprocessing: rotation, deskew geometry and image-quality warnings', async t => {
  const browser = await chromium.launch({ headless:true });
  t.after(async () => browser.close());
  const page = await browser.newPage();
  await page.route('https://accounts.google.com/**', route => route.abort());
  await page.goto(origin+'/?testMode=1', { waitUntil:'networkidle' });
  const result = await page.evaluate(() => {
    const source = document.createElement('canvas');
    source.width = 1200; source.height = 1600;
    const ctx = source.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0,0,1200,1600);
    ctx.fillStyle = '#111'; ctx.font = 'bold 64px Arial';
    ctx.fillText('97B 99983', 250, 260);
    ctx.fillText('DRAW NO 62', 250, 360);
    ctx.fillText('07/12/26 6 PM', 250, 460);
    const rotated = window.__lotteryImageTest.rotateResultCanvas(source, 4);
    const quality = window.__lotteryImageTest.analyzeResultImageQuality(source);
    const dark = document.createElement('canvas');
    dark.width = 320; dark.height = 480;
    const darkCtx = dark.getContext('2d');
    darkCtx.fillStyle = '#050505'; darkCtx.fillRect(0,0,320,480);
    const darkQuality = window.__lotteryImageTest.analyzeResultImageQuality(dark);
    return {
      source: [source.width,source.height],
      rotated: [rotated.width,rotated.height],
      qualityWarnings: quality.warnings,
      darkWarnings: darkQuality.warnings
    };
  });
  assert.deepEqual(result.source,[1200,1600]);
  assert.ok(result.rotated[0] > 1200 && result.rotated[1] > 1600);
  assert.ok(Array.isArray(result.qualityWarnings));
  assert.ok(result.darkWarnings.some(w => /dark|contrast|resolution/i.test(w)));
});


test('browser perspective correction rectifies a trapezoidal poster and rejects invalid corners', async t => {
  const browser = await chromium.launch({ headless:true });
  t.after(async () => browser.close());
  const page = await browser.newPage();
  await page.goto(origin+'/?testMode=1', { waitUntil:'networkidle' });
  const result = await page.evaluate(() => {
    const source=document.createElement('canvas');source.width=600;source.height=800;
    const ctx=source.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,600,800);
    ctx.fillStyle='#000';ctx.font='bold 54px Arial';ctx.fillText('97B 99983',160,250);
    ctx.fillStyle='#d00';ctx.fillRect(100,100,400,4);ctx.fillRect(100,696,400,4);
    const points=[{x:90,y:70},{x:520,y:110},{x:490,y:735},{x:65,y:690}];
    const warped=window.__lotteryImageTest.warpPerspectiveCanvas(source,points);
    const pixels=warped.getContext('2d').getImageData(0,0,warped.width,warped.height).data;
    let nonWhite=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]<245||pixels[i+1]<245||pixels[i+2]<245)nonWhite++;
    let invalidRejected=false;try{window.__lotteryImageTest.warpPerspectiveCanvas(source,[points[0],points[1],points[2]])}catch{invalidRejected=true}
    let crossedRejected=false;try{window.__lotteryImageTest.warpPerspectiveCanvas(source,[points[0],points[2],points[1],points[3]])}catch{crossedRejected=true}
    return {width:warped.width,height:warped.height,nonWhite,invalidRejected,crossedRejected};
  });
  assert.ok(result.width>=400 && result.height>=600);
  assert.ok(result.nonWhite>100);
  assert.equal(result.invalidRejected,true);
  assert.equal(result.crossedRejected,true);
});


test('OCR integration: incomplete prize extraction stays a review-only draft', async t => {
  const browser = await chromium.launch({ headless:true });
  t.after(async () => browser.close());
  const page = await browser.newPage();
  await page.addInitScript(() => {
    let calls=0;
    const second = '11282 56117 56771 63663 67517\n69535 74993 78567 93051 93773';
    const third = '0772 1025 1890 4568 4895\n5873 6575 7886 8746 8893';
    const fourth = '0167 0234 0270 1035 1918\n4198 7073 8082 9771 9816';
    const fifth = Array.from({length:99},(_,i)=>String(i+1).padStart(4,'0')).join(' ');
    const header = 'DEAR RISE MONDAY\nDRAW NO 58\nDATE 07/12/2026\nDRAW TIME 1 PM\n99A 25246';
    window.__mockOcr = {calls:0};
    window.Tesseract = { createWorker: async () => ({
      setParameters: async () => {},
      recognize: async () => {
        const n=++calls;window.__mockOcr.calls=calls;
        let text=header;
        if(n>=16&&n<=17)text=second;
        else if(n>=18&&n<=19)text=third;
        else if(n>=20&&n<=21)text=fourth;
        else if(n>=22)text=fifth;
        return {data:{text}};
      },
      terminate: async () => {}
    })};
  });
  await page.goto(origin+'/?testMode=1', {waitUntil:'networkidle'});
  await page.locator('[data-view="results"]').click();
  assert.equal(await page.locator('#result-camera').getAttribute('accept'),'image/*');
  assert.equal(await page.locator('#result-camera').getAttribute('capture'),'environment');
  assert.equal(await page.locator('#result-photo').getAttribute('accept'),'image/*');
  assert.equal(await page.locator('#result-photo').getAttribute('capture'),null);
  await page.evaluate(async () => {
    const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=1600;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='#111';ctx.font='bold 52px Arial';ctx.fillText('DEAR RISE MONDAY',80,120);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const file=new File([blob],'synthetic-result.png',{type:'image/png'});
    const transfer=new DataTransfer();transfer.items.add(file);
    const input=document.querySelector('#result-photo');input.files=transfer.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.locator('#scan-result-photo').click();
  await page.waitForFunction(() => document.querySelector('#result-ocr-status')?.textContent.includes('Nothing has been saved.'));
  assert.match(await page.locator('#result-ocr-status').innerText(),/Review required/);
  assert.match(await page.locator('#result-count-summary').innerText(),/5th prize: 99 \/ 100/);
  assert.equal(await page.locator('#first-prefix').inputValue(),'99');
  assert.equal(await page.locator('#first-alpha').inputValue(),'A');
  assert.equal(await page.locator('#first-main').inputValue(),'25246');
  assert.equal((await page.locator('#fifth-numbers').inputValue()).split(',').length,99);
  assert.equal(await page.locator('#result-form button[type="submit"]').count(),1);
  assert.equal(await page.evaluate(()=>window.__mockOcr.calls),23);
  const savedResults=await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('LotteryGenius',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    const tx=db.transaction('records','readonly'),req=tx.objectStore('records').getAll();
    const rows=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    db.close();return rows.filter(x=>x.type==='result').length;
  });
  assert.equal(savedResults,0,'OCR must never save a draw result without explicit user submission');
});


test('mobile viewport: camera and gallery selection controls are usable and preserve the selected source', async t => {
  const browser = await chromium.launch({headless:true});
  t.after(async()=>browser.close());
  const context = await browser.newContext({
    viewport:{width:390,height:844},
    screen:{width:390,height:844},
    deviceScaleFactor:2,
    isMobile:true,
    hasTouch:true
  });
  const page=await context.newPage();
  await page.goto(origin,{waitUntil:'networkidle'});
  await page.locator('[data-view="results"]').click();
  await page.locator('#result-camera-btn').scrollIntoViewIfNeeded();
  const layout=await page.evaluate(()=>({
    viewport:document.documentElement.clientWidth,
    page:document.documentElement.scrollWidth,
    cameraVisible:!!document.querySelector('#result-camera-btn')?.getClientRects().length,
    galleryVisible:!!document.querySelector('#result-file-btn')?.getClientRects().length
  }));
  assert.equal(layout.page<=layout.viewport,true,'results screen must not overflow horizontally on a 390px mobile viewport');
  assert.equal(layout.cameraVisible,true);
  assert.equal(layout.galleryVisible,true);
  await page.evaluate(()=>{
    window.__pickerClicks=[];
    const original=HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click=function(){window.__pickerClicks.push(this.id);};
    window.__restoreInputClick=()=>HTMLInputElement.prototype.click=original;
  });
  await page.locator('#result-camera-btn').click();
  await page.locator('#result-file-btn').click();
  assert.deepEqual(await page.evaluate(()=>window.__pickerClicks),['result-camera','result-photo']);
  await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=1600;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,1200,1600);
    ctx.fillStyle='#111';ctx.font='bold 52px Arial';ctx.fillText('DEAR MONDAY',80,120);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const transfer=new DataTransfer();transfer.items.add(new File([blob],'mobile-gallery-test.png',{type:'image/png'}));
    const input=document.querySelector('#result-photo');input.files=transfer.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  assert.match(await page.locator('#result-ocr-status').innerText(),/Selected: mobile-gallery-test.png/);
  assert.equal(await page.locator('#result-ocr-status').getAttribute('data-selected-input'),'result-photo');
  await page.evaluate(()=>window.__restoreInputClick?.());
});
