(() => {
"use strict";
const DB="LotteryGenius", VERSION=1, STORE="records";
const GOOGLE_CLIENT_ID="270075899377-qbtv1hlf1ni2d10mbuugdel4ipo7ka08.apps.googleusercontent.com";
const DRIVE_SCOPE="https://www.googleapis.com/auth/drive.appdata";
let driveToken=null,driveTokenExpires=0,driveTokenClient=null;
const $=id=>document.getElementById(id);
let database;
const ALPHABETS=["A","B","C","D","E","G","H","J","K","L"];
const GROUPS={g1:["A","B","C","D","E"],g2:["G","H","J","K","L"],g3:ALPHABETS};
const QUANTITIES=[5,10,20,25,30,50,100,200];
const DEAR_1=["Rise Monday","Shine Tuesday","Spark Wednesday","Star Thursday","Victory Friday","Vision Saturday","Wish Sunday"];
const DEAR_8=["Clover Monday","Destiny Tuesday","Dream Wednesday","Lucky Thursday","Horizon Friday","Fortunate Saturday","Lucky Sunday"];
const money=n=>Number(n).toLocaleString("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0});
function notify(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(notify.timer);notify.timer=setTimeout(()=>el.classList.remove("show"),3000)}
function openDB(){return new Promise((resolve,reject)=>{if(!("indexedDB"in window))return reject(Error("This browser does not support local database storage."));const req=indexedDB.open(DB,VERSION);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:"id",autoIncrement:true})};req.onsuccess=()=>{database=req.result;resolve()};req.onerror=()=>reject(req.error||Error("Could not open local database."))})}
function getAll(){return new Promise((resolve,reject)=>{const req=database.transaction(STORE,"readonly").objectStore(STORE).getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)})}
function putAll(records){return new Promise((resolve,reject)=>{const tx=database.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);store.clear();records.forEach(r=>store.put(r));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("Restore failed"));tx.onabort=()=>reject(tx.error||Error("Restore cancelled"))})}
function validateBackup(data){if(!data||data.app!=="Lottery Genius"||data.schemaVersion!==VERSION||!Array.isArray(data.records))throw Error("This is not a compatible Lottery Genius backup.");const ids=new Set(),types=new Set(["purchase","ticket","result","alert"]);for(const record of data.records){if(!record||typeof record!=="object"||Array.isArray(record)||!Number.isSafeInteger(record.id)||record.id<=0||!types.has(record.type)||ids.has(record.id))throw Error("Backup validation failed: every record must have a unique positive ID and a supported record type. Existing data is unchanged.");ids.add(record.id)}return data.records}
async function updateStats(){
 const rows=await getAll(),tickets=rows.filter(x=>x.type==="ticket"),purchases=rows.filter(x=>x.type==="purchase"),results=rows.filter(x=>x.type==="result");
 const spent=purchases.reduce((n,x)=>n+(Number(x.amount)||0),0),month=localDate().slice(0,7);
 const monthSpent=purchases.filter(x=>String(x.createdAt||"").slice(0,7)===month).reduce((n,x)=>n+(Number(x.amount)||0),0);
 let winnings=0,winningTickets=0,checkedTickets=0;
 for(const ticket of tickets){
  const result=results.find(r=>r.lottery===ticket.lottery&&r.drawDate===ticket.drawDate&&r.drawTime===ticket.drawTime);
  if(!result)continue;
  checkedTickets++;
  const prize=getTicketOutcome(ticket,result);
  if(prize){winnings+=prize.amount;winningTickets++}
 }
 const net=winnings-spent,roi=spent?((winnings/spent)*100):0;
 $("ticket-count").textContent=tickets.length.toLocaleString("en-IN");
 $("total-spent").textContent=money(spent);
 $("total-won").textContent=money(winnings);
 $("net-position").textContent=(net<0?"−":"+")+money(Math.abs(net));
 $("net-position").classList.toggle("negative",net<0);
 $("net-position").classList.toggle("positive",net>=0);
 $("month-spent").textContent=money(monthSpent);
 $("winning-count").textContent=winningTickets.toLocaleString("en-IN")+" / "+checkedTickets.toLocaleString("en-IN");
 $("return-rate").textContent=roi.toFixed(1)+"%";
 $("financial-caption").textContent=results.length+" saved draw result(s) · "+checkedTickets+" ticket(s) checked against matching draws";
}
function exportBackup(){getAll().then(records=>{const data={app:"Lottery Genius",schemaVersion:VERSION,exportedAt:new Date().toISOString(),records};const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="lottery-genius-backup-"+new Date().toISOString().slice(0,10)+".json";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);notify("Backup export started. Check Downloads.")}).catch(e=>notify(e.message||"Backup export failed."))}

