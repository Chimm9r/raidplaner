"use strict";
const $=s=>document.querySelector(s), app=$("#app"), dialog=$("#dialog");
const key="raidforge.v1:"+location.pathname;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const icon=(name,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const btn=(a,ic,label="",style="",tip="",attrs="")=>`<button type="button" class="${style} ${!label?"square":""}" data-a="${a}" ${tip?`title="${esc(tip)}" aria-label="${esc(tip)}"`:""} ${attrs}>${ic?icon(ic):""}${label}</button>`;
const option=(v,s,sel)=>`<option value="${esc(v)}" ${v===sel?'selected':''}>${esc(s)}</option>`;
const field=(label,content)=>`<label>${label}${content}</label>`;
const input=(name,value="",attrs="")=>`<input name="${name}" value="${esc(value)}" maxlength="80" ${attrs}>`;
const roleIcon=r=>`<span class="role r${roles.indexOf(r)}" title="${r}" aria-label="${r}">${icon(["shield","cross","swords"][roles.indexOf(r)],17)}</span>`;
const roleOptions=r=>roles.map(s=>option(s,s,r)).join("");
let db,raid,view="plan",readonly=true,query="",filter="",absences=false,saveError=false;
let undo=[],redo=[],dragId=0,timer;
let overview=true, picked=null, dragSource=null;
let rosterSort="name";
try{if(localStorage.getItem(key+":rosterSort")==="class")rosterSort="class"}catch{}
const pById=id=>db.players.find(p=>p.id===id);
const nameOf=id=>raid.aliases?.[id]||pById(id)?.name||"Open";
const roleOf=p=>playerRole(raid,p);
const clsOf=p=>playerClass(raid,p);
const taken=id=>hasPlayer(raid,id);
const away=id=>raid.absent.includes(id);
function toast(msg) {
  const box=$("#toast");(dialog.open?dialog:document.body).append(box);box.textContent=msg;box.classList.add("shown");
  clearTimeout(timer);timer=setTimeout(()=>box.classList.remove("shown"),3400);
}
function save(changed=false){
  if(readonly) return;
  if(hosted){
    try{sessionStorage.setItem(key+":view",String(db.active))}catch{}
    if(changed)sharedChange();
    return;
  }
  try {localStorage.setItem(key,JSON.stringify(db));saveError=false}
  catch {saveError=true;toast("Could not save. Download a backup.")}
}
function change(fn,message){
  if(readonly) return;
  const before=clone(db);
  fn();
  try {validate(db)} catch {db=before;raid=db.raids[db.active];toast("Invalid change. Check your entries.");return}
  undo.push(before);if(undo.length>60)undo.shift();redo=[];
  dialog.close();save(true);render();if(message&&!saveError)toast(message);
}
function restore(from,to){
  if(!from.length || readonly)return;
  to.push(db);db=from.pop();save(true);render();
}
function modal(title,body,submit="",callback=null){
  document.body.append($("#toast"));dialog.innerHTML=`<form><div class="line"><h2 id="modalHeading">${esc(title)}</h2>${btn("close","x","","quiet","Close")}</div>
    ${body}${submit?`<footer>${btn("close","","Cancel","quiet")}<button class="primary">${submit}</button></footer>`:""}</form>`;
  dialog.querySelector("form").onsubmit=e=>{e.preventDefault();callback?.(Object.fromEntries(new FormData(e.target)))};
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;dialog.querySelector("input:not([type=hidden]),select,textarea")?.focus();
}
function confirmAction(title,text,label,fn) {
  modal(title,`<p>${esc(text)}</p>`,label,fn);
}
function dateTime(r){
  return [r.date?r.date.split("-").reverse().join("."):"",r.afterMain?"After main raid":(r.start||"TBD")+(r.end?" – "+r.end:"")].filter(Boolean).join(" · ");
}
function raidLabel(r) {
  return r.slots.length===10 ? r.name+" · "+dateTime(r) : r.name;
}
function raidPicker(){
  const size=raid.slots.length;
  const sizes=[...new Set(db.raids.map(r=>r.slots.length))];
  const sizeButtons=sizes.map(n=>btn("size:"+n,"",n+"-man",n===size?"current":"")).join("");
  const all=view==="plan"&&raidsOfSize(db).length>1?btn("overview","layout-grid","All raids",multi()?"selected":""):"";
  const dates=raidsOfSize(db).map(({r,i})=>
    btn("day:"+i,i===db.active&&!multi()?"calendar-days":"",esc(raidLabel(r)),i===db.active&&!multi()?"selected":"")).join("");
  return `<div class="days">
    ${readonly?`<strong>${size}-man · ${esc(raid.name)} · Read only</strong>`:
      `<div class="sizes">${sizeButtons}</div>${weekPicker()}${all}${dates}${btn("new","plus","","","Create or copy a raid")}`}
    <span class="when" ${multi()?'hidden':""}>${readonly||size!==10?icon("clock-3",16)+esc(dateTime(raid)):""}${readonly?"":btn("editRaid","pencil","","quiet","Edit raid")}</span>
  </div>`;
}
function render(){
  raid=db.raids[db.active];
  picked=null;
  const pending=(multi()?raidsOfSize(db).map(x=>x.r):[raid]).reduce((sum,r)=>sum+assignments(r).filter(t=>missing(r,t)).length,0);
  const nav=[["plan","layout-grid","Raid plan"],["tasks","scroll-text","Assignments"],["players","users","Roster"]];
  app.innerHTML=`
    <header><div class="wrap top">
      <div class="brand"><img src="assets/crest.svg" alt="">Raidforge</div>
      <nav>${nav.filter(([id])=>!readonly||id!=="players").map(([id,ic,title])=>btn("nav:"+id,ic,title+(id==="tasks"&&pending?`<b class="alertCount">${pending}</b>`:""),view===id?"active":"")).join("")}</nav>
      <div class="tools">${readonly?"":`
        <span class="saved ${saveError?"warn":""}" role="status">${statusBadge()}</span>
        ${btn("settings","settings","","quiet","Data & settings")}`}
        ${btn("share","share-2","Share","primary")}</div>
    </div></header>
    <div class="hero"><div class="wrap">
      <div class="eyebrow"><i></i>WoW Forever<i></i></div>
      <h1>For the Horde</h1>
      ${raidPicker()}
    </div></div>
    <main class="wrap">${multi()?overviewBoard():view==="plan"?board():view==="tasks"?taskView():roster(true)}</main>`;
  if($("#list"))renderList();
  if(!readonly)loadSignups();
}
function multi(){
  return !readonly && overview && view==="plan" && raidsOfSize(db).length>1;
}
function spotOf(el){
  const i=+el.dataset.raid,slot=+el.dataset.seat;
  return {raid:i,slot,id:slot<0?+el.dataset.id||0:db.raids[i].slots[slot]};
}
function overviewCard(r,i,slot,id){
  const p=pById(id);
  const attrs=`data-seat="${slot}" data-raid="${i}"`;
  if(!p)return btn("spot","plus","Open slot","empty","Move here",attrs);
  const pool=slot<0&&!r.helper;
  const cls=pool?p.cls:playerClass(r,p),role=pool?p.role:playerRole(r,p);
  const name=pool?p.name:r.aliases?.[id]||p.name;
  return `<button type="button" class="player c${cls}" data-a="spot" draggable="true" data-id="${id}" ${attrs}
    title="${esc([name,classes[cls],role,pool?p.spec:specLabel(r,p)].filter(Boolean).join(" · "))}" aria-pressed="false">
    ${avatar({cls})}<span class="identity"><b>${esc(name)}</b></span>
    ${!pool&&usesOffSpec(r,p)?'<small class="warn">Off</small>':""}${roleIcon(role)}${icon("grip-vertical",15)}</button>`;
}
function overviewColumn(r,i,n){
  const ids=r.slots.filter(Boolean);
  const pending=assignments(r).filter(t=>missing(r,t)).length;
  const counts=roles.map(role=>`<span>${roleIcon(role)}${ids.filter(id=>playerRole(r,pById(id))===role).length}</span>`).join("");
  const heading=`<span class="flag">${n+1}</span><span class="raidName">${esc(r.name)}<small>${esc(dateTime(r))}</small></span><span class="pop">${ids.length}/${r.slots.length}</span>${icon("chevron-right",16)}`;
  const groups=Array.from({length:r.slots.length/5},(_,g)=>{
    const seats=r.slots.slice(g*5,g*5+5);
    return `<div class="squad"><div class="groupLabel">Group ${g+1}<small>${seats.filter(Boolean).length}/5</small></div>
      ${seats.map((id,j)=>overviewCard(r,i,g*5+j,id)).join("")}</div>`;
  }).join("");
  return `<section class="party party${n%4} raidColumn" data-column="${i}">
    ${btn("singleView:"+i,"",heading,"partyHead","Open "+raidLabel(r))}
    <div class="raidStats">${counts}${pending?btn("issues:"+i,"triangle-alert",pending+"","warn","Review assignments"):""}</div>
    <div class="raidTools">${btn("issues:"+i,"scroll-text","Assignments · "+assignments(r).length,"quiet","Assignments for "+raidLabel(r))}
      ${r.week?btn("fillOne:"+i,"wand-sparkles","Auto-fill","gold"):""}</div>
    ${signupPanel(r,i)}
    <div class="squads">${groups}</div></section>`;
}
function overviewBoard(){
  const group=raidsOfSize(db),wide=raid.slots.length>10;
  const available=db.players.filter(p=>sharedBench(db,p.id)).sort((a,b)=>a.name.localeCompare(b.name,"en"));
  return `<div class="multiBoard">
    ${!db.players.length?`<div class="welcome"><p>Import a backup or add your first players to the roster.</p>${btn("import","upload","Import JSON","gold")}${btn("add","user-plus","Add player","plain")}</div>`:""}
    <div class="bar"><div class="heading"><h2>${raid.slots.length}-man raids</h2>
      <span class="hint" id="moveHint" aria-live="polite">Drag a player or tap two slots to move or swap.</span></div>
    <div class="actions">${btn("undo","undo-2","","quiet","Undo (Ctrl+Z)",undo.length?"":"disabled")}${btn("redo","redo-2","","quiet","Redo (Ctrl+Y)",redo.length?"":"disabled")}${btn("cancelMove","x","Cancel","plain","","hidden")}${raid.week?btn("spot","user-round-minus","Bench","plain","Move selected player to bench",`data-seat="-1" data-raid="${db.active}"`):btn("helperAll","download","Raid-Helper","plain")}</div></div>
    <div class="allRaids ${wide?"wide":""}" style="--raidCols:${Math.min(group.length,wide?2:4)}">
      ${group.map(({r,i},n)=>overviewColumn(r,i,n)).join("")}
    </div>
    <section class="roster pool" ${group.every(({r})=>!!r.week&&!!r.eventId)?'hidden':""} data-seat="-1" data-raid="${db.active}">
      <div class="bar"><div class="heading"><h2>Bench</h2><span class="badge">${available.length}</span></div>
      ${btn("spot","user-round-minus","Move to bench","plain","Move selected player to bench",`data-seat="-1" data-raid="${db.active}"`)}</div>
      <div id="poolList">${available.map(p=>overviewCard(raid,db.active,-1,p.id)).join("")||"<p>No available players.</p>"}</div>
    </section></div>`;
}
function selectSpot(el){
  const spot=spotOf(el);
  if(picked){
    if(picked.raid===spot.raid && picked.slot===spot.slot && picked.id===spot.id)return resetPick();
    if(picked.slot>=0&&spot.slot===-1&&spot.id)return movePlayer(spot,picked);
    if(spot.slot===-1&&picked.slot===-1&&spot.id)resetPick();
    else return movePlayer(picked,spot);
  }
  if(!spot.id)return toast("Pick a player first.");
  picked=spot;
  el.setAttribute("aria-pressed","true");
  $("#moveHint").textContent=el.querySelector("b").textContent+" selected. Tap a slot to move or swap.";
  $('[data-a="cancelMove"]').hidden=false;
}
function resetPick(){
  picked=null;
  const el=$('.multiBoard [aria-pressed="true"]');
  if(el)el.setAttribute("aria-pressed","false");
  if($("#moveHint")){
    $("#moveHint").textContent="Drag a player or tap two slots to move or swap.";
    $('[data-a="cancelMove"]').hidden=true;
  }
}
function movePlayer(source,target){
  const error=moveProblem(db,source,target);
  if(error)return toast(error);
  if(source.raid===target.raid&&source.slot===target.slot)return resetPick();
  const swap=source.slot>=0&&target.slot>=0&&target.id;
  change(()=>transfer(db,source,target),swap?"Players swapped":target.slot<0?"Removed from lineup":"Player moved");
}
function pickRaidFor(action){
  modal("Choose a raid",`<div class="stack">${raidsOfSize(db).map(({r,i})=>
    btn(action+":"+i,"calendar-days",esc(r.name+" · "+dateTime(r)),"plain")).join("")}</div>`);
}

function board(){
  const seats=raid.slots, inRaid=seats.filter(Boolean).map(pById);
  return `${!db.players.length&&!readonly?`<div class="welcome"><p>Import a backup or add your first players to the roster.</p>${btn("import","upload","Import JSON","gold")}${btn("add","user-plus","Add player","plain")}</div>`:""}
    <div class="bar"><div class="heading"><h2>Groups</h2>
    <span class="count ${inRaid.length===seats.length?'full':''}">${icon("users",15)}${inRaid.length} / ${seats.length}</span>
    <div class="counts">${roles.map(role=>`<span>${roleIcon(role)}${inRaid.filter(p=>roleOf(p)===role).length} ${role==="DPS"?role:role+"s"}</span>`).join("")}</div></div>
    ${readonly?"":`<div class="actions">${btn("undo","undo-2","","quiet","Undo (Ctrl+Z)",undo.length?"":"disabled")}${btn("redo","redo-2","","quiet","Redo (Ctrl+Y)",redo.length?"":"disabled")}<i></i>
    ${helperAction(db.active)}${btn("auto","wand-sparkles","Auto-fill","gold")}${btn("manage","ellipsis","","plain","Manage groups")}</div>`}
    </div>
    <div class="groups" style="--cols:${Math.min(4,seats.length/5)}">${Array.from({length:seats.length/5},(_,g)=>{
      const group=seats.slice(5*g,5*g+5);
      return `<section class="party party${g%4}"><div class="partyHead"><span class="flag">${g+1}</span>Group ${g+1}<small>${group.filter(Boolean).length}/5</small></div>
        ${group.map((id,i)=>card(pById(id),g*5+i)).join("")}</section>`
    }).join("")}</div>
    ${readonly?"":roster(false)}`;
}
function avatar(p) {
  return `<span class="avatar" style="background-position:${(p.cls%3)*50}% ${Math.floor(p.cls/3)*50}%">${p.cls===9?icon('circle-help',22):''}</span>`
}
function card(p,i=-1,all=false) {
  const spec=p?specLabel(raid,p):"";
  if(p&&!all)p={...p,cls:clsOf(p),name:nameOf(p.id)};
  if(!p) return btn("seat:"+i,"plus","Open slot","empty","Assign player",readonly?"disabled":`data-seat="${i}"`);
  const status=taken(p.id)?"Group "+(1+Math.floor(raid.slots.indexOf(p.id)/5)):otherRaid(db,p.id)?"In another raid":"Bench";
  const specs=[p.spec||p.alt?"Main · "+(p.spec||p.role):"",p.alt?"Off · "+(p.offSpec||p.alt):""].filter(Boolean).join(" / ");
  const info=all&&specs?specs:away(p.id)?raid.helper?.states[p.id]||"Absent":all?status:spec||classes[p.cls];
  const a=all?"person:"+p.id:i===-1?"bench:"+p.id:"seat:"+i;
  return `<button type="button" class="player c${p.cls} ${away(p.id)?"absent":""}" data-a="${a}" ${readonly?"disabled":""}
    ${!readonly&&!all&&!away(p.id)?`draggable="true" data-id="${p.id}"`:""} ${i>=0?`data-seat="${i}"`:""}
    title="${esc([p.name,classes[p.cls],all?p.role:roleOf(p),specs,all?status:""].filter(Boolean).join(" · "))}">
    ${avatar(p)}<span class="identity"><b>${esc(p.name)}</b><small>${esc(info)}</small></span>
    ${all?`<small>${classes[p.cls]}</small>`:""}${roleIcon(all?p.role:roleOf(p))}${readonly?"":icon(all?"pencil":away(p.id)?"user-round-check":"grip-vertical",16)}</button>`
}
// A named character with a different class gets a roster card, but still shares
// the player's ID for eligibility, assignments and the weekly bench.
function rosterCharacters(){
  const players=db.players.filter(p=>!p.guest||raid.helper?.states[p.id]==="Signed up"||taken(p.id));
  const names=new Set(db.players.map(p=>normalizeName(p.name)));
  const linked=[];
  for(const [index,r] of db.raids.entries()){
    for(const [id,name] of Object.entries(r.aliases||{})){
      const owner=players.find(p=>p.id===+id);
      if(!owner||playerClass(r,owner)===owner.cls||names.has(normalizeName(name)))continue;
      names.add(normalizeName(name));
      linked.push({id:owner.id,name,cls:playerClass(r,owner),role:playerRole(r,owner),owner:owner.name,source:index});
    }
  }
  return [...players.map(p=>({...p,owner:undefined,source:undefined})),...linked];
}
function rosterCard(p){
  if(p.source===undefined||!p.owner)return card(p,-1,true);
  return `<button type="button" class="player c${p.cls}" data-a="linked:${p.id}:${p.source}">
    ${avatar(p)}<span class="identity"><b>${esc(p.name)}</b><small>Linked to ${esc(p.owner)}</small></span>
    <small>${classes[p.cls]}</small>${roleIcon(p.role)}${icon("link-2",16)}</button>`;
}
function roster(all){
  const n=db.players.filter(p=>onBench(db,p.id)).length;
  return `<section class="roster ${all?'all':''}" ${all?"":'data-seat="-1"'}><div class="bar">
    <div class="heading"><h2>${all?"Roster":"Bench"}</h2><span class="badge">${all?rosterCharacters().length:n}</span>
    ${all?`<select id="rosterSort" aria-label="Sort roster">${option("name","Sort by name",rosterSort)}${option("class","Sort by class",rosterSort)}</select>`:
      btn("absences","user-round-x","Unavailable ("+raid.absent.length+")",absences?"switched":"quiet")}</div>
    <div class="actions"><div class="search">${icon("search",16)}<input type="search" id="query" placeholder="Search players …" aria-label="Search players" value="${esc(query)}"></div>
    <select id="filter" aria-label="Filter by role">${option("","All roles",filter)}${roleOptions(filter)}</select>
    ${all?btn("attendance","clipboard-list","Sign-ups","plain"):""}${btn("add","user-plus","Add player",all?"primary":"plain","Add player")}</div></div>
    <div id="list"></div></section>`
}
function renderList(){
  const all=view==="players";
  const byClass=all&&rosterSort==="class";
  const candidates=all?rosterCharacters():db.players.filter(p=>(!p.guest||raid.helper?.states[p.id]==="Signed up"||taken(p.id))&&(absences?away(p.id):onBench(db,p.id)));
  const list=candidates.filter(p=>(!filter||(all?p.role:roleOf(p))===filter||p.alt===filter) &&
    [p.name,nameOf(p.id),p.owner,classes[all?p.cls:clsOf(p)],p.spec,p.offSpec].join(" ").toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>(byClass?classes[a.cls].localeCompare(classes[b.cls],"en"):0)||a.name.localeCompare(b.name,"en"));
  const container=$("#list");
  container.classList.toggle("byClass",byClass&&list.length>0);
  container.classList.toggle("byName",all&&!byClass&&list.length>0);
  if(byClass&&list.length){
    const groups=new Map();
    for(const p of list){
      if(!groups.has(p.cls))groups.set(p.cls,[]);
      groups.get(p.cls).push(p);
    }
    container.innerHTML=[...groups].map(([cls,players])=>`
      <section class="rosterClass c${cls}">
        <h3>${classes[cls]} <small>${players.length}</small></h3>
        ${players.map(rosterCard).join("")}
      </section>`).join("");
    return;
  }
  container.innerHTML=list.map(p=>all?rosterCard(p):card(p)).join("")||`<p>${query||filter?"No matches.":absences?"No absences.":"No players available on the bench."}</p>`;
}
function specFields(p) {
  const selected=usesOffSpec(raid,p)?"off":roleOf(p)===p.role&&clsOf(p)===p.cls?"main":"custom";
  const choice=p.alt||p.spec?field("Spec for this raid",`<select name="raidSpec" data-player="${p.id}">
    ${option("main",["Main spec",p.spec,p.role].filter(Boolean).join(" · "),selected)}
    ${p.alt?option("off",["Off spec",p.offSpec,p.alt].filter(Boolean).join(" · "),selected):""}
    ${option("custom","Custom role / class",selected)}</select>`):"";
  return `${choice}${raid.aliases?.[p.id]?field("Raid name for "+esc(p.name),input("alias",nameOf(p.id))):""}<div class="row">${field("Raid role",`<select name="role">${roleOptions(roleOf(p))}</select>`)}
    ${field("Raid class",`<select name="cls">${classes.map((s,i)=>option(i,s,clsOf(p))).join("")}</select>`)}</div>`;
}
dialog.addEventListener("change",e=>{
  const fields=e.target.form?.elements,sel=fields?.raidSpec;
  if(!sel)return;
  const p=pById(+sel.dataset.player);
  if(e.target===sel&&sel.value!=="custom"){
    fields.role.value=sel.value==="off"?p.alt:p.role;
    fields.cls.value=p.cls;
  }else if(e.target===fields.role||e.target===fields.cls){
    sel.value=+fields.cls.value!==p.cls?"custom":fields.role.value===p.role?"main":fields.role.value===p.alt?"off":"custom";
  }
});
function applySpec(p,f) {
  if(f.alias!==undefined){if(f.alias.trim()&&f.alias.trim()!==p.name)raid.aliases[p.id]=f.alias.trim();else delete raid.aliases[p.id]}
  raid.classOverrides??={};
  if(+f.cls===p.cls)delete raid.classOverrides[p.id];else raid.classOverrides[p.id]=+f.cls;
  if(f.role===p.role&&!raid.helper)delete raid.roles[p.id];else raid.roles[p.id]=f.role;
  if(f.raidSpec==="off"){raid.specs??={};raid.specs[p.id]="off"}
  else if(raid.specs)delete raid.specs[p.id];
}
function seat(i) {
  const id=raid.slots[i], p=pById(id);
  const candidates=db.players.filter(q=>onBench(db,q.id));
  const score=q=>p ? (clsOf(q)===clsOf(p)?1:0)+(roleOf(q)===roleOf(p)?4:q.alt===roleOf(p)?2:0) : 0;
  candidates.sort((a,b)=>score(b)-score(a)||a.name.localeCompare(b.name));
  const assigned=id?assignments(raid).filter(t=>[t.who,t.target,t.kick].includes(id)).length:0;
  modal(p?nameOf(id):"Open slot · Group "+(1+Math.floor(i/5)),`
    ${p?`<p>Group ${1+Math.floor(i/5)} · ${assigned} assignments</p>
    ${specFields(p)}
    <div class="row">${btn("out:"+id,"user-round-minus",otherRaid(db,id)?"Unassign":"Bench player","plain")}${btn("away:"+id,"user-round-x","Mark absent","plain")}</div>`:""}
    ${field(p?"Replace player or swap slots":"Select player",`<select name="next"><option value="">${p?"No change":"Select a player"}</option>
    <optgroup label="Bench">${candidates.map(q=>option(q.id,nameOf(q.id)+" · "+classes[clsOf(q)]+" · "+roleOf(q))).join("")}</optgroup>
    <optgroup label="In this raid">${raid.slots.map((n,j)=>n&&n!==id?option(n,"Group "+(1+Math.floor(j/5))+" · "+nameOf(n)):"").join("")}</optgroup></select>`)}
    ${p&&assigned?'<label class="inline"><input name="transfer" type="checkbox">Transfer assignments to the replacement</label>':""}
    `,"Apply",f=>{
      const next=+f.next;
      if(!next&&!p)return toast("Select a player first.");
      if(next&&!taken(next)&&!onBench(db,next))return toast("Player unavailable.");
      change(()=>{
        if(p)applySpec(p,f);
        if(next) {
          if(f.transfer&&!taken(next))for(const t of assignments(raid))for(const k of ["who","target","kick"])if(t[k]===id)t[k]=next;
          place(raid,next,i);
        }
      });
    });
}
function bench(id){
  const p=pById(id);
  if(away(id))return confirmAction(p.name,"Mark this player as available for this raid?","Mark available",()=>change(()=>toggleAbsent(raid,id)));
  if(!onBench(db,id))return toast("Player unavailable.");
  modal(nameOf(id),`<p>${classes[clsOf(p)]} · ${roleOf(p)}</p>
    ${field("Choose a slot",`<select name="slot">${raid.slots.map((n,i)=>({n,i})).sort((a,b)=>!!a.n-!!b.n).map(({n,i})=>option(i,"Group "+(1+Math.floor(i/5))+" · "+(n?nameOf(n)+" (replace)":"Open slot"))).join("")}</select>`)}
    ${specFields(p)}
    <div class="row">${btn("away:"+id,"user-round-x","Mark absent","plain")}${btn("person:"+id,"pencil","Edit","plain")}</div>`,"Assign",f=>change(()=>{
      applySpec(p,f);place(raid,id,+f.slot);
    }));
}
const classSpecs=[
  ["Arms","Fury","Protection"],["Holy","Protection","Retribution"],
  ["Beast Mastery","Marksmanship","Survival"],["Assassination","Combat","Subtlety"],
  ["Discipline","Holy","Shadow"],["Elemental","Enhancement","Restoration"],
  ["Arcane","Fire","Frost"],["Affliction","Demonology","Destruction"],
  ["Balance","Feral","Guardian","Restoration"],[]
];
function editPlayer(id){
  const p=pById(id)||{name:"",cls:9,role:"DPS",alt:""};
  modal(id?"Edit player":"Add player",`
    ${field("Character name",input("name",p.name,"required"))}
    ${field("Class",`<select name="cls">${classes.map((s,i)=>option(i,s,p.cls)).join("")}</select>`)}
    <datalist id="specList"></datalist>
    <div class="row">${field("Main spec",input("spec",p.spec||"",'list="specList" placeholder="Choose or type"'))}
    ${field("Main role",`<select name="role">${roleOptions(p.role)}</select>`)}</div>
    <div class="row">${field("Off spec",input("offSpec",p.offSpec||"",'list="specList" placeholder="Optional"'))}
    ${field("Off role",`<select name="alt"><option value="">None</option>${roleOptions(p.alt)}</select>`)}</div>
    ${id?`<div class="row">${btn("away:"+id,away(id)?"user-round-check":"user-round-x",away(id)?"Mark available":"Mark absent","plain")}${btn("deletePlayer:"+id,"trash-2","Remove","danger")}</div><p>Availability only applies to ${esc(raid.name)}.</p>`:""}`,"Save",f=>{
      const name=f.name.trim();
      if(!name||db.players.some(q=>q.id!==id&&q.name.toLowerCase()===name.toLowerCase()))return toast("Enter a unique name.");
      const spec=f.spec.trim(),offSpec=f.offSpec.trim();
      if(offSpec&&!f.alt)return toast("Choose a role for the off spec.");
      if(offSpec&&spec.toLowerCase()===offSpec.toLowerCase()&&f.role===f.alt)return toast("Choose a different off spec or role.");
      change(()=>{
        Object.assign(p,{name,cls:+f.cls,role:f.role,alt:f.alt,spec,offSpec});
        if(!p.alt)for(const r of db.raids)if(r.specs)delete r.specs[p.id];
        if(!id){p.id=1+Math.max(0,...db.players.map(q=>q.id));db.players.push(p);query=filter="";absences=false}
      },"Roster saved");
    });
  const fields=dialog.querySelector("form").elements;
  const suggestions=()=>$("#specList").innerHTML=classSpecs[+fields.cls.value].map(s=>`<option value="${s}"></option>`).join("");
  suggestions();fields.cls.onchange=suggestions;
  for(const [name,role] of [["spec","role"],["offSpec","alt"]]){
    fields[name].oninput=()=>{
      const spec=fields[name].value.trim();
      if(classSpecs[+fields.cls.value].includes(spec)){
        fields[role].value=["Protection","Guardian"].includes(spec)?"Tank":["Holy","Restoration","Discipline"].includes(spec)?"Healer":"DPS";
      }else if(spec&&!fields[role].value)fields[role].value=fields.role.value;
    };
  }
}
function raidForm(mode,event=null) {
  const r=mode==="new"||event?emptyRaid():clone(raid);
  if(event){
    const size=Number(event.title.match(/\b(5|10|15|20|25|30|35|40)\s*(?:er|[- ]?man|players?|ppl)\b/i)?.[1])||raid.slots.length;
    Object.assign(r,{name:event.title.slice(0,80),date:event.day,start:event.start,end:event.end,
      eventId:event.eventId,slots:Array(size).fill(0)});
  }
  if(mode==="new"){r.slots=Array(raid.slots.length).fill(0);if(raid.week)r.week=raid.week}
  if(mode==="copy"){r.name+=" (Copy)";r.date="";r.absent=[];delete r.helper;delete r.eventId}
  modal(event?"Raid-Helper event":mode==="edit"?"Edit raid":mode==="new"?"New raid":"Copy raid",`
    ${event?`<p>${event.rows.filter(row=>row.state==="Signed up").length} sign-ups · Berlin time · Verify the raid size.</p>`:""}
    ${field("Raid name",input("name",r.name,"required"))}
    <div class="row">${field(event?"Date":"Date (optional)",input("date",r.date,event?'type="date" required':'type="date"'))}
    ${field("Raid size",`<select name="size">${[5,10,15,20,25,30,35,40].map(n=>option(n,n,r.slots.length)).join("")}</select>`)}</div>
    <div class="row">${field("Start",input("start",r.start,'type="time"'))}${field("End (optional)",input("end",r.end,'type="time"'))}</div>
    <label class="inline"><input name="afterMain" type="checkbox" ${r.afterMain?"checked":""}>Starts after the main raid</label>
    ${mode==="edit"?`<div class="row">${btn("copy","copy","Copy","plain")}${db.raids.length>1?btn("deleteRaid","trash-2","Delete","danger"):""}</div>`:""}
    ${mode==="copy"?"<p>Groups and assignments are copied. Absences are reset.</p>":""}`,event?"Create raid":"Save",f=>{
    if(!f.name.trim())return toast("Enter a raid name.");
    if(r.slots.slice(+f.size).some(Boolean)) return toast("Empty the extra groups first.");
    if(f.date&&(mode!=="edit"||f.date!==r.date))r.week=raidWeek(f.date);
    if(!f.date&&mode==="edit"&&r.date)delete r.week;
    Object.assign(r,{name:f.name.trim(),date:f.date,start:f.afterMain?"":f.start,end:f.afterMain?"":f.end,afterMain:!!f.afterMain,slots:Array.from({length:+f.size},(_,i)=>r.slots[i]||0)});
    if(event){
      const next={...db,raids:[...db.raids,r],active:db.raids.length};
      try{
        const plan=validate(firstEventPlan(next,next.active,event));
        change(()=>{db=plan;overview=true;view="plan";query=filter="";absences=false},"Raid created");
      }catch(err){toast(err.message)}
      return;
    }
    change(()=>{
      if(mode==="edit")db.raids[db.active]=r;else db.active=db.raids.push(r)-1;
      overview=false;
    });
  });
}
function attendance(){
  modal("Import sign-ups",`<p>Paste the names for ${esc(raid.name)}, one per line or separated by commas. Players on the list keep their current slots.</p>
    <textarea maxlength="12000" name="names" placeholder="Paste character names …" aria-label="Sign-ups"></textarea>
    <div id="matches" aria-live="polite"></div>`,"Apply",()=>{
      if(!matched.size)return;
      change(()=>{
        delete raid.helper;delete raid.eventId;
        raid.absent=db.players.filter(p=>!matched.has(p.id)).map(p=>p.id);
        raid.slots=raid.slots.map(id=>matched.has(id)?id:0);
        query=filter="";absences=false;
      },"Sign-ups imported");
    });
  const form=dialog.querySelector("form"),matched=new Set();
  const names=new Map(db.players.map(p=>[p.name.toLowerCase(),p.id]));
  for(const [id,alias] of Object.entries(raid.aliases||{}))names.set(alias.toLowerCase(),+id);
  function preview(){
    matched.clear();const unknown=[];
    for(const n of form.elements.names.value.split(/[\r\n,;\t]+/).map(s=>s.trim()).filter(Boolean)){
      const id=names.get(n.toLowerCase());
      if(id)matched.add(id);else unknown.push(n);
    }
    const removed=raid.slots.filter(id=>id&&!matched.has(id)).length;
    const busy=[...matched].filter(id=>!taken(id)&&otherRaid(db,id)).map(nameOf);
    $("#matches").innerHTML=`<p>${matched.size} matched · ${db.players.length-matched.size} marked absent · ${removed} slots freed</p>
      ${busy.length?`<p class="warn">Assigned to another raid and unavailable for the bench: ${esc(busy.join(", "))}</p>`:""}
      ${unknown.length?'<p class="warn">Correct these names or add them to the roster first. '+esc(unknown.join(", "))+'</p>':""}`;
    form.querySelector(".primary").disabled=!matched.size||!!unknown.length;
  }
  form.oninput=preview;preview();
}
function autoFill(){
  const n=raid.slots.length,free=raid.slots.filter(id=>!id).length;
  const templates=lineupTemplates(db);
  const templateLabel=r=>r.name+" · "+(r.date?dateTime(r):"Original plan · "+dateTime(r));
  modal("Auto-fill",`<p>${free?free+" open slots. Assigned players keep their slots.":"This raid is full. Copy it or clear the groups to start a new lineup."}</p>
  ${free?`
  ${templates.length?field("Lineup template",`<select name="template">${templates.map(({r,i})=>option(i,templateLabel(r),templates[0].i)).join("")}<option value="-1">None · Start fresh</option></select>`):""}
  <label class="inline" hidden id="reserve"><input type="checkbox" name="reserve" checked><span></span></label>
  <div class="row">${field("Tanks",input("tank",Math.ceil(n/10),'type="number" min="0" max="'+n+'" required'))}${field("Healers",input("heal",Math.ceil(n/5),'type="number" min="0" max="'+n+'" required'))}</div>
  <div id="preview"></div><small>Main specs first. Current sign-ups and role choices take priority. Assignments stay with their raid.</small>`:`<div class="row">${btn("copy","copy","Copy raid","plain")}${btn("clear","rows-3","Clear groups","plain")}</div>`}`,free?"Apply lineup":"",()=>{if(proposal?.moves.length)change(()=>{db.raids[db.active]=proposal.result})});
  if(!free)return;
  let proposal;
  const form=dialog.querySelector("form");
  function preview(e){
    const source=db.raids[form.elements.template?.value]||null;
    if(!e||e.target===form.elements.template){
      const count=(role,fallback)=>source&&!source.slots.includes(0)?
        source.slots.filter(id=>playerRole(source,pById(id))===role).length:fallback;
      form.elements.tank.value=count("Tank",Math.ceil(n/10));
      form.elements.heal.value=count("Healer",Math.ceil(n/5));
    }
    const t=+form.elements.tank.value,h=+form.elements.heal.value;
    const reserved=returningElsewhere(db,source);
    $("#reserve").hidden=!reserved.size;
    $("#reserve span").textContent="Keep free for their other raid ("+[...reserved].map(nameOf).join(", ")+")";
    const {moves,counts,result}=fill(db,t,h,source,form.elements.reserve.checked?reserved:undefined);
    const kept=moves.filter(m=>Math.floor(m.old/5)===Math.floor(m.i/5)).length;
    proposal={moves,result};
    const invalid=t+h>n||!moves.length;
    form.querySelector("footer .primary").disabled=invalid;
    $("#preview").innerHTML=t+h>n?"Too many roles for this raid.":`<p>${counts.Tank} Tanks · ${counts.Healer} Healers · ${counts.DPS} DPS</p>
      ${source?`<small>${kept} returning to their group · ${moves.filter(m=>m.old===m.i).length} in the same slot</small>`:""}
      ${moves.map(m=>`<div class="proposal">${roleIcon(m.role)} ${esc(nameOf(m.id))} ${usesOffSpec(result,pById(m.id))?'<span class="warn">Off spec</span>':""}<small>Group ${Math.floor(m.i/5)+1} · Slot ${m.i%5+1}</small></div>`).join("")}
      ${counts.Tank<t||counts.Healer<h||moves.length<free?'<p class="warn">Some role targets or slots could not be filled.</p>':""}`;
  }
  form.oninput=preview;preview();
}
const taskTypes={
  tasks:["Raid assignments",["Assignment","Player","Target","Details","Note"]],
  totems:["Totems",["Shaman","Earth","Fire","Water","Air"]],
  boss:["Boss assignments",["Player","Healer","Assignment","Kick","Note"]]
};
function taskView(){
  const member=id=>id?`<span class="c${clsOf(pById(id))} colored">${esc(nameOf(id))}${taken(id)?"":' ⚠'}</span>`:"–";
  return `<div class="bar"><h2>${esc(raid.name)} · ${esc(dateTime(raid))}</h2>${btn("overview","layout-grid","All raids","plain")}</div>`+Object.entries(taskTypes).map(([k,[title,headers]])=>{
    const rows=raid[k].map((t,i)=>{
      const entries=k==="tasks"?[esc(t.type),member(t.who),member(t.target),esc(t.detail),esc(t.note)]:k==="totems"?[member(t.who),...t.items.map(esc)]:[member(t.who),member(t.target),esc(t.detail),member(t.kick),esc(t.note)];
      return `<tr class="${missing(raid,t)?"missing":""}">${entries.map((s,j)=>`<td>${j===0&&missing(raid,t)?'<span class="warn" title="Player missing from raid">⚠ </span>':""}${s||"–"}</td>`).join("")}${readonly?"":`<td>${btn("task:"+k+":"+i,"pencil","","quiet","Edit assignment")}</td>`}</tr>`;
    }).join("");
    return `<section class="task"><div class="bar"><h2>${title}${k==="boss"&&raid.bossName?" · "+esc(raid.bossName):""}</h2>${readonly?"":btn("task:"+k,"plus","Add","plain")}</div>
    ${rows?`<div class="table"><table><thead><tr>${headers.map(h=>"<th>"+h+"</th>").join("")}${readonly?"":"<th></th>"}</tr></thead><tbody>${rows}</tbody></table></div>`:"<p>No assignments yet.</p>"}</section>`
  }).join("")+`<section class="task"><div class="bar"><h2>Raid notes</h2>${readonly?"":btn("notes","pencil","Edit","plain")}</div><p class="notes">${esc(raid.notes||"No notes.")}</p></section>`;
}
function editTask(k,i) {
  const t=raid[k][i]||{}, headers=taskTypes[k][1];
  function pick(label,name){
    const value=t[name]||0;
    const waiting=db.players.filter(p=>raid.helper?.states[p.id]==="Signed up"&&onBench(db,p.id));
    return field(label,`<select name="${name}"><option value="0">Open</option>
      ${value&&!taken(value)&&!waiting.some(p=>p.id===value)?option(value,nameOf(value)+" (missing)",value):""}
      ${raid.slots.map((id,j)=>id?option(id,nameOf(id)+" · Group "+(Math.floor(j/5)+1),value):"").join("")}
      ${waiting.length?`<optgroup label="Signed up · not grouped yet">${waiting.map(p=>option(p.id,nameOf(p.id),value)).join("")}</optgroup>`:""}</select>`);
  }
  modal(taskTypes[k][0],`
    ${k==="tasks"?field("Assignment",input("type",t.type,'required list="taskNames" placeholder="Choose or type an assignment"'))+
      '<datalist id="taskNames">'+["Curse","Soulstone","Innervate","Trash healing","Imp buff","Aura","Dispel","Interrupt","Tank","Battle rez"].map(s=>option(s,s)).join("")+'</datalist>':""}
    ${k==="boss"?field("Boss for this section",input("boss",raid.bossName)):""}
    <div class="row">${pick(k==="totems"?"Shaman":"Player","who")}${k==="totems"?"":pick(k==="tasks"?"Target":"Healer","target")}</div>
    ${k==="totems"?headers.slice(1).map((s,j)=>field(s,input("item"+j,t.items?.[j]))).join(""):field(k==="boss"?"Assignment":"Details",input("detail",t.detail))+(k==="boss"?pick("Kick","kick"):"")+field("Note",input("note",t.note))}
    ${raid[k][i]?btn("remove:"+k+":"+i,"trash-2","Remove","danger"):""}`,"Save",f=>change(()=>{
      const obj={who:+f.who};
      if(k==="totems")obj.items=[0,1,2,3].map(j=>f["item"+j]);
      else {
        Object.assign(obj,{target:+f.target,detail:f.detail,note:f.note});
        if(k==="boss"){obj.kick=+f.kick;raid.bossName=f.boss}else obj.type=f.type;
      }
      if(raid[k][i])raid[k][i]=obj;else raid[k].push(obj);
    }));
}
function discord() {
  const who=id=>nameOf(id)+(id&&!taken(id)?" (missing)":"");
  const lines=["**"+raid.slots.length+"-man · "+raid.name+" · "+dateTime(raid)+"**"];
  for(let i=0;i<raid.slots.length;i+=5) lines.push("**G"+(1+i/5)+"**  "+raid.slots.slice(i,i+5).map(id=>id?nameOf(id)+(roleOf(pById(id))==="DPS"?"":" ("+roleOf(pById(id))+")"):"open").join(", "));
  for(const role of ["Tank","Healer"])lines.push("**"+role+"**  "+raid.slots.filter(id=>id&&roleOf(pById(id))===role).map(nameOf).join(", "));
  for(const t of raid.tasks)lines.push(["**"+t.type+"**",who(t.who),t.target?"→ "+who(t.target):"",t.detail,t.note].filter(Boolean).join(" "));
  if(raid.totems.length)lines.push("**Totems · Earth / Fire / Water / Air**");
  for(const t of raid.totems)lines.push(who(t.who)+" · "+t.items.join(" / "));
  if(raid.boss.length)lines.push("**"+(raid.bossName||"Boss")+"**");
  for(const t of raid.boss)lines.push([who(t.who),t.target?who(t.target):"",t.detail,t.kick?"Kick "+who(t.kick):"",t.note].filter(Boolean).join(" · "));
  return lines.concat(raid.notes).join("\n").replaceAll("@","@\u200b");
}
async function encode(data){
  const stream=new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream("deflate"));
  const bytes=new Uint8Array(await new Response(stream).arrayBuffer());
  return btoa(Array.from(bytes,x=>String.fromCharCode(x)).join("")).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}
