"use strict";
// Raid-Helper v4. Never fetch the pasted URL directly or request Discord credentials.
const signUpStates=["Signed up","Absent","Tentative","Queued","Late"];
function eventNumber(input){
  const value=input.trim();
  if(/^\d{15,22}$/.test(value))return value;
  let url;
  try {url=new URL(value)}catch{return ""}
  if(!["http:","https:"].includes(url.protocol))return "";
  if(/^(?:www\.)?raid-helper\.(xyz|dev)$/.test(url.hostname)){
    return url.pathname.match(/^\/(?:api\/v4\/)?(?:events?|raids?)\/(\d{15,22})(?:\/|$)/i)?.[1]||"";
  }
  if(/^(?:(?:canary|ptb|www)\.)?discord(?:app)?\.com$/.test(url.hostname)){
    return url.pathname.match(/^\/channels\/\d+\/\d+\/(\d{15,22})\/?$/)?.[1]||"";
  }
  return "";
}
const normalizeName=s=>s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ");
function parseEvent(payload){
  const list=payload?.signUps??payload?.signups;
  if(!Array.isArray(list)||list.length>250)throw Error("Expected an event with up to 250 sign-ups.");
  const text=s=>typeof s==="string"?s.trim().slice(0,100):"";
  const rows=list.map(entry=>{
    const name=text(entry?.name);
    if(!name||name.length>80)throw Error("A sign-up has no valid player name. Check the export.");
    const job=text(entry.className),roleName=text(entry.roleName),spec=text(entry.specName);
    const status=[job,roleName,spec,text(entry.status)].join(" ").toLowerCase();
    let state="Signed up";
    if(/\b(absent|absence|abwesenheit|abwesend|declined|unavailable|abgemeldet)\b/.test(status))state="Absent";
    else if(/\b(tentative|maybe|unsure|unsicher|vielleicht|pending)\b/.test(status))state="Tentative";
    else if(/\b(bench|reserve|queued?|standby|ersatz|waitlist)\b/.test(status))state="Queued";
    else if(/\b(late|verspätet|später)\b/.test(status))state="Late";
    const roleText=(roleName+" "+job+" "+spec).toLowerCase();
    let role="";
    if(/\b(tanks?|guardian|protection|prot)\b/.test(roleText))role="Tank";
    else if(/\b(healers?|heal|healing|heiler|holy|restoration|resto|discipline|disc)\b/.test(roleText))role="Healer";
    else if(/\b(dps|dd|melee|ranged|damage|range)\b/.test(roleText))role="DPS";
    const cls=/^guardian$/i.test(spec)?8:classes.findIndex(c=>c.toLowerCase()===job.toLowerCase());
    return {name,job,role,cls:cls===9?-1:cls,spec,state};
  });
  const start=new Date(Number(payload.startTime)*1000);
  const berlin={timeZone:"Europe/Berlin"};
  const valid=Number(payload.startTime)>0&&Number.isFinite(start.getTime());
  const day=valid?start.toLocaleDateString("sv-SE",berlin):"";
  const time=d=>d.toLocaleTimeString("en-GB",{...berlin,hour:"2-digit",minute:"2-digit"});
  const end=new Date(Number(payload.endTime)*1000);
  const date=valid?start.toLocaleString("en-GB",{...berlin,dateStyle:"medium",timeStyle:"short"}):"";
  return {title:text(payload.title)||"Raid-Helper event",date,day,start:valid?time(start):"",
    end:valid&&end>start?time(end):"",rows};
}
function matchSignups(data,target,event){
  const names=new Map();
  function add(name,id){
    const key=normalizeName(name);
    if(!names.has(key))names.set(key,new Set());
    names.get(key).add(id);
  }
  for(const p of data.players){
    add(p.name,p.id);
    if(p.helperName)add(p.helperName,p.id);
    if(normalizeName(p.name)==="eqki")add("eKqi",p.id);
  }
  for(const r of data.raids)for(const [id,alias] of Object.entries(r.aliases||{}))add(alias,+id);
  const seen=new Set(),duplicates=new Set();
  for(const row of event.rows){
    const key=normalizeName(row.name);
    if(seen.has(key))duplicates.add(key);
    seen.add(key);
  }
  const raid=data.raids[target];
  return event.rows.map(row=>{
    const key=normalizeName(row.name);
    let options=names.get(key);
    const partial=!options;
    if(!options)options=new Set(key.split(/\s*\/\s*|\s+-\s+/).flatMap(part=>[...(names.get(part)||[])]));
    const remembered=raid.helper?.matches?.find(m=>m.key===key&&m.job===row.job);
    const duplicate=duplicates.has(key);
    const id=remembered?.id||(!duplicate&&options.size===1?[...options][0]:0);
    const reason=duplicate?"Duplicate name":id?partial&&!remembered?"Nickname match":"":options.size?"Ambiguous":"Unknown";
    return {...row,id,reason,key};
  }).sort((a,b)=>Number(!a.reason)-Number(!b.reason));
}
// Work on a copy. No sign-up, replacement or role change is persisted until Apply.
function signUpPlan(original,target,eventId,rows,{strict,rolesFromEvent,guests=false}){
  const data=clone(original),r=data.raids[target],before=r.slots.slice();
  const used=new Set(),matches=[],states={},conflicts=[],blocked=[],added=[],errors=[];
  let skipped=0;
  let nextId=1+Math.max(0,...data.players.map(p=>p.id));
  for(const row of rows){
    if(!row.id){skipped++;continue}
    let id=row.id;
    const draft=id===-1?row.draft:null;
    if(id===-1){
      const name=(draft?.name??row.name).trim();
      const guest=row.guestId&&data.players.find(p=>p.id===row.guestId&&p.guest);
      if(!name){errors.push("Enter a character name for "+row.name);continue}
      const key=normalizeName(name);
      const existing=data.players.find(p=>p!==guest&&[p.name,p.helperName].some(s=>s&&[key,row.key].includes(normalizeName(s))));
      const alias=data.raids.some(raid=>Object.entries(raid.aliases||{}).some(([id,s])=>+id!==guest?.id&&normalizeName(s)===key));
      if(existing||alias){errors.push(name+" is already linked. Select the existing player instead.");continue}
      if(!guest&&data.players.length>=500){errors.push("Roster limit reached (500 players).");continue}
      if(guest&&used.has(guest.id)){conflicts.push(guest.name);continue}
      const p=guest||{id:nextId++,alt:""};
      id=p.id;
      Object.assign(p,{name,cls:draft?.cls??(row.cls<0?9:row.cls),role:draft?.role||row.role||"DPS",guest:guests});
      if(draft){
        p.spec=draft.spec.trim();
        if(key!==row.key)p.helperName=row.name;
        if(guest&&rolesFromEvent&&row.state==="Signed up"){
          if(r.classOverrides)delete r.classOverrides[id];
        }
      }
      if(!guest)data.players.push(p);
      added.push(name);
    }
    const p=data.players.find(q=>q.id===id);
    if(!p||used.has(id)){conflicts.push(p?.name||row.name);continue}
    used.add(id);
    states[id]=row.state;
    if(rows.filter(x=>x.key===row.key&&x.job===row.job).length===1)matches.push({key:row.key,job:row.job,id});
    if(row.state!=="Signed up")continue;
    if(rolesFromEvent&&draft)r.roles[id]=p.role;
    if(rolesFromEvent&&!draft){
      if(row.role)r.roles[id]=row.role;
      if(row.cls>=0){r.classOverrides??={};r.classOverrides[id]=row.cls}
      if(row.spec&&playerClass(r,p)===p.cls){
        const spec=normalizeName(row.spec);
        if(p.alt&&spec===normalizeName(p.offSpec||"")&&(!row.role||row.role===p.alt)){
          r.specs??={};r.specs[id]="off";r.roles[id]=p.alt;
        }else if(spec===normalizeName(p.spec||"")||row.role){
          if(r.specs)delete r.specs[id];
          if(!row.role)r.roles[id]=p.role;
        }
      }
    }
    if(!hasPlayer(r,id)&&otherRaid({...data,active:target},id))blocked.push(p.name);
  }
  for(const p of data.players){
    if(used.has(p.id))continue;
    if(strict)states[p.id]="No response";
    else if(r.absent.includes(p.id))states[p.id]=r.helper?.states?.[p.id]||"Absent";
  }
  r.absent=data.players.filter(p=>states[p.id]&&states[p.id]!=="Signed up").map(p=>p.id);
  r.slots=before.map(id=>r.absent.includes(id)?0:id);
  const alternatives=[...new Set(rows.filter(row=>row.reason==="Duplicate name").map(row=>row.name))];
  r.helper={eventId,states,matches,strict,alternatives};
  if(eventId)r.eventId=eventId;
  else delete r.eventId;
  data.active=target;
  const removed=before.filter(id=>id&&r.absent.includes(id)).map(id=>r.aliases?.[id]||data.players.find(p=>p.id===id).name);
  return {data,removed,skipped,added,conflicts,errors,blocked,matched:used.size};
}

