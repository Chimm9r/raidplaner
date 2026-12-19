"use strict";
const classes = ["Warrior","Paladin","Hunter","Rogue","Priest","Shaman","Mage","Warlock","Druid","Unknown"];
const roles = ["Tank","Healer","DPS"];
const clone = obj => structuredClone(obj);
function hasPlayer(raid,id) { return id !== 0 && raid.slots.includes(id) }
function playerRole(raid,p) { return raid.roles[p.id] || p.role }
function playerClass(raid,p) { return raid.classOverrides?.[p.id] ?? p.cls }
function usesOffSpec(raid,p) {
  return !!p.alt&&playerClass(raid,p)===p.cls&&playerRole(raid,p)===p.alt&&
    (p.alt!==p.role||raid.specs?.[p.id]==="off");
}
function specLabel(raid,p) {
  if(playerClass(raid,p)!==p.cls)return "";
  if(usesOffSpec(raid,p))return "Off · "+(p.offSpec||p.alt);
  if(playerRole(raid,p)!==p.role)return "";
  return p.spec||p.alt?"Main · "+(p.spec||p.role):"";
}
function samePool(a,b){
  return a.slots.length===b.slots.length && (a.week||"")===(b.week||"");
}
function eligible(db,r,id){
  if(!id||r.absent.includes(id))return false;
  if(r.eventId&&!r.helper)return false;
  if(r.helper?.strict || db.players.find(p=>p.id===id)?.guest)return r.helper?.states[id]==="Signed up";
  return true;
}
function otherRaid(db,id) {
  return db.raids.find((r,i)=>i!==db.active && samePool(r,db.raids[db.active]) && hasPlayer(r,id));
}
function onBench(db,id) {
  const raid=db.raids[db.active];
  return eligible(db,raid,id) && !hasPlayer(raid,id) && !otherRaid(db,id);
}
function raidsOfSize(db){
  return db.raids.map((r,i)=>({r,i})).filter(({r})=>samePool(r,db.raids[db.active]))
    .sort((a,b)=>(a.r.date||"9999").localeCompare(b.r.date||"9999")||
      (a.r.date?(a.r.start||"99").localeCompare(b.r.start||"99"):0));
}
function sharedBench(db,id){
  const raids=raidsOfSize(db);
  return !raids.some(({r})=>hasPlayer(r,id)) && raids.some(({r})=>eligible(db,r,id));
}
// A slot is identified by its raid and offset. A player can have legacy
// placements in multiple lineups, so an id alone cannot identify the source.
function moveProblem(db,source,target){
  const from=db.raids[source.raid],to=db.raids[target.raid];
  if(!from||!to||!samePool(from,to))return "Choose raids of the same size and week.";
  if(source.slot===-1){
    if(target.slot===-1 || !sharedBench(db,source.id))return "Choose an available bench player.";
  }else if(!source.id || from.slots[source.slot]!==source.id)return "Choose a player first.";
  if(target.slot===-1)return "";
  const back=to.slots[target.slot];
  if(back===undefined)return "Choose a valid slot.";
  if(source.slot>=0 && source.raid===target.raid)return "";
  if(hasPlayer(to,source.id)||source.slot>=0&&hasPlayer(from,back))return "A player is already in the destination raid.";
  if(!eligible(db,to,source.id)||source.slot>=0&&back&&!eligible(db,from,back))return "A player is not available for the destination raid.";
  return "";
}
function transfer(db,source,target){
  const error=moveProblem(db,source,target);
  if(error)throw Error(error);
  const from=db.raids[source.raid],to=db.raids[target.raid];
  const back=target.slot<0?0:to.slots[target.slot];
  if(source.slot>=0)from.slots[source.slot]=back;
  if(target.slot>=0)to.slots[target.slot]=source.id;
  if(from===to||source.slot<0||target.slot<0||from.helper||to.helper)return;
  // Carry the displayed spec and character name with each player. Keep
  // the other raid's previous overrides available for a return transfer.
  for(const id of [source.id,back].filter(Boolean)){
    for(const key of ["roles","classOverrides","aliases","specs"]){
      const a=from[key]?.[id],b=to[key]?.[id];
      if(a===undefined&&b===undefined)continue;
      from[key]??={};to[key]??={};
      if(b===undefined)delete from[key][id];else from[key][id]=b;
      if(a===undefined)delete to[key][id];else to[key][id]=a;
    }
  }
}
function place(raid,id,index) {
  if (!id || raid.absent.includes(id) || index < -1 || index >= raid.slots.length) return;
  const from = raid.slots.indexOf(id);
  if (from >= 0) raid.slots[from] = index === -1 ? 0 : raid.slots[index];
  if (index >= 0) raid.slots[index] = id;
}
function toggleAbsent(raid,id) {
  if(raid.helper)raid.helper.states[id]=raid.absent.includes(id)?"Signed up":"Absent";
  if (raid.absent.includes(id)) raid.absent = raid.absent.filter(n=>n!==id);
  else { place(raid,id,-1); raid.absent.push(id) }
}
function emptyRaid() {
  return {name:"New raid",start:"19:30",end:"23:00",date:"",slots:Array(20).fill(0),
    roles:{},absent:[],tasks:[],totems:[],boss:[],bossName:"",notes:""};
}
function assignments(raid) { return [...raid.tasks,...raid.totems,...raid.boss] }
function missing(raid,t) {
  return !hasPlayer(raid,t.who) || [t.target,t.kick].some(n=>n && !hasPlayer(raid,n));
}
// Compare the corresponding night, never a competing raid in the same reset.
function lineupTemplates(db) {
  const current=db.raids[db.active];
  if(!current.date)return [];
  const pool=raidsOfSize(db),position=pool.findIndex(x=>x.r===current);
  const weekday=r=>new Date(r.date).getUTCDay();
  const choices=db.raids.map((r,i)=>({r,i})).filter(({r})=>
    r.slots.length===current.slots.length&&!samePool(current,r)&&
    (r.date?r.date<current.date:!r.week));
  const originals=choices.filter(x=>!x.r.date);
  const rank=r=>!r.date?(r===originals[position]?.r?2:4):
    weekday(r)===weekday(current)?0:3;
  return choices.filter(x=>x.r.slots.some(Boolean)).sort((a,b)=>
    rank(a.r)-rank(b.r)||b.r.date.localeCompare(a.r.date)||
    Number(b.r.start===current.start)-Number(a.r.start===current.start));
}
// A double sign-up who previously played the other night can stay free for it.
function returningElsewhere(db,source) {
  const reserved=new Set();
  if(!source)return reserved;
  for(const {r,i} of raidsOfSize(db)){
    if(i===db.active||!r.slots.includes(0))continue;
    const previous=lineupTemplates({...db,active:i})[0]?.r;
    if(!previous||previous===source||!r.helper?.strict)continue;
    for(const id of previous.slots){
      if(id&&!hasPlayer(source,id)&&onBench(db,id)&&eligible(db,r,id))reserved.add(id);
    }
  }
  return reserved;
}
// Fill only open seats. Select roles first so replacements cannot take the
// previous seats of returning players whose role is processed later.
function fill(db,tanks,healers,source=lineupTemplates(db)[0]?.r,reserved=new Set()) {
  const raid=clone(db.raids[db.active]);
  const players=db.players;
  const available=players.filter(p=>onBench(db,p.id)&&!reserved.has(p.id));
  const counts = {Tank:0,Healer:0,DPS:0};
  const byId = id=>players.find(p=>p.id===id);
  for(const id of raid.slots) if(id) counts[playerRole(raid,byId(id))]++;
  const moves = [];
  function groupScore(p,role,i){
    const start=i-i%5;
    const group=raid.slots.slice(start,start+5).filter(Boolean).map(byId);
    const duplicates=group.some(q=>playerClass(raid,q)===playerClass(raid,p));
    let score=-group.length-(duplicates?8:0);
    if(playerClass(raid,p)===5&&!duplicates)score+=12;
    if(role!=="DPS"&&group.some(q=>playerRole(raid,q)===role))score-=15;
    return score;
  }
  for(const role of roles) {
    const target = {Tank:tanks,Healer:healers,DPS:raid.slots.length}[role];
    while(counts[role]<target && raid.slots.includes(0)) {
      let best = null;
      for(const p of available) {
        const primary = playerRole(raid,p)===role;
        if(!primary && (raid.roles[p.id] || p.alt!==role || playerClass(raid,p)!==p.cls)) continue;
        raid.slots.forEach((id,i)=>{
          if(id) return;
          let score=(primary?400:0)+groupScore(p,role,i);
          if(source&&hasPlayer(source,p.id)){
            if(playerRole(source,p)===role)score+=200;
            else if(primary)score+=60;
          }
          if(!best || score>best.score) best={p,i,score};
        });
      }
      if(!best) break;
      const {p,i}=best;
      place(raid,p.id,i);
      if(role!==p.role) raid.roles[p.id]=role;
      available.splice(available.indexOf(p),1);
      counts[role]++;
      moves.push({id:p.id,i,role});
    }
  }
  if(source){
    raid.slots=db.raids[db.active].slots.slice();
    const pending=[];
    for(const move of moves){
      move.old=source.slots.indexOf(move.id);
      if(move.old>=0&&!raid.slots[move.old]){
        move.i=move.old;
        raid.slots[move.i]=move.id;
      }else pending.push(move);
    }
    // Keep displaced players in their party, then match the missing role and class.
    while(pending.length){
      let best;
      for(const move of pending){
        const p=byId(move.id);
        raid.slots.forEach((id,i)=>{
          if(id)return;
          const former=byId(source.slots[i]);
          let score=groupScore(p,move.role,i);
          if(Math.floor(i/5)===Math.floor(move.old/5))score+=500;
          if(former&&playerRole(source,former)===move.role)score+=60;
          if(former&&playerClass(source,former)===playerClass(raid,p))score+=80;
          if(!best||score>best.score)best={move,i,score};
        });
      }
      best.move.i=best.i;
      raid.slots[best.i]=best.move.id;
      pending.splice(pending.indexOf(best.move),1);
    }
    moves.sort((a,b)=>a.i-b.i);
  }
  return {moves,counts,result:raid};
}
function snapshot(db) {
  const raid = clone(db.raids[db.active]);
  const ids = new Set(raid.slots.filter(Boolean));
  for (const t of assignments(raid)) for (const n of [t.who,t.target,t.kick]) if(n) ids.add(n);
  raid.absent=[];
  delete raid.helper;
  delete raid.eventId;
  delete raid.week;
  if(raid.specs)raid.specs=Object.fromEntries(Object.entries(raid.specs).filter(([id])=>ids.has(+id)));
  raid.roles=Object.fromEntries(Object.entries(raid.roles).filter(([id])=>ids.has(+id)));
  raid.classOverrides=Object.fromEntries(Object.entries(raid.classOverrides||{}).filter(([id])=>ids.has(+id)));
  raid.aliases=Object.fromEntries(Object.entries(raid.aliases||{}).filter(([id])=>ids.has(+id)));
  const players=db.players.filter(p=>ids.has(p.id)).map(({helperName,...player})=>player);
  return {version:2,players,raids:[raid],active:0};
}
// Upgrade the original German defaults on load. Preserve custom text and player names.
const legacyLabels = new Map(Object.entries({
  "Mittwoch": "Wednesday",
  "Donnerstag": "Thursday",
  "Heiler": "Healer",
  "DD": "DPS",
  "Trashheal": "Trash healing",
  "Chainheal vom jeweiligen Tank": "Cast Chain Heal on the assigned tank",
  "erster toter tank": "First tank to die",
  "Fluch": "Curse",
  "Imp-Buff": "Imp buff",
  "Anregen": "Innervate",
  "Falls das Mana der Heiler reicht": "If healers have enough mana",
  "Manaspring": "Mana Spring",
  "Hstream *(FR)": "Healing Stream (FR if needed)",
  "Hstream": "Healing Stream",
  "*(Earthbind)": "Earthbind if needed",
  "Frostresi.": "Frost Resistance",
  "Str o Earth": "Strength of Earth",
  "Nature Res.": "Nature Resistance",
  "WF": "Windfury",
  "Agy": "Grace of Air",
  "unten l. an der rampe": "Bottom left by the ramp",
  "Links an der Wand tanken": "Tank along the left wall",
  "Adds kiten": "Kite adds",
  "Grüne flächen b. Sendariel": "Green pools near Sendariel",
  "Eistrap fürs kiten legen": "Place Frost Trap for kiting",
  "mittig im raum": "Middle of the room"
}));
function upgrade(db) {
  const label=s=>legacyLabels.get(s)??s;
  for(const p of db.players) {
    p.role=label(p.role);
    p.alt=label(p.alt);
  }
  for(const r of db.raids) {
    r.name=r.name.replace(/^(Mittwoch|Donnerstag|Neuer Raid)((?: \(Kopie\))*)$/,(_,name,copies)=>
      (name==="Neuer Raid"?"New raid":label(name))+copies.replaceAll("(Kopie)","(Copy)"));
    for(const key of Object.keys(r.roles))r.roles[key]=label(r.roles[key]);
    for(const t of r.tasks)t.type=label(t.type);
    for(const t of [...r.tasks,...r.boss]){
      t.detail=label(t.detail);
      t.note=label(t.note);
    }
    for(const t of r.totems)t.items=t.items.map(label);
    r.notes=r.notes
      .replace(/Tremor, Grounding, Cleansing nach Bedarf\. Frost- und Naturresi vorsorglich mitstellen\. (\S+) hat einen zweiten Build mit verbessertem Manaspring\./,
        "Use Tremor, Grounding and Cleansing as needed. Keep Frost and Nature Resistance up. $1 has a second spec with improved Mana Spring.")
      .replace(/Im Sheet steht „([^“]+)“ bei Trashheal und Totems\. Bitte prüfen, ob „([^“]+)“ gemeint ist\./,
        "The sheet lists $1 for trash healing and totems. Check whether this means $2.");
  }
  db.version=2;
}
// Add new templates once to existing installations, without changing edited raids.
// Never bring the local roster into a shared snapshot or an imported backup.
function loadLocal(data,seed) {
  const legacy=data?.version===1;
  const saved=validate(data);
  // The original Pages build saved its empty template even on a tab switch.
  // Only replace an untouched template. Never merge unrelated player ids.
  if(seed.players.length && !saved.players.length && saved.raids.length===seed.raids.length &&
    saved.raids.every((r,i)=>{
      const base=seed.raids[i];
      return r.name===base.name && r.start===base.start && r.end===base.end &&
        !!r.afterMain===!!base.afterMain && r.slots.length===base.slots.length &&
        !r.date && !r.notes && !r.bossName && !assignments(r).length;
    })){
    return {...clone(seed),active:saved.active};
  }
  if(!legacy || saved.raids.some(r=>r.slots.length===10) || saved.raids.length>96)return saved;
  const existing=new Map(saved.players.map(p=>[p.id,p.name]));
  const matched=new Set(seed.players.filter(p=>existing.get(p.id)===p.name).map(p=>p.id));
  for(const template of seed.raids.filter(r=>r.slots.length===10)){
    const r=clone(template);
    r.slots=r.slots.map(id=>matched.has(id)?id:0);
    for(const entries of [r.aliases,r.classOverrides,r.roles]){
      for(const id of Object.keys(entries||{}))if(!matched.has(+id))delete entries[id];
    }
    saved.raids.push(r);
  }
  return validate(saved);
}
function validate(db) {
  if(db?.version===1)upgrade(db);
  function check(test) { if(!test) throw Error("Invalid raid data") }
  const str = s=>typeof s==="string" && s.length<=5000;
  const list = (a,n=500)=>Array.isArray(a) && a.length<=n;
  const ids = new Set(), names = new Set();
  check(db?.version===2 && list(db.players) && list(db.raids,100) && Number.isInteger(db.active) && db.raids[db.active]);
  for(const p of db.players) {
    check(Number.isSafeInteger(p.id) && p.id>0 && p.id<1e9 && !ids.has(p.id));
    check(str(p.name) && p.name.trim() && !names.has(p.name.toLowerCase()));
    check(Number.isInteger(p.cls) && classes[p.cls] && roles.includes(p.role) && (!p.alt || roles.includes(p.alt)));
    for(const s of [p.spec,p.offSpec,p.helperName])check(s===undefined||str(s)&&s.length<=80);
    ids.add(p.id); names.add(p.name.toLowerCase());
  }
  const ref = id=>id===0 || ids.has(id);
  for(const r of db.raids) {
    check([r.name,r.date,r.start,r.end,r.notes,r.bossName].every(str) && r.name.trim());
    check(!r.date || /^\d{4}-\d\d-\d\d$/.test(r.date));
    check(list(r.slots,40) && r.slots.length && r.slots.length%5===0 && r.slots.every(ref));
    check(list(r.absent) && r.absent.every(id=>ids.has(id)));
    const taken=r.slots.filter(Boolean).concat(r.absent);
    check(new Set(taken).size===taken.length && r.roles && typeof r.roles==="object" && !Array.isArray(r.roles));
    for(const [id,role] of Object.entries(r.roles)) check(ids.has(+id) && roles.includes(role));
    if(r.specs!==undefined)check(r.specs&&typeof r.specs==="object"&&!Array.isArray(r.specs)&&
      Object.entries(r.specs).every(([id,s])=>ids.has(+id)&&s==="off"));
    for(const [id,cls] of Object.entries(r.classOverrides||{})) check(ids.has(+id) && Number.isInteger(cls) && classes[cls]);
    for(const [id,name] of Object.entries(r.aliases||{}))check(ids.has(+id) && str(name) && name.trim());
    check(r.afterMain===undefined || typeof r.afterMain==="boolean");
    check(r.week===undefined||str(r.week));
    check(r.eventId===undefined||str(r.eventId)&&/^\d{15,22}$/.test(r.eventId));
    if(r.helper!==undefined){
      const {eventId,states,matches}=r.helper;
      check(str(eventId)&&(!eventId||/^\d{15,22}$/.test(eventId)));
      check(!r.helper.alternatives||list(r.helper.alternatives,250)&&r.helper.alternatives.every(str));
      check(states&&typeof states==="object"&&!Array.isArray(states)&&list(matches,250));
      for(const [id,state] of Object.entries(states))check(ids.has(+id)&&["Signed up","Absent","Tentative","Queued","Late","No response"].includes(state));
      for(const m of matches)check(str(m.key)&&str(m.job)&&ids.has(m.id));
    }
    check([r.tasks,r.totems,r.boss].every(a=>list(a,200)));
    for(const t of r.tasks) check(str(t.type) && ref(t.who) && ref(t.target) && str(t.detail) && str(t.note));
    for(const t of r.totems) check(ref(t.who) && list(t.items,4) && t.items.length===4 && t.items.every(str));
    for(const t of r.boss) check(ref(t.who) && ref(t.target) && ref(t.kick) && str(t.detail) && str(t.note));
  }
  return db;
}
