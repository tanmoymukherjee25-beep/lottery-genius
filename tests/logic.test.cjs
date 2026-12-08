const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('app.js', 'utf8');
require('fake-indexeddb/auto');

function extractFunction(name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `Missing ${name} in app.js`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}') depth--;
    if (depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`Unclosed function ${name}`);
}

const VERSION = 1;
const getTicketPrize = new Function(`${extractFunction('getTicketPrize')}; return getTicketPrize;`)();
const getTicketOutcome = new Function(`${extractFunction('getTicketPrize')}\n${extractFunction('getTicketOutcome')}; return getTicketOutcome;`)();
const validateBackup = new Function('VERSION', `${extractFunction('validateBackup')}; return validateBackup;`)(VERSION);

test('1st prize requires prefix, alphabet and all five digits', () => {
  const result = { firstPrize:{prefix:'82',alphabet:'J',main:'04321'}, secondNumbers:[],thirdNumbers:[],fourthNumbers:[],fifthNumbers:[] };
  assert.equal(getTicketPrize({prefix:'82',alphabet:'J',main:'04321'},result).name,'1st Prize');
  assert.equal(getTicketPrize({prefix:'82',alphabet:'H',main:'04321'},result),null);
  assert.equal(getTicketPrize({prefix:'83',alphabet:'J',main:'04321'},result),null);
});

test('2nd prize matches full main number regardless of prefix/alphabet', () => {
  const result={firstPrize:{prefix:'82',alphabet:'J',main:'11111'},secondNumbers:['04321'],thirdNumbers:[],fourthNumbers:[],fifthNumbers:[]};
  assert.equal(getTicketPrize({prefix:'91',alphabet:'A',main:'04321'},result).name,'2nd Prize');
});

test('3rd, 4th and 5th prizes match final four digits with correct precedence', () => {
  const base={firstPrize:{prefix:'82',alphabet:'J',main:'11111'},secondNumbers:[]};
  const ticket={prefix:'00',alphabet:'A',main:'04321'};
  assert.equal(getTicketPrize(ticket,{...base,thirdNumbers:['4321'],fourthNumbers:['4321'],fifthNumbers:['4321']}).name,'3rd Prize');
  assert.equal(getTicketPrize(ticket,{...base,thirdNumbers:[],fourthNumbers:['4321'],fifthNumbers:['4321']}).name,'4th Prize');
  assert.equal(getTicketPrize(ticket,{...base,thirdNumbers:[],fourthNumbers:[],fifthNumbers:['4321']}).name,'5th Prize');
});


test('consolation uses explicit consolation number and falls back for legacy results', () => {
  const ticket={prefix:'91',alphabet:'A',main:'77777'};
  const base={firstPrize:{prefix:'82',alphabet:'J',main:'11111'},secondNumbers:[],thirdNumbers:[],fourthNumbers:[],fifthNumbers:[]};
  assert.deepEqual(getTicketOutcome(ticket,{...base,consolationNumber:'77777'}),{name:'Consolation',amount:1000});
  assert.equal(getTicketOutcome(ticket,{...base,consolationNumber:'88888'}),null);
  assert.deepEqual(getTicketOutcome(ticket,base),null);
  const legacyTicket={...ticket,main:'11111'};
  assert.deepEqual(getTicketOutcome(legacyTicket,base),{name:'Consolation',amount:1000});
  const explicitFirst={...base,consolationNumber:'77777',firstPrize:{prefix:'91',alphabet:'A',main:'77777'}};
  assert.deepEqual(getTicketOutcome(ticket,explicitFirst),{name:'1st Prize',amount:10000000});
});

test('backup accepts valid records and rejects malformed or unsafe record IDs', () => {
  const valid={app:'Lottery Genius',schemaVersion:1,records:[{id:1,type:'purchase'},{id:2,type:'ticket'},{id:3,type:'result'},{id:4,type:'alert'}]};
  assert.equal(validateBackup(valid),valid.records);
  const invalid=[
    [{id:1,type:'purchase'},{id:1,type:'ticket'}],
    [{id:1,type:'unknown'}],
    [{id:0,type:'ticket'}],
    [{id:-1,type:'ticket'}],
    [{id:1.5,type:'ticket'}],
    [{id:Number.MAX_SAFE_INTEGER+1,type:'ticket'}],
    [{type:'ticket'}],
    [null]
  ];
  for (const records of invalid) assert.throws(()=>validateBackup({...valid,records}));
  assert.throws(()=>validateBackup({...valid,schemaVersion:99}));
  assert.throws(()=>validateBackup({...valid,app:'Other App'}));
});