function driveReady(){return !!(window.google&&google.accounts&&google.accounts.oauth2)}
function connectDrive(){return new Promise((resolve,reject)=>{if(!driveReady())return reject(Error("Google sign-in is still loading. Wait a moment and try again."));try{if(!driveTokenClient)driveTokenClient=google.accounts.oauth2.initTokenClient({client_id:GOOGLE_CLIENT_ID,scope:DRIVE_SCOPE,callback:response=>{if(response.error){reject(Error(response.error_description||response.error));return}driveToken=response.access_token;driveTokenExpires=Date.now()+(Number(response.expires_in)||3600)*1000;resolve(driveToken)}});driveTokenClient.requestAccessToken({prompt:driveToken?"":"consent"})}catch(e){reject(e)}})}
async function ensureDriveToken(){if(driveToken&&Date.now()<driveTokenExpires-60000)return driveToken;return connectDrive()}
async function driveRequest(url,options={}){const token=await ensureDriveToken(),headers=new Headers(options.headers||{});headers.set("Authorization","Bearer "+token);const response=await fetch(url,{...options,headers});if(!response.ok){let detail="";try{detail=(await response.json()).error?.message||""}catch{}throw Error(detail||("Google Drive request failed ("+response.status+")."))}return response}
async function cloudBackup(){const records=await getAll(),data={app:"Lottery Genius",schemaVersion:VERSION,exportedAt:new Date().toISOString(),records};const boundary="lotterygenius_"+crypto.randomUUID().replace(/-/g,"");const metadata={name:"lottery-genius-backup-"+new Date().toISOString().replace(/[:.]/g,"-")+".json",parents:["appDataFolder"],mimeType:"application/json"};const body=["--"+boundary,"Content-Type: application/json; charset=UTF-8","",JSON.stringify(metadata),"--"+boundary,"Content-Type: application/json","",JSON.stringify(data),"--"+boundary+"--",""].join("\r\n");await driveRequest("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime",{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body});notify("Google Drive backup completed successfully.");updateDriveStatus("Backup saved to your Google Drive app data.");}
function selectLatestBackupFile(files){return (Array.isArray(files)?files:[]).filter(file=>file&&typeof file.id==="string"&&typeof file.name==="string"&&file.name.startsWith("lottery-genius-backup-")&&(!file.mimeType||file.mimeType==="application/json")&&Number.isFinite(Date.parse(file.modifiedTime||""))).sort((a,b)=>Date.parse(b.modifiedTime)-Date.parse(a.modifiedTime))[0]||null}
async function cloudRestore(){const query="trashed=false and name contains 'lottery-genius-backup-'";const listUrl="https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q="+encodeURIComponent(query)+"&fields=files(id,name,modifiedTime,mimeType)&orderBy=modifiedTime%20desc&pageSize=10";const listResponse=await driveRequest(listUrl);const listing=await listResponse.json(),latest=selectLatestBackupFile(listing.files||[]);if(!latest){notify("No Lottery Genius backup was found in this Google account.");return}if(!confirm("Restore the latest Google Drive backup from "+new Date(latest.modifiedTime).toLocaleString()+"? This will replace records currently on this device."))return;const response=await driveRequest("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(latest.id)+"?alt=media");const data=await response.json();let records;try{records=validateBackup(data)}catch(e){throw Error("The latest Drive file is not a valid Lottery Genius backup. "+e.message)}await putAll(records);await updateStats();notify("Google Drive backup restored successfully.");updateDriveStatus("Latest backup restored from Google Drive.");}
function updateDriveStatus(message){const el=$("drive-status");if(el)el.textContent=message;}
function importBackup(file){if(!file)return;const reader=new FileReader();reader.onerror=()=>notify("Could not read that file.");reader.onload=async()=>{try{const data=JSON.parse(reader.result);const records=validateBackup(data);if(!confirm("Restore this backup? It will replace records currently on this device."))return;await putAll(records);await updateStats();notify("Backup restored successfully.")}catch(e){notify(e.message||"Restore failed. Existing records were not changed.")}};reader.readAsText(file)}
function drawInstant(result){const hour=result.lottery==="sikkim"?18:(result.drawTime==="8pm"?20:13);return new Date(result.drawDate+"T"+String(hour).padStart(2,"0")+":00:00").getTime()}
async function syncWinningAlerts(result,all){
 const drawKey=[result.lottery,result.drawDate,result.drawTime].join("|"),drawAt=drawInstant(result),resultSavedAt=Date.parse(result.updatedAt||result.createdAt||""),purchases=new Map(all.filter(x=>x.type==="purchase").map(x=>[x.id,x])),desired=new Map(),eligible=result.drawDate===localDate()&&Number.isFinite(resultSavedAt)&&resultSavedAt>=drawAt;
 if(eligible)all.filter(x=>x.type==="ticket"&&x.lottery===result.lottery&&x.drawDate===result.drawDate&&x.drawTime===result.drawTime).forEach(ticket=>{
  const purchase=purchases.get(ticket.purchaseId),purchasedAt=Date.parse(purchase?.createdAt||ticket.createdAt||"");if(!Number.isFinite(purchasedAt)||purchasedAt>drawAt)return;
  const prize=getTicketPrize(ticket,result);if(!prize||!["1st Prize","2nd Prize"].includes(prize.name))return;
  const key=drawKey+"|"+ticket.id+"|"+prize.name;desired.set(key,{type:"alert",alertKey:key,drawKey,ticketId:ticket.id,resultId:result.id,purchaseId:ticket.purchaseId,lottery:result.lottery,drawDate:result.drawDate,drawTime:result.drawTime,drawName:result.drawName,ticketLabel:ticket.prefix+"-"+ticket.alphabet+"-"+ticket.main,prizeName:prize.name,amount:prize.amount,createdAt:new Date().toISOString()});
 });
 await new Promise((resolve,reject)=>{const tx=database.transaction(STORE,"readwrite"),store=tx.objectStore(STORE),req=store.getAll();req.onsuccess=()=>{const old=req.result.filter(x=>x.type==="alert"&&x.drawKey===drawKey),map=new Map(old.map(x=>[x.alertKey,x]));old.forEach(x=>{if(!desired.has(x.alertKey))store.delete(x.id)});desired.forEach((x,k)=>{const prior=map.get(k);store.put(prior?{...prior,...x,read:!!prior.read,createdAt:prior.createdAt}:{...x,read:false})})};req.onerror=()=>reject(req.error);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("Alert update failed"));tx.onabort=()=>reject(tx.error||Error("Alert update cancelled"))});
}
async function alertsView(){
 const alerts=(await getAll()).filter(x=>x.type==="alert").sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))),unread=alerts.filter(a=>!a.read).length;
 $("view-content").innerHTML="<div class=\"alerts-summary\"><b>"+unread+" unread winning alert(s)</b><span>1st and 2nd prizes only</span></div>"+(alerts.length?"<div class=\"winning-alert-list\">"+alerts.map(a=>"<article class=\"winning-alert "+(a.read?"read":"unread")+"\"><div class=\"winning-alert-top\"><b>"+esc(a.prizeName)+" · "+money(a.amount)+"</b><small>"+(a.read?"VIEWED":"NEW")+"</small></div><strong>"+esc(a.ticketLabel)+"</strong><p>"+esc(a.drawName)+" · "+esc(a.drawDate)+"</p><button class=\"secondary\" type=\"button\" data-alert-read=\""+a.id+"\">"+(a.read?"Mark unread":"Mark as read")+"</button></article>").join("")+"</div>":"<div class=\"empty-state\"><h3>No winning alerts yet</h3><p>Alerts appear when a ticket purchased before its draw matches the 1st or 2nd prize.</p></div>");
 $("view-content").querySelectorAll("[data-alert-read]").forEach(btn=>btn.addEventListener("click",async()=>{const id=Number(btn.dataset.alertRead),row=(await getAll()).find(x=>x.id===id&&x.type==="alert");if(!row)return;row.read=!row.read;await new Promise((resolve,reject)=>{const tx=database.transaction(STORE,"readwrite");tx.objectStore(STORE).put(row);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});alertsView()}));
}
function localDate(){const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
function weekday(date){return (new Date(date+"T12:00:00").getDay()+6)%7}
function drawLabel(type,time,date){if(type==="sikkim")return "Sikkim Lottery · 6:00 PM";const day=weekday(date);return "Dear "+(time==="1pm"?DEAR_1[day]:DEAR_8[day])+" · "+(time==="1pm"?"1:00 PM":"8:00 PM")}
function allowedGroup(q){return q===5||q===25}
function alphabetsFor(q,group){return allowedGroup(q)?GROUPS[group]:ALPHABETS}
function renderTicketRows(){const q=Number($("quantity").value),group=$("alphabet-group").value,letters=alphabetsFor(q,group),wrap=$("ticket-rows");$("group-note").textContent=allowedGroup(q)?"Choose an alphabet group for this purchase.":"This ticket quantity requires Group 3 (all alphabets).";if(!allowedGroup(q)){$("alphabet-group").value="g3";}const active=allowedGroup(q)?letters:ALPHABETS;wrap.innerHTML=Array.from({length:q},(_,i)=>'<div class="ticket-entry"><b>Ticket '+(i+1)+'</b><label>Prefix no.<input inputmode="numeric" maxlength="2" pattern="[0-9]{2}" placeholder="91" data-prefix></label><label>Alphabet<select data-alpha>'+active.map(a=>'<option>'+a+'</option>').join("")+'</select></label><label>Main 5-digit no.<input inputmode="numeric" maxlength="5" pattern="[0-9]{5}" placeholder="12345" data-main></label></div>').join("");}
async function purchaseView(editId=null){const today=localDate(),all=await getAll(),editing=editId?all.find(r=>r.type==="purchase"&&r.id===Number(editId)):null,oldTickets=editing?all.filter(t=>t.type==="ticket"&&t.purchaseId===editing.id).sort((x,y)=>(x.ticketIndex||0)-(y.ticketIndex||0)):[];if(editId&&!editing){notify("Purchase not found.");return}$("view-content").innerHTML=`
<form id="purchase-form" class="purchase-form">
<div class="form-grid">
<label>Lottery type<select id="lottery-type"><option value="dear">Dear Lottery (Nagaland)</option><option value="sikkim">Sikkim Lottery</option></select></label>
<label>Draw date<input id="draw-date" type="date" value="${esc(editing?.drawDate||today)}" required></label>
<label id="draw-time-wrap">Draw time<select id="draw-time"><option value="1pm">1:00 PM</option><option value="8pm">8:00 PM</option></select></label>
<label>Ticket quantity<select id="quantity">${QUANTITIES.map(q=>'<option value="'+q+'">'+q+' tickets</option>').join("")}</select></label>
<label>Alphabet group<select id="alphabet-group"><option value="g1">Group 1 · A–E</option><option value="g2">Group 2 · G, H, J, K, L</option><option value="g3">Group 3 · All alphabets</option></select></label>
<label>Price per ticket<input value="₹7" disabled></label>
</div>
<div class="draw-preview" id="draw-preview"></div>
<div class="cost-line"><span>Purchase total</span><strong id="purchase-total">₹35</strong></div>
<p class="form-note" id="group-note"></p>
<div class="row"><h3>Enter ticket numbers</h3><span class="muted">One row per ticket</span></div>
<div class="ticket-scan-tools"><button class="secondary" id="scan-ticket-photo" type="button">▧ Scan ticket photo (OCR)</button><input id="ticket-photo" type="file" accept="image/*" capture="environment" hidden><span id="ticket-scan-status" class="form-note" aria-live="polite">Scan the ticket photo or enter the visible start/end serial ranges below.</span></div><div class="range-entry"><label for="single-start">Generate from one starting serial</label><input id="single-start" inputmode="text" maxlength="10" placeholder="80A 25500"><button class="secondary" id="generate-start" type="button">Generate from starting serial</button><small>Enter one starting ticket serial. The selected quantity and alphabet group determine the sequence. Review every ticket before saving.</small><hr><label for="ticket-ranges">Or enter ticket serial range(s) · one range per line</label><textarea id="ticket-ranges" rows="3" placeholder="70G 66165 - 70L 66165&#10;74A 46876 - 74E 46876"></textarea><button class="secondary" id="generate-ranges" type="button">Generate tickets from ranges</button><small>Existing range generation is unchanged. Only matching prefix and 5-digit number ranges are expanded.</small></div><div id="ticket-rows" class="ticket-rows"></div>
<label class="full-label">Remarks (optional)<input id="remarks" maxlength="160" placeholder="Shop, series or other note"></label>
<p class="form-error" id="form-error" role="alert"></p>
<button class="primary save-purchase" type="submit">${editing?"Save purchase changes":"Review & save purchase"}</button><button class="secondary result-cancel" id="cancel-purchase-edit" type="button" ${editing?"":"hidden"}>Cancel editing</button>
</form>`;
const type=$("lottery-type"),date=$("draw-date"),time=$("draw-time"),qty=$("quantity"),group=$("alphabet-group");
if(editing){type.value=editing.lottery||"dear";qty.value=String(editing.quantity);group.value=editing.alphabetGroup||"g3";time.value=editing.drawTime==="8pm"?"8pm":"1pm";$("remarks").value=editing.remarks||""}
function refresh(){const isDear=type.value==="dear";$("draw-time-wrap").hidden=!isDear;$("draw-preview").textContent=drawLabel(type.value,time.value,date.value);$("purchase-total").textContent=money(Number(qty.value)*7);if(!allowedGroup(Number(qty.value)))group.value="g3";group.disabled=!allowedGroup(Number(qty.value));renderTicketRows()}
[type,date,time,qty,group].forEach(el=>el.addEventListener("change",refresh));
$("scan-ticket-photo").addEventListener("click",()=>$("ticket-photo").click());
$("ticket-photo").addEventListener("change",async e=>{const file=e.target.files?.[0];if(file)await scanTicketPhoto(file);e.target.value="";});
 $("generate-start").addEventListener("click",()=>{
  const status=$("ticket-scan-status"),raw=$("single-start").value.trim().toUpperCase(),quantity=Number($("quantity").value);
  const m=raw.match(/^(\d{2})\s*([A-EGHJKL])\s*(\d{5})$/);
  if(!m){status.textContent="Starting serial is invalid. Example: 80A 25500";return}
  const prefix=Number(m[1]),startLetter=m[2],startMain=Number(m[3]),letters=alphabetsFor(quantity,group.value);
  if(!letters.includes(startLetter)){status.textContent="Starting alphabet must belong to the selected alphabet group.";return}
  const startIndex=letters.indexOf(startLetter),ordered=letters.slice(startIndex).concat(letters.slice(0,startIndex)),generated=[];
  for(let i=0;i<quantity;i++){
   let ticketPrefix=prefix,main=startMain,alphabet;
   if(quantity>=30){
    ticketPrefix=prefix+Math.floor(i/10);
    alphabet=ALPHABETS[(ALPHABETS.indexOf(startLetter)+(i%10))%ALPHABETS.length];
   }else{
    alphabet=ordered[i%ordered.length];
    main=startMain+Math.floor(i/ordered.length);
   }
   if(ticketPrefix>99||main>99999){status.textContent="This sequence exceeds the allowed two-digit prefix or five-digit main number. Nothing was generated.";return}
   generated.push({prefix:String(ticketPrefix).padStart(2,"0"),alphabet,main:String(main).padStart(5,"0")});
  }
  const keys=generated.map(t=>t.prefix+"-"+t.alphabet+"-"+t.main);
  if(new Set(keys).size!==generated.length){status.textContent="The starting serial would create duplicate tickets. Please check the quantity and starting serial.";return}
  refresh();
  const rows=[...$("ticket-rows").querySelectorAll(".ticket-entry")];
  if(rows.length!==generated.length){status.textContent="The ticket rows could not be prepared. Please reselect the quantity and try again.";return}
  generated.forEach((t,i)=>{rows[i].querySelector("[data-prefix]").value=t.prefix;rows[i].querySelector("[data-alpha]").value=t.alphabet;rows[i].querySelector("[data-main]").value=t.main});
  status.textContent=generated.length+" ticket(s) generated from starting serial "+raw+". Review every ticket before saving.";
  $("ticket-rows").scrollIntoView({behavior:"smooth",block:"center"});notify("Tickets generated. Please review before saving.");
 });
 $("generate-ranges").addEventListener("click",()=>{
  const status=$("ticket-scan-status"),raw=$("ticket-ranges").value.trim(),quantity=Number($("quantity").value);
  const lines=raw.split(/\n+/).map(x=>x.trim()).filter(Boolean),generated=[];
  if(!lines.length){status.textContent="Enter one start-to-end range per line.";return}
  for(let i=0;i<lines.length;i++){
   const m=lines[i].toUpperCase().match(/^(\d{2})\s*([A-EGHJKL])\s*(\d{5})\s*(?:TO|THRU|UNTIL|[-–—])\s*(\d{2})\s*([A-EGHJKL])\s*(\d{5})$/);
   if(!m){status.textContent="Range "+(i+1)+" is invalid. Example: 70G 66165 - 70L 66165";return}
   if(m[1]!==m[4]||m[3]!==m[6]){status.textContent="Range "+(i+1)+" must have the same prefix and 5-digit number at both ends.";return}
   const a=ALPHABETS.indexOf(m[2]),b=ALPHABETS.indexOf(m[5]);
   if(a<0||b<a){status.textContent="Range "+(i+1)+" has an invalid or reversed alphabet range.";return}
   for(let n=a;n<=b;n++)generated.push({prefix:m[1],alphabet:ALPHABETS[n],main:m[3]});
  }
  if(generated.length!==quantity){status.textContent="These ranges generate "+generated.length+" tickets, but quantity is set to "+quantity+". Change quantity to match; nothing has been saved.";return}
  const keys=generated.map(t=>t.prefix+"-"+t.alphabet+"-"+t.main);
  if(new Set(keys).size!==keys.length){status.textContent="Duplicate ticket numbers found across ranges. Please correct them.";return}
  // Pick an alphabet group that can represent the generated serials before filling rows.
  // Quantities other than 5 and 25 are restricted to Group 3 by the existing rules.
  if(allowedGroup(quantity)){
   const letters=generated.map(t=>t.alphabet);
   const allG1=letters.every(a=>GROUPS.g1.includes(a));
   const allG2=letters.every(a=>GROUPS.g2.includes(a));
   group.value=allG1?"g1":allG2?"g2":"g3";
  }else{
   group.value="g3";
  }
  // Rebuild dropdown options after changing the group; otherwise values such as G–L
  // are not valid options in the default A–E dropdown and silently become blank.
  refresh();
  const rows=[...$("ticket-rows").querySelectorAll(".ticket-entry")];
  if(rows.length!==generated.length){status.textContent="The ticket rows could not be prepared. Please reselect the quantity and try again.";return}
  generated.forEach((t,i)=>{
   rows[i].querySelector("[data-prefix]").value=t.prefix;
   rows[i].querySelector("[data-alpha]").value=t.alphabet;
   rows[i].querySelector("[data-main]").value=t.main;
  });
  status.textContent=generated.length+" ticket(s) generated from "+lines.length+" range(s). Review every ticket before saving.";
  $("ticket-rows").scrollIntoView({behavior:"smooth",block:"center"});notify("Ticket ranges generated. Please review before saving.");
 });
$("purchase-form").addEventListener("submit",e=>savePurchase(e,editing));if(editing)$("cancel-purchase-edit").addEventListener("click",()=>historyView());refresh();if(editing){oldTickets.forEach((t,i)=>{const row=$("ticket-rows").children[i];if(row){row.querySelector("[data-prefix]").value=t.prefix||"";row.querySelector("[data-alpha]").value=t.alphabet||"A";row.querySelector("[data-main]").value=t.main||""}})}}
let ticketOcrWorkerPromise=null;
function loadTicketOcr(){
 if(ticketOcrWorkerPromise)return ticketOcrWorkerPromise;
 ticketOcrWorkerPromise=new Promise((resolve,reject)=>{
  if(window.Tesseract){resolve(window.Tesseract);return}
  const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";script.async=true;
  script.onload=()=>window.Tesseract?resolve(window.Tesseract):reject(Error("OCR engine did not initialise."));
  script.onerror=()=>{ticketOcrWorkerPromise=null;reject(Error("Could not load the OCR engine. Check your internet connection and retry."))};
  document.head.appendChild(script);
 });
 return ticketOcrWorkerPromise;
}
function extractTicketNumbers(text){
 const clean=String(text||"").toUpperCase().replace(/[–—]/g,"-").replace(/[|]/g," ").replace(/O(?=\d)/g,"0").replace(/(?<=\d)O/g,"0").replace(/[IL](?=\d{4})/g,"1");
 const found=[],seen=new Set(),endpoints=[],add=(prefix,alphabet,main)=>{
  const key=prefix+"-"+alphabet+"-"+main;
  if(!seen.has(key)&&ALPHABETS.includes(alphabet)){seen.add(key);found.push({prefix,alphabet,main})}
 };
 // Read visible serial endpoints, then expand the alphabet run.
 const token=/(?:^|[^A-Z0-9])(\d{2})\s*[-.\/_ ]?\s*([A-EGHJKL])\s*[-.\/_ ]?\s*(\d{5})(?!\d)/g;
 for(const m of clean.matchAll(token)){endpoints.push({prefix:m[1],alphabet:m[2],main:m[3]});add(m[1],m[2],m[3])}
 const groups=new Map();
 endpoints.forEach(t=>{const k=t.prefix+"|"+t.main;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t)});
 for(const list of groups.values()){
  const unique=[...new Map(list.map(t=>[t.alphabet,t])).values()];
  if(unique.length<2)continue;
  const positions=unique.map(t=>ALPHABETS.indexOf(t.alphabet)).filter(n=>n>=0).sort((a,b)=>a-b);
  if(positions.length<2)continue;
  const first=positions[0],last=positions[positions.length-1];
  if(last-first>9)continue;
  for(let i=first;i<=last;i++)add(unique[0].prefix,ALPHABETS[i],unique[0].main);
 }
 found.sort((a,b)=>a.prefix.localeCompare(b.prefix)||a.main.localeCompare(b.main)||ALPHABETS.indexOf(a.alphabet)-ALPHABETS.indexOf(b.alphabet));
 return found;
}
async function prepareOcrImage(file){
 const bitmap=await createImageBitmap(file),maxSide=2600,scale=Math.min(2.5,maxSide/Math.max(bitmap.width,bitmap.height));
 const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
 const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
 // Assess the untouched source pixels before grayscale/contrast enhancement changes their statistics.
 canvas.__sourceQuality=analyzeResultImageQuality(canvas);
 const image=ctx.getImageData(0,0,canvas.width,canvas.height),d=image.data;
 // Contrast + luminance conversion improves the small dark serial text on coloured ticket stock.
 for(let i=0;i<d.length;i+=4){const y=.299*d[i]+.587*d[i+1]+.114*d[i+2];const v=Math.max(0,Math.min(255,(y-112)*1.55+128));d[i]=d[i+1]=d[i+2]=v;}
 ctx.putImageData(image,0,0);
 return canvas;
}
async function makeOcrOrientations(source){
 const variants=[source];
 for(const angle of [90,180,270]){
  const c=document.createElement("canvas"),swap=angle===90||angle===270;
  c.width=swap?source.height:source.width;c.height=swap?source.width:source.height;
  const ctx=c.getContext("2d");ctx.translate(c.width/2,c.height/2);ctx.rotate(angle*Math.PI/180);ctx.drawImage(source,-source.width/2,-source.height/2);variants.push(c);
 }
 return variants;
}
async function scanTicketPhoto(file){
 const status=$("ticket-scan-status"),button=$("scan-ticket-photo");
 if(!file.type.startsWith("image/")){status.textContent="Please choose an image file.";return}
 button.disabled=true;status.textContent="Preparing ticket image…";
 let worker;
 try{
  const T=await loadTicketOcr(),canvas=await prepareOcrImage(file),variants=await makeOcrOrientations(canvas);
  worker=await T.createWorker("eng",1,{logger:m=>{if(m.status==="recognizing text")status.textContent="Reading ticket serial strip… "+Math.round((m.progress||0)*100)+"%"}});
  let parsed=[],pass=0;
  for(let v=0;v<variants.length;v++){
   for(const mode of ["6","11"]){
    pass++;status.textContent="Scanning ticket strip… pass "+pass+" of "+(variants.length*2);
    await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:"1",tessedit_char_whitelist:"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -"});
    const result=await worker.recognize(variants[v]),candidate=extractTicketNumbers(result.data.text||"");
    if(candidate.length>parsed.length)parsed=candidate;
    if(parsed.length>=Number($("quantity").value))break;
   }
   if(parsed.length>=Number($("quantity").value))break;
  }
  const quantity=Number($("quantity").value);
  if(!parsed.length){status.textContent="Could not read the serial range clearly. Use the Start / End range fields below; the app will generate the series for your confirmation.";notify("No reliable range detected. Manual range entry is available.");return}
  if(parsed.length!==quantity){status.textContent="Detected "+parsed.length+" ticket(s), but this purchase is set to "+quantity+". Change quantity or use the range generator; nothing has been saved.";notify("Detected ticket count does not match selected quantity. Please review.");return}
  const rows=[...$("ticket-rows").querySelectorAll(".ticket-entry")];
  parsed.forEach((t,i)=>{const row=rows[i];if(!row)return;row.querySelector("[data-prefix]").value=t.prefix;row.querySelector("[data-alpha]").value=t.alphabet;row.querySelector("[data-main]").value=t.main});
  status.textContent=parsed.length+" ticket(s) generated from the visible serial range. Review every field before saving.";
  $("ticket-rows").scrollIntoView({behavior:"smooth",block:"center"});notify(parsed.length+" ticket rows generated. Please verify before saving.");
 }catch(err){status.textContent=err.message||"Ticket scan failed. Use the range generator or enter numbers manually.";notify(status.textContent)}
 finally{if(worker)try{await worker.terminate()}catch{}button.disabled=false}
}
function writePurchaseRecords(store,purchase,tickets,editingId=null){
 if(editingId){
  purchase.id=Number(editingId);
  const req=store.getAll();
  req.onsuccess=()=>{
   if(!req.result.some(r=>r.type==="purchase"&&r.id===purchase.id)){try{store.transaction.abort()}catch{};return}
   const oldTickets=req.result.filter(r=>r.type==="ticket"&&r.purchaseId===purchase.id),oldIds=new Set(oldTickets.map(r=>r.id));
   oldTickets.forEach(r=>store.delete(r.id));
   req.result.filter(r=>r.type==="alert"&&oldIds.has(r.ticketId)).forEach(r=>store.delete(r.id));
   store.put(purchase);
   tickets.forEach((t,index)=>store.add({type:"ticket",purchaseId:purchase.id,lottery:purchase.lottery,drawDate:purchase.drawDate,drawTime:purchase.drawTime,drawName:purchase.drawName,ticketIndex:index+1,...t,createdAt:new Date().toISOString()}));
  };
  req.onerror=()=>{try{store.transaction.abort()}catch{}};
 }else{
  const request=store.add(purchase);
  request.onsuccess=()=>{
   const purchaseId=request.result;
   tickets.forEach((t,index)=>store.add({type:"ticket",purchaseId,lottery:purchase.lottery,drawDate:purchase.drawDate,drawTime:purchase.drawTime,drawName:purchase.drawName,ticketIndex:index+1,...t,createdAt:new Date().toISOString()}));
  };
 }
}
function deletePurchaseRecords(store,purchaseId,records){
 const linked=records.filter(r=>r.type==="ticket"&&r.purchaseId===Number(purchaseId)),ticketIds=new Set(linked.map(r=>r.id));
 records.filter(r=>r.id===Number(purchaseId)||(r.type==="ticket"&&r.purchaseId===Number(purchaseId))||(r.type==="alert"&&ticketIds.has(r.ticketId))).forEach(r=>store.delete(r.id));
}
async function savePurchase(e,editing=null){e.preventDefault();const error=$("form-error");error.textContent="";const type=$("lottery-type").value,date=$("draw-date").value,time=$("draw-time").value,q=Number($("quantity").value),group=$("alphabet-group").value;
if(!date||!QUANTITIES.includes(q)){error.textContent="Select a valid draw date and ticket quantity.";return}
if(!allowedGroup(q)&&group!=="g3"){error.textContent="This quantity requires Group 3.";return}
const rows=[...$("ticket-rows").querySelectorAll(".ticket-entry")],tickets=[];
if(rows.length!==q){error.textContent="Ticket quantity and ticket entry rows do not match. Recheck the quantity and try again.";return}
for(let i=0;i<rows.length;i++){const prefix=rows[i].querySelector("[data-prefix]").value.trim(),alpha=rows[i].querySelector("[data-alpha]").value,main=rows[i].querySelector("[data-main]").value.trim();if(!/^\d{2}$/.test(prefix)||!/^\d{5}$/.test(main)){error.textContent="Complete every ticket: prefix must be 2 digits and main number must be exactly 5 digits. Check Ticket "+(i+1)+".";rows[i].scrollIntoView({behavior:"smooth",block:"center"});return}if(!alphabetsFor(q,group).includes(alpha)){error.textContent="Ticket "+(i+1)+" has an alphabet outside the selected group.";return}tickets.push({prefix,alphabet:alpha,main})}
const keys=tickets.map(t=>t.prefix+"-"+t.alphabet+"-"+t.main);if(new Set(keys).size!==keys.length){error.textContent="Duplicate ticket numbers found. Each ticket entry must be unique.";return}
const drawName=drawLabel(type,time,date),amount=q*7,remarks=$("remarks").value.trim(),purchase={type:"purchase",lottery:type,drawDate:date,drawTime:type==="dear"?time:"6pm",drawName,quantity:q,alphabetGroup:group,unitPrice:7,amount,remarks,createdAt:editing?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
if(!confirm((editing?"Update":"Save")+" "+q+" tickets for "+drawName+"?\nTotal: "+money(amount)+"\n\nPlease confirm the ticket numbers are correct."))return;
try{await new Promise((resolve,reject)=>{const tx=database.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);writePurchaseRecords(store,purchase,tickets,editing?.id||null);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("Could not save purchase."));tx.onabort=()=>reject(tx.error||Error("Purchase save was cancelled."))});await updateStats();notify(editing?"Purchase updated successfully.":"Purchase and all "+q+" ticket records saved.");historyView()}catch(err){error.textContent=err.message||"Save failed. Please retry.";notify(editing?"Purchase update failed.":"Purchase was not saved.")}}

