"use strict";
const endpoint="https://raidforge-plan.patrick-bauer.workers.dev/plan";
const hosted=location.protocol!=="file:";
const encoder=new TextEncoder();
let initial,planKey,authorization,version=0,dirty=false,sending=false,checking=false,conflict=false;
let syncState=hosted?"Synced":"Local preview";
let pendingWrite=null;
function statusBadge(){
  return icon(saveError?"triangle-alert":dirty?"refresh-cw":"check-check",16)+esc(syncState);
}
function reportSync(message,error=false){
  saveError=error;syncState=message;
  const badge=$(".saved");
  if(badge){badge.innerHTML=statusBadge();badge.classList.toggle("warn",error)}
}
function locked(message){
  readonly=true;
  app.innerHTML=`<section class="hero"><div class="wrap"><div class="eyebrow"><i></i>WoW Forever<i></i></div>
    <h1>For the Horde</h1></div></section><main class="wrap"><section class="roster access">
    <img alt="" src="assets/crest.svg" width="56" height="56"><h2>Raidforge</h2><p>${esc(message)}</p>
    </section></main>`;
}
const binary=s=>Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0));
async function decrypt(bytes){
  const decoded=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12)},planKey,bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(decoded));
}
async function unlock(){
  const token=location.hash.match(/^#token=([\w-]{43})$/)?.[1];
  if(!token)throw Error();
  const raw=binary(token);
  if(btoa(String.fromCharCode(...raw)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")!==token)throw Error();
  planKey=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);
  const data=await decrypt(binary(sealedPlan));
  initial=validate(data.initial);
  raidCalendar=data.calendar;
  const hash=await crypto.subtle.digest("SHA-256",encoder.encode("raidforge/write/v1/"+token));
  authorization="Bearer "+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
}
async function encryptedPlan(){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=encoder.encode(JSON.stringify({...db,active:0}));
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},planKey,data);
  return new Blob([iv,cipher],{type:"application/octet-stream"});
}
function requestPlan(rev,body){
  return fetch(endpoint,{method:body?"PUT":"GET",cache:"no-store",redirect:"error",credentials:"omit",
    referrerPolicy:"no-referrer",signal:AbortSignal.timeout(12000),body,
    headers:{Authorization:authorization,"X-Revision":String(rev)}});
}
function revision(res){
  const rev=Number(res.headers.get("X-Revision"));
  if(!res.headers.has("X-Revision")||!Number.isSafeInteger(rev)||rev<0)throw Error();
  return rev;
}
function currentView(){
  try{return sessionStorage.getItem(key+":view")}catch{return null}
}
function selectView(next){
  const selected=next.raids.findIndex(r=>r.eventId&&raid?.eventId===r.eventId);
  const index=selected>=0?selected:Number(currentView()??-1);
  next.active=next.raids[index]?index:Math.max(0,next.raids.findIndex(r=>r.week&&r.slots.length===20));
  return next;
}
async function loadShared(){
  const res=await requestPlan(-1);
  if(!res.ok)throw Error();
  version=revision(res);
  db=selectView(version?validate(await decrypt(new Uint8Array(await res.arrayBuffer()))):installCalendar(clone(initial)));
  setInterval(syncTick,6000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)syncTick()});
  window.addEventListener("online",syncTick);
  window.addEventListener("beforeunload",e=>{if(dirty||sending){e.preventDefault();e.returnValue=true}});
}
function sharedChange(){
  dirty=true;
  reportSync("Saving…");
  if(!sending&&!conflict)void flush();
}
function showConflict(){
  conflict=true;reportSync("Save conflict",true);
  modal("Another planner saved first",`<p>Your changes have not replaced the newer shared plan. Save a private copy if needed, then reload the latest version.</p>
    ${btn("backup","download","Download my changes","plain")}`,"Load latest plan",()=>{
    dirty=false;location.reload();
  });
}
async function flush(){
  if(sending||conflict||!dirty)return;
  sending=true;
  try{
    while(dirty){
      if(!pendingWrite){
        const body=encryptedPlan();
        dirty=false;
        pendingWrite=await body;
      }
      const res=await requestPlan(version,pendingWrite);
      if(res.status===409){
        // A dropped response can hide a successful save. Check the exact ciphertext.
        const check=await requestPlan(-1);
        if(!check.ok)throw Error();
        const incoming=new Uint8Array(await check.arrayBuffer()),sent=new Uint8Array(await pendingWrite.arrayBuffer());
        if(incoming.length!==sent.length||!incoming.every((v,i)=>v===sent[i])){
          dirty=true;showConflict();return;
        }
        version=revision(check);
      }else{
        if(!res.ok)throw Error();
        version=revision(res);
      }
      pendingWrite=null;
    }
    reportSync("Synced");
  }catch{dirty=true;reportSync("Not saved · retrying",true)}
  finally{sending=false}
}
function canRefresh(){
  return !readonly&&!dirty&&!sending&&!dialog.open&&!dragId&&!picked&&!document.hidden;
}
async function syncTick(){
  if(conflict){if(!dialog.open)showConflict();return}
  if(dirty)return flush();
  if(checking||!canRefresh())return;
  checking=true;
  const before=version;
  try{
    const res=await requestPlan(before);
    if(!res.ok)throw Error();
    const rev=revision(res);
    if(rev<before)throw Error();
    if(rev>before){
      const next=validate(await decrypt(new Uint8Array(await res.arrayBuffer())));
      if(!canRefresh()||before!==version)return;
      version=rev;
      db=selectView(next);undo=[];redo=[];
      render();toast("Shared plan updated");
    }
    if(!dirty&&!sending)reportSync("Synced");
  }catch{if(!sending&&!dirty)reportSync("Reconnecting…",true)}
  finally{checking=false}
}