test('purchase edit and delete paths clean alerts linked to replaced ticket IDs', () => {
  const helper = extractFunction('writePurchaseRecords');
  const deletion = extractFunction('deletePurchaseRecords');
  assert.match(helper, /oldIds=new Set\(oldTickets\.map\(r=>r\.id\)\)/);
  assert.match(helper, /r\.type==="alert"&&oldIds\.has\(r\.ticketId\)/);
  assert.match(deletion, /ticketIds=new Set\(linked\.map\(r=>r\.id\)\)/);
  assert.match(deletion, /r\.type==="alert"&&ticketIds\.has\(r\.ticketId\)/);
});

test('history uses the shared prize and consolation outcome resolver', () => {
  assert.match(source, /const p=getTicketOutcome\(t,r\);return \{ticket:t,checked:true,prize:p\};/);
});




test('section OCR recovers five-number rows when prize labels are merged into the left edge', () => {
  const second = [
    '72                1128256117567716366367517',
    'A      9         6953574993785679305193773'
  ].join('\n');
  const third = [
    '3             07721025189045684895',
    'XS         58736575788687468893'
  ].join('\n');
  const fourth = [
    'G2507   01670234027010351918',
    'X2O0   41987073808297719816'
  ].join('\n');
  assert.deepEqual(extractOcrFixedWidthRows(second,5,5), [
    '11282','56117','56771','63663','67517',
    '69535','74993','78567','93051','93773'
  ]);
  assert.deepEqual(extractOcrFixedWidthRows(third,4,5), [
    '0772','1025','1890','4568','4895',
    '5873','6575','7886','8746','8893'
  ]);
  assert.deepEqual(extractOcrFixedWidthRows(fourth,4,5), [
    '0167','0234','0270','1035','1918',
    '4198','7073','8082','9771','9816'
  ]);
});

test('Android-style noisy OCR rows from the Sikkim poster retain all prize values', () => {
  const second = [
    'VONSFPMCAMOUNTTONWICEWWOVVEEEVUUIFIIOUYANOMANITYVUGWUIVITPNU',
    '72 1128256117567716366367517',
    'A 2 6953574993785679305193773'
  ].join('\\n');
  const third = [
    'SYY 07721025189045684895',
    '58736575788687468893'
  ].join('\\n');
  const fourth = [
    'A 2EO 01670234027010351918',
    '2950 41987073808297719816'
  ].join('\\n');
  assert.deepEqual(extractOcrFixedWidthRows(second,5,5), [
    '11282','56117','56771','63663','67517',
    '69535','74993','78567','93051','93773'
  ]);
  assert.deepEqual(extractOcrFixedWidthRows(third,4,5), [
    '0772','1025','1890','4568','4895',
    '5873','6575','7886','8746','8893'
  ]);
  assert.deepEqual(extractOcrFixedWidthRows(fourth,4,5), [
    '0167','0234','0270','1035','1918',
    '4198','7073','8082','9771','9816'
  ]);
});

test('section OCR accepts individually separated values and preserves duplicate readings', () => {
  const text = '0073\n1340\n2058\n2529\n3472';
  assert.deepEqual(extractOcrFixedWidthRows(text,4,5), ['0073','1340','2058','2529','3472']);
  assert.deepEqual(extractOcrFixedWidthRows('0073 1340 0073',4,5), ['0073','1340','0073']);
});

const extractOcrNumberList = new Function(`${extractFunction("extractOcrNumberList")}; return extractOcrNumberList;`)();
const resultOcrDigits = new Function(`${extractFunction("extractOcrNumberList")}\n${extractFunction("resultOcrDigits")}; return resultOcrDigits;`)();

test('result OCR parser preserves leading zeroes and reads draw metadata', () => {
  const ocr = [
    'DRAW NO: 57',
    'DATE: 07/12/2026',
    'TIME: 8:00 PM',
    '1ST PRIZE',
    '91A04321',
    'CONSOLATION',
    '01234',
    '2ND PRIZE',
    '00001 00002 00003 00004 00005 00006 00007 00008 00009 00010',
    '3RD PRIZE',
    '1001 1002 1003 1004 1005 1006 1007 1008 1009 1010',
    '4TH PRIZE',
    '2001 2002 2003 2004 2005 2006 2007 2008 2009 2010',
    '5TH PRIZE',
    Array.from({length:100},(_,i)=>String(i).padStart(4,'0')).join(' ')
  ].join('\n');
  const parsed = resultOcrDigits(ocr);
  assert.deepEqual(parsed.first,{prefix:'91',alphabet:'A',main:'04321'});
  assert.equal(parsed.consolationNumber,'01234');
  assert.equal(parsed.drawNumber,'57');
  assert.equal(parsed.drawDate,'2026-12-07');
  assert.equal(parsed.drawTime,'8pm');
  assert.equal(parsed.second[0],'00001');
  assert.equal(parsed.second.length,10);
  assert.equal(parsed.third.length,10);
  assert.equal(parsed.fourth.length,10);
  assert.equal(parsed.fifth.length,100);
});