function esc(s){return String(s??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]))}
async function historyView(){
 const all=await getAll(), purchases=all.filter(x=>x.type==="purchase").sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))), tickets=all.filter(x=>x.type==="ticket"), results=all.filter(x=>x.type==="result");
 const host=$("view-content"), resultMap=new Map(results.map(r=>[r.lottery+"|"+r.drawDate+"|"+r.drawTime,r]));
 const prizeRows=tickets.map(t=>{const r=resultMap.get(t.lottery+"|"+t.drawDate+"|"+t.drawTime);if(!r)return {ticket:t,checked:false,prize:null};const p=getTicketOutcome(t,r);return {ticket:t,checked:true,prize:p};});
 const spent=purchases.reduce((n,p)=>n+(Number(p.amount)||0),0),won=prizeRows.reduce((n,x)=>n+(x.prize?.amount||0),0),checked=prizeRows.filter(x=>x.checked),wins=checked.filter(x=>x.prize),net=won-spent;
 const moneyText=n=>money(n);
 const byMonth={};purchases.forEach(p=>{const key=String(p.drawDate||p.createdAt||"").slice(0,7)||"Unknown";byMonth[key]??={spent:0,won:0,tickets:0};byMonth[key].spent+=Number(p.amount)||0;byMonth[key].tickets+=Number(p.quantity)||0});
 prizeRows.forEach(x=>{if(!x.checked)return;const key=String(x.ticket.drawDate||"").slice(0,7)||"Unknown";byMonth[key]??={spent:0,won:0,tickets:0};byMonth[key].won+=x.prize?.amount||0});
 const monthly=Object.entries(byMonth).sort((a,b)=>b[0].localeCompare(a[0]));
 const performance={};purchases.forEach(p=>{const key=(p.lottery==="sikkim"?"Sikkim Lottery":"Dear Lottery")+" · "+(p.drawName||"Draw");performance[key]??={spent:0,tickets:0,won:0,checked:0,wins:0};performance[key].spent+=Number(p.amount)||0;performance[key].tickets+=Number(p.quantity)||0});
 prizeRows.forEach(x=>{const p=purchases.find(p=>p.id===x.ticket.purchaseId);if(!p)return;const key=(p.lottery==="sikkim"?"Sikkim Lottery":"Dear Lottery")+" · "+(p.drawName||"Draw");if(x.checked){performance[key].checked++;if(x.prize){performance[key].wins++;performance[key].won+=x.prize.amount}}});
 const repeats={};tickets.forEach(t=>{const key=String(t.main||"");if(!/^\d{5}$/.test(key))return;repeats[key]??={count:0,dates:[]};repeats[key].count++;if(t.drawDate&&!repeats[key].dates.includes(t.drawDate))repeats[key].dates.push(t.drawDate)});
 const repeatList=Object.entries(repeats).filter(([,v])=>v.count>1).sort((a,b)=>b[1].count-a[1].count||a[0].localeCompare(b[0])).slice(0,12);
 const positionCounts=Array.from({length:5},()=>Array(10).fill(0));tickets.forEach(t=>{const n=String(t.main||"");if(/^\d{5}$/.test(n))for(let i=0;i<5;i++)positionCounts[i][Number(n[i])]++});
 const nearMisses=[];
 const nearMissSeen=new Set();
 const addNear=(ticket,result,prizeName,winningNumber,digits,limit,rule,details="")=>{
  const actual=Number(String(ticket.main||"").slice(-digits)),target=Number(String(winningNumber||"").slice(-digits)),difference=Math.abs(actual-target);
  if(!Number.isFinite(actual)||!Number.isFinite(target)||difference===0||difference>limit)return;
  const key=[ticket.id,result.id,prizeName,String(winningNumber)].join("|");
  if(nearMissSeen.has(key))return;nearMissSeen.add(key);
  nearMisses.push({ticket,result,prizeName,winningNumber:String(winningNumber),difference,rule,details});
 };
 tickets.forEach(t=>{
  results.filter(r=>r.lottery===t.lottery&&r.drawDate===t.drawDate&&r.drawTime===t.drawTime).forEach(r=>{
   const f=r.firstPrize||{};
   const prefixStatus=t.prefix===f.prefix?"Prefix matched":"Prefix not matched";
   const alphabetStatus=t.alphabet===f.alphabet?"Alphabet matched":"Alphabet not matched";
   addNear(t,r,"1st prize",f.main,5,100,"±100",prefixStatus+" · "+alphabetStatus);
   (r.secondNumbers||[]).forEach(n=>addNear(t,r,"2nd prize",n,5,50,"±50"));
   (r.thirdNumbers||[]).forEach(n=>addNear(t,r,"3rd prize",n,4,10,"±10"));
   (r.fourthNumbers||[]).forEach(n=>addNear(t,r,"4th prize",n,4,5,"±5"));
   (r.fifthNumbers||[]).forEach(n=>addNear(t,r,"5th prize",n,4,1,"±1"));
  });
 });
 nearMisses.sort((a,b)=>a.difference-b.difference||a.ticket.main.localeCompare(b.ticket.main));
 const nearMissHtml='<section class="insight-block"><p class="kicker">NEAR-MISS RECORD</p><p class="muted">Non-exact numeric differences only: 1st ±100, 2nd ±50, 3rd ±10, 4th ±5, 5th ±1. Exact winning matches are excluded. This is historical comparison, not a prediction.</p><input id="near-miss-search" class="near-miss-search" type="search" placeholder="Search ticket, draw or prize"><button class="secondary" id="export-near-miss" type="button">Export near-miss CSV</button><p id="near-miss-count" class="muted">'+nearMisses.length+' near-miss record(s)</p><div id="near-miss-list" class="insight-table">'+(nearMisses.length?nearMisses.map(x=>'<div class="near-miss-row" data-search="'+esc([x.ticket.prefix,x.ticket.alphabet,x.ticket.main,x.result.drawName,x.result.drawDate,x.prizeName,x.winningNumber].join(" ").toLowerCase())+'"><b>'+esc(x.ticket.prefix+"-"+x.ticket.alphabet+"-"+x.ticket.main)+'</b><span>'+esc(x.prizeName)+' · result '+esc(x.winningNumber)+'</span><span>Difference: '+x.difference+' ('+x.rule+')</span>'+(x.details?'<span>'+esc(x.details)+'</span>':'')+'<span>'+esc(x.result.drawName)+' · '+esc(x.result.drawDate)+'</span></div>').join(""):'<p class="muted">No near-miss records yet. Matching records will appear here after a result is saved.</p>')+'</div></section>';
 const positionHtml=positionCounts.map((counts,i)=>'<div class="digit-position"><b>Position '+(i+1)+'</b><div>'+counts.map((n,d)=>'<span><b>'+d+'</b><small>'+n+'</small></span>').join("")+'</div></div>').join("");
 const metric=(label,value)=>'<article><small>'+label+'</small><strong>'+value+'</strong></article>';
 const analytics='<section class="insight-block"><p class="kicker">ALL-TIME SNAPSHOT</p><div class="finance-grid">'+metric("Total invested",moneyText(spent))+metric("Total prizes",moneyText(won))+metric("Net position",'<span class="'+(net<0?"negative":"positive")+'">'+(net<0?"−":"+")+moneyText(Math.abs(net))+'</span>')+metric("Winning tickets",wins.length+" / "+checked.length)+'</div><p class="finance-caption">'+tickets.length+' tickets saved · '+checked.length+' ticket outcomes checked against matching draw results.</p></section>';
 const monthHtml='<section class="insight-block"><p class="kicker">MONTHLY SUMMARY</p>'+(monthly.length?'<div class="insight-table">'+monthly.map(([m,v])=>'<div><b>'+esc(m)+'</b><span>Spend '+moneyText(v.spent)+'</span><span>Won '+moneyText(v.won)+'</span><strong>'+(v.won-v.spent<0?"−":"+")+moneyText(Math.abs(v.won-v.spent))+'</strong></div>').join("")+'</div>':'<p class="muted">No monthly activity yet.</p>')+'</section>';
 const perfHtml='<section class="insight-block"><p class="kicker">LOTTERY & DRAW PERFORMANCE</p>'+(Object.keys(performance).length?'<div class="insight-table">'+Object.entries(performance).sort((a,b)=>b[1].spent-a[1].spent).map(([name,v])=>'<div class="performance-row"><b>'+esc(name)+'</b><span>Spend '+moneyText(v.spent)+'</span><span>Won '+moneyText(v.won)+'</span><span>'+v.wins+' / '+v.checked+' wins checked</span></div>').join("")+'</div>':'<p class="muted">Performance will appear after purchases are recorded.</p>')+'</section>';
 const repeatHtml='<section class="insight-block"><p class="kicker">REPEATED MAIN NUMBERS</p>'+(repeatList.length?'<div class="insight-table">'+repeatList.map(([n,v])=>'<div><b class="number-code">'+esc(n)+'</b><span>Played '+v.count+' times</span><span>'+esc(v.dates.sort().join(", "))+'</span></div>').join("")+'</div>':'<p class="muted">No repeated 5-digit numbers yet.</p>')+'</section>';
 const digitsHtml='<section class="insight-block"><p class="kicker">DIGIT FREQUENCY BY POSITION</p><p class="muted">Counts each digit by its position across saved 5-digit ticket numbers.</p>'+(tickets.length?positionHtml:'<p class="muted">Add tickets to see digit frequencies.</p>')+'</section>';
 const purchasesHtml=purchases.length?'<div class="history-summary"><b>'+purchases.length+' purchases</b><span>'+tickets.length+' individual tickets</span></div><div id="purchase-history" class="purchase-history">'+purchases.map(p=>{const ts=all.filter(t=>t.type==="ticket"&&t.purchaseId===p.id).sort((a,b)=>(a.ticketIndex||0)-(b.ticketIndex||0));return '<article class="history-card"><div class="history-head"><div><span class="history-tag">'+esc(p.lottery==="sikkim"?"Sikkim Lottery":"Dear Lottery")+'</span><h3>'+esc(p.drawName||"Draw")+'</h3><small>Draw date: '+esc(p.drawDate||"")+'</small></div><strong>'+money(Number(p.amount)||0)+'</strong></div><div class="history-meta"><span>'+Number(p.quantity||ts.length)+' tickets</span><span>₹'+Number(p.unitPrice||7)+' each</span></div><details><summary>View '+ts.length+' saved ticket numbers</summary><div class="saved-ticket-list">'+ts.map((t,i)=>'<div><span>Ticket '+(i+1)+'</span><b>'+esc(t.prefix)+'-'+esc(t.alphabet)+'-'+esc(t.main)+'</b></div>').join("")+'</div></details><div class="purchase-controls"><button class="edit-purchase" type="button" data-edit-purchase="'+p.id+'">Edit purchase</button><button class="delete-purchase" type="button" data-delete-purchase="'+p.id+'">Delete this purchase</button></div></article>'}).join("")+'</div>':'<div class="empty-state"><h3>No purchases yet</h3><p>Saved purchases and their individual ticket numbers will appear here.</p></div>';
 host.innerHTML=analytics+monthHtml+perfHtml+repeatHtml+digitsHtml+nearMissHtml+'<section class="insight-block"><p class="kicker">PURCHASE HISTORY</p>'+purchasesHtml+'</section><p class="finance-disclaimer">These insights describe recorded past activity only. Digit frequencies and repeats do not predict or improve the odds of future lottery results.</p>';
 const exportNear=host.querySelector("#export-near-miss");if(exportNear)exportNear.addEventListener("click",()=>{if(!nearMisses.length){notify("There are no near-miss records to export.");return}const quote=v=>'"'+String(v??"").replace(/"/g,'""')+'"';const lines=[["Ticket","Lottery","Draw","Draw date","Prize category","Winning number","Ticket number","Difference","Allowed range"],...nearMisses.map(x=>[x.ticket.prefix+"-"+x.ticket.alphabet+"-"+x.ticket.main,x.ticket.lottery,x.result.drawName,x.result.drawDate,x.prizeName,x.winningNumber,x.ticket.main,x.difference,x.rule])];const csv="\\uFEFF"+lines.map(row=>row.map(quote).join(",")).join("\\r\\n");const blob=new Blob([csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="lottery-genius-near-miss-"+localDate()+".csv";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);notify("Near-miss CSV export started.")});
 const nearSearch=host.querySelector("#near-miss-search");if(nearSearch)nearSearch.addEventListener("input",()=>{const q=nearSearch.value.trim().toLowerCase(),items=[...host.querySelectorAll(".near-miss-row")];let shown=0;items.forEach(el=>{const match=el.dataset.search.includes(q);el.hidden=!match;if(match)shown++});const count=host.querySelector("#near-miss-count");if(count)count.textContent=shown+" of "+items.length+" near-miss record(s) shown";});
 host.querySelectorAll("[data-edit-purchase]").forEach(btn=>btn.addEventListener("click",()=>purchaseView(Number(btn.dataset.editPurchase))));
 host.querySelectorAll("[data-delete-purchase]").forEach(btn=>btn.addEventListener("click",async()=>{const id=Number(btn.dataset.deletePurchase);if(!confirm("Delete this purchase and all its individual ticket records? This cannot be undone."))return;try{await new Promise((resolve,reject)=>{const tx=database.transaction(STORE,"readwrite"),store=tx.objectStore(STORE),req=store.getAll();req.onsuccess=()=>deletePurchaseRecords(store,id,req.result);req.onerror=()=>{try{tx.abort()}catch{}};tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("Delete failed"))});await updateStats();await historyView();notify("Purchase and linked tickets deleted.")}catch(e){notify(e.message||"Could not delete purchase.")}}));
}

function assessResultCompleteness(fields){
 const specs=[
  ["1st prize serial",String(fields.firstPrefix||"")+"|"+String(fields.firstAlphabet||"")+"|"+String(fields.firstMain||""),1],
  ["Consolation",String(fields.consolation||""),1],
  ["2nd prize",String(fields.second||""),10],
  ["3rd prize",String(fields.third||""),10],
  ["4th prize",String(fields.fourth||""),10],
  ["5th prize",String(fields.fifth||""),100]
 ];
 const sections=specs.map(([label,raw,expected],index)=>{
  const hasFirstSerialData=String(fields.firstPrefix||"").trim()!==""||String(fields.firstMain||"").trim()!=="";
  const tokens=index===0?(hasFirstSerialData?[raw]:[]):raw.trim()?raw.trim().split(/[,;\s]+/).filter(Boolean):[];
  const length=index===1||index===2?5:4;
  const invalid=index===0?(tokens.length&&!/^\d{2}\|[A-EGHJKL]\|\d{5}$/.test(tokens[0])?tokens.length:0):tokens.filter(x=>!(new RegExp("^\\d{"+length+"}$")).test(x)).length;
  const seen=new Set(),duplicates=[];
  if(index>=2)tokens.forEach(x=>{if(seen.has(x))duplicates.push(x);else seen.add(x)});
  const issues=[];
  if(tokens.length!==expected)issues.push(tokens.length+" of "+expected);
  if(invalid)issues.push(invalid+" malformed");
  if(duplicates.length)issues.push("duplicate: "+[...new Set(duplicates)].join(", "));
  return {label,count:tokens.length,expected,issues,complete:tokens.length===expected&&!invalid&&!duplicates.length};
 });
 const date=String(fields.drawDate||""),match=date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 let validDate=false;
 if(match){const y=Number(match[1]),m=Number(match[2]),d=Number(match[3]),check=new Date(Date.UTC(y,m-1,d));validDate=check.getUTCFullYear()===y&&check.getUTCMonth()===m-1&&check.getUTCDate()===d}
 const metadataIssues=[];
 if(!validDate)metadataIssues.push("Draw date is missing or invalid");
 if((fields.lottery==="dear"&&!["1pm","8pm"].includes(fields.drawTime))||(fields.lottery==="sikkim"&&fields.drawTime!=="6pm"))metadataIssues.push("Draw time does not match the selected lottery schedule");
 if(!ALPHABETS.includes(String(fields.firstAlphabet||"")))metadataIssues.push("1st-prize alphabet is invalid");
 const issues=[...sections.filter(x=>!x.complete).map(x=>x.label+": "+x.issues.join(", ")),...metadataIssues];
 return {complete:issues.length===0,sections,issues};
}
function parseNumbers(value,length){const parts=String(value||"").split(/[,;\s]+/).map(x=>x.trim()).filter(Boolean);if(parts.some(x=>!(new RegExp("^\\d{"+length+"}$")).test(x)))throw Error("Enter only "+length+"-digit numbers, separated by commas.");if(new Set(parts).size!==parts.length)throw Error("Duplicate winning numbers are not allowed. Remove repeated entries and verify the list.");return parts}
function resultView(editId=null){
 getAll().then(all=>{
  const editing=editId?all.find(r=>r.type==="result"&&r.id===Number(editId)):null,d=editing||{};
  $("view-content").innerHTML=`
  <form id="result-form" class="result-form">
   <p class="result-intro">Upload the official result photograph to extract numbers with OCR, then verify and correct every field before saving. Manual entry remains available.</p>
   <section class="result-upload">
    <label>Official result photograph</label>
    <div class="result-photo-actions">
     <button class="secondary" id="result-camera-btn" type="button">▣ Take photo</button>
     <button class="secondary" id="result-file-btn" type="button">▧ Choose from Photos / Files</button>
    </div>
    <input id="result-camera" type="file" accept="image/*" capture="environment" hidden>
    <input id="result-photo" type="file" accept="image/*" hidden>
    <button class="secondary" id="scan-result-photo" type="button">Scan selected photo (OCR)</button>
    <button class="secondary" id="correct-result-perspective" type="button">▱ Correct poster perspective (optional)</button>
    <p class="form-note">If the poster was photographed at an angle, select its four outer corners before scanning. Otherwise scan normally.</p>
    <p id="result-ocr-status" class="form-note" aria-live="polite">No result image scanned. You can also enter all numbers manually below.</p>
    <details id="result-ocr-raw" hidden><summary>View extracted OCR text</summary><pre id="result-ocr-text"></pre></details>
   </section>
   <div class="form-grid">
    <label>Lottery type<select id="result-lottery"><option value="dear">Dear Lottery (Nagaland)</option><option value="sikkim">Sikkim Lottery</option></select></label>
    <label>Draw date<input id="result-date" type="date" value="${esc(d.drawDate||localDate())}" required></label>
    <label id="result-time-wrap">Draw time<select id="result-time"><option value="1pm">1:00 PM</option><option value="6pm">6:00 PM</option><option value="8pm">8:00 PM</option></select></label>
    <label>Official draw number<input id="result-draw-number" inputmode="numeric" maxlength="12" placeholder="e.g. 57" value="${esc(d.drawNumber||"")}"></label>
    <label class="wide-field">Draw name<input id="result-draw-name" maxlength="80" placeholder="e.g. Horizon Friday" value="${esc(d.drawName||"")}"></label>
   </div>
   <div class="draw-preview" id="result-draw-preview"></div>
   <h3>1st prize · ₹1 Crore</h3><p class="form-note">Full match: 2-digit prefix, alphabet and 5-digit number.</p>
   <div class="form-grid">
    <label>Prefix number<input id="first-prefix" inputmode="numeric" maxlength="2" placeholder="91" value="${esc(d.firstPrize?.prefix||"")}" required></label>
    <label>Alphabet<select id="first-alpha">${ALPHABETS.map(a=>'<option value="'+a+'">'+a+'</option>').join("")}</select></label>
    <label class="wide-field">Main 5-digit number<input id="first-main" inputmode="numeric" maxlength="5" placeholder="12345" value="${esc(d.firstPrize?.main||"")}" required></label>
   </div>
   <h3>Consolation prize · ₹1,000</h3><p class="form-note">Capture the official consolation 5-digit number separately. If blank on an older record, matching falls back to the 1st-prize main number.</p>
   <label class="full-label">Consolation number<input id="consolation-number" inputmode="numeric" maxlength="5" placeholder="Same as 1st-prize main number when applicable" value="${esc(d.consolationNumber||d.firstPrize?.main||"")}"></label>
   <h3>2nd prize · ₹10,000 per matching ticket</h3><p class="form-note">Main 5-digit number only. Separate multiple numbers with commas.</p>
   <label class="full-label">2nd prize numbers<input id="second-numbers" inputmode="numeric" placeholder="12345, 67890" value="${esc((d.secondNumbers||[]).join(", "))}"></label>
   <h3>3rd, 4th & 5th prizes</h3><p class="form-note">Enter the last 4 digits for each prize. Separate multiple numbers with commas.</p>
   <label class="full-label">3rd prize · ₹500<input id="third-numbers" inputmode="numeric" placeholder="2345, 7890" value="${esc((d.thirdNumbers||[]).join(", "))}"></label>
   <label class="full-label">4th prize · ₹250<input id="fourth-numbers" inputmode="numeric" placeholder="3456, 8901" value="${esc((d.fourthNumbers||[]).join(", "))}"></label>
   <label class="full-label">5th prize · ₹120<input id="fifth-numbers" inputmode="numeric" placeholder="4567, 9012" value="${esc((d.fifthNumbers||[]).join(", "))}"></label>
   <section class="result-validation" id="result-validation" aria-live="polite">
    <b>Result completeness check</b>
    <div id="result-count-summary">Expected: 1 first-prize serial, 1 consolation, 10 second-prize, 10 third-prize, 10 fourth-prize and 100 fifth-prize numbers.</div>
   </section>
   <p class="form-error" id="result-error" role="alert"></p>
   <button class="primary save-purchase" type="submit" disabled aria-disabled="true">${editing?"Update draw result":"Save draw result & check tickets"}</button>
   ${editing?'<button class="secondary result-cancel" id="cancel-result-edit" type="button">Cancel editing</button>':""}
  </form><div class="result-history" id="result-history"></div>`;
  $("result-lottery").value=d.lottery||"dear";$("first-alpha").value=d.firstPrize?.alphabet||"A";$("result-time").value=d.drawTime||"1pm";
  const refresh=()=>{const isSikkim=$("result-lottery").value==="sikkim";$("result-time-wrap").hidden=isSikkim;if(isSikkim)$("result-time").value="6pm";else if(!["1pm","8pm"].includes($("result-time").value))$("result-time").value="1pm";const suggested=drawLabel($("result-lottery").value,isSikkim?"6pm":$("result-time").value,$("result-date").value);$("result-draw-preview").textContent=suggested;if(!$("result-draw-name").value.trim())$("result-draw-name").value=suggested.split(" · ")[0].replace(/^(Dear |Sikkim Lottery · )/,"")};
  ["result-lottery","result-date","result-time"].forEach(id=>$(id).addEventListener("change",refresh));refresh();
  const selectResultImage=input=>{const file=input.files?.[0];if(file){$("result-ocr-status").textContent="Selected: "+file.name+". Tap Scan selected photo (OCR) to extract values."; $("result-ocr-status").dataset.selectedInput=input.id;}};
  $("result-camera-btn").addEventListener("click",()=>$("result-camera").click());
  $("result-file-btn").addEventListener("click",()=>$("result-photo").click());
  ["result-camera","result-photo"].forEach(id=>$(id).addEventListener("change",e=>selectResultImage(e.target)));
  $("scan-result-photo").addEventListener("click",()=>{const chosenId=$("result-ocr-status").dataset.selectedInput||"result-photo",file=$(chosenId).files?.[0];if(file)scanResultPhoto(file);else $("result-ocr-status").textContent="Take a photo or choose an image from Photos / Files first.";});
  $("correct-result-perspective").addEventListener("click",async()=>{
   const chosenId=$("result-ocr-status").dataset.selectedInput||"result-photo",file=$(chosenId).files?.[0];
   if(!file){$("result-ocr-status").textContent="Choose or take a result photograph first.";return}
   const button=$("correct-result-perspective");button.disabled=true;
   try{
    const selection=await choosePerspectiveCorners(file);if(!selection)return;
    const corrected=await new Promise((resolve,reject)=>selection.canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Could not create corrected image.")),"image/jpeg",.94));
    const correctedFile=new File([corrected],file.name.replace(/\.[^.]+$/,"")+"_perspective-corrected.jpg",{type:"image/jpeg"});
    $("result-ocr-status").textContent="Perspective corrected. Starting OCR…";
    await scanResultPhoto(correctedFile);
    $("result-ocr-status").dataset.perspectiveCorrected="true";
   }catch(err){$("result-ocr-status").textContent=err.message||"Perspective correction failed. You can scan the original or enter results manually."}
   finally{button.disabled=false}
  });
  const resultFields=()=>({lottery:$("result-lottery").value,drawDate:$("result-date").value,drawTime:$("result-time").value,firstPrefix:$("first-prefix").value.trim(),firstAlphabet:$("first-alpha").value,firstMain:$("first-main").value.trim(),consolation:$("consolation-number").value.trim(),second:$("second-numbers").value,third:$("third-numbers").value,fourth:$("fourth-numbers").value,fifth:$("fifth-numbers").value});
  const updateResultCounts=()=>{
   const assessment=assessResultCompleteness(resultFields());
   $("result-count-summary").innerHTML=assessment.sections.map(section=>"<div>"+section.label+": <b>"+section.count+" / "+section.expected+"</b>"+(section.issues.length?" · "+esc(section.issues.join("; ")):" · Ready")+"</div>").join("")+(assessment.issues.length?'<p class="form-note">Review required: '+esc(assessment.issues.join(" · "))+'</p>':'<p class="form-note">All required sections are complete. Verify every digit against the official image before saving.</p>');
   $("result-validation").dataset.complete=String(assessment.complete);
   const saveButton=$("result-form").querySelector('button[type="submit"]');
   saveButton.disabled=!assessment.complete;
   saveButton.setAttribute("aria-disabled",String(!assessment.complete));
  };
  ["first-prefix","first-main","consolation-number","second-numbers","third-numbers","fourth-numbers","fifth-numbers"].forEach(id=>$(id).addEventListener("input",updateResultCounts));
  ["first-alpha","result-lottery","result-date","result-time"].forEach(id=>$(id).addEventListener("change",updateResultCounts));
  updateResultCounts();
  $("result-form").addEventListener("submit",e=>saveResult(e,editing?.id));
  if(editing)$("cancel-result-edit").addEventListener("click",()=>resultView());
  renderResultHistory(all);
 });
}
function renderResultHistory(all){
 const results=all.filter(r=>r.type==="result").sort((a,b)=>String(b.drawDate).localeCompare(String(a.drawDate))),host=$("result-history");if(!host)return;
 host.innerHTML='<h3>Saved draw results</h3>'+(results.length?results.map(r=>'<article class="result-history-card"><div><b>'+esc(r.drawName)+'</b><small>'+esc(r.drawDate)+' · '+(r.lottery==="sikkim"?"Sikkim":"Dear Lottery")+'</small></div><div class="result-actions"><button type="button" data-edit-result="'+r.id+'">Edit</button><button type="button" data-delete-result="'+r.id+'">Delete</button></div></article>').join(""):'<p class="muted">No draw results saved yet.</p>');
 host.querySelectorAll("[data-edit-result]").forEach(b=>b.addEventListener("click",()=>resultView(b.dataset.editResult)));
 host.querySelectorAll("[data-delete-result]").forEach(b=>b.addEventListener("click",async()=>{const id=Number(b.dataset.deleteResult);if(!confirm("Delete this draw result? Saved tickets will remain, but their match report will no longer be available."))return;try{const target=(await getAll()).find(x=>x.type==="result"&&x.id===id);if(!target)throw Error("Draw result not found.");const drawKey=[target.lottery,target.drawDate,target.drawTime].join("|");await new Promise((resolve,reject)=>{const tx=database.transaction(STORE,"readwrite"),store=tx.objectStore(STORE),req=store.getAll();req.onsuccess=()=>deleteResultRecords(store,id,drawKey,req.result);req.onerror=()=>{try{tx.abort()}catch{}};tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("Delete failed"));tx.onabort=()=>reject(tx.error||Error("Delete cancelled"))});renderResultHistory(await getAll());notify("Draw result deleted.")}catch(e){notify(e.message||"Could not delete result.")}}));
}

function extractOcrNumberList(text,digits){
 const clean=String(text||"").toUpperCase().replace(/[–—]/g,"-").replace(/[|]/g," ").replace(/O(?=\d)/g,"0").replace(/(?<=\d)O/g,"0");
 const rx=new RegExp("(?<!\\d)\\d{"+Number(digits)+"}(?!\\d)","g");
 return [...new Set(clean.match(rx)||[])];
}
function extractOcrFixedWidthRows(text,digits,perRow=5){
 const target=Number(digits)*Number(perRow),rows=String(text||"").toUpperCase().replace(/[OQ]/g,"0").split(/\r?\n/),values=[];
 for(const row of rows){
  if(/\b(?:PRIZE|WINNER|AMOUNT|SELLER|MRP|CONSOLATION|DRAW)\b/.test(row))continue;
  const compact=row.replace(/[^0-9]/g,"");
  // Some OCR layouts merge the small prize label at the left of a row with
  // the five winning numbers. Keep the rightmost fixed-width number block.
  if(compact.length>=target&&compact.length<=target+8){
   const block=compact.slice(-target);
   for(let i=0;i<block.length;i+=digits)values.push(block.slice(i,i+digits));
   continue;
  }
  // Other OCR layouts keep individual numbers separated by spaces or newlines.
  const tokens=row.match(new RegExp("(?<!\\d)\\d{"+Number(digits)+"}(?!\\d)","g"))||[];
  values.push(...tokens);
 }
 return values;
}
function resultOcrDigits(text){
  const clean=String(text||"").toUpperCase().replace(/[–—]/g,"-").replace(/[|]/g," ").replace(/O(?=\d)/g,"0").replace(/(?<=\d)O/g,"0");
  const lines=clean.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const findSection=n=>{const re=new RegExp("(?:^|\\b)"+n+"\\s*(?:ST|ND|RD|TH)?\\s*(?:PRIZE|PRIZE AMOUNT)","i");return lines.findIndex(x=>re.test(x))};
  const starts=[2,3,4,5].map(findSection),values={second:[],third:[],fourth:[],fifth:[]},keys=["second","third","fourth","fifth"];
  for(let i=0;i<4;i++){
   if(starts[i]<0)continue;
   const end=starts.slice(i+1).find(n=>n>starts[i]);
   let section=lines.slice(starts[i],end===undefined?lines.length:end).join(" ");
   // Remove explicitly labelled payout amounts before extracting winning numbers.
   section=section.replace(/(?:₹|RS\.?\s*)\s*[\d,]+/g," ");
   const len=i===0?5:4;
   values[keys[i]]=extractOcrNumberList(section,len);
  }
  const serial=clean.match(/(?:^|[^A-Z0-9])(\d{2})0?[\s-]*([A-EGHJKL])[\s-]*(\d{5})(?!\d)/);
  const labelled=pattern=>{const i=lines.findIndex(x=>pattern.test(x));return i<0?"":lines.slice(i,Math.min(lines.length,i+2)).join(" ")};
  const dateText=labelled(/\b(?:DATE|DRAW DATE)\b/i),dateMatch=(dateText+" "+clean).match(/\b(0?[1-9]|[12]\d|3[01])[/-](0?[1-9]|1[0-2])[/-](20\d{2}|\d{2})\b/);
  const year=dateMatch?(dateMatch[3].length===2?"20"+dateMatch[3]:dateMatch[3]):"";
  let drawDate="";
  if(dateMatch){
   const day=Number(dateMatch[1]),month=Number(dateMatch[2]),yearNumber=Number(year);
   const checked=new Date(Date.UTC(yearNumber,month-1,day));
   if(checked.getUTCFullYear()===yearNumber&&checked.getUTCMonth()===month-1&&checked.getUTCDate()===day){
    drawDate=year+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0");
   }
  }
  const timeText=labelled(/\b(?:DRAW TIME|TIME)\b/i)+" "+clean,timeMatch=timeText.match(/\b(1|6|8)\s*(?::?00)?\s*PM\b/i);
  const timeHour=timeMatch?timeMatch[1]:"";
  const drawTime=timeHour?(timeHour==="1"?"1pm":timeHour==="6"?"6pm":"8pm"):"";
  const drawNoText=labelled(/\bDRAW\s*(?:NO|NUMBER|#)\b/i),drawNoMatch=drawNoText.match(/DRAW\s*(?:NO|NUMBER|#)\s*[:.#-]?\s*(\d{1,6})/i);
  const consolationText=labelled(/\bCONSOLATION\b/i),consolationMatch=consolationText.match(/\b(\d{5})\b/);
  return {first:serial?{prefix:serial[1],alphabet:serial[2],main:serial[3]}:null,...values,drawDate,drawTime,drawNumber:drawNoMatch?drawNoMatch[1]:"",consolationNumber:consolationMatch?consolationMatch[1]:"",sectionsFound:starts.filter(n=>n>=0).length};
 }
function cropResultRegion(source,topRatio,bottomRatio,scale=1.75){
 const crop=document.createElement("canvas"),top=Math.round(source.height*topRatio),height=Math.max(1,Math.round(source.height*(bottomRatio-topRatio)));
 crop.width=Math.round(source.width*scale);crop.height=Math.round(height*scale);
 crop.getContext("2d").imageSmoothingEnabled=true;
 crop.getContext("2d").imageSmoothingQuality="high";
 crop.getContext("2d").drawImage(source,0,top,source.width,height,0,0,crop.width,crop.height);
 return crop;
}

function makeResultOrientations(source){
 const variants=[];
 for(const angle of [0,90,180,270]){
  const swap=angle===90||angle===270,c=document.createElement("canvas");
  c.width=swap?source.height:source.width;c.height=swap?source.width:source.height;
  const ctx=c.getContext("2d");
  if(angle){ctx.translate(c.width/2,c.height/2);ctx.rotate(angle*Math.PI/180);ctx.drawImage(source,-source.width/2,-source.height/2)}
  else ctx.drawImage(source,0,0);
  variants.push({canvas:c,angle});
 }
 return variants;
}
function cropResultBox(source,xRatio,topRatio,widthRatio,bottomRatio,scale=2.5){
 const crop=document.createElement("canvas"),x=Math.round(source.width*xRatio),y=Math.round(source.height*topRatio);
 const width=Math.max(1,Math.round(source.width*widthRatio)),height=Math.max(1,Math.round(source.height*(bottomRatio-topRatio)));
 crop.width=Math.round(width*scale);crop.height=Math.round(height*scale);
 const ctx=crop.getContext("2d");ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
 ctx.drawImage(source,x,y,width,height,0,0,crop.width,crop.height);return crop;
}

function solvePerspectiveSystem(matrix,values){
 const n=values.length,a=matrix.map((row,i)=>row.slice().concat(values[i]));
 for(let col=0;col<n;col++){
  let pivot=col;for(let r=col+1;r<n;r++)if(Math.abs(a[r][col])>Math.abs(a[pivot][col]))pivot=r;
  if(Math.abs(a[pivot][col])<1e-10)throw Error("Selected corners do not form a usable quadrilateral. Please choose four distinct corners.");
  [a[col],a[pivot]]=[a[pivot],a[col]];
  const div=a[col][col];for(let j=col;j<=n;j++)a[col][j]/=div;
  for(let r=0;r<n;r++)if(r!==col){const factor=a[r][col];for(let j=col;j<=n;j++)a[r][j]-=factor*a[col][j];}
 }
 return a.map(row=>row[n]);
}
function getPerspectiveMap(destinationPoints,sourcePoints){
 const matrix=[],values=[];
 for(let i=0;i<4;i++){
  const {x:u,y:v}=destinationPoints[i],{x,y}=sourcePoints[i];
  matrix.push([u,v,1,0,0,0,-u*x,-v*x]);values.push(x);
  matrix.push([0,0,0,u,v,1,-u*y,-v*y]);values.push(y);
 }
 return solvePerspectiveSystem(matrix,values);
}
function warpPerspectiveCanvas(source,points){
 if(!Array.isArray(points)||points.length!==4)throw Error("Select four poster corners in order: top-left, top-right, bottom-right, bottom-left.");
 const [tl,tr,br,bl]=points,distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 if(points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>=source.width||p.y>=source.height))throw Error("A selected corner is outside the photograph. Reset and select all four corners again.");
 if(points.some((p,i)=>distance(p,points[(i+1)%4])<25))throw Error("Two selected corners are too close together. Select the four outer corners clearly.");
 const cross=points.map((p,i)=>{const q=points[(i+1)%4],r=points[(i+2)%4];return (q.x-p.x)*(r.y-q.y)-(q.y-p.y)*(r.x-q.x)});
 if(cross.some(v=>Math.abs(v)<100)||!(cross.every(v=>v>0)||cross.every(v=>v<0)))throw Error("The four points must form a convex poster outline in clockwise or anticlockwise order. Reset and select TL, TR, BR, BL.");
 const area=Math.abs(points.reduce((sum,p,i)=>sum+p.x*points[(i+1)%4].y-p.y*points[(i+1)%4].x,0))/2;
 if(area<source.width*source.height*.05)throw Error("The selected area is too small compared with the photograph. Select the complete poster.");
 const width=Math.round(Math.max(distance(tl,tr),distance(bl,br))),height=Math.round(Math.max(distance(tl,bl),distance(tr,br)));
 if(width<200||height<250)throw Error("The selected poster area is too small. Select the four outer poster corners.");
 if(width>5000||height>7000||width*height>18000000)throw Error("The selected poster area is too large to correct safely. Use a smaller image.");
 const output=document.createElement("canvas");output.width=width;output.height=height;
 const srcCtx=source.getContext("2d",{willReadFrequently:true}),dstCtx=output.getContext("2d",{willReadFrequently:true});
 const src=srcCtx.getImageData(0,0,source.width,source.height),dst=dstCtx.createImageData(width,height),s=src.data,d=dst.data;
 const map=getPerspectiveMap([{x:0,y:0},{x:width-1,y:0},{x:width-1,y:height-1},{x:0,y:height-1}],points);
 const [a,b,c,d0,e,f,g,h]=map;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const den=g*x+h*y+1;if(Math.abs(den)<1e-9)continue;
  const sx=(a*x+b*y+c)/den,sy=(d0*x+e*y+f)/den;
  if(sx<0||sy<0||sx>=source.width-1||sy>=source.height-1)continue;
  const x0=Math.floor(sx),y0=Math.floor(sy),fx=sx-x0,fy=sy-y0;
  const i=(y*width+x)*4,i00=(y0*source.width+x0)*4,i10=i00+4,i01=i00+source.width*4,i11=i01+4;
  for(let k=0;k<4;k++){const top=s[i00+k]*(1-fx)+s[i10+k]*fx,bottom=s[i01+k]*(1-fx)+s[i11+k]*fx;d[i+k]=top*(1-fy)+bottom*fy}
 }
 dstCtx.putImageData(dst,0,0);return output;
}
async function choosePerspectiveCorners(file){
 const image=await createImageBitmap(file),scale=Math.min(1,1000/Math.max(image.width,image.height));
 const preview=document.createElement("canvas");preview.width=Math.round(image.width*scale);preview.height=Math.round(image.height*scale);
 preview.getContext("2d").drawImage(image,0,0,preview.width,preview.height);
 const overlay=document.createElement("div");
 overlay.style.cssText="position:fixed;inset:0;z-index:10000;background:#101827;color:white;display:flex;flex-direction:column;gap:10px;padding:14px;overflow:auto";
 const title=document.createElement("h3");title.textContent="Correct poster perspective";
 const note=document.createElement("p");note.textContent="Tap the four OUTER poster corners in order: top-left, top-right, bottom-right, bottom-left. Keep the entire result poster inside the selection.";
 const count=document.createElement("p");count.textContent="0 of 4 corners selected";
 const stage=document.createElement("div");stage.style.cssText="position:relative;margin:auto;max-width:100%;touch-action:manipulation";
 preview.style.cssText="display:block;max-width:100%;max-height:65vh;width:auto;height:auto";
 const markers=document.createElement("canvas");markers.width=preview.width;markers.height=preview.height;markers.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
 stage.append(preview,markers);
 const actions=document.createElement("div");actions.style.cssText="display:flex;gap:8px;justify-content:center;flex-wrap:wrap";
 const makeButton=label=>{const b=document.createElement("button");b.type="button";b.className="secondary";b.textContent=label;actions.append(b);return b};
 const undo=makeButton("Undo last"),reset=makeButton("Reset"),apply=makeButton("Correct & scan"),cancel=makeButton("Cancel");
 overlay.append(title,note,count,stage,actions);document.body.append(overlay);
 const points=[];
 function draw(){
  count.textContent=points.length+" of 4 corners selected";apply.disabled=points.length!==4;
  const ctx=markers.getContext("2d");ctx.clearRect(0,0,markers.width,markers.height);
  if(points.length){ctx.strokeStyle="#00e5ff";ctx.lineWidth=Math.max(3,preview.width/250);ctx.fillStyle="#ffdf00";ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x*scale,p.y*scale):ctx.moveTo(p.x*scale,p.y*scale));if(points.length===4)ctx.closePath();ctx.stroke();points.forEach((p,i)=>{const x=p.x*scale,y=p.y*scale;ctx.beginPath();ctx.arc(x,y,Math.max(7,preview.width/90),0,Math.PI*2);ctx.fill();ctx.fillStyle="#111";ctx.font="bold 18px sans-serif";ctx.fillText(String(i+1),x+8,y-8);ctx.fillStyle="#ffdf00"})}
 }
 preview.addEventListener("click",e=>{if(points.length===4)return;const r=preview.getBoundingClientRect();points.push({x:(e.clientX-r.left)*preview.width/r.width/scale,y:(e.clientY-r.top)*preview.height/r.height/scale});draw()});
 undo.onclick=()=>{points.pop();draw()};reset.onclick=()=>{points.length=0;draw()};
 const result=await new Promise(resolve=>{
  apply.onclick=()=>{try{resolve({canvas:warpPerspectiveCanvas(image,points)})}catch(err){note.textContent=err.message}};
  cancel.onclick=()=>resolve(null);
 });
 overlay.remove();image.close?.();return result;
}
function rotateResultCanvas(source,angle){
 const radians=angle*Math.PI/180,cos=Math.abs(Math.cos(radians)),sin=Math.abs(Math.sin(radians));
 const canvas=document.createElement("canvas");
 canvas.width=Math.ceil(source.width*cos+source.height*sin);
 canvas.height=Math.ceil(source.width*sin+source.height*cos);
 const ctx=canvas.getContext("2d");ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(radians);
 ctx.drawImage(source,-source.width/2,-source.height/2);return canvas;
}
function analyzeResultImageQuality(canvas){
 const ctx=canvas.getContext("2d",{willReadFrequently:true}),w=canvas.width,h=canvas.height;
 const step=Math.max(1,Math.floor(Math.min(w,h)/180)),data=ctx.getImageData(0,0,w,h).data;
 let sum=0,sumSq=0,count=0,dark=0,bright=0,edge=0,edgePairs=0;
 for(let y=0;y<h;y+=step*2)for(let x=0;x<w;x+=step*2){
  const i=(y*w+x)*4,l=.299*data[i]+.587*data[i+1]+.114*data[i+2];
  sum+=l;sumSq+=l*l;count++;if(l<35)dark++;if(l>245)bright++;
  if(x+step<w){const j=(y*w+x+step)*4,ll=.299*data[j]+.587*data[j+1]+.114*data[j+2];if(Math.abs(l-ll)>45)edge++ ;edgePairs++}
 }
 const mean=count?sum/count:0,variance=count?sumSq/count-mean*mean:0;
 const warnings=[];
 if(Math.min(w,h)<900)warnings.push("Image resolution is low; use the original photo if possible.");
 if(mean<55||mean>220)warnings.push("Image is very dark or washed out; improve lighting and retake if possible.");
 if(variance<350)warnings.push("Image contrast/detail is low; OCR may miss digits.");
 if(count&&dark/count>.28)warnings.push("Large dark areas may hide printed digits.");
 if(count&&bright/count>.45)warnings.push("Large overexposed areas may hide printed digits.");
 if(edgePairs&&edge/edgePairs<.025)warnings.push("Text edges are weak; check every recognised digit carefully.");
 return {width:w,height:h,meanLuminance:Math.round(mean),contrast:Math.round(Math.sqrt(Math.max(0,variance))),warnings};
}
function resultHeaderQuality(text){
 const value=String(text||"").toUpperCase();
 let score=0;
 if(/(?:^|[^A-Z0-9])\d{2}0?\s*[- ]?\s*[A-EGHJKL]\s*[- ]?\s*\d{5}(?!\d)/m.test(value))score+=8;
 if(/\b\d{1,2}[/-]\d{1,2}[/-](?:20)?\d{2}\b/.test(value))score+=4;
 if(/\bDRAW\s*(?:NO|NUMBER|#)\s*[:.#-]?\s*\d{1,6}\b/.test(value))score+=3;
 if(/\b(?:1|6|8)\s*(?::?00)?\s*PM\b/.test(value))score+=2;
 return score;
}
async function scanResultPhoto(file){
 const button=$("scan-result-photo"),status=$("result-ocr-status");if(!file.type.startsWith("image/")){status.textContent="Please choose an image file.";return}
 button.disabled=true;status.textContent="Preparing official result image…";let worker;
 try{
  const T=await loadTicketOcr(),prepared=await prepareOcrImage(file);
  const imageQuality=prepared.__sourceQuality||analyzeResultImageQuality(prepared);
  const orientations=makeResultOrientations(prepared);
  worker=await T.createWorker("eng",1,{logger:m=>{if(m.status==="recognizing text")status.textContent="Reading result photograph… "+Math.round((m.progress||0)*100)+"%"}});
  async function scoreOrientation(item){
   const roi=cropResultRegion(item.canvas,0,.29,1.6);
   await worker.setParameters({tessedit_pageseg_mode:"11",preserve_interword_spaces:"1",tessedit_char_whitelist:"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-/: "});
   const text=(await worker.recognize(roi)).data.text||"";
   return {...item,text,score:resultHeaderQuality(text)};
  }
  let orientationCandidates=[];
  for(const item of orientations)orientationCandidates.push(await scoreOrientation(item));
  orientationCandidates.sort((a,b)=>b.score-a.score);
  const cardinalBest=orientationCandidates[0];
  const fineCandidates=[];
  for(const angle of [-4,-2,0,2,4]){
   const canvas=angle===0?cardinalBest.canvas:rotateResultCanvas(cardinalBest.canvas,angle);
   fineCandidates.push(await scoreOrientation({canvas,angle:((cardinalBest.angle+angle)%360+360)%360,deskew:angle}));
  }
  fineCandidates.sort((a,b)=>b.score-a.score);
  const selected=fineCandidates[0],canvas=selected.canvas;
  if(selected.score<8)throw Error("The poster header could not be recognised confidently. Try a sharper, straight-on photograph or enter the result manually.");
  status.textContent="Poster alignment selected ("+selected.angle+"°"+(selected.deskew?" with "+selected.deskew+"° fine rotation":"")+"). Reading prize sections…";
  const serialCrop=cropResultBox(canvas,.30,.175,.60,.255,3.5);
  const metadataCrop=cropResultBox(canvas,.25,.105,.68,.195,3.0);
  const targetedHeader=[];
  for(const [roi,modes] of [[serialCrop,["7","8","13"]],[metadataCrop,["6","11","7"]]]){
   for(const psm of modes){
    await worker.setParameters({tessedit_pageseg_mode:psm,preserve_interword_spaces:"1",tessedit_char_whitelist:"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-/: "});
    targetedHeader.push((await worker.recognize(roi)).data.text||"");
   }
  }
  // Use fixed poster bands and isolate each prize row. The supplied real posters
  // print five winning numbers per line; reconstruct only when a line has exactly
  // 25 digits (2nd prize) or 20 digits (3rd/4th prize).
  // Sikkim result posters place the three prize bands immediately below
  // the first-prize/consolation strip. Keep each crop inside its own band:
  // 2nd: ~27.5–32.6%, 3rd: ~33.2–38.7%, 4th: ~39.1–44.6%.
  // The previous wider overlapping crops pulled adjacent rows and artwork
  // into the OCR input, which caused Android Tesseract.js to merge digits.
  const texts={},regionSpecs=[
   {key:"second",top:.274,bottom:.328,digits:5},
   {key:"third",top:.331,bottom:.389,digits:4},
   {key:"fourth",top:.390,bottom:.448,digits:4}
  ];
  const prizeTexts={};
  for(const spec of regionSpecs){
   const roi=cropResultRegion(canvas,spec.top,spec.bottom,2.5);
   const candidates=[];
   for(const psm of ["6","11"]){
    await worker.setParameters({tessedit_pageseg_mode:psm,preserve_interword_spaces:"1",tessedit_char_whitelist:"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"});
    const text=(await worker.recognize(roi)).data.text||"";
    const values=extractOcrFixedWidthRows(text,spec.digits,5);
    candidates.push({text,values,psm});
   }
   candidates.sort((a,b)=>{
    const aExact=a.values.length===10?1:0,bExact=b.values.length===10?1:0;
    return bExact-aExact||Math.abs(a.values.length-10)-Math.abs(b.values.length-10)||a.values.length-b.values.length;
   });
   prizeTexts[spec.key]=candidates[0];
  }
  texts.header=selected.text+"\n"+targetedHeader.join("\n");
  texts.prizes=Object.values(prizeTexts).map(x=>x.text).join("\n");
  const fifthCandidates=[];
  const fifthRegion=cropResultRegion(canvas,.70,.96,2.0);
  for(const psm of ["6","11"]){
   await worker.setParameters({tessedit_pageseg_mode:psm,preserve_interword_spaces:"1",tessedit_char_whitelist:"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"});
   const candidate=(await worker.recognize(fifthRegion)).data.text||"";
   const count=extractOcrNumberList(candidate,4).length;
   fifthCandidates.push({text:candidate,count,psm});
  }
  const fifthChoice=fifthCandidates.filter(x=>x.count===100).sort((a,b)=>Number(b.psm==="11")-Number(a.psm==="11"))[0]||fifthCandidates.sort((a,b)=>Math.abs(a.count-100)-Math.abs(b.count-100))[0];
  texts.fifth=fifthChoice.text;
  const header=resultOcrDigits(texts.header),prizes=resultOcrDigits(texts.prizes),fifthNumbers=extractOcrNumberList(texts.fifth,4);
  prizes.second=prizeTexts.second.values;
  prizes.third=prizeTexts.third.values;
  prizes.fourth=prizeTexts.fourth.values;
  // On these official posters the consolation number repeats the first-prize main number.
  if(!prizes.consolationNumber&&header.first)prizes.consolationNumber=header.first.main;
  const raw="[HEADER]\n"+texts.header+"\n[2ND–4TH PRIZE AREA]\n"+texts.prizes+"\n[5TH PRIZE AREA]\n"+texts.fifth;
  $("result-ocr-text").textContent=raw;$("result-ocr-raw").hidden=false;
  if(header.first){$("first-prefix").value=header.first.prefix;$("first-alpha").value=header.first.alphabet;$("first-main").value=header.first.main}
  if(header.drawDate){$("result-date").value=header.drawDate;$("result-date").dispatchEvent(new Event("change",{bubbles:true}))}
  if(header.drawTime){
   const detectedLottery=header.drawTime==="6pm"?"sikkim":"dear";
   $("result-lottery").value=detectedLottery;
   $("result-lottery").dispatchEvent(new Event("change",{bubbles:true}));
   $("result-time").value=header.drawTime;
   $("result-time").dispatchEvent(new Event("change",{bubbles:true}));
  }
  if(header.drawNumber)$("result-draw-number").value=header.drawNumber;
  if(prizes.consolationNumber)$("consolation-number").value=prizes.consolationNumber;
  $("second-numbers").value=prizes.second.join(", ");
  $("third-numbers").value=prizes.third.join(", ");
  $("fourth-numbers").value=prizes.fourth.join(", ");
  $("fifth-numbers").value=fifthNumbers.join(", ");
  ["first-prefix","first-main","consolation-number","second-numbers","third-numbers","fourth-numbers","fifth-numbers"].forEach(id=>$(id).dispatchEvent(new Event("input",{bubbles:true})));
  const counts=[prizes.second.length,prizes.third.length,prizes.fourth.length,fifthNumbers.length];
  const extracted=(header.first?1:0)+counts.reduce((a,b)=>a+b,0);
  const assessment=assessResultCompleteness({lottery:$("result-lottery").value,drawDate:$("result-date").value,drawTime:$("result-time").value,firstPrefix:$("first-prefix").value,firstAlphabet:$("first-alpha").value,firstMain:$("first-main").value,consolation:$("consolation-number").value,second:$("second-numbers").value,third:$("third-numbers").value,fourth:$("fourth-numbers").value,fifth:$("fifth-numbers").value});
  $("result-count-summary").innerHTML=assessment.sections.map(section=>"<div>"+section.label+": <b>"+section.count+" / "+section.expected+"</b>"+(section.issues.length?" · "+esc(section.issues.join("; ")):" · Ready")+"</div>").join("")+(assessment.issues.length?'<p class="form-note">Review required: '+esc(assessment.issues.join(" · "))+'</p>':'<p class="form-note">All required sections are complete. Verify every digit against the official image before saving.</p>');
  $("result-validation").dataset.complete=String(assessment.complete);
  status.textContent="OCR extracted "+extracted+" prize value(s). "+(assessment.complete?"All required sections have the expected counts.":"Review required: "+assessment.issues.join(" · ")+".")+" "+(imageQuality.warnings.length?"Image quality warning: "+imageQuality.warnings.join(" "):"Image quality checks passed.")+" Verify every digit against the image; OCR is not guaranteed accurate. Nothing has been saved.";
  $("result-ocr-status").dataset.fileName=file.name;
  $("result-ocr-status").dataset.rawText=raw;
  $("result-ocr-status").dataset.entryMethod="ocr";
  notify("Result OCR completed. Verify and correct every number before saving.");
 }catch(err){status.textContent=err.message||"Result photo scan failed. Enter numbers manually.";notify(status.textContent)}
 finally{if(worker)try{await worker.terminate()}catch{}button.disabled=false}
}
function writeResultRecord(store,result,existingResult){
 if(!existingResult){store.add(result);return}
 result.id=Number(existingResult.id);
 const oldKey=[existingResult.lottery,existingResult.drawDate,existingResult.drawTime].join("|"),newKey=[result.lottery,result.drawDate,result.drawTime].join("|");
 if(oldKey!==newKey){
  const req=store.getAll();
  req.onsuccess=()=>{req.result.filter(x=>x.type==="alert"&&x.drawKey===oldKey).forEach(x=>store.delete(x.id));store.put(result)};
  req.onerror=()=>{try{store.transaction.abort()}catch{}};
 }else store.put(result);
}
function deleteResultRecords(store,resultId,drawKey,records){
 records.filter(x=>x.id===Number(resultId)||(x.type==="alert"&&x.drawKey===drawKey)).forEach(x=>store.delete(x.id));
}
async function saveResult(e,existingId){
 e.preventDefault();const error=$("result-error");error.textContent="";
 try{
  const lottery=$("result-lottery").value,date=$("result-date").value,time=$("result-time").value,prefix=$("first-prefix").value.trim(),alphabet=$("first-alpha").value,main=$("first-main").value.trim();
  const drawTime=time,drawName=$("result-draw-name").value.trim(),drawNumber=$("result-draw-number").value.trim(),consolationNumber=$("consolation-number").value.trim();
  const assessment=assessResultCompleteness({lottery,drawDate:date,drawTime,firstPrefix:prefix,firstAlphabet:alphabet,firstMain:main,consolation:consolationNumber,second:$("second-numbers").value,third:$("third-numbers").value,fourth:$("fourth-numbers").value,fifth:$("fifth-numbers").value});
  if(!assessment.complete)throw Error("Result cannot be saved yet. "+assessment.issues.join("; ")+". Complete and verify every required field.");
  if((lottery==="dear"&&!["1pm","8pm"].includes(drawTime))||(lottery==="sikkim"&&drawTime!=="6pm"))throw Error("Invalid draw time: Dear Lottery results must be 1 PM or 8 PM, and Sikkim results must be 6 PM.");
  const second=parseNumbers($("second-numbers").value,5),third=parseNumbers($("third-numbers").value,4),fourth=parseNumbers($("fourth-numbers").value,4),fifth=parseNumbers($("fifth-numbers").value,4);
  if(!date||!/^\d{2}$/.test(prefix)||!/^\d{5}$/.test(main))throw Error("Enter a valid draw date, 2-digit prefix and 5-digit 1st prize number.");
  if(!/^\d{5}$/.test(consolationNumber))throw Error("Consolation number must contain exactly 5 digits.");
  const expected=[["2nd prize",second,10],["3rd prize",third,10],["4th prize",fourth,10],["5th prize",fifth,100]];
  const incomplete=expected.filter(([label,values,count])=>values.length!==count);
  if(incomplete.length)throw Error("Result is incomplete: "+incomplete.map(([label,values,count])=>label+" has "+values.length+" of "+count).join("; ")+". Complete and verify every section before saving.");
  const all=await getAll(),existingResult=existingId?all.find(r=>r.type==="result"&&r.id===Number(existingId)):null,duplicate=all.find(r=>r.type==="result"&&r.id!==Number(existingId)&&r.lottery===lottery&&r.drawDate===date&&r.drawTime===drawTime);
  if(existingId&&!existingResult)throw Error("This saved result no longer exists. Reload the result list and try again.");
  if(duplicate)throw Error("A result is already saved for this draw. Use Edit in Saved draw results.");
  const result={type:"result",lottery,drawDate:date,drawTime,drawName,firstPrize:{prefix,alphabet,main},consolationNumber,drawNumber,secondNumbers:second,thirdNumbers:third,fourthNumbers:fourth,fifthNumbers:fifth,entryMethod:$("result-ocr-status").dataset.entryMethod||"manual",sourceFileName:$("result-ocr-status").dataset.fileName||"",ocrText:$("result-ocr-status").dataset.rawText||"",verifiedAt:new Date().toISOString(),createdAt:existingResult?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
  if(!confirm((existingId?"Update":"Save")+" official result for "+drawName+" and check matching tickets?"))return;
  const tx=database.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);writeResultRecord(store,result,existingResult);
  await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("Could not save draw result."));tx.onabort=()=>reject(tx.error||Error("Save cancelled."))});
  let fresh=await getAll(),saved=fresh.find(r=>r.type==="result"&&r.lottery===lottery&&r.drawDate===date&&r.drawTime===drawTime);await syncWinningAlerts(saved,fresh);fresh=await getAll();const newAlerts=fresh.filter(x=>x.type==="alert"&&x.drawKey===[lottery,date,drawTime].join("|")&&!x.read).length;await updateStats();showResultMatches(saved,fresh);notify("Draw result saved. "+newAlerts+" new winning alert(s).");
 }catch(err){error.textContent=err.message||"Could not save result."}
}
function getTicketPrize(t,r){
 const f=r.firstPrize;if(t.prefix===f.prefix&&t.alphabet===f.alphabet&&t.main===f.main)return{name:"1st Prize",amount:10000000};
 if(r.secondNumbers.includes(t.main))return{name:"2nd Prize",amount:10000};
 const suffix=t.main.slice(-4);if(r.thirdNumbers.includes(suffix))return{name:"3rd Prize",amount:500};if(r.fourthNumbers.includes(suffix))return{name:"4th Prize",amount:250};if(r.fifthNumbers.includes(suffix))return{name:"5th Prize",amount:120};return null;
}
function getTicketOutcome(t,r){return getTicketPrize(t,r)||(t.main===(r.consolationNumber||r.firstPrize.main)?{name:"Consolation",amount:1000}:null)}
function showResultMatches(result,all){
 const tickets=all.filter(t=>t.type==="ticket"&&t.lottery===result.lottery&&t.drawDate===result.drawDate&&t.drawTime===result.drawTime),matched=tickets.map(ticket=>({ticket,prize:getTicketPrize(ticket,result)})),outcomes=matched.map(x=>({ticket:x.ticket,prize:getTicketOutcome(x.ticket,result)})),won=outcomes.filter(x=>x.prize),total=won.reduce((n,x)=>n+x.prize.amount,0);
 $("view-content").innerHTML='<div class="match-summary"><p class="kicker">RESULT CHECK COMPLETE</p><h3>'+esc(result.drawName)+'</h3><div class="match-stats"><span><b>'+won.length+'</b><small>Winning tickets</small></span><span><b>'+money(total)+'</b><small>Total prize value</small></span></div><p class="form-note">Checked '+tickets.length+' saved ticket(s) for this exact draw. Only the highest applicable prize is counted per ticket.</p></div><div class="match-list">'+(outcomes.length?outcomes.map(x=>'<div class="match-row"><span>'+esc(x.ticket.prefix)+'-'+esc(x.ticket.alphabet)+'-'+esc(x.ticket.main)+'</span><b class="'+(x.prize?'is-winner':'')+'">'+(x.prize?esc(x.prize.name)+' · '+money(x.prize.amount):"No prize")+'</b></div>').join(""):'<p class="muted">No saved tickets were found for this draw.</p>')+'</div><div class="button-row"><button class="primary" id="add-another-result" type="button">Enter another result</button><button class="secondary" id="back-result-history" type="button">Saved results</button></div>';
 $("add-another-result").addEventListener("click",()=>resultView());$("back-result-history").addEventListener("click",()=>resultView());
}

