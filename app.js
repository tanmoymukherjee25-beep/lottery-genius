(() => {
"use strict";
const DB="LotteryGenius", VERSION=1, STORE="records";
const $=id=>document.getElementById(id);
let database;
const ALPHABETS=["A","B","C","D","E","G","H","J","K","L"];
const GROUPS={g1:["A","B","C","D","E"],g2:["G","H","J","K","L"],g3:ALPHABETS};
const QUANTITIES=[5,20,25,30,50,100,200];
const DEAR_1=["Rise Monday","Shine Tuesday","Spark Wednesday","Star Thursday","Victory Friday","Vision Saturday","Wish Sunday"];
const DEAR_8=["Clover Monday","Destiny Tuesday","Dream Wednesday","Lucky Thursday","Horizon Friday","Fortunate Saturday","Lucky Sunday"];
const money=n=>Number(n).toLocaleString("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0});
function notify(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(notify.timer);notify.timer=setTimeout(()=>el.classList.remove("show"),3000)}
function openDB(){return new Promise((resolve,reject)=>{if(!("indexedDB"in window))return reject(Error("This browser does not support local database storage."));const req=indexedDB.open(DB,VERSION);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:"id",autoIncrement:true})};req.onsuccess=()=>{database=req.result;resolve()};req.onerror=()=>reject(req.error||Error("Could not open local database."))})}
function getAll(){return new Promise((resolve,reject)=>{const req=database.transaction(STORE,"readonly").objectStore(STORE).getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)})}
function putAll(records){return new Promise((resolve,reject)=>{const tx=database.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);store.clear();records.forEach(r=>store.put(r));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("Restore failed"));tx.onabort=()=>reject(tx.error||Error("Restore cancelled"))})}
async function updateStats(){const rows=await getAll();$("ticket-count").textContent=rows.filter(x=>x.type==="ticket").length.toLocaleString("en-IN");const spent=rows.filter(x=>x.type==="purchase").reduce((n,x)=>n+(Number(x.amount)||0),0);$("total-spent").textContent=money(spent)}
function exportBackup(){getAll().then(records=>{const data={app:"Lottery Genius",schemaVersion:VERSION,exportedAt:new Date().toISOString(),records};const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="lottery-genius-backup-"+new Date().toISOString().slice(0,10)+".json";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);notify("Backup export started. Check Downloads.")}).catch(e=>notify(e.message||"Backup export failed."))}
function importBackup(file){if(!file)return;const reader=new FileReader();reader.onerror=()=>notify("Could not read that file.");reader.onload=async()=>{try{const data=JSON.parse(reader.result);if(data.app!=="Lottery Genius"||data.schemaVersion!==VERSION||!Array.isArray(data.records))throw Error("This is not a compatible Lottery Genius backup.");if(!data.records.every(r=>r&&typeof r==="object"&&Number.isSafeInteger(r.id)&&r.id>0))throw Error("Backup validation failed. Existing data is unchanged.");if(!confirm("Restore this backup? It will replace records currently on this device."))return;await putAll(data.records);await updateStats();notify("Backup restored successfully.")}catch(e){notify(e.message||"Restore failed. Existing records were not changed.")}};reader.readAsText(file)}
function localDate(){const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
function weekday(date){return new Date(date+"T12:00:00").getDay()}
function drawLabel(type,time,date){if(type==="sikkim")return "Sikkim Lottery · 6:00 PM";const day=weekday(date);return "Dear "+(time==="1pm"?DEAR_1[day]:DEAR_8[day])+" · "+(time==="1pm"?"1:00 PM":"8:00 PM")}
function allowedGroup(q){return q===5||q===25}
function alphabetsFor(q,group){return allowedGroup(q)?GROUPS[group]:ALPHABETS}
function renderTicketRows(){const q=Number($("quantity").value),group=$("alphabet-group").value,letters=alphabetsFor(q,group),wrap=$("ticket-rows");$("group-note").textContent=allowedGroup(q)?"Choose an alphabet group for this purchase.":"This ticket quantity requires Group 3 (all alphabets).";if(!allowedGroup(q)){$("alphabet-group").value="g3";}const active=allowedGroup(q)?letters:ALPHABETS;wrap.innerHTML=Array.from({length:q},(_,i)=>'<div class="ticket-entry"><b>Ticket '+(i+1)+'</b><label>Prefix no.<input inputmode="numeric" maxlength="2" pattern="[0-9]{2}" placeholder="91" data-prefix></label><label>Alphabet<select data-alpha>'+active.map(a=>'<option>'+a+'</option>').join("")+'</select></label><label>Main 5-digit no.<input inputmode="numeric" maxlength="5" pattern="[0-9]{5}" placeholder="12345" data-main></label></div>').join("");}
function purchaseView(){const today=localDate();$("view-content").innerHTML=`
<form id="purchase-form" class="purchase-form">
<div class="form-grid">
<label>Lottery type<select id="lottery-type"><option value="dear">Dear Lottery (Nagaland)</option><option value="sikkim">Sikkim Lottery</option></select></label>
<label>Draw date<input id="draw-date" type="date" value="${today}" required></label>
<label id="draw-time-wrap">Draw time<select id="draw-time"><option value="1pm">1:00 PM</option><option value="8pm">8:00 PM</option></select></label>
<label>Ticket quantity<select id="quantity">${QUANTITIES.map(q=>'<option value="'+q+'">'+q+' tickets</option>').join("")}</select></label>
<label>Alphabet group<select id="alphabet-group"><option value="g1">Group 1 · A–E</option><option value="g2">Group 2 · G, H, J, K, L</option><option value="g3">Group 3 · All alphabets</option></select></label>
<label>Price per ticket<input value="₹7" disabled></label>
</div>
<div class="draw-preview" id="draw-preview"></div>
<div class="cost-line"><span>Purchase total</span><strong id="purchase-total">₹35</strong></div>
<p class="form-note" id="group-note"></p>
<div class="row"><h3>Enter ticket numbers</h3><span class="muted">One row per ticket</span></div>
<div id="ticket-rows" class="ticket-rows"></div>
<label class="full-label">Remarks (optional)<input id="remarks" maxlength="160" placeholder="Shop, series or other note"></label>
<p class="form-error" id="form-error" role="alert"></p>
<button class="primary save-purchase" type="submit">Review & save purchase</button>
</form>`;
const type=$("lottery-type"),date=$("draw-date"),time=$("draw-time"),qty=$("quantity"),group=$("alphabet-group");
function refresh(){const isDear=type.value==="dear";$("draw-time-wrap").hidden=!isDear;$("draw-preview").textContent=drawLabel(type.value,time.value,date.value);$("purchase-total").textContent=money(Number(qty.value)*7);if(!allowedGroup(Number(qty.value)))group.value="g3";group.disabled=!allowedGroup(Number(qty.value));renderTicketRows()}
[type,date,time,qty,group].forEach(el=>el.addEventListener("change",refresh));
$("purchase-form").addEventListener("submit",savePurchase);refresh();}
async function savePurchase(e){e.preventDefault();const error=$("form-error");error.textContent="";const type=$("lottery-type").value,date=$("draw-date").value,time=$("draw-time").value,q=Number($("quantity").value),group=$("alphabet-group").value;
if(!date||!QUANTITIES.includes(q)){error.textContent="Select a valid draw date and ticket quantity.";return}
if(!allowedGroup(q)&&group!=="g3"){error.textContent="This quantity requires Group 3.";return}
const rows=[...$("ticket-rows").querySelectorAll(".ticket-entry")],tickets=[];
for(let i=0;i<rows.length;i++){const prefix=rows[i].querySelector("[data-prefix]").value.trim(),alpha=rows[i].querySelector("[data-alpha]").value,main=rows[i].querySelector("[data-main]").value.trim();if(!/^\d{2}$/.test(prefix)||!/^\d{5}$/.test(main)){error.textContent="Complete every ticket: prefix must be 2 digits and main number must be exactly 5 digits. Check Ticket "+(i+1)+".";rows[i].scrollIntoView({behavior:"smooth",block:"center"});return}if(!alphabetsFor(q,group).includes(alpha)){error.textContent="Ticket "+(i+1)+" has an alphabet outside the selected group.";return}tickets.push({prefix,alphabet:alpha,main})}
const keys=tickets.map(t=>t.prefix+"-"+t.alphabet+"-"+t.main);if(new Set(keys).size!==keys.length){error.textContent="Duplicate ticket numbers found. Each ticket entry must be unique.";return}
const drawName=drawLabel(type,time,date),amount=q*7,remarks=$("remarks").value.trim(),purchase={type:"purchase",lottery:type,drawDate:date,drawTime:type==="dear"?time:"6pm",drawName,quantity:q,alphabetGroup:group,unitPrice:7,amount,remarks,createdAt:new Date().toISOString()};
if(!confirm("Save "+q+" tickets for "+drawName+"?\nTotal: "+money(amount)+"\n\nPlease confirm the ticket numbers are correct."))return;
try{await new Promise((resolve,reject)=>{const tx=database.transaction(STORE,"readwrite"),store=tx.objectStore(STORE),request=store.add(purchase);request.onsuccess=()=>{const purchaseId=request.result;tickets.forEach((t,index)=>store.add({type:"ticket",purchaseId,lottery:type,drawDate:date,drawTime:purchase.drawTime,drawName,ticketIndex:index+1,...t,createdAt:new Date().toISOString()}))};request.onerror=()=>reject(request.error);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("Could not save purchase."));tx.onabort=()=>reject(tx.error||Error("Purchase save was cancelled."))});await updateStats();notify("Purchase and all "+q+" ticket records saved.");$("view-content").innerHTML='<div class="success-card"><h3>Purchase saved</h3><p>'+q+' individual tickets · '+money(amount)+'</p><p>'+drawName+'</p><button class="primary" id="new-purchase" type="button">Add another purchase</button></div>';$("new-purchase").addEventListener("click",purchaseView)}catch(err){error.textContent=err.message||"Save failed. Please retry.";notify("Purchase was not saved.")}}