async function readRaidHelper(raw){
  const value=raw.trim();
  if(value.startsWith("{")){
    let obj;
    try{obj=JSON.parse(value)}catch{throw Error("Invalid JSON. Paste the complete event export.")}
    return {...parseEvent(obj),eventId:eventNumber(String(obj.id||""))};
  }
  const eventId=eventNumber(value);
  if(!eventId)throw Error("Paste a Raid-Helper Web View link, Discord message link or numeric event ID.");
  let response;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
    response=await fetch("https://raid-helper.xyz/api/v4/events/"+eventId,{
      signal:controller.signal,credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",redirect:"error"
    });
    if(!response.ok){
      if(response.status===429)throw Error("Raid-Helper rate limit reached. Try again later.");
      if(response.status===404)throw Error("Event not found. Copy the event’s Web View link.");
      throw Error("Raid-Helper could not load this event (HTTP "+response.status+").");
    }
    const obj=await response.json();
    if(typeof obj.id==="string"&&obj.id!==eventId)throw Error("Raid-Helper returned a different event.");
    return {...parseEvent(obj),eventId};
  }catch(err){
    if(err.name==="AbortError"||err instanceof TypeError||err instanceof SyntaxError)
      throw Error("Could not read the event. Retry or paste the event JSON instead.");
    throw err;
  }finally{clearTimeout(timeout)}
}
function createRaid(){
  modal("Create raid",`
    ${field("Raid-Helper link or event ID",'<input name="event" required maxlength="300" placeholder="https://raid-helper.xyz/event/…">')}
    <p id="createError" class="warn" role="alert" hidden></p>
    <div class="stack"><small>Or start without a link</small>
    ${btn("blank","plus","Empty groups","plain")}${btn("copy","copy",esc(raid.name)+" (copy)","plain")}</div>`,"Preview event",async f=>{
      const error=form.querySelector("#createError");
      const submit=form.querySelector("footer .primary");
      const id=eventNumber(f.event);
      error.hidden=false;
      if(!id){error.textContent="Enter a Raid-Helper event link or ID.";return}
      const index=db.raids.findIndex(r=>r.eventId===id);
      if(index>=0){
        error.innerHTML=`Already in your plan. ${btn("day:"+index,"calendar-days","Open "+esc(db.raids[index].name),"plain")}`;
        return;
      }
      if(db.raids.length>=100){error.textContent="This plan already contains 100 raids.";return}
      error.hidden=true;
      submit.disabled=true;submit.textContent="Loading…";form.elements.event.readOnly=true;
      try{
        const event=await readRaidHelper(id);
        if(dialog.open&&form.isConnected)raidForm("event",event);
      }catch(err){
        error.hidden=false;error.textContent=err.message;
        form.elements.event.readOnly=false;submit.disabled=false;submit.textContent="Preview event";
      }
    });
  const form=dialog.querySelector("form");
  form.elements.event.oninput=()=>{form.querySelector("#createError").hidden=true};
}
function openHelper(target=db.active,source=""){
  const choices=raidsOfSize(db);
  const eventLink=i=>db.raids[i].eventId?"https://raid-helper.xyz/event/"+db.raids[i].eventId:"";
  modal("Import from Raid-Helper",`
    ${field("Destination raid",`<select name="destination">${choices.map(({r,i})=>option(i,r.name+" · "+dateTime(r),target)).join("")}</select>`)}
    ${field("Web View link, event ID or event JSON",`<textarea id="rhSource" name="source" required maxlength="600000" placeholder="https://raid-helper.xyz/event/…">${esc(source||eventLink(target))}</textarea>`)}
    <p>Copy the Web View link from the Discord post. Review the sign-ups before applying them. Nothing is sent to Discord.</p>
    <p role="alert" class="warn" id="rhError" hidden></p>`,"Preview sign-ups",async f=>{
      const submit=form.querySelector("footer .primary");
      submit.disabled=true;submit.textContent="Loading…";
      try{
        const event=await readRaidHelper(f.source);
        if(!event.rows.length)throw Error("No sign-ups yet. Your lineup is unchanged.");
        if(dialog.open&&form.isConnected)reviewHelper(+f.destination,event,f.source);
      }catch(err){
        if(!form.isConnected)return;
        $("#rhError").textContent=err.message;$("#rhError").hidden=false;
        submit.disabled=false;submit.textContent="Preview sign-ups";
      }
    });
  const form=dialog.querySelector("form");
  form.elements.destination.onchange=()=>{
    const i=+form.elements.destination.value;
    if(form.elements.source.value===eventLink(target)||!form.elements.source.value)form.elements.source.value=eventLink(i);
    target=i;
  };
  if(!source&&eventLink(target))form.requestSubmit();
  else form.elements.source.focus();
}
function reviewHelper(target,event,source){
  const r=db.raids[target],rows=matchSignups(db,target,event);
  const sorted=[...db.players].sort((a,b)=>a.name.localeCompare(b.name,"en"));
  const preview=rows.map((entry,i)=>{
    const detail=[entry.job,entry.spec,entry.role].filter(Boolean).join(" · ");
    const match=db.players.find(p=>p.id===entry.id);
    const guest=match?.guest?match:null;
    const canAdd=!!guest||((!match||entry.reason==="Nickname match")&&!db.players.some(p=>normalizeName(p.name)===entry.key));
    const note=guest?"Guest":entry.reason==="Unknown"?"Not in roster":entry.reason;
    if(canAdd){
      entry.guestId=guest?.id;
      entry.draft={
        name:(guest?.name||entry.name).split(/\s*\/\s*|\s+-\s+/)[0].trim(),
        cls:entry.cls>=0?entry.cls:guest?.cls??9,
        spec:(guest?.spec||entry.spec||"").slice(0,80),
        role:entry.role||guest?.role||"DPS"
      };
    }
    return `<div class="rhRow">
      <div><b>${esc(entry.name)}</b><small>${esc(detail)}</small>
        ${note?`<small class="warn" data-reason>${esc(note)}</small>`:""}
        ${canAdd?`<button type="button" class="rhAdd" data-add="${i}" ${match&&!guest?"hidden":""}>${icon("user-plus",14)}Add to roster</button>`:""}</div>
      <select aria-label="Status for ${esc(entry.name)}" data-index="${i}" data-field="state">${signUpStates.map(s=>option(s,s,entry.state)).join("")}</select>
      <select aria-label="Roster match for ${esc(entry.name)}" data-index="${i}" data-field="id">
        ${option(0,"Skip",entry.id)}${canAdd?option(-1,"+ Add to roster",entry.id):""}
        ${sorted.map(p=>option(p.id,p.name+" · "+classes[playerClass(r,p)]+(p.guest?" · Guest":""),entry.id)).join("")}
      </select>
      ${canAdd?`<div class="rhDraft" hidden>
        <label>Character name<input data-new="name" maxlength="80" value="${esc(entry.draft.name)}"></label>
        <label>Class<select data-new="cls">${classes.map((s,n)=>option(n,s,entry.draft.cls)).join("")}</select></label>
        <label>Main spec<input data-new="spec" maxlength="80" value="${esc(entry.draft.spec)}" placeholder="Optional"></label>
        <label>Role<select data-new="role">${roleOptions(entry.draft.role)}</select></label>
      </div>`:""}
    </div>`;
  }).join("");
  let plan;
  modal("Review sign-ups",`
    <div><strong>${esc(event.title)} · ${esc(event.date)}</strong>
    <p>Into ${esc(r.name)} · ${esc(dateTime(r))} · ${r.slots.length}-man</p></div>
    <div class="rhOptions">
      <label class="inline"><input type="checkbox" name="specs" checked>Use Raid-Helper classes and roles for this raid</label>
      <label class="inline"><input type="checkbox" name="strict" ${r.helper?.strict||r.week?"checked":""}>Only allow confirmed sign-ups</label>
    </div>
    <div id="rhSummary" aria-live="polite"></div>
    <div class="rhRows">${preview}</div>
    <small>Only signed-up players are eligible among imported entries. Other responses free their slots. Skipped names are ignored. Applying updates changes the shared plan.</small>
    ${btn("rhBack","undo-2","Change event","quiet")}`,"Apply sign-ups",()=>{
      if(!plan?.matched||plan.conflicts.length||plan.errors.length)return;
      failedEvents.delete(event.eventId);
      change(()=>{
        db=plan.data;view="plan";overview=false;absences=false;query=filter="";
      },plan.matched+" responses imported · "+plan.removed.length+" slots freed");
    });
  const form=dialog.querySelector("form");
  form.querySelector('[data-a="rhBack"]').onclick=()=>openHelper(target,source);
  function refresh(){
    plan=signUpPlan(db,target,event.eventId,rows,{strict:form.elements.strict.checked,rolesFromEvent:form.elements.specs.checked});
    const lines=[
      [plan.errors,"Check roster entries"],
      [plan.conflicts,"Resolve duplicate matches"],
      [plan.removed,"Will leave the lineup"],
      [plan.blocked,"In another raid"],
      [plan.added,"New roster members"]
    ];
    const counts=signUpStates.map(s=>[s,rows.filter(row=>row.state===s).length]).filter(([,n])=>n);
    $("#rhSummary").innerHTML=`<b>${counts.map(([s,n])=>n+" "+s).join(" · ")}</b>
      <p>${plan.matched} matched · ${plan.skipped} skipped · ${plan.removed.length} slots freed</p>
      ${lines.map(([names,label])=>names.length?`<p class="warn">${label} — ${esc(names.join(", "))}</p>`:"").join("")}`;
    form.querySelector("footer .primary").disabled=!plan.matched||!!plan.conflicts.length||!!plan.errors.length;
  }
  for(const button of form.querySelectorAll("[data-add]")){
    button.onclick=()=>{
      const line=button.closest(".rhRow");
      const select=line.querySelector('[data-field="id"]');
      select.value="-1";
      select.dispatchEvent(new Event("input",{bubbles:true}));
      const name=line.querySelector('[data-new="name"]');
      name.focus();name.select();
    };
  }
  form.oninput=e=>{
    const {index,field,new:prop}=e.target.dataset;
    const line=e.target.closest(".rhRow");
    if(prop){
      const entry=rows[+line.querySelector("[data-add]").dataset.add];
      entry.draft[prop]=prop==="cls"?+e.target.value:e.target.value;
    }else if(index!==undefined){
      const entry=rows[+index];
      entry[field]=field==="id"?+e.target.value:e.target.value;
      if(field==="id"&&entry.draft){
        const adding=entry.id===-1;
        line.querySelector(".rhDraft").hidden=!adding;
        line.querySelector("[data-add]").hidden=adding||!!entry.id&&entry.id!==entry.guestId;
        const reason=line.querySelector("[data-reason]");
        if(reason)reason.hidden=adding||!!entry.id&&entry.id!==entry.guestId&&entry.reason!=="Duplicate name";
      }
    }
    refresh();
  };
  dialog.scrollTop=0;refresh();
}
let raidCalendar=[];
const loadingEvents=new Set(), failedEvents=new Map();
// The guild's reset runs Wednesday through Tuesday. Keep existing calendar labels.
function raidWeek(date){
  const start=new Date(date);
  start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+4)%7);
  const key=start.toISOString().slice(0,10);
  const published=raidCalendar.find(row=>row[0]===key);
  if(published)return published[3];
  const end=new Date(start);end.setUTCDate(end.getUTCDate()+6);
  const format=(d,year)=>d.toLocaleDateString("en-GB",{day:"numeric",month:"short",year,timeZone:"UTC"});
  return format(start)+" – "+format(end,"numeric");
}
function installCalendar(data){
  const priest=data.players.find(p=>normalizeName(p.name)==="suqerella");
  if(priest?.cls===9)priest.cls=4;
  if(data.calendarInstalled||data.raids.length>96)return data;
  data.calendarInstalled=true;
  const first=data.raids.length;
  for(const [date,name,eventId,week] of raidCalendar){
    if(!data.raids.some(r=>r.eventId===eventId))
      data.raids.push({...emptyRaid(),name,date,eventId,week,end:""});
  }
  if(data.raids[first]&&data.raids[data.active].slots.length===20)data.active=first;
  return data;
}
function weekPicker(){
  const weeks=new Map();
  for(const [i,r] of db.raids.entries()){
    if(r.slots.length!==raid.slots.length)continue;
    const key=r.week||"";
    if(!weeks.has(key)||(r.date||"9999")<(db.raids[weeks.get(key)].date||"9999"))weeks.set(key,i);
  }
  if(weeks.size<2)return "";
  const ordered=[...weeks].sort((a,b)=>(db.raids[a[1]].date||"9999").localeCompare(db.raids[b[1]].date||"9999"));
  return `<div class="sizes weeks">${ordered.map(([week,i])=>btn("week:"+i,"",esc(week||"Original plan"),(raid.week||"")===week?"current":"")).join("")}</div>`;
}
function helperAction(i){
  const r=db.raids[i];
  return btn("helper:"+i,r.eventId?"refresh-cw":"download",r.eventId?"Sync":"Raid-Helper","plain","Import from Raid-Helper");
}
function signupPanel(r,i){
  if(!r.eventId||readonly)return "";
  const ready=!!r.helper;
  const available=db.players.filter(p=>eligible(db,r,p.id)&&sharedBench(db,p.id));
  const names=available.sort((a,b)=>a.name.localeCompare(b.name,"en"));
  const count=Object.values(r.helper?.states||{}).filter(s=>s==="Signed up").length;
  const fail=failedEvents.get(r.eventId);
  return `<section class="signups">
    <div class="line"><strong>${ready?"Available · "+available.length:"Raid-Helper"}</strong>
    <small>${ready?count+" signed up":fail?"": "Loading…"}</small>
    <a href="https://raid-helper.xyz/event/${r.eventId}" rel="noreferrer" target="_blank">Event ↗</a>
    ${helperAction(i)}</div>
    ${fail?`<p class="warn">${esc(fail)}</p>`:""}
    ${ready?`<div class="signupCards">${names.map(p=>overviewCard(r,i,-1,p.id)).join("")||"<small>No more confirmed players available.</small>"}</div>`:""}
    ${r.helper?.alternatives?.length?`<small>Multiple specs · ${esc(r.helper.alternatives.join(", "))}. Choose one in Sync.</small>`:""}
  </section>`;
}
function firstEventPlan(original,index,event){
  const rows=matchSignups(original,index,event);
  // One choice per character. Prefer the roster class if a player listed two specs.
  const groups=new Map(),alternatives=[];
  for(const row of rows){
    if(!groups.has(row.key))groups.set(row.key,[]);
    groups.get(row.key).push(row);
  }
  for(const group of groups.values()){
    const row=group[0];
    if(group.length>1){
      alternatives.push(row.name);
      const single=matchSignups(original,index,{rows:[row]})[0];
      const p=original.players.find(p=>p.id===single.id);
      if(group.some(entry=>entry.state!==row.state))continue;
      const chosen=group.find(entry=>entry.cls===p?.cls)||row;
      chosen.id=single.id||(!p&&single.reason==="Unknown"&&row.state==="Signed up"?-1:0);
    }else if(!row.id&&row.reason==="Unknown"&&row.state==="Signed up")row.id=-1;
  }
  const plan=signUpPlan(original,index,event.eventId,rows,{strict:true,rolesFromEvent:true,guests:true});
  if(plan.conflicts.length||plan.errors.length)throw Error("Check conflicting names in Sync.");
  plan.data.raids[index].helper.alternatives=alternatives;
  plan.data.active=original.active;
  return plan.data;
}
async function loadSignups(){
  if(readonly)return;
  const pending=raidsOfSize(db).filter(({r})=>r.eventId&&!r.helper&&!r.slots.some(Boolean)&&!failedEvents.has(r.eventId)&&!loadingEvents.has(r.eventId));
  if(!pending.length)return;
  const results=await Promise.all(pending.map(async({r})=>{
    const id=r.eventId;
    loadingEvents.add(id);
    try{return await readRaidHelper(id)}
    catch(err){failedEvents.set(id,err.message);return null}
    finally{loadingEvents.delete(id)}
  }));
  if(readonly)return;
  let changed=false;
  for(const event of results){
    if(!event)continue;
    const i=db.raids.findIndex(r=>r.eventId===event.eventId&&!r.helper&&!r.slots.some(Boolean));
    if(i===-1)continue;
    try{db=validate(firstEventPlan(db,i,event));changed=true}
    catch(err){failedEvents.set(event.eventId,err.message)}
  }
  if(changed)save(true);
  render();
}