function show(view){const views={purchases:["Ticket purchases",""],results:["Draw results",""],history:["History & insights",""],backup:["Backup & restore",`Keep a local copy and an optional private Google Drive copy. Google Drive stores the backup in this app’s private app-data area, not in your visible Drive folders.<div class="button-row"><button class="primary" id="export" type="button">Export local backup</button><label class="secondary" for="backup-file">Restore local file</label><input id="backup-file" type="file" accept=".json,application/json" hidden></div><div class="drive-box"><h3>Google Drive backup</h3><p>Connect the Google account you added as an OAuth test user. Access is requested only when you tap Connect.</p><div class="button-row"><button class="secondary" id="drive-connect" type="button">Connect Google Drive</button><button class="primary" id="drive-backup" type="button">Back up now</button><button class="secondary" id="drive-restore" type="button">Restore latest backup</button></div><p id="drive-status" class="muted" aria-live="polite">Not connected in this session.</p></div><p class="form-note">Restore replaces records currently on this device after confirmation. Keep periodic local exports too.</p>`],alerts:["Winning alerts",""]};$("workspace").hidden=false;$("view-title").textContent=views[view][0];$("view-content").innerHTML="<p>"+views[view][1]+"</p>";if(view==="purchases")purchaseView();if(view==="results")resultView();if(view==="history")historyView().catch(e=>notify(e.message||"Could not load history."));if(view==="backup"){$("export").addEventListener("click",exportBackup);$("backup-file").addEventListener("change",e=>importBackup(e.target.files[0]));$("drive-connect").addEventListener("click",async()=>{try{await connectDrive();updateDriveStatus("Google Drive connected for this session.");notify("Google Drive connected.")}catch(e){notify(e.message||"Google Drive connection failed.")}});$("drive-backup").addEventListener("click",async()=>{try{await cloudBackup()}catch(e){notify(e.message||"Google Drive backup failed.")}});$("drive-restore").addEventListener("click",async()=>{try{await cloudRestore()}catch(e){notify(e.message||"Google Drive restore failed. Local records were not changed.")}})}if(view==="alerts")alertsView().catch(e=>notify(e.message||"Could not load alerts."));$("workspace").scrollIntoView({behavior:"smooth",block:"start"})}

document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>show(b.dataset.view)));$("close-view").addEventListener("click",()=>$("workspace").hidden=true);
openDB().then(updateStats).catch(e=>{document.querySelector(".local").textContent="Storage unavailable";notify(e.message)});
if("serviceWorker"in navigator&&location.protocol.startsWith("http"))addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
if(new URLSearchParams(location.search).has("testMode"))window.__lotteryImageTest={rotateResultCanvas,analyzeResultImageQuality,makeResultOrientations,warpPerspectiveCanvas};
})();