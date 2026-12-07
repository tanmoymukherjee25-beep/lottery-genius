const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('app.js', 'utf8');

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
  assert.match(source, /oldTicketIds=new Set\(oldTickets\.map\(r=>r\.id\)\)/);
  assert.match(source, /r\.type==="alert"&&oldTicketIds\.has\(r\.ticketId\)/);
  assert.match(source, /ticketIds=new Set\(linkedTickets\.map\(r=>r\.id\)\)/);
  assert.match(source, /r\.type==="alert"&&ticketIds\.has\(r\.ticketId\)/);
});

test('history uses the shared prize and consolation outcome resolver', () => {
  assert.match(source, /const p=getTicketOutcome\(t,r\);return \{ticket:t,checked:true,prize:p\};/);
});


const resultOcrDigits = new Function(`${extractFunction("resultOcrDigits")}; return resultOcrDigits;`)();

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


test('purchase save requires exact ticket rows and saves purchase plus tickets in one transaction', () => {
  const savePurchase = extractFunction('savePurchase');
  assert.match(savePurchase, /if\(rows\.length!==q\)/);
  assert.match(savePurchase, /database\.transaction\(STORE,"readwrite"\)/);
  assert.match(savePurchase, /request\.onsuccess=\(\)=>\{const purchaseId=request\.result;tickets\.forEach/);
  assert.match(savePurchase, /tx\.oncomplete=resolve/);
});

test('result edits preserve the result record ID and original creation timestamp', () => {
  const saveResult = extractFunction('saveResult');
  assert.match(saveResult, /result\.id=Number\(existingId\)/);
  assert.match(saveResult, /store\.put\(result\)/);
  assert.match(saveResult, /else store\.add\(result\)/);
  assert.match(saveResult, /createdAt:existingResult\?\.createdAt\|\|new Date\(\)\.toISOString\(\)/);
  assert.doesNotMatch(saveResult, /store\.delete\(Number\(existingId\)\)/);
});

test('winning-alert eligibility uses the result last-updated timestamp', () => {
  const alertFn = extractFunction('syncWinningAlerts');
  assert.match(alertFn, /Date\.parse\(result\.updatedAt\|\|result\.createdAt\|\|""\)/);
});

test('result deletion removes only the selected result and its draw alerts transactionally', () => {
  const deleteHandler = source.slice(source.indexOf('host.querySelectorAll("[data-delete-result]")'), source.indexOf('\n}\n\nfunction resultOcrDigits'));
  assert.match(deleteHandler, /database\.transaction\(STORE,"readwrite"\)/);
  assert.match(deleteHandler, /x\.id===id\|\|\(x\.type==="alert"&&x\.drawKey===drawKey\)/);
  assert.match(deleteHandler, /tx\.oncomplete=resolve/);
});
