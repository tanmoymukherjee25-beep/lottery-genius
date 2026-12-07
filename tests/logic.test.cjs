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
  assert.deepEqual(getTicketOutcome(legacyTicket,base),{name:'Consolation',amount:10000000});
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