async function decode(hash) {
  if(hash.length>80000)throw Error();
  const bytes=Uint8Array.from(atob(hash.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
  const reader=stream.getReader(),parts=[];
  let size=0;
  while(true){
    const {value,done}=await reader.read();if(done)break;
    size+=value.length;
    if(size>600000){await reader.cancel();throw Error()}
    parts.push(value);
  }
  return validate(JSON.parse(await new Blob(parts).text()));
}
function download(data,name){
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  a.download=name+".json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function share(){
  const local=location.protocol==="file:"||["localhost","127.0.0.1"].includes(location.hostname);
  modal("Share raid",`<p>${esc(raid.name)} · ${esc(dateTime(raid))}</p>
    <div class="stack">${btn("discord","clipboard","Copy Discord text","primary")}
    ${local?"":btn("link","link-2","Copy read-only link","plain")}
    ${btn("single","download","Download this raid as JSON","plain")}</div>
    <p>${local?"Read-only links are available on GitHub Pages. Share the text or file when running locally.":"Anyone with this link can see the current lineup, assignments and notes. Share a new link after making changes."}</p>`);
}
async function copyText(s){
  try{await navigator.clipboard.writeText(s);dialog.close();toast("Copied to clipboard")}
  catch{modal("Select to copy",`<textarea readonly>${esc(s)}</textarea>`);dialog.querySelector("textarea").select()}
}
function previousPlan(){
  try{const data=localStorage.getItem(key);return data?validate(JSON.parse(data)):null}catch{return null}
}
function settings(){
  modal("Data & settings",`<p>${hosted?"Everyone with the editor link can update this shared plan. Changes sync automatically. Use Share for a read-only snapshot.":"Local preview. Changes stay in this browser."}</p>
    ${hosted?btn("invite","link-2","Copy editor link","primary"):""}
    <div class="stack">${btn("backup","download","Back up all raids and roster","plain")}${btn("import","upload","Import JSON","plain")}${btn("editRaid","pencil","Edit raid","plain")}
    ${hosted&&previousPlan()?btn("previous","download","Download previous local plan","plain"):""}
    ${initial.players.length?btn("restoreGuild","refresh-cw","Load published guild plan","plain"):""}</div>
    <p>Drag players onto slots or the bench. Click a player to swap slots, mark them absent or change their role. Press Ctrl+Z to undo.</p>`);
}
document.addEventListener("click",async e=>{
  const button=e.target.closest("[data-a]");
  if(!button||button.disabled)return;
  const [a,arg,num]=button.dataset.a.split(":"),id=+arg;
  if(readonly&&!["nav","overview","share","discord","link","single","close"].includes(a))return;
  switch(a){
    case "close":dialog.close();break;
    case "nav":if(arg==="tasks"&&multi())return pickRaidFor("issues");view=arg;query=filter="";absences=false;render();break;
    case "week":db.active=id;overview=true;view="plan";query=filter="";absences=false;save();render();break;
    case "helperAll":pickRaidFor("helper");break;
    case "helper":openHelper(id);break;
    case "fillOne":db.active=id;save();render();autoFill();break;
    case "size":overview=true;view="plan";if(raid.slots.length!==id)db.active=db.raids.findIndex(r=>r.slots.length===id&&r.week);if(db.active<0)db.active=db.raids.findIndex(r=>r.slots.length===id);query=filter="";absences=false;save();render();break;
    case "overview":overview=true;view="plan";render();break;
    case "spot":selectSpot(button);break;
    case "cancelMove":resetPick();break;
    case "singleView":case "issues":case "day":
      dialog.close();overview=false;
      if(a==="issues")view="tasks";
      if(a==="singleView")view="plan";
      db.active=id;query=filter="";absences=false;save();render();break;
    case "undo":restore(undo,redo);break;
    case "redo":restore(redo,undo);break;
    case "absences":absences=!absences;query=filter="";render();break;
    case "new":createRaid();break;
    case "attendance":attendance();break;
    case "manage":modal("Manage groups",`<div class="stack">${btn("attendance","clipboard-list","Paste sign-ups","plain")}${btn("editRaid","pencil","Edit raid and size","plain")}${btn("copy","copy","Copy raid","plain")}${btn("clear","rows-3","Clear all groups","plain")}</div>`);break;
    case "blank":raidForm("new");break;
    case "copy":raidForm("copy");break;
    case "editRaid":raidForm("edit");break;
    case "deleteRaid":confirmAction("Delete raid?",raid.name+" and all its assignments will be deleted.","Delete",()=>change(()=>{db.raids.splice(db.active,1);db.active=0}));break;
    case "clear":confirmAction("Clear groups?","This clears the lineup and keeps assignments. Players assigned to another raid stay off the bench.","Clear",()=>change(()=>raid.slots.fill(0)));break;
    case "auto":autoFill();break;
    case "seat":seat(id);break;
    case "bench":bench(id);break;
    case "out":change(()=>place(raid,id,-1),otherRaid(db,id)?"Removed from this raid":"Moved to bench");break;
    case "away":change(()=>toggleAbsent(raid,id),away(id)?"Marked available":"Marked absent for this raid");break;
    case "linked":{
      const r=db.raids[+num],p=pById(id);
      modal(r.aliases[id],`<p>${classes[playerClass(r,p)]} · ${playerRole(r,p)}</p>
        <p>Linked to ${esc(p.name)}. Both characters share one raid spot per week and raid size.</p>
        ${btn("person:"+id,"pencil","Edit "+esc(p.name),"plain")}
        ${btn("singleView:"+num,"calendar-days","Open "+esc(raidLabel(r)),"plain")}`);
      break;
    }
    case "person":editPlayer(id);break;
    case "add":editPlayer(0);break;
    case "deletePlayer":confirmAction("Remove from roster?",nameOf(id)+" will be removed from all raids and assignments.","Remove",()=>change(()=>{
      db.players=db.players.filter(p=>p.id!==id);
      for(const r of db.raids){
        if(r.specs)delete r.specs[id];
        r.slots=r.slots.map(n=>n===id?0:n);delete r.roles[id];if(r.classOverrides)delete r.classOverrides[id];if(r.aliases)delete r.aliases[id];if(r.helper){delete r.helper.states[id];r.helper.matches=r.helper.matches.filter(m=>m.id!==id)}r.absent=r.absent.filter(n=>n!==id);
        for(const t of assignments(r))for(const k of ["who","target","kick"])if(t[k]===id)t[k]=0;
      }
    }));break;
    case "task":editTask(arg,+num);break;
    case "remove":change(()=>raid[arg].splice(+num,1));break;
    case "notes":modal("Raid notes",`<textarea name="notes" maxlength="5000">${esc(raid.notes)}</textarea>`,"Save",f=>change(()=>raid.notes=f.notes));break;
    case "settings":settings();break;
    case "restoreGuild":
      confirmAction("Load published guild plan?",
        "Replace the entire plan for everyone with the original guild plan? Back up current edits first.",
        "Load guild plan",()=>change(()=>{
          db=installCalendar(clone(initial));overview=true;view="plan";query=filter="";absences=false;
        },"Published guild plan loaded"));break;
    case "share":if(multi())pickRaidFor("shareOne");else share();break;
    case "shareOne":db.active=id;save();render();share();break;
    case "discord":await copyText(discord());break;
    case "link":
      try{
        const hash=await encode(snapshot(db));
        if(hash.length>80000)throw Error();
        await copyText(location.href.split("#")[0]+"#raid="+hash);
      }catch{toast("Link unavailable. Share the raid file instead.")}
      break;
    case "invite":await copyText(location.origin+location.pathname+location.hash);break;
    case "previous":if(previousPlan())download(previousPlan(),"Raidforge-Previous-Local");break;
    case "single":download(snapshot(db),"Raidforge-"+raidLabel(raid).replaceAll(":","-"));break;
    case "backup":download(db,"Raidforge-Backup");break;
    case "import":dialog.close();$("#file").click();break;
  }
});
$("#file").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;e.target.value="";
  try{
    if(file.size>5000000)throw Error();
    const data=validate(JSON.parse(await file.text()));
    confirmAction("Import data?",data.raids.length+" raids, "+data.players.length+" players. Importing replaces the entire plan for everyone. Back it up first.","Replace",()=>change(()=>{db=installCalendar(data);overview=true;view="plan";query=filter="";absences=false},"Import complete"));
  }catch{toast("Invalid Raidforge file. Your data is unchanged.")}
};
document.addEventListener("input",e=>{
  if(e.target.id==="query"){query=e.target.value;renderList()}
  if(e.target.id==="filter"){filter=e.target.value;renderList()}
  if(e.target.id==="rosterSort"){
    rosterSort=e.target.value;
    try{localStorage.setItem(key+":rosterSort",rosterSort)}catch{}
    renderList();
  }
});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&picked&&!dialog.open)resetPick();
  if(readonly||dialog.open||e.target.matches("input,textarea,select")||!(e.ctrlKey||e.metaKey))return;
  const k=e.key.toLowerCase();
  if(k==="z"||k==="y"){e.preventDefault();if(k==="y"||e.shiftKey)restore(redo,undo);else restore(undo,redo)}
});
app.addEventListener("dragstart",e=>{
  const el=e.target.closest("[draggable=true]");if(!el)return;
  dragId=+el.dataset.id;
  if(multi()){resetPick();dragSource=spotOf(el)}
  e.dataTransfer.setData("text/plain",String(dragId));e.dataTransfer.effectAllowed="move";
  el.classList.add("dragging");
});
function clearDrag(){
  dragId=0;dragSource=null;document.querySelectorAll(".over,.dragging").forEach(el=>el.classList.remove("over","dragging"));
}
app.addEventListener("dragover",e=>{
  const el=e.target.closest("[data-seat]");if(!dragId)return;
  if($(".over")!==el)$(".over")?.classList.remove("over");
  if(el){e.preventDefault();el.classList.add("over");e.dataTransfer.dropEffect="move"}
});
app.addEventListener("drop",e=>{
  const el=e.target.closest("[data-seat]");if(!dragId||!el)return;
  e.preventDefault();
  const id=dragId,i=+el.dataset.seat,source=dragSource;clearDrag();
  if(source&&multi())return movePlayer(source,spotOf(el));
  if(!taken(id)&&!onBench(db,id))return;
  if(i!==raid.slots.indexOf(id))change(()=>place(raid,id,i));
});
document.addEventListener("dragend",clearDrag);
window.addEventListener("hashchange",()=>location.reload());
async function start(){
  if(location.hash.startsWith("#raid=")){
    try{db=await decode(location.hash.slice(6));readonly=true;render();return}
    catch{return locked("Invalid or incomplete raid link. Ask for a new snapshot.")}
  }
  if(!location.hash)return locked("Open the full invitation link from your raid leader.");
  try{await unlock()}catch{return locked("Invalid invitation. Open the full link from your raid leader.")}
  if(hosted){
    locked("Loading shared plan…");
    try{await loadShared()}catch{return locked("Shared plan unavailable. Check your connection and reload.")}
  }else{
    db=clone(initial);
    try{
      const saved=localStorage.getItem(key);if(saved)db=loadLocal(JSON.parse(saved),initial);
    }catch{saveError=true;toast("Could not read local data.")}
    installCalendar(db);
  }
  readonly=false;render();
}
start();