function esc(s){return String(s??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]))}
async function historyView(){
 const all=await getAll(), purchases=all.filter(x=>x.type==="purchase").sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
 const host=$("view-content");
 if(!purchases.length){host.innerHTML='<div class="empty-state"><h3>No purchases yet</h3><p>Saved purchases and their individual ticket numbers will appear here.</p></div>';return}
 host.innerHTML='<div class="history-summary"><b>'+purchases.length+' purchases</b><span>'+all.filter(x=>x.type==="ticket").length+' individual tickets</span></div><div id="purchase-history" class="purchase-history">'+purchases.map(p=>{
 const tickets=all.filter(t=>t.type==="ticket"&&t.purchaseId===p.id).sort((a,b)=>(a.ticketIndex||0)-(b.ticketIndex||0));
 const date=esc(p.drawDate||"");
 return '<article class="history-card"><div class="history-head"><div><span class="history-tag">'+esc(p.lottery==="sikkim"?"Sikkim Lottery":"Dear Lottery")+'</span><h3>'+esc(p.drawName||"Draw")+'</h3><small>Draw date: '+date+'</small></div><strong>'+money(Number(p.amount)||0)+'</strong></div><div class="history-meta"><span>'+Number(p.quantity||tickets.length)+' tickets</span><span>₹'+Number(p.unitPrice||7)+' each</span></div><details><summary>View '+tickets.length+' saved ticket numbers</summary><div class="saved-ticket-list">'+tickets.map((t,i)=>'<div><span>Ticket '+(i+1)+'</span><b>'+esc(t.prefix)+'-'+esc(t.alphabet)+'-'+esc(t.main)+'</b></div>').join("")+'</div></details><button class="delete-purchase" type="button" data-delete-purchase="'+p.id+'">Delete this purchase</button></article>'
 }).join("")+'</div>';
 host.querySelectorAll("[data-delete-purchase]").forEach(btn=>btn.addEventListener("click",async()=>{
 const id=Number(btn.dataset.deletePurchase);if(!confirm("Delete this purchase and all its individual ticket records? This cannot be undone."))return;
 try{await new Promise((resolve,reject)=>{const tx=database.transaction(STORE,"readwrite"),store=tx.objectStore(STORE),req=store.getAll();req.onsuccess=()=>req.result.filter(r=>r.id===id||(r.type==="ticket"&&r.purchaseId===id)).forEach(r=>store.delete(r.id));req.onerror=()=>reject(req.error);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("Delete failed"))});await updateStats();await historyView();notify("Purchase and linked tickets deleted.")}catch(e){notify(e.message||"Could not delete purchase.")}
 }));
}
\nfunction show(view){const views={purchases:["Ticket purchases",""],results:["Draw results","Manual results, photo verification and prize matching will be introduced in a later phase."],history:["History & insights",""],backup:["Backup & restore",'Export a JSON backup regularly. Restore replaces records on this device. Only restore a trusted Lottery Genius backup.<div class="button-row"><button class="primary" id="export" type="button">Export backup</button><label class="secondary" for="backup-file">Choose backup file</label><input id="backup-file" type="file" accept=".json,application/json" hidden></div>']};$("workspace").hidden=false;$("view-title").textContent=views[view][0];$("view-content").innerHTML="<p>"+views[view][1]+"</p>";if(view==="purchases")purchaseView();if(view==="history")historyView().catch(e=>notify(e.message||"Could not load history."));if(view==="backup"){$("export").addEventListener("click",exportBackup);$("backup-file").addEventListener("change",e=>importBackup(e.target.files[0]))}$("workspace").scrollIntoView({behavior:"smooth",block:"start"})}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>show(b.dataset.view)));$("close-view").addEventListener("click",()=>$("workspace").hidden=true);
openDB().then(updateStats).catch(e=>{document.querySelector(".local").textContent="Storage unavailable";notify(e.message)});
if("serviceWorker"in navigator&&location.protocol.startsWith("http"))addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
})();