test('editing a result to another draw removes alerts from the old draw in the save transaction', () => {
  assert.match(source, /existingResult=existingId\?all\.find\(r=>r\.type==="result"&&r\.id===Number\(existingId\)\):null/);
  assert.match(source, /oldKey!==newKey/);
  assert.match(source, /x\.type==="alert"&&x\.drawKey===oldKey/);
});

test('official draw schedule and ticket quantity rules remain intact', () => {
  assert.match(source, /const QUANTITIES=\[5,10,20,25,30,50,100,200\]/);
  assert.match(source, /const DEAR_1=\["Rise Monday","Shine Tuesday","Spark Wednesday","Star Thursday","Victory Friday","Vision Saturday","Wish Sunday"\]/);
  assert.match(source, /const DEAR_8=\["Clover Monday","Destiny Tuesday","Dream Wednesday","Lucky Thursday","Horizon Friday","Fortunate Saturday","Lucky Sunday"\]/);
  assert.match(source, /function alphabetsFor\(q,group\)/);
  assert.match(source, /function allowedGroup\(q\)/);
});

test('winning alerts are restricted to current-day eligible 1st and 2nd prize tickets', () => {
  const alertFn = extractFunction('syncWinningAlerts');
  assert.match(alertFn, /result\.drawDate===localDate\(\)/);
  assert.match(alertFn, /resultSavedAt>=drawAt/);
  assert.match(alertFn, /purchasedAt>drawAt/);
  assert.match(alertFn, /\["1st Prize","2nd Prize"\]\.includes\(prize\.name\)/);
});

test('result saving enforces the official lottery draw-time schedule', () => {
  const saveResult = extractFunction('saveResult');
  assert.match(saveResult, /lottery==="dear"&&!\["1pm","8pm"\]\.includes\(drawTime\)/);
  assert.match(saveResult, /lottery==="sikkim"&&drawTime!=="6pm"/);
});

test('result OCR accepts supported PM draw times and rejects AM lookalikes', () => {
  const parse = text => resultOcrDigits(text).drawTime;
  assert.equal(parse('DRAW TIME: 1:00 PM'), '1pm');
  assert.equal(parse('TIME: 6 PM'), '6pm');
  assert.equal(parse('TIME: 8:00 PM'), '8pm');
  assert.equal(parse('TIME: 1:00 AM'), '');
  assert.equal(parse('TIME: 6 AM'), '');
});

test('result OCR accepts common separators in the 1st-prize ticket serial', () => {
  const parsed = resultOcrDigits('1ST PRIZE\n91-A-04321');
  assert.deepEqual(parsed.first, {prefix:'91', alphabet:'A', main:'04321'});
});


const selectLatestBackupFile = new Function(`${extractFunction('selectLatestBackupFile')}; return selectLatestBackupFile;`)();

test('Google Drive restore selects only the latest Lottery Genius JSON backup', () => {
  const files = [
    {id:'unrelated',name:'other-app-backup.json',mimeType:'application/json',modifiedTime:'2026-12-08T23:59:00Z'},
    {id:'wrong-type',name:'lottery-genius-backup-old.txt',mimeType:'text/plain',modifiedTime:'2026-12-08T23:58:00Z'},
    {id:'bad-date',name:'lottery-genius-backup-invalid-date.json',mimeType:'application/json',modifiedTime:'not-a-date'},
    {id:'older',name:'lottery-genius-backup-older.json',mimeType:'application/json',modifiedTime:'2026-12-07T10:00:00Z'},
    {id:'latest',name:'lottery-genius-backup-latest.json',mimeType:'application/json',modifiedTime:'2026-12-08T10:00:00Z'}
  ];
  assert.equal(selectLatestBackupFile(files).id, 'latest');
  assert.equal(selectLatestBackupFile([{id:'x',name:'other.json'}]), null);
  assert.equal(selectLatestBackupFile(null), null);
});


const putAll = new Function('database','STORE', `${extractFunction("putAll")}; return putAll;`);
function makeFakeDatabase(initialRecords, failOnPut = false) {
  let records = initialRecords.map(record => ({...record}));
  const db = {
    transaction(_storeName, mode) {
      assert.equal(mode, 'readwrite');
      const tx = { oncomplete:null, onerror:null, onabort:null, error:null };
      let pending = records.map(record => ({...record}));
      let shouldAbort = false;
      const store = {
        clear() { pending = []; },
        put(record) {
          if (failOnPut && record.failRestore) { shouldAbort = true; tx.error = new Error('Simulated storage failure'); return; }
          const index = pending.findIndex(item => item.id === record.id);
          if (index >= 0) pending[index] = {...record}; else pending.push({...record});
        }
      };
      tx.objectStore = () => store;
      setTimeout(() => {
        if (shouldAbort) { if (tx.onabort) tx.onabort(); }
        else { records = pending; if (tx.oncomplete) tx.oncomplete(); }
      }, 0);
      return tx;
    },
    read() { return records.map(record => ({...record})); }
  };
  return db;
}

test('putAll atomically replaces the existing record set on transaction completion', async () => {
  const db = makeFakeDatabase([{id:1,type:'purchase'}]);
  const restore = putAll(db, 'records');
  await restore([{id:8,type:'ticket'},{id:9,type:'result'}]);
  assert.deepEqual(db.read(), [{id:8,type:'ticket'},{id:9,type:'result'}]);
});

test('putAll rejects an aborted restore and preserves the previous record set', async () => {
  const before = [{id:1,type:'purchase'}];
  const db = makeFakeDatabase(before, true);
  const restore = putAll(db, 'records');
  await assert.rejects(restore([{id:8,type:'ticket',failRestore:true}]), /Simulated storage failure/);
  assert.deepEqual(db.read(), before);
});


test('purchase save requires exact ticket rows and delegates all writes to one transaction helper', () => {
  const savePurchase = extractFunction('savePurchase');
  const helper = extractFunction('writePurchaseRecords');
  assert.match(savePurchase, /if\(rows\.length!==q\)/);
  assert.match(savePurchase, /database\.transaction\(STORE,"readwrite"\)/);
  assert.match(savePurchase, /writePurchaseRecords\(store,purchase,tickets,editing\?\.id\|\|null\)/);
  assert.match(helper, /const request=store\.add\(purchase\)/);
  assert.match(helper, /request\.onsuccess=\(\)=>\{/);
  assert.match(helper, /tickets\.forEach/);
});

test('result edits preserve the result record ID and original creation timestamp', () => {
  const saveResult = extractFunction('saveResult');
  const helper = extractFunction('writeResultRecord');
  assert.match(saveResult, /writeResultRecord\(store,result,existingResult\)/);
  assert.match(saveResult, /createdAt:existingResult\?\.createdAt\|\|new Date\(\)\.toISOString\(\)/);
  assert.match(helper, /result\.id=Number\(existingResult\.id\)/);
  assert.match(helper, /store\.put\(result\)/);
  assert.match(helper, /store\.add\(result\)/);
  assert.doesNotMatch(saveResult, /store\.delete\(Number\(existingId\)\)/);
});

test('winning-alert eligibility uses the result last-updated timestamp', () => {
  const alertFn = extractFunction('syncWinningAlerts');
  assert.match(alertFn, /Date\.parse\(result\.updatedAt\|\|result\.createdAt\|\|""\)/);
});

test('result deletion delegates exact-draw cleanup to a transaction helper', () => {
  const deleteHandler = source.slice(source.indexOf('host.querySelectorAll("[data-delete-result]")'), source.indexOf('\n}\n\nfunction resultOcrDigits'));
  const helper = extractFunction('deleteResultRecords');
  assert.match(deleteHandler, /database\.transaction\(STORE,"readwrite"\)/);
  assert.match(deleteHandler, /deleteResultRecords\(store,id,drawKey,req\.result\)/);
  assert.match(deleteHandler, /tx\.oncomplete=resolve/);
  assert.match(helper, /x\.id===Number\(resultId\)\|\|\(x\.type==="alert"&&x\.drawKey===drawKey\)/);
});


const writePurchaseRecords = new Function(extractFunction('writePurchaseRecords') + '; return writePurchaseRecords;')();
const deletePurchaseRecords = new Function(extractFunction('deletePurchaseRecords') + '; return deletePurchaseRecords;')();
const writeResultRecord = new Function(extractFunction('writeResultRecord') + '; return writeResultRecord;')();
const deleteResultRecords = new Function(extractFunction('deleteResultRecords') + '; return deleteResultRecords;')();

let transactionDbCounter = 0;
async function createTransactionDb(t) {
  const name = 'lottery-genius-transaction-test-' + (++transactionDbCounter);
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => {
    const store = request.result.createObjectStore('records', {keyPath:'id', autoIncrement:true});
    store.createIndex('uniqueSerial', 'uniqueSerial', {unique:true});
  };
  const db = await new Promise((resolve,reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  t.after(async () => {
    db.close();
    await new Promise(resolve => {
      const deletion = indexedDB.deleteDatabase(name);
      deletion.onsuccess = deletion.onerror = deletion.onblocked = () => resolve();
    });
  });
  return db;
}
async function idbTransaction(db, callback) {
  const tx = db.transaction('records','readwrite');
  callback(tx.objectStore('records'));
  await new Promise((resolve,reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}
async function readIdbRecords(db) {
  const tx = db.transaction('records','readonly'), request = tx.objectStore('records').getAll();
  return new Promise((resolve,reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
const purchaseRecord = (extra={}) => ({type:'purchase',lottery:'dear',drawDate:'2026-12-08',drawTime:'1pm',drawName:'Rise Monday',quantity:5,amount:35,createdAt:'2026-12-08T01:00:00.000Z',...extra});
const ticketRecords = (purchaseId,serials) => serials.map((uniqueSerial,index)=>({type:'ticket',lottery:'dear',drawDate:'2026-12-08',drawTime:'1pm',drawName:'Rise Monday',ticketIndex:index+1,prefix:'91',alphabet:'A',main:String(index+1).padStart(5,'0'),uniqueSerial}));
const alertRecord = (ticketId,drawKey='dear|2026-12-08|1pm') => ({type:'alert',ticketId,drawKey,read:false});

test('real IndexedDB transaction commits purchase and every ticket together', async t => {
  const db = await createTransactionDb(t);
  await idbTransaction(db,store => writePurchaseRecords(store,purchaseRecord(),ticketRecords(undefined,['a','b','c','d','e'])));
  const rows = await readIdbRecords(db);
  assert.equal(rows.filter(x=>x.type==='purchase').length,1);
  assert.equal(rows.filter(x=>x.type==='ticket').length,5);
  assert.ok(rows.filter(x=>x.type==='ticket').every(x=>x.purchaseId===rows.find(y=>y.type==='purchase').id));
});

test('real IndexedDB abort rolls back purchase creation when a ticket insert fails', async t => {
  const db = await createTransactionDb(t);
  await assert.rejects(idbTransaction(db,store => writePurchaseRecords(store,purchaseRecord(),ticketRecords(undefined,['duplicate','duplicate']))));
  assert.deepEqual(await readIdbRecords(db),[]);
});

test('real IndexedDB transaction replaces purchase tickets and only their linked alerts', async t => {
  const db = await createTransactionDb(t);
  await idbTransaction(db,store => {
    store.add(purchaseRecord());
    store.add({...ticketRecords(1,['old-a'])[0],id:2,purchaseId:1});
    store.add({...ticketRecords(1,['old-b'])[0],id:3,purchaseId:1});
    store.add({...alertRecord(2),id:4});
    store.add({...alertRecord(3),id:5});
    store.add({...alertRecord(999,'other|draw|8pm'),id:6});
  });
  const existing = (await readIdbRecords(db)).find(x=>x.type==='purchase');
  await idbTransaction(db,store => writePurchaseRecords(store,purchaseRecord({id:existing.id,quantity:5}),ticketRecords(existing.id,['new-a','new-b','new-c','new-d','new-e']),existing.id));
  const rows = await readIdbRecords(db);
  assert.equal(rows.filter(x=>x.type==='purchase').length,1);
  assert.equal(rows.filter(x=>x.type==='ticket').length,5);
  assert.equal(rows.filter(x=>x.type==='alert'&&x.drawKey==='dear|2026-12-08|1pm').length,0);
  assert.equal(rows.filter(x=>x.type==='alert'&&x.drawKey==='other|draw|8pm').length,1);
});

test('real IndexedDB abort preserves old purchase, tickets and alerts when an edit fails', async t => {
  const db = await createTransactionDb(t);
  await idbTransaction(db,store => {
    store.add(purchaseRecord());
    store.add({...ticketRecords(1,['old'])[0],id:2,purchaseId:1});
    store.add({...alertRecord(2),id:3});
  });
  const before = await readIdbRecords(db);
  await assert.rejects(idbTransaction(db,store => writePurchaseRecords(store,purchaseRecord({id:1,amount:35}),ticketRecords(1,['duplicate','duplicate']),1)));
  assert.deepEqual(await readIdbRecords(db),before);
});

test('purchase deletion removes only its purchase, tickets and ticket-linked alerts', async t => {
  const db = await createTransactionDb(t);
  await idbTransaction(db,store => {
    store.add(purchaseRecord());
    store.add({...ticketRecords(1,['owned'])[0],id:2,purchaseId:1});
    store.add({...alertRecord(2),id:3});
    store.add({...alertRecord(700,'other|draw|8pm'),id:4});
    store.add(purchaseRecord({id:5,drawDate:'2026-12-09',drawName:'Other draw'}));
  });
  await idbTransaction(db,store => {
    const request=store.getAll();
    request.onsuccess=()=>deletePurchaseRecords(store,1,request.result);
  });
  const rows=await readIdbRecords(db);
  assert.deepEqual(rows.map(x=>x.id).sort((a,b)=>a-b),[4,5]);
});

test('result edit keeps its ID and removes old-draw alerts in the same transaction', async t => {
  const db=await createTransactionDb(t);
  await idbTransaction(db,store=>{
    store.add({id:1,type:'result',lottery:'dear',drawDate:'2026-12-07',drawTime:'8pm',drawName:'Old draw'});
    store.add({...alertRecord(2,'dear|2026-12-07|8pm'),id:2});
    store.add({...alertRecord(3,'dear|2026-12-08|1pm'),id:3});
  });
  const old=(await readIdbRecords(db)).find(x=>x.type==='result');
  await idbTransaction(db,store=>writeResultRecord(store,{type:'result',lottery:'dear',drawDate:'2026-12-08',drawTime:'1pm',drawName:'New draw'},old));
  const rows=await readIdbRecords(db);
  assert.equal(rows.filter(x=>x.type==='result').length,1);
  assert.equal(rows.find(x=>x.type==='result').id,1);
  assert.equal(rows.find(x=>x.type==='result').drawName,'New draw');
  assert.equal(rows.filter(x=>x.type==='alert'&&x.drawKey==='dear|2026-12-07|8pm').length,0);
  assert.equal(rows.filter(x=>x.type==='alert'&&x.drawKey==='dear|2026-12-08|1pm').length,1);
});

test('real IndexedDB abort rolls back result edit and old-alert cleanup together', async t => {
  const db=await createTransactionDb(t);
  await idbTransaction(db,store=>{
    store.add({id:1,type:'result',lottery:'dear',drawDate:'2026-12-07',drawTime:'8pm',drawName:'Old draw'});
    store.add({...alertRecord(2,'dear|2026-12-07|8pm'),id:2});
    store.add({id:3,type:'purchase',uniqueSerial:'collision'});
  });
  const before=await readIdbRecords(db),old=before.find(x=>x.type==='result');
  await assert.rejects(idbTransaction(db,store=>writeResultRecord(store,{type:'result',lottery:'dear',drawDate:'2026-12-08',drawTime:'1pm',drawName:'Bad edit',uniqueSerial:'collision'},old)));
  assert.deepEqual(await readIdbRecords(db),before);
});

test('result deletion removes only the selected result and its matching draw alerts', async t => {
  const db=await createTransactionDb(t);
  await idbTransaction(db,store=>{
    store.add({id:1,type:'result',lottery:'dear',drawDate:'2026-12-08',drawTime:'1pm'});
    store.add({...alertRecord(2,'dear|2026-12-08|1pm'),id:2});
    store.add({id:3,type:'result',lottery:'sikkim',drawDate:'2026-12-08',drawTime:'6pm'});
    store.add({...alertRecord(4,'sikkim|2026-12-08|6pm'),id:4});
  });
  await idbTransaction(db,store=>{
    const request=store.getAll();
    request.onsuccess=()=>deleteResultRecords(store,1,'dear|2026-12-08|1pm',request.result);
  });
  const rows=await readIdbRecords(db);
  assert.deepEqual(rows.map(x=>x.id).sort((a,b)=>a-b),[3,4]);
});


test('real IndexedDB restore commits a complete replacement record set', async t => {
  const db=await createTransactionDb(t);
  await idbTransaction(db,store=>store.add({id:1,type:'purchase'}));
  const realPutAll=new Function('database','STORE',extractFunction('putAll')+'; return putAll;')(db,'records');
  await realPutAll([{id:8,type:'ticket'},{id:9,type:'result'}]);
  assert.deepEqual((await readIdbRecords(db)).map(x=>x.id).sort((a,b)=>a-b),[8,9]);
});

test('real IndexedDB restore abort preserves the original data after a constraint failure', async t => {
  const db=await createTransactionDb(t);
  await idbTransaction(db,store=>store.add({id:1,type:'purchase',uniqueSerial:'kept'}));
  const realPutAll=new Function('database','STORE',extractFunction('putAll')+'; return putAll;')(db,'records');
  await assert.rejects(realPutAll([{id:8,type:'ticket',uniqueSerial:'duplicate'},{id:9,type:'result',uniqueSerial:'duplicate'}]));
  assert.deepEqual(await readIdbRecords(db),[{id:1,type:'purchase',uniqueSerial:'kept'}]);
});

test('stale purchase edit aborts instead of recreating a deleted purchase', async t => {
  const db=await createTransactionDb(t);
  await assert.rejects(idbTransaction(db,store=>writePurchaseRecords(store,purchaseRecord({id:77}),ticketRecords(77,['x','y','z','u','v']),77)));
  assert.deepEqual(await readIdbRecords(db),[]);
});

test('stale result edit is rejected before a write transaction is opened', () => {
  const saveResult=extractFunction('saveResult');
  assert.match(saveResult,/if\(existingId&&!existingResult\)throw Error\("This saved result no longer exists\./);
});


test('fifth-prize OCR crop parses 100 numbers even when its heading is outside the crop', () => {
  const crop=Array.from({length:100},(_,i)=>String(i).padStart(4,'0')).join('\n');
  const numbers=extractOcrNumberList(crop,4);
  assert.equal(numbers.length,100);
  assert.equal(numbers[0],'0000');
  assert.equal(numbers[99],'0099');
});

test('OCR prize parser excludes explicitly labelled prize payout and preserves winning numbers', () => {
  const parsed=resultOcrDigits([
    '2ND PRIZE ₹10,000',
    '00001 00002 00003 00004 00005',
    '00006 00007 00008 00009 00010',
    '3RD PRIZE ₹500',
    '1001 1002 1003 1004 1005 1006 1007 1008 1009 1010'
  ].join('\n'));
  assert.equal(parsed.second.length,10);
  assert.deepEqual(parsed.second,['00001','00002','00003','00004','00005','00006','00007','00008','00009','00010']);
  assert.equal(parsed.third.length,10);
});

test('standalone OCR number extraction normalises OCR O to zero and removes duplicates', () => {
  assert.deepEqual(extractOcrNumberList('O001 0002 0002 0003',4),['0001','0002','0003']);
});


test('result OCR rejects impossible calendar dates and accepts valid leap days', () => {
  assert.equal(resultOcrDigits('DATE: 31/02/2026').drawDate,'');
  assert.equal(resultOcrDigits('DATE: 29/02/2025').drawDate,'');
  assert.equal(resultOcrDigits('DATE: 29/02/2024').drawDate,'2024-02-29');
});

const assessResultCompleteness = new Function('ALPHABETS', `${extractFunction('assessResultCompleteness')}; return assessResultCompleteness;`)(['A','B','C','D','E','G','H','J','K','L']);
const parseNumbers = new Function(`${extractFunction('parseNumbers')}; return parseNumbers;`)();

function completeResultFields(overrides={}) {
  return {
    lottery:'dear',drawDate:'2026-12-08',drawTime:'1pm',
    firstPrefix:'91',firstAlphabet:'A',firstMain:'04321',consolation:'01234',
    second:Array.from({length:10},(_,i)=>String(i+1).padStart(5,'0')).join(','),
    third:Array.from({length:10},(_,i)=>String(i+1).padStart(4,'0')).join(','),
    fourth:Array.from({length:10},(_,i)=>String(i+11).padStart(4,'0')).join(','),
    fifth:Array.from({length:100},(_,i)=>String(i).padStart(4,'0')).join(','),
    ...overrides
  };
}

test('blank first-prize fields are reported as missing, not as a malformed serial', () => {
  const result=assessResultCompleteness(completeResultFields({firstPrefix:'',firstMain:''}));
  const first=result.sections[0];
  assert.equal(first.count,0);
  assert.equal(first.expected,1);
  assert.deepEqual(first.issues,['0 of 1']);
  assert.equal(first.complete,false);
});

test('result completeness accepts exact required sections and leading zeroes', () => {
  const result=assessResultCompleteness(completeResultFields());
  assert.equal(result.complete,true);
  assert.deepEqual(result.issues,[]);
  assert.equal(result.sections[5].count,100);
});

test('result completeness reports missing, extra, malformed and duplicate prize numbers', () => {
  const fields=completeResultFields({
    second:'00001,00002,00003,00004,00005,00006,00007,00008,00009',
    third:'1001,1002,1003,1004,1005,1006,1007,1008,1009,1010,1011',
    fourth:'2001,2002,2003,2004,2005,2006,2007,2008,2009,20X0',
    fifth:Array.from({length:99},(_,i)=>String(i).padStart(4,'0')).join(',')+',0001,0001'
  });
  const result=assessResultCompleteness(fields);
  assert.equal(result.complete,false);
  assert.match(result.issues.join(' | '),/2nd prize: 9 of 10/);
  assert.match(result.issues.join(' | '),/3rd prize: 11 of 10/);
  assert.match(result.issues.join(' | '),/4th prize: 1 malformed/);
  assert.match(result.issues.join(' | '),/5th prize: .*duplicate/);
});

test('result completeness rejects malformed first serial, consolation and impossible dates or draw schedules', () => {
  const bad=assessResultCompleteness(completeResultFields({
    firstPrefix:'9',firstMain:'1234',firstAlphabet:'Z',consolation:'1234',
    drawDate:'2026-02-31',drawTime:'6pm'
  }));
  assert.equal(bad.complete,false);
  assert.match(bad.issues.join(' | '),/1st prize serial: .*malformed/);
  assert.match(bad.issues.join(' | '),/Consolation: .*malformed/);
  assert.match(bad.issues.join(' | '),/Draw date is missing or invalid/);
  assert.match(bad.issues.join(' | '),/Draw time does not match/);
});

test('result number parser rejects duplicates rather than silently collapsing them', () => {
  assert.throws(()=>parseNumbers('01234, 01234',5),/Duplicate winning numbers/);
  assert.deepEqual(parseNumbers('01234, 56789',5),['01234','56789']);
});

const extractOcrFixedWidthRows = new Function(`${extractFunction('extractOcrFixedWidthRows')}; return extractOcrFixedWidthRows;`)();

test('fixed-width OCR reconstructs concatenated prize rows without guessing partial rows', () => {
  assert.deepEqual(
    extractOcrFixedWidthRows('1216923103372115605261554\n6505275353761169157693843',5,5),
    ['12169','23103','37211','56052','61554','65052','75353','76116','91576','93843']
  );
  assert.deepEqual(
    extractOcrFixedWidthRows('07721025189045684895\n58736575788687468893',4,5),
    ['0772','1025','1890','4568','4895','5873','6575','7886','8746','8893']
  );
  assert.deepEqual(extractOcrFixedWidthRows('1234567890123456789',4,5),[]);
});

test('fixed-width OCR preserves leading zeroes and repeated values for explicit review', () => {
  assert.deepEqual(
    extractOcrFixedWidthRows('01670234027010351918\n01670234027010351918',4,5),
    ['0167','0234','0270','1035','1918','0167','0234','0270','1035','1918']
  );
  assert.deepEqual(extractOcrFixedWidthRows('O7721025189045684895',4,5),['0772','1025','1890','4568','4895']);
});

test('fixed-width parser handles all three supplied poster layouts using OCR transcript fixtures', () => {
  const fixtures = [
    {
      second:'1216923103372115605261554\n6505275353761169157693843',
      third:'06261031171420022917\n29484506662280979024',
      fourth:'10771699230525354365\n49116809880994239949'
    },
    {
      second:'1128256117567716366367517\n6953574993785679305193773',
      third:'07721025189045684895\n58736575788687468893',
      fourth:'01670234027010351918\n41987073808297719816'
    },
    {
      second:'2102529614514795210857858\n7231276726777059310997622',
      third:'16153233392551595548\n69347354811993669796',
      fourth:'04010526199924673802\n67368195822489019213'
    }
  ];
  for (const fixture of fixtures) {
    assert.equal(extractOcrFixedWidthRows(fixture.second,5,5).length,10);
    assert.equal(extractOcrFixedWidthRows(fixture.third,4,5).length,10);
    assert.equal(extractOcrFixedWidthRows(fixture.fourth,4,5).length,10);
  }
});

const resultHeaderQuality = new Function(`${extractFunction('resultHeaderQuality')}; return resultHeaderQuality;`)();

test('result OCR recognises serial, draw date, draw number and time across supplied poster headers', () => {
  const posters = [
    {text:'SIKKIM STATE LOTTERIES\nDRAW NO. 62\n07/12/26\n6 PM\n97B 99983',first:{prefix:'97',alphabet:'B',main:'99983'},number:'62',date:'2026-12-07',time:'6pm'},
    {text:'NAGALAND STATE LOTTERIES\nDRAW NO. 58\n07/12/26\n1 PM\n99A 25246',first:{prefix:'99',alphabet:'A',main:'25246'},number:'58',date:'2026-12-07',time:'1pm'},
    {text:'NAGALAND STATE LOTTERIES\nDRAW NO. 58\n07/12/26\n8 PM\n79B 76692',first:{prefix:'79',alphabet:'B',main:'76692'},number:'58',date:'2026-12-07',time:'8pm'}
  ];
  for (const poster of posters) {
    const parsed = resultOcrDigits(poster.text);
    assert.deepEqual(parsed.first,poster.first);
    assert.equal(parsed.drawNumber,poster.number);
    assert.equal(parsed.drawDate,poster.date);
    assert.equal(parsed.drawTime,poster.time);
    assert.ok(resultHeaderQuality(poster.text)>=17);
  }
});

test('result OCR orientation scoring favours a readable official header and rejects unrelated text', () => {
  const readable='DRAW NO 58\n07/12/26\n1 PM\n99A 25246';
  assert.ok(resultHeaderQuality(readable)>resultHeaderQuality('1 CRORE\nMRP 7\nWEEKLY LOTTERY'));
  assert.equal(resultHeaderQuality('unrelated text 12345'),0);
});
