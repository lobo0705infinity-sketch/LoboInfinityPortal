/* Season 2: frozen event-scoped draw, no production data embedded. */
const SEASON2_CORE_ = (function() {
/** Pure Season 2 draw and fixture logic. No network or persistence dependency. */
const EVENT_ID = 'event-league-season-2';
const PARENTS = ['main','pga','pgb','pgc'];
const WINDOWS = [
 ['2027-01-01','2027-01-14'], ['2027-01-15','2027-01-28'],
 ['2027-01-29','2027-02-11'], ['2027-02-12','2027-02-25'],
 ['2027-02-26','2027-03-11']
];
const MAKEUP = ['2027-03-12','2027-03-31'];
const fail = (message) => { throw new Error(message); };
const assert = (ok, message) => { if (!ok) fail(message); };
const isText = (value) => typeof value === 'string' && value.trim() === value && value.length > 0;
const norm = (value) => String(value || '').trim().toLowerCase();
const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value+'T00:00:00Z').toISOString().slice(0,10) === value;
const keyFor = (a,b) => [a,b].sort().join('|');
const roundId = (n) => 'round-league-season-2-'+n;
const fixtureId = (r,p,s,a,b) => ['season2',r,p,s, b == null ? 'bye:'+a : keyFor(a,b)].join(':');
function seededRandom(seed) {
  let t=2166136261;
  for (let i=0;i<seed.length;i++) { t ^= seed.charCodeAt(i); t = Math.imul(t,16777619); }
  return () => { t=(t+0x6D2B79F5)|0; let a=Math.imul(t^(t>>>15),1|t); a^=a+Math.imul(a^(a>>>7),61|a); return ((a^(a>>>14))>>>0)/4294967296; };
}
function shuffle(values, rng) {
  const copy=[...values];
  for(let i=copy.length-1;i>0;i--) { const j=Math.floor(rng()*(i+1)); [copy[i],copy[j]]=[copy[j],copy[i]]; }
  return copy;
}
function makeDraw(namesByParent, seed, options={}) {
  assert(isText(seed), 'Seed is required.');
  assert(namesByParent && Object.keys(namesByParent).length===4 && PARENTS.every(p=>Array.isArray(namesByParent[p]) && namesByParent[p].length===10), 'Each parent division must have exactly ten players.');
  const players=[], fixtures=[];
  const rounds=WINDOWS.map(([start,end],i)=>{
    const selection = options.roundOptions?.[i] || {};
    return {id:roundId(i+1),number:i+1,start,end,missions:selection.missions||[],maps:selection.maps||[]};
  });
  for (const parent of PARENTS) {
    const input = namesByParent[parent].map((name,i)=>{
      assert(isText(name), 'Player name is required.');
      return {id:parent+'-'+String(i+1).padStart(2,'0'),name,parent};
    });
    const draw = shuffle(input, seededRandom(seed+':'+parent));
    for (let group=0;group<2;group++) {
      const subdivision=group===0?'A':'B';
      const subgroup=draw.slice(group*5, group*5+5).map(p=>({...p,subdivision}));
      players.push(...subgroup);
      let ring=subgroup.map(p=>p.id).concat(null);
      for (let r=1;r<=5;r++) {
        for (let i=0;i<3;i++) {
          const a=ring[i],b=ring[5-i];
          const playerA=a||b,playerB=a&&b?b:null;
          const kind=playerB===null?'bye':'match';
          fixtures.push({id:fixtureId(r,parent,subdivision,playerA,playerB),roundId:roundId(r),parent,subdivision,kind,playerA,playerB,status:kind==='bye'?'bye':'scheduled'});
        }
        ring=[ring[0],ring[5],...ring.slice(1,5)];
      }
    }
  }
  const draw={schemaVersion:1,eventId:EVENT_ID,drawVersion:options.drawVersion||'season2-preview-v1',seed,label:options.label||'Season 2 test draft — not published',players,rounds,fixtures};
  validateDraw(draw,{requireOptions:!!options.requireOptions});
  return draw;
}
const C12_VERSION='season2-c12-v2';
const C12_ADDITIONS=[
  {id:'pgc-11',name:'Viper 6',parent:'pgc',subdivision:'A'},
  {id:'pgc-12',name:'Disbensable',parent:'pgc',subdivision:'B'}
];
/** Upgrade a validated preseason draw by filling its ten C bye slots in place.
 * Keep the old draw immutable. Do not call makeDraw: a reshuffle breaks fixture IDs.
 */
function expandSeason2C(source) {
  validateDraw(source,{requireOptions:true});
  assert(source.drawVersion==='season2-preview-v1' && source.players.length===40,'Expected the original 40-player Season 2 draw.');
  assert(source.fixtures.every(f=>f.status!=='completed'&&f.resultId==null),'Expansion requires a draw with no results.');
  const draw=JSON.parse(JSON.stringify(source));
  draw.drawVersion=C12_VERSION;
  for (const p of C12_ADDITIONS) draw.players.push({...p});
  const roundNumber=new Map(draw.rounds.map(r=>[r.id,r.number]));
  for (const f of draw.fixtures) {
    if (f.kind!=='bye'||f.parent!=='pgc') continue;
    f.playerB=C12_ADDITIONS.find(p=>p.subdivision===f.subdivision).id;
    f.kind='match';
    f.status='scheduled';
    f.id=fixtureId(roundNumber.get(f.roundId),f.parent,f.subdivision,f.playerA,f.playerB);
  }
  validateDraw(draw,{requireOptions:true});
  return draw;
}
function validateDraw(draw, {requireOptions=false}={}) {
  assert(draw && draw.schemaVersion===1 && draw.eventId===EVENT_ID && isText(draw.drawVersion) && isText(draw.seed) && isText(draw.label),'Invalid event/draw identity.');
  const expanded=draw.drawVersion===C12_VERSION;
  const size=parent=>expanded && parent==='pgc'?6:5;
  assert(Array.isArray(draw.players)&&draw.players.length===(expanded?42:40),'Unexpected Season 2 roster size.');
  assert(Array.isArray(draw.rounds) && draw.rounds.length===5,'Expected five rounds.');
  assert(Array.isArray(draw.fixtures) && draw.fixtures.length===120,'Expected 120 fixture slots.');
  const people=new Map(), names=new Set();
  for(const p of draw.players) {
    assert(p && isText(p.id) && /^[a-z0-9_-]+$/i.test(p.id) && isText(p.name) && PARENTS.includes(p.parent) && ['A','B'].includes(p.subdivision),'Invalid placement.');
    assert(!people.has(p.id) && !names.has(norm(p.name)),'Duplicate player identity.');
    people.set(p.id,p); names.add(norm(p.name));
  }
  if (expanded) for (const expected of C12_ADDITIONS) {
    const p=people.get(expected.id);
    assert(p&&p.name===expected.name&&p.parent===expected.parent&&p.subdivision===expected.subdivision,'Unexpected Proving Grounds C addition.');
  }
  for(const parent of PARENTS) for(const sub of ['A','B']) assert(draw.players.filter(p=>p.parent===parent&&p.subdivision===sub).length===size(parent),'Unexpected subdivision size.');
  const rounds=new Map(),missionIds=new Set(),mapIds=new Set();
  for (const r of draw.rounds) {
    assert(r && Number.isInteger(r.number) && r.number>=1 && r.number<=5 && r.id===roundId(r.number)&& !rounds.has(r.id),'Invalid or duplicated round.');
    assert(r.start===WINDOWS[r.number-1][0]&&r.end===WINDOWS[r.number-1][1], 'Round date windows changed.');
    assert(Array.isArray(r.missions)&&Array.isArray(r.maps),'Missing mission/map list.');
    const configured=r.missions.length||r.maps.length;
    if(requireOptions||configured) {
      assert(r.missions.length===2 && r.maps.length===4, 'Each configured round needs exactly two missions and four maps (two per mission).');
      for (const [items, seen] of [[r.missions,missionIds],[r.maps,mapIds]]) for(const item of items) {
        assert(item && isText(item.id) && isText(item.name) && /^https:\/\//.test(item.url), 'Invalid catalog item.');
        assert(!seen.has(item.id),'Repeated mission or map across rounds.'); seen.add(item.id);
      }
      for(const map of r.maps) {
        assert(isText(map.assignedMissionId)&&r.missions.some(m=>m.id===map.assignedMissionId),'Map assignment must reference one of the two selected round missions.');
        assert(Array.isArray(map.missionIds)&&map.missionIds.includes(map.assignedMissionId),'Selected map is incompatible with its assigned mission.');
      }
      for(const mission of r.missions) assert(r.maps.filter(map=>map.assignedMissionId===mission.id).length===2,'Each selected mission must have exactly two distinct assigned maps.');
    }
    rounds.set(r.id,r);
  }
  const ids=new Set(), matches=new Set(), visits=new Set(), totals=new Map();
  let matchesCount=0, byesCount=0;
  for (const p of draw.players) totals.set(p.id,{matches:0,byes:0});
  const roundStats=new Map(draw.rounds.map(r=>[r.id,{matches:0,byes:0}]));
  const groupStats=new Map();
  for(const f of draw.fixtures) {
    assert(f&&rounds.has(f.roundId)&&!ids.has(f.id),'Invalid round/duplicate fixture.');
    const a=people.get(f.playerA), b=people.get(f.playerB);
    assert(a&&a.parent===f.parent&&a.subdivision===f.subdivision,'Fixture player not in its subdivision.');
    assert(f.kind==='match'||f.kind==='bye','Invalid fixture kind.');
    assert(f.id===fixtureId(rounds.get(f.roundId).number,f.parent,f.subdivision,f.playerA,f.playerB),'Invalid deterministic fixture ID.');
    ids.add(f.id);
    const visitA=f.roundId+'|'+a.id;
    assert(!visits.has(visitA),'Player appears twice in one round.'); visits.add(visitA);
    const g=f.roundId+'|'+f.parent+'|'+f.subdivision;
    const gs=groupStats.get(g)||{size:size(f.parent),matches:0,byes:0}; groupStats.set(g,gs);
    if(f.kind==='bye') {
      assert(gs.size===5&&f.playerB===null&&f.status==='bye'&&f.resultId==null,'Bye must be in a five-player subdivision and cannot be scored.');
      byesCount++; totals.get(a.id).byes++; roundStats.get(f.roundId).byes++; gs.byes++;
    } else {
      assert(b&&a.id!==b.id&&a.parent===b.parent&&a.subdivision===b.subdivision&&['scheduled','completed'].includes(f.status),'Match must be within a subdivision and have two distinct players.');
      const pair=keyFor(a.id,b.id);
      assert(!matches.has(pair), 'Duplicate scheduled opponents.'); matches.add(pair);
      const visitB=f.roundId+'|'+b.id;
      assert(!visits.has(visitB),'Player appears twice in one round.'); visits.add(visitB);
      if(f.status==='completed') assert(isText(f.resultId),'Completed fixture requires durable result ID.');
      else assert(f.resultId===undefined||f.resultId===null,'Scheduled fixture cannot already have result ID.');
      matchesCount++; totals.get(a.id).matches++; totals.get(b.id).matches++; roundStats.get(f.roundId).matches++; gs.matches++;
    }
  }
  const perRound=expanded?18:16, byesPerRound=expanded?6:8;
  assert(matchesCount===5*perRound&&byesCount===5*byesPerRound,'Unexpected match or bye total.');
  for(const p of draw.players) {
    const t=totals.get(p.id), n=size(p.parent);
    assert(t.matches===n-1&&t.byes===n%2,'Every player must play each subdivision opponent once.');
  }
  assert([...roundStats.values()].every(t=>t.matches===perRound&&t.byes===byesPerRound),'Unexpected round counts.');
  assert(groupStats.size===40&&[...groupStats.values()].every(g=>g.matches===Math.floor(g.size/2)&&g.byes===g.size%2),'Unexpected subdivision round counts.');
  return {players:draw.players.length,subdivisions:8,rounds:5,matches:matchesCount,byes:byesCount};
}
/** Frozen server-side draw only; callers must resolve canonical identities via their existing auth/import layer. */
function resolveFixture(draw, request, mode, context={}) {
  validateDraw(draw,{requireOptions:mode==='report'});
  assert(context.authorizedContext===true,'Untrusted request context.');
  assert(request.eventId===EVENT_ID&&request.drawVersion===draw.drawVersion,'Wrong event or stale draw version.');
  assert(context.drawPublished===true||context.testOnly===true,'Draft draw is not open.');
  assert(mode==='report'||mode==='arrange','Unsupported fixture action.');
  const a=String(request.playerId||''), b=String(request.opponentId||'');
  assert(a&&b&&a!==b,'Two distinct eligible canonical players required.');
  const pair=keyFor(a,b);
  const fixture=draw.fixtures.find(f=>f.kind==='match'&&keyFor(f.playerA,f.playerB)===pair);
  assert(fixture,'No scheduled fixture for these players.');
  assert(!request.fixtureId||request.fixtureId===fixture.id,'Fixture ID does not match these players.');
  assert(!request.roundId||request.roundId===fixture.roundId,'Round does not match fixture.');
  assert(context.actorId===a || context.commissionerOverride===true,'The acting player must be one of the participants or authorized commissioner.');
  assert(context.commissionerOverride!==true||isText(context.overrideReason),'Commissioner override requires an audit reason.');
  assert(fixture.status==='scheduled'&&!fixture.resultId,'Match has already been reported.');
  const r=draw.rounds.find(x=>x.id===fixture.roundId);
  const date=mode==='arrange'?request.proposedDate:request.playedDate;
  assert(isDate(date),'A valid play date is required.');
  const regular=date>=r.start&&date<=r.end, makeup=date>=MAKEUP[0]&&date<=MAKEUP[1];
  assert(regular||makeup,'Play date outside original round or makeup window.');
  if (mode==='report') {
    const mission=r.missions.find(m=>m.id===request.missionId);
    const map=r.maps.find(m=>m.id===request.mapId);
    assert(mission&&map,'Mission and map must be approved options for original fixture round.');
    assert(map.assignedMissionId===mission.id&&map.missionIds.includes(mission.id),'Mission/map combination is incompatible or not assigned to this mission.');
  }
  return {fixtureId:fixture.id,roundId:fixture.roundId,parent:fixture.parent,subdivision:fixture.subdivision,eventId:EVENT_ID,submissionKey:'league-fixture:'+EVENT_ID+':'+draw.drawVersion+':'+fixture.id,makeup,testOnly:context.testOnly===true};
}
/** Preview simulator only. Neither the returned result nor the fixture can enter actual game persistence. */
function simulateAction(draw, request, source, actorId) {
  assert(['portal','google-form','arrange'].includes(source),'Unknown action source.');
  return {...resolveFixture(draw,request,source==='arrange'?'arrange':'report',{authorizedContext:true,testOnly:true,actorId}),source,accepted:true,writePerformed:false};
}


/** Strict local file import boundary: reject unknown fields rather than retain
 * private identifiers or display untrusted URL strings from an uploaded file.
 * The catalog is trusted app-bundled metadata, never sourced from the file.
 */
function validateImportedDraw(draw, catalog, {requireOptions=true}={}) {
  const check = (obj, required, optional=[]) => {
    assert(obj&&typeof obj==='object'&&!Array.isArray(obj),'Non-object import row.');
    const keys=Object.keys(obj);
    assert(required.every(k=>Object.prototype.hasOwnProperty.call(obj,k))&&keys.every(k=>required.includes(k)||optional.includes(k)),'Import field outside approved schema or required field missing.');
  };
  check(draw,['schemaVersion','eventId','drawVersion','seed','label','players','rounds','fixtures']);
  assert(Array.isArray(draw.players)&&Array.isArray(draw.rounds)&&Array.isArray(draw.fixtures),'Malformed imported arrays.');
  assert(draw.players.length===(draw.drawVersion===C12_VERSION?42:40)&&draw.rounds.length===5&&draw.fixtures.length===120,'Malformed import size.');
  assert([draw.drawVersion,draw.seed,draw.label].every(x=>isText(x)&&x.length<=160&&!/[\u0000-\u001F\u007F]/.test(x)),'Invalid draft presentation metadata.');
  for(const p of draw.players) {
    check(p,['id','name','parent','subdivision']);
    assert(isText(p.name)&&p.name.length<=100&&!/[\u0000-\u001F\u007F]/.test(p.name),'Invalid display name.');
  }
  for(const f of draw.fixtures) {
    check(f,['id','roundId','parent','subdivision','kind','playerA','playerB','status']);
    assert(f.status==='scheduled'||f.status==='bye','Imported draft is preseason only.');
  }
  assert(catalog&&Array.isArray(catalog.missions)&&Array.isArray(catalog.maps),'Trusted catalog is required for file import.');
  for(const r of draw.rounds) {
    check(r,['id','number','start','end','missions','maps']);
    assert(Array.isArray(r.missions)&&Array.isArray(r.maps)&&r.missions.length<=2&&r.maps.length<=4,'Malformed imported catalog selection.');
    for(const [items, approved, isMap] of [[r.missions,catalog.missions,false],[r.maps,catalog.maps,true]]) {
      for(const item of items) {
        check(item,isMap?['id','name','url','missionIds','assignedMissionId']:['id','name','url']);
        const matches=approved.filter(a=>a.id===item.id);
        assert(matches.length===1,'Imported catalog item not found or ambiguous.');
        const canonical=matches[0];
        assert(item.name===canonical.name&&item.url===canonical.url,'Imported catalog URL/label does not match the verified catalog.');
        const ids=canonical.missionIds;
        if(isMap) assert(JSON.stringify(item.missionIds??null)===JSON.stringify(ids??null),'Imported map compatibility does not match verified catalog.');
      }
    }
  }
  return validateDraw(draw,{requireOptions});
}


return {EVENT_ID,PARENTS,WINDOWS,MAKEUP,seededRandom,shuffle,makeDraw,expandSeason2C,validateDraw,resolveFixture,validateImportedDraw};
})();
const SEASON2_CATALOG_ = {
  "missions": [
    {
      "id": "s18_akial_interference",
      "name": "Akial Interference",
      "url": "https://infinitygeist.com/mission/s18_akial_interference"
    },
    {
      "id": "s18_annihilation",
      "name": "Annihilation",
      "url": "https://infinitygeist.com/mission/s18_annihilation"
    },
    {
      "id": "s18_area_of_interest",
      "name": "Area of Interest",
      "url": "https://infinitygeist.com/mission/s18_area_of_interest"
    },
    {
      "id": "s18_battleground",
      "name": "Battleground",
      "url": "https://infinitygeist.com/mission/s18_battleground"
    },
    {
      "id": "s18_b_pong",
      "name": "B-Pong",
      "url": "https://infinitygeist.com/mission/s18_b_pong"
    },
    {
      "id": "s18_corporate_appropriation",
      "name": "Corporate Appropriation",
      "url": "https://infinitygeist.com/mission/s18_corporate_appropriation"
    },
    {
      "id": "s18_critical_intervention",
      "name": "Critical Intervention",
      "url": "https://infinitygeist.com/mission/s18_critical_intervention"
    },
    {
      "id": "s18_crossing_lines",
      "name": "Crossing Lines",
      "url": "https://infinitygeist.com/mission/s18_crossing_lines"
    },
    {
      "id": "s18_cutthroat",
      "name": "Cutthroat",
      "url": "https://infinitygeist.com/mission/s18_cutthroat"
    },
    {
      "id": "s18_data_harvest",
      "name": "Data Harvest",
      "url": "https://infinitygeist.com/mission/s18_data_harvest"
    },
    {
      "id": "s18_double_bind",
      "name": "Double Bind",
      "url": "https://infinitygeist.com/mission/s18_double_bind"
    },
    {
      "id": "s18_evacuation",
      "name": "Evacuation",
      "url": "https://infinitygeist.com/mission/s18_evacuation"
    },
    {
      "id": "s18_hard_lock",
      "name": "Hardlock",
      "url": "https://infinitygeist.com/mission/s18_hard_lock"
    },
    {
      "id": "s18_last_launch",
      "name": "Last Launch",
      "url": "https://infinitygeist.com/mission/s18_last_launch"
    },
    {
      "id": "s18_neutralization",
      "name": "Neutralization",
      "url": "https://infinitygeist.com/mission/s18_neutralization"
    },
    {
      "id": "s18_outbreak",
      "name": "Outbreak",
      "url": "https://infinitygeist.com/mission/s18_outbreak"
    },
    {
      "id": "s18_provisioning",
      "name": "Provisioning",
      "url": "https://infinitygeist.com/mission/s18_provisioning"
    },
    {
      "id": "s18_superiority",
      "name": "Superiority",
      "url": "https://infinitygeist.com/mission/s18_superiority"
    },
    {
      "id": "s18_the_dig",
      "name": "The Dig",
      "url": "https://infinitygeist.com/mission/s18_the_dig"
    },
    {
      "id": "s18_uplink_center",
      "name": "Uplink Center",
      "url": "https://infinitygeist.com/mission/s18_uplink_center"
    }
  ],
  "maps": [
    {
      "id": "100f89",
      "name": "Switchback Quarter",
      "url": "https://lobo-infinity-portal.vercel.app/maps/superiority-2",
      "missionIds": [
        "s18_akial_interference"
      ]
    },
    {
      "id": "100135",
      "name": "Canopy Blacksite",
      "url": "https://lobo-infinity-portal.vercel.app/maps/annihilation-2",
      "missionIds": [
        "s18_annihilation"
      ]
    },
    {
      "id": "1002d9",
      "name": "Saltwick Floodgate",
      "url": "https://lobo-infinity-portal.vercel.app/maps/saltwick-floodgate",
      "missionIds": [
        "s18_area_of_interest"
      ]
    },
    {
      "id": "fa9e00",
      "name": "The Prawn Exchange",
      "url": "https://lobo-infinity-portal.vercel.app/maps/the-prawn-exchange",
      "missionIds": [
        "s18_area_of_interest"
      ]
    },
    {
      "id": "100326",
      "name": "Cairnfall Sanctuary",
      "url": "https://lobo-infinity-portal.vercel.app/maps/battleground-1",
      "missionIds": [
        "s18_battleground"
      ]
    },
    {
      "id": "da7700",
      "name": "Imperial Curfew",
      "url": "https://lobo-infinity-portal.vercel.app/maps/imperial-curfew",
      "missionIds": [
        "s18_battleground"
      ]
    },
    {
      "id": "810053",
      "name": "Vanta Customs Yard",
      "url": "https://lobo-infinity-portal.vercel.app/maps/vanta-customs-yard",
      "missionIds": [
        "s18_b_pong"
      ]
    },
    {
      "id": "9ed000",
      "name": "The Ninth Redoubt",
      "url": "https://lobo-infinity-portal.vercel.app/maps/the-ninth-redoubt",
      "missionIds": [
        "s18_b_pong"
      ]
    },
    {
      "id": "8100c6",
      "name": "Asterion Research Campus",
      "url": "https://lobo-infinity-portal.vercel.app/maps/corporate-appropriation-1-satellite",
      "missionIds": [
        "s18_corporate_appropriation"
      ]
    },
    {
      "id": "be7400",
      "name": "Bellwether Incline",
      "url": "https://lobo-infinity-portal.vercel.app/maps/bellwether-incline",
      "missionIds": [
        "s18_corporate_appropriation"
      ]
    },
    {
      "id": "1005e4",
      "name": "Meridian Exchange",
      "url": "https://lobo-infinity-portal.vercel.app/maps/meridian-exchange",
      "missionIds": [
        "s18_critical_intervention"
      ]
    },
    {
      "id": "ac7000",
      "name": "Scarif: Archive Seven",
      "url": "https://lobo-infinity-portal.vercel.app/maps/scarif-archive-seven",
      "missionIds": [
        "s18_critical_intervention"
      ]
    },
    {
      "id": "87b699",
      "name": "Azure Palace",
      "url": "https://lobo-infinity-portal.vercel.app/maps/azure-palace",
      "missionIds": [
        "s18_crossing_lines"
      ]
    },
    {
      "id": "810108",
      "name": "Veyra Gate",
      "url": "https://lobo-infinity-portal.vercel.app/maps/veyra-gate",
      "missionIds": [
        "s18_crossing_lines"
      ]
    },
    {
      "id": "1007ad",
      "name": "Redline Interchange",
      "url": "https://lobo-infinity-portal.vercel.app/maps/cutthroat-1",
      "missionIds": [
        "s18_cutthroat"
      ]
    },
    {
      "id": "e71c00",
      "name": "Tree of Life",
      "url": "https://lobo-infinity-portal.vercel.app/maps/tree-of-life",
      "missionIds": [
        "s18_cutthroat"
      ]
    },
    {
      "id": "1008da",
      "name": "Kestrel Lunar Base",
      "url": "https://lobo-infinity-portal.vercel.app/maps/data-harvest-1-kestrel-orbital",
      "missionIds": [
        "s18_data_harvest"
      ]
    },
    {
      "id": "b70cff",
      "name": "Long Watch",
      "url": "https://lobo-infinity-portal.vercel.app/maps/long-watch",
      "missionIds": [
        "s18_data_harvest"
      ]
    },
    {
      "id": "f08001",
      "name": "Fort Frolic",
      "url": "https://lobo-infinity-portal.vercel.app/maps/fort-frolic",
      "missionIds": [
        "s18_double_bind"
      ]
    },
    {
      "id": "100993",
      "name": "Neon Shogunate",
      "url": "https://lobo-infinity-portal.vercel.app/maps/double-bind-1",
      "missionIds": [
        "s18_double_bind"
      ]
    },
    {
      "id": "af0667",
      "name": "Leviathan’s Wake",
      "url": "https://lobo-infinity-portal.vercel.app/maps/leviathans-wake",
      "missionIds": [
        "s18_evacuation"
      ]
    },
    {
      "id": "8101d2",
      "name": "Ironveil Complex",
      "url": "https://lobo-infinity-portal.vercel.app/maps/hardlock-1-satellite",
      "missionIds": [
        "s18_hard_lock"
      ]
    },
    {
      "id": "b44000",
      "name": "Night Shift at the Spinner Impound",
      "url": "https://lobo-infinity-portal.vercel.app/maps/night-shift-at-the-spinner-impound",
      "missionIds": [
        "s18_hard_lock"
      ]
    },
    {
      "id": "100ca1",
      "name": "Port Meridian",
      "url": "https://lobo-infinity-portal.vercel.app/maps/port-meridian",
      "missionIds": [
        "s18_last_launch"
      ]
    },
    {
      "id": "810241",
      "name": "Vesper Glassworks",
      "url": "https://lobo-infinity-portal.vercel.app/maps/neutralization-1-satellite",
      "missionIds": [
        "s18_neutralization"
      ]
    },
    {
      "id": "c17e07",
      "name": "Poictesme",
      "url": "https://lobo-infinity-portal.vercel.app/maps/poictesme",
      "missionIds": [
        "s18_neutralization"
      ]
    },
    {
      "id": "100e3e",
      "name": "Halcyon Thermal Baths",
      "url": "https://lobo-infinity-portal.vercel.app/maps/outbreak-2",
      "missionIds": [
        "s18_outbreak"
      ]
    },
    {
      "id": "ab8020",
      "name": "Lazarus Institute",
      "url": "https://lobo-infinity-portal.vercel.app/maps/lazarus-institute",
      "missionIds": [
        "s18_outbreak"
      ]
    },
    {
      "id": "8102b2",
      "name": "Sirocco Wells",
      "url": "https://lobo-infinity-portal.vercel.app/maps/provisioning-2-satellite",
      "missionIds": [
        "s18_provisioning"
      ]
    },
    {
      "id": "100f50",
      "name": "Frostline Relay",
      "url": "https://lobo-infinity-portal.vercel.app/maps/superiority-1",
      "missionIds": [
        "s18_superiority"
      ]
    },
    {
      "id": "dc9200",
      "name": "Kitefall Ward",
      "url": "https://lobo-infinity-portal.vercel.app/maps/kitefall-ward",
      "missionIds": [
        "s18_superiority"
      ]
    },
    {
      "id": "810340",
      "name": "Old Quarter Excavation",
      "url": "https://lobo-infinity-portal.vercel.app/maps/the-dig-2-satellite",
      "missionIds": [
        "s18_the_dig"
      ]
    },
    {
      "id": "d73100",
      "name": "The Find at Bore 03",
      "url": "https://lobo-infinity-portal.vercel.app/maps/the-find-at-bore-03",
      "missionIds": [
        "s18_the_dig"
      ]
    },
    {
      "id": "1010b1",
      "name": "Verdant Exchange",
      "url": "https://lobo-infinity-portal.vercel.app/maps/uplink-center-2",
      "missionIds": [
        "s18_uplink_center"
      ]
    }
  ]
};
const SEASON2_EVENT_ID_ = "event-league-season-2";
const SEASON2_DRAW_SHEET_ = "Event League Draws";
const SEASON2_POINTER_ = "LIF_SEASON2_APPROVED_DRAW";
const SEASON2_COLUMNS_ = ["Event ID","Draw Version","SHA256","Chunk Index","Chunk Count","JSON Chunk"];
const SEASON2_DIVISION_NAMES_ = {main:"Main Men",pga:"Proving Grounds A",pgb:"Proving Grounds B",pgc:"Proving Grounds C"};
const SEASON2_HELD_ = "Season 2 Review Required";
function season2String_(v){return String(v == null ? "" : v).trim();}
function season2Key_(v){return season2String_(v).toLowerCase();}
function season2Assert_(ok,msg){if(!ok)throw new Error(msg);}
function season2Sha_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,text,Utilities.Charset.UTF_8)
    .map(function(n){return ("0"+(n&255).toString(16)).slice(-2);}).join("");
}
function season2PublicLabel_(draw){
  return {schemaVersion:1,eventId:SEASON2_EVENT_ID_,drawVersion:draw.drawVersion,seed:"published",label:"Lobo League Season 2",
    players:draw.players.map(p=>({id:p.id,name:p.name,parent:p.parent,subdivision:p.subdivision})),
    rounds:draw.rounds.map(r=>({id:r.id,number:r.number,start:r.start,end:r.end,
      missions:r.missions.map(m=>({id:m.id,name:m.name,url:m.url})),
      maps:r.maps.map(m=>({id:m.id,name:m.name,url:m.url,missionIds:m.missionIds.slice(),assignedMissionId:m.assignedMissionId}))})),
    fixtures:draw.fixtures.map(f=>({id:f.id,roundId:f.roundId,parent:f.parent,subdivision:f.subdivision,kind:f.kind,playerA:f.playerA,playerB:f.playerB,status:f.status}))};
}
function season2CheckRoster_(spreadsheet,draw){
  const people=lifReadSheetObjects_(spreadsheet,"Players");
  const reg=lifReadSheetObjects_(spreadsheet,"Event Participants");
  draw.players.forEach(function(p){
    const canonical=people.filter(function(r){return season2Key_(r.Player)===season2Key_(p.name);});
    season2Assert_(canonical.length===1 && canonical[0].Player===p.name && ["false","inactive","no"].indexOf(season2Key_(canonical[0].Active))<0,"Frozen placement canonical player no longer unambiguous/active.");
    const matches=reg.filter(function(r){return r["Event ID"]===SEASON2_EVENT_ID_ && season2Key_(r.Player)===season2Key_(p.name);});
    season2Assert_(matches.length===1 && matches[0].Player===p.name && season2Key_(matches[0].Status)==="registered","Frozen placement registration no longer unambiguous/registered.");
  });
}
function season2ReadPointer_(){
  const value=PropertiesService.getScriptProperties().getProperty(SEASON2_POINTER_);
  if(!value)return null;
  const p=JSON.parse(value);
  season2Assert_(p && typeof p.version==="string" && /^[A-Za-z0-9_-]+$/.test(p.version) && /^[a-f0-9]{64}$/.test(p.sha256),"Season 2 approved draw pointer invalid.");
  return p;
}
function season2ReadDrawRows_(spreadsheet,version,sha){
  const sheet=spreadsheet.getSheetByName(SEASON2_DRAW_SHEET_);
  season2Assert_(sheet,"Season 2 draw storage missing.");
  const data=sheet.getDataRange().getDisplayValues();
  season2Assert_(data.length && JSON.stringify(data[0].slice(0,6))===JSON.stringify(SEASON2_COLUMNS_),"Season 2 draw storage schema mismatch.");
  const rows=data.slice(1).filter(r=>r[0]===SEASON2_EVENT_ID_&&r[1]===version);
  season2Assert_(rows.length>0 && rows.length<=10 && rows.every(r=>r[2]===sha&&Number(r[4])===rows.length),"Season 2 draw storage inconsistent.");
  rows.sort((a,b)=>Number(a[3])-Number(b[3]));
  season2Assert_(rows.every((r,i)=>Number(r[3])===i+1),"Season 2 draw chunk duplicated or missing.");
  season2Assert_(rows.every(r=>String(r[5]).indexOf("json:")===0),"Season 2 draw chunk text marker missing.");
  const text=rows.map(r=>r[5].slice(5)).join("");
  season2Assert_(season2Sha_(text)===sha,"Season 2 stored draw checksum mismatch.");
  const draw=JSON.parse(text);
  season2Assert_(draw.drawVersion===version,"Season 2 version mismatch.");
  SEASON2_CORE_.validateImportedDraw(draw,SEASON2_CATALOG_);
  return draw;
}
function season2ReadApprovedDraw_(spreadsheet, required){
  const p=season2ReadPointer_();
  if(!p){
    if(required)throw new Error("Season 2 fixtures are not published yet.");
    return null;
  }
  return season2ReadDrawRows_(spreadsheet || lifGetTargetSpreadsheet_(),p.version,p.sha256);
}
/* Owner execution API only (appsscript.json executionApi access MYSELF).
 * Never added to webapp dispatch. Separate stage and activate, checksum pinned.
 */
function stageSeason2ApprovedDraw(drawJson,expectedSha256){
  return withGamePipelineLock_(function(){
    const sha=season2Sha_(drawJson);
    season2Assert_(sha===expectedSha256&&/^[a-f0-9]{64}$/.test(sha),"Supplied draw checksum mismatch.");
    const draw=JSON.parse(drawJson);
    SEASON2_CORE_.validateImportedDraw(draw,SEASON2_CATALOG_);
    season2Assert_(/^[A-Za-z0-9_-]+$/.test(draw.drawVersion),"Invalid draw version.");
    const spreadsheet=lifGetTargetSpreadsheet_();
    season2CheckRoster_(spreadsheet,draw);
    const existingPointer=season2ReadPointer_();
    season2Assert_(!existingPointer||(existingPointer.version===draw.drawVersion&&existingPointer.sha256===sha),"An approved Season 2 version already exists; no implicit replacement.");
    let sheet=spreadsheet.getSheetByName(SEASON2_DRAW_SHEET_);
    if(!sheet){sheet=spreadsheet.insertSheet(SEASON2_DRAW_SHEET_);sheet.getRange(1,1,1,6).setValues([SEASON2_COLUMNS_]);}
    const data=sheet.getDataRange().getDisplayValues();
    season2Assert_(JSON.stringify(data[0].slice(0,6))===JSON.stringify(SEASON2_COLUMNS_),"Season 2 draw storage schema mismatch.");
    if(data.slice(1).some(r=>r[0]===SEASON2_EVENT_ID_&&r[1]===draw.drawVersion)){
      season2ReadDrawRows_(spreadsheet,draw.drawVersion,sha);
      return {success:true,version:draw.drawVersion,sha256:sha,alreadyStaged:true,activated:false};
    }
    season2AppendDrawRows_(spreadsheet,sheet,draw,drawJson,sha);
    return {success:true,version:draw.drawVersion,sha256:sha,players:draw.players.length,matches:draw.fixtures.filter(f=>f.kind==="match").length,byes:draw.fixtures.filter(f=>f.kind==="bye").length,activated:false};
  });
}
function activateSeason2ApprovedDraw(version,sha256){
  return withGamePipelineLock_(function(){
    const spreadsheet=lifGetTargetSpreadsheet_();
    const draw=season2ReadDrawRows_(spreadsheet,version,sha256);
    season2CheckRoster_(spreadsheet,draw);
    const pointer=season2ReadPointer_();
    season2Assert_(!pointer||(pointer.version===version&&pointer.sha256===sha256),"An approved Season 2 version already exists; no implicit replacement.");
    // Any pre-existing unkeyed game must be reconciled rather than double-counted.
    const existingResults=season2BuildResultIndex_(draw,season2ReadGameRows_(spreadsheet));
    season2Assert_(pointer||Object.keys(existingResults).length===0,"Unexpected Season 2 results before activation.");
    if(!pointer)PropertiesService.getScriptProperties().setProperty(SEASON2_POINTER_,JSON.stringify({version:version,sha256:sha256,activatedAt:new Date().toISOString()}));
    const confirmed=season2ReadPointer_();
    season2Assert_(confirmed.version===version&&confirmed.sha256===sha256,"Season 2 activation pointer mismatch.");
    return {success:true,version:version,sha256:sha256,players:draw.players.length,matches:draw.fixtures.filter(f=>f.kind==="match").length,byes:draw.fixtures.filter(f=>f.kind==="bye").length,activated:true};
  });
}
function season2ReadGameRows_(spreadsheet){
  const sheet=spreadsheet.getSheetByName(CONFIG.SHEETS.FORM);
  season2Assert_(sheet,"Canonical game sheet missing.");
  return sheet.getDataRange().getValues().slice(1);
}
function season2SubmissionKey_(draw,f){return "league-fixture:"+SEASON2_EVENT_ID_+":"+draw.drawVersion+":"+f.id;}
function season2MapSlug_(map){
  const match=String(map.url||"").match(/^https:\/\/lobo-infinity-portal\.vercel\.app\/maps\/([a-z0-9-]+)$/);
  season2Assert_(match,"Invalid approved map link.");return match[1];
}
function season2ResolvePlayer_(draw,canonical){
  const matches=draw.players.filter(p=>season2Key_(p.name)===season2Key_(canonical));
  season2Assert_(matches.length===1,"Player is not in the approved Season 2 draw.");return matches[0];
}
function season2Fixture_(draw,player,opponent){
  const a=season2ResolvePlayer_(draw,player),b=season2ResolvePlayer_(draw,opponent);
  season2Assert_(a.id!==b.id,"Player and opponent must differ.");
  const matches=draw.fixtures.filter(f=>f.kind==="match"&&[f.playerA,f.playerB].includes(a.id)&&[f.playerA,f.playerB].includes(b.id));
  season2Assert_(matches.length===1,"No scheduled fixture for this opponent.");return {fixture:matches[0],player:a,opponent:b,round:draw.rounds.find(r=>r.id===matches[0].roundId)};
}
function season2NormalizeDate_(v){
  if(Object.prototype.toString.call(v)==="[object Date]" && !isNaN(v.getTime()))return Utilities.formatDate(v,"America/New_York","yyyy-MM-dd");
  return season2String_(v);
}
function season2DateAllowed_(date,r){
  return /^\d{4}-\d{2}-\d{2}$/.test(date)&&!isNaN(Date.parse(date))&&new Date(date+"T00:00:00Z").toISOString().slice(0,10)===date&&((date>=r.start&&date<=r.end)||(date>=SEASON2_CORE_.MAKEUP[0]&&date<=SEASON2_CORE_.MAKEUP[1]));
}
function season2BuildResultIndex_(draw,rows){
  const result={}; const byKey=new Map(draw.fixtures.filter(f=>f.kind==="match").map(f=>[season2SubmissionKey_(draw,f),f]));
  rows.forEach(function(row){
    if(season2String_(row[FORM.EVENT_ID])!==SEASON2_EVENT_ID_)return;
    const key=season2String_(row[26]), f=byKey.get(key);
    season2Assert_(f&&!result[f.id],"Season 2 result has missing/duplicate approved fixture identity.");
    const matched=season2Fixture_(draw,row[FORM.PLAYER1],row[FORM.PLAYER2]);
    season2Assert_(matched.fixture.id===f.id&&season2Key_(row[FORM.GAME_TYPE])==="league","Season 2 result participants do not match fixture.");
    const id=Number(row[25]);season2Assert_(Number.isSafeInteger(id)&&id>0,"Season 2 result has no durable game identity.");
    const mission=matched.round.missions.find(m=>season2Key_(m.name)===season2Key_(row[FORM.MISSION]));
    const map=matched.round.maps.find(m=>season2MapSlug_(m)===row[FORM.WORKSHOP_MAP_SLUG]);
    season2Assert_(mission&&map&&map.assignedMissionId===mission.id&&season2DateAllowed_(season2NormalizeDate_(row[FORM.DATE]),matched.round),"Season 2 result mission/map/date does not match fixture.");
    const cols=[FORM.P1TP,FORM.P2TP,FORM.P1OP,FORM.P2OP,FORM.P1VP,FORM.P2VP];
    season2Assert_(cols.every(c=>row[c]!==""&&row[c]!=null&&Number.isInteger(Number(row[c]))&&Number(row[c])>=0)&&Number(row[FORM.P1TP])+Number(row[FORM.P2TP])<=10,"Season 2 result score invalid.");
    result[f.id]={id:String(id),row:row};
  });return result;
}
function season2ProjectDraw_(draw,rows){
  if(!draw)return null;
  const index=season2BuildResultIndex_(draw,rows);
  const projected=season2PublicLabel_(draw);
  const stats={};
  draw.players.forEach(p=>stats[p.id]={id:p.id,name:p.name,parent:p.parent,subdivision:p.subdivision,games:0,wins:0,draws:0,losses:0,tp:0,op:0,vp:0,rank:0,subdivisionRank:0});
  projected.fixtures.forEach(function(f){
    const accepted=index[f.id];if(!accepted)return;
    f.status="completed";f.resultId=accepted.id;
    const row=accepted.row, winner=determineWinner(row);
    const p1=season2ResolvePlayer_(draw,row[FORM.PLAYER1]),p2=season2ResolvePlayer_(draw,row[FORM.PLAYER2]);
    [[p1,FORM.P1TP,FORM.P1OP,FORM.P1VP,1],[p2,FORM.P2TP,FORM.P2OP,FORM.P2VP,2]].forEach(function(s){
      const t=stats[s[0].id];t.games++;t.tp+=Number(row[s[1]]);t.op+=Number(row[s[2]]);t.vp+=Number(row[s[3]]);
      if(winner===0)t.draws++;else if(winner===s[4])t.wins++;else t.losses++;
    });
  });
  const out=Object.values(stats);
  const sort=(a,b)=>b.tp-a.tp||b.op-a.op||b.vp-a.vp||a.name.localeCompare(b.name);
  const rank=function(rows,key){if(rows.every(r=>r.games===0))return;let previous=null,rank=0;rows.sort(sort).forEach((r,i)=>{if(!previous||r.tp!==previous.tp||r.op!==previous.op||r.vp!==previous.vp)rank=i+1;r[key]=rank;previous=r;});};
  SEASON2_CORE_.PARENTS.forEach(p=>{
    const group=out.filter(s=>s.parent===p);rank(group,"rank");["A","B"].forEach(k=>rank(group.filter(s=>s.subdivision===k),"subdivisionRank"));
  });
  return {draw:projected,standings:out};
}
function season2ValidateFixtureRequest_(params,actor,overrideReason,mode,draw,rows){
  const d=draw||season2ReadApprovedDraw_(null,true);
  const matched=season2Fixture_(d,params.player,params.opponent);
  const f=matched.fixture,r=matched.round;
  season2Assert_(params.eventId===SEASON2_EVENT_ID_,"Wrong Season 2 event.");
  season2Assert_(!params.roundId||params.roundId===r.id,"Round does not match the approved fixture.");
  if(mode!=="form"){
    season2Assert_(params.drawVersion===d.drawVersion&&params.fixtureId===f.id,"Season 2 fixture or draw version missing/stale.");
  }else{
    season2Assert_(!params.drawVersion||params.drawVersion===d.drawVersion,"Season 2 draw stale.");
    season2Assert_(!params.fixtureId||params.fixtureId===f.id,"Season 2 fixture mismatch.");
  }
  season2Assert_(season2Key_(actor)===season2Key_(matched.player.name)||!!season2String_(overrideReason),"Only the authenticated reporting player or authorized reviewing commissioner may act.");
  const date=season2NormalizeDate_(mode==="arrange"?params.proposedDate:params.playedDate);
  season2Assert_(season2DateAllowed_(date,r),"Play date outside the original round or makeup window.");
  const existing=season2BuildResultIndex_(d,rows||season2ReadGameRows_(lifGetTargetSpreadsheet_()))[f.id];
  if(mode==="arrange")season2Assert_(!existing,"This fixture already has a result.");
  let mission=null,map=null;
  if(mode!=="arrange"){
    const today=Utilities.formatDate(new Date(),"America/New_York","yyyy-MM-dd");
    season2Assert_(date<=today,"A future game cannot be reported.");
    mission=r.missions.find(m=>m.id===params.mission||season2Key_(m.name)===season2Key_(params.mission));
    map=r.maps.find(m=>m.id===params.mapSlug||season2MapSlug_(m)===params.mapSlug);
    season2Assert_(mission&&map&&map.assignedMissionId===mission.id,"Mission and Workshop map must be assigned options for this fixture round.");
  }
  return {fixtureId:f.id,drawVersion:d.drawVersion,submissionKey:season2SubmissionKey_(d,f),roundId:r.id,division:SEASON2_DIVISION_NAMES_[f.parent],player:matched.player.name,opponent:matched.opponent.name,playedDate:date,mission:mission&&mission.name,mapSlug:map&&season2MapSlug_(map),alreadyReported:!!existing};
}
function getSeason2MyMatch(e){
  try{
    const auth=getRequestUser(e);
    season2Assert_(auth.authenticated,"Sign in is required.");
    const d=season2ReadApprovedDraw_(null,true),p=season2ResolvePlayer_(d,getCanonicalPlayerFromUser(auth.user));
    const index=season2BuildResultIndex_(d,season2ReadGameRows_(lifGetTargetSpreadsheet_()));
    return jsonOutput({success:true,drawVersion:d.drawVersion,playerId:p.id,openFixtureIds:d.fixtures.filter(f=>f.kind==="match"&&[f.playerA,f.playerB].includes(p.id)&&!index[f.id]).map(f=>f.id)});
  }catch(err){return jsonOutput({success:false,error:String(err.message||err)});}
}
/* Owner editor Run path; set LIF_SEASON2_STAGED_DRAW_EXPECTED to reviewed
   {"version":"...","sha256":"..."} after staging exact prefixed chunks. */
function season2ExpectedDraw_(){
  const raw=PropertiesService.getScriptProperties().getProperty("LIF_SEASON2_STAGED_DRAW_EXPECTED");
  season2Assert_(raw,"Expected staged draw receipt missing.");
  const e=JSON.parse(raw);season2Assert_(e&&/^[A-Za-z0-9_-]+$/.test(e.version)&&/^[a-f0-9]{64}$/.test(e.sha256),"Expected staged draw receipt invalid.");return e;
}
function preflightSeason2StagedDraw(){
  const expected=season2ExpectedDraw_(),ss=lifGetTargetSpreadsheet_(),draw=season2ReadDrawRows_(ss,expected.version,expected.sha256);
  season2CheckRoster_(ss,draw);const results=season2BuildResultIndex_(draw,season2ReadGameRows_(ss));
  const pointer=season2ReadPointer_();season2Assert_(pointer||Object.keys(results).length===0,"Unexpected Season 2 results before activation.");season2Assert_(!pointer||(pointer.version===expected.version&&pointer.sha256===expected.sha256),"Different approved draw already exists.");
  const output={success:true,version:expected.version,sha256:expected.sha256,players:draw.players.length,fixtures:draw.fixtures.filter(f=>f.kind==="match").length,byes:draw.fixtures.filter(f=>f.kind==="bye").length,missions:10,maps:20,activated:!!pointer};
  Logger.log(JSON.stringify(output));return output;
}
function activateSeason2StagedDraw(){
  const expected=season2ExpectedDraw_();const output=activateSeason2ApprovedDraw(expected.version,expected.sha256);Logger.log(JSON.stringify(output));return output;
}
function season2RowsEquivalent_(left,right,leftExchange,rightExchange){
  // Ignore report timestamp and display-only note, not actual score, participants,
  // factions, selected map/mission, played date, first turn, Army Codes or exchange.
  const signature=function(row){
    const winner=determineWinner(row),swap=season2Key_(row[FORM.PLAYER1])>season2Key_(row[FORM.PLAYER2]);
    const one=[season2Key_(row[FORM.PLAYER1]),Number(row[FORM.P1TP]),Number(row[FORM.P1OP]),Number(row[FORM.P1VP]),season2String_(row[FORM.PLAYER1_ARMY_CODE]),season2Key_(winner===2?row[FORM.LOSINGFACTION]:row[FORM.WINNINGFACTION])];
    const two=[season2Key_(row[FORM.PLAYER2]),Number(row[FORM.P2TP]),Number(row[FORM.P2OP]),Number(row[FORM.P2VP]),season2String_(row[FORM.PLAYER2_ARMY_CODE]),season2Key_(winner===2?row[FORM.WINNINGFACTION]:row[FORM.LOSINGFACTION])];
    let first=season2Key_(row[FORM.FIRSTTURN]);if(first==="player")first=one[0];if(first==="opponent")first=two[0];
    return JSON.stringify([season2String_(row[FORM.EVENT_ID]),season2String_(row[FORM.DIVISION]),season2NormalizeDate_(row[FORM.DATE]),season2Key_(row[FORM.MISSION]),season2String_(row[FORM.WORKSHOP_MAP_SLUG]),swap?two:one,swap?one:two,winner===1?one[0]:winner===2?two[0]:"draw",first]);
  };
  return signature(left)===signature(right)&&season2String_(leftExchange)===season2String_(rightExchange);
}
function season2PreparePortalFixture_(command){
  const params=command.params||{},auth=command.auth||{},commissioner=command.commissionerContext||{};
  season2Assert_(auth.authenticated===true,"Sign in to report a Season 2 match.");
  season2Assert_(!commissioner.override||season2String_(commissioner.reason),"Commissioner override requires an audit reason.");
  const actor=getCanonicalPlayerFromUser(auth.user);
  return season2ValidateFixtureRequest_(Object.assign({},params,{eventId:season2String_(params.eventId),player:season2String_(params.player)||actor}),actor,commissioner.enabled&&commissioner.override?commissioner.reason:"","report");
}
function season2IsCurrentLeagueForm_(spreadsheet,namedValues){
  // A new Played Date field identifies the Season2-specific form, even for a
  // premature or late invalid answer; owner review will reject out-of-window.
  if(namedValues&&Object.prototype.hasOwnProperty.call(namedValues,"Played Date"))return true;
  // Old form/importer can survive a deployment race; hold rather than report
  // into the historical event only within an actually active League window.
  const today=Utilities.formatDate(new Date(),"America/New_York","yyyy-MM-dd");
  if(today<SEASON2_CORE_.WINDOWS[0][0]||today>SEASON2_CORE_.MAKEUP[1])return false;
  const event=lifReadSheetObjects_(spreadsheet,"Events").find(r=>r.ID===SEASON2_EVENT_ID_);
  return !!event&&lifLeagueRowIsActive_(event);
}
function season2HoldLeagueForm_(log,responseKey){
  if(lifWasImported_(log,responseKey))return {success:true,status:"Already Imported"};
  const held=log.getLastRow()>1&&log.getRange(2,1,log.getLastRow()-1,LIF_FORMS.IMPORT_LOG_HEADERS.length).getDisplayValues().some(r=>r[0]===responseKey&&r[4]===SEASON2_HELD_);
  if(!held)lifWriteImportLog_(log,responseKey,LIF_FORMS.TYPES.LEAGUE,"",SEASON2_HELD_,"Verify response identity and actual play date before canonical import.");
  return {success:true,status:SEASON2_HELD_};
}
function season2FormMapLabel_(map,round){
  const mission=round.missions.find(m=>m.id===map.assignedMissionId);
  return map.name+" — "+mission.name+" ["+map.id+"]";
}
function season2MapByReportLabel_(draw,label){
  const hits=[];
  draw.rounds.forEach(r=>r.maps.forEach(m=>{if(season2FormMapLabel_(m,r)===label||season2MapSlug_(m)===label||m.id===label)hits.push(m);}));
  season2Assert_(hits.length===1,"Select the exact approved Season 2 Workshop map.");return season2MapSlug_(hits[0]);
}
function season2PrepareReviewedFormSubmission_(submission,review){
  season2Assert_(review&&review.authorized===true&&season2String_(review.reason),"Owner review is required for Season 2 form responses.");
  const draw=season2ReadApprovedDraw_(null,true);
  const params={eventId:SEASON2_EVENT_ID_,player:submission.player,opponent:submission.opponent,playedDate:review.playedDate,mission:submission.mission,mapSlug:submission.mapSlug};
  season2Assert_(["playerTp","opponentTp","playerOp","opponentOp","playerVp","opponentVp"].every(k=>season2String_(submission[k])!=="") ,"Complete game scores are required.");
  const f=season2ValidateFixtureRequest_(params,"",review.reason,"form",draw);
  return f;
}
/* Owner editor/API review: set a one-time property
 * LIF_SEASON2_FORM_REVIEW={"responseKey":"sheetId:row","playedDate":"YYYY-MM-DD",
 * "identityVerified":true,"reason":"verified by commissioner"} after privately
 * inspecting the exact original response and verified participant identity.
 * Only receipt/status exposed; no email, Army Code or response body logged.
 */
function reviewSeason2HeldLeagueForm(){
  return withGamePipelineLock_(function(){
    const props=PropertiesService.getScriptProperties(),raw=props.getProperty("LIF_SEASON2_FORM_REVIEW");
    season2Assert_(raw,"One-time Season 2 review receipt missing.");
    const review=JSON.parse(raw),m=String(review.responseKey||"").match(/^(\d+):(\d+)$/);
    season2Assert_(m&&Number(m[2])>=2&&review.identityVerified===true&&season2String_(review.reason)&&season2String_(review.reason).length<=400,"Reviewed response identity/reason/row required.");
    const ss=lifGetTargetSpreadsheet_(),log=lifEnsureImportLog_(ss);
    const held=log.getLastRow()>1&&log.getRange(2,1,log.getLastRow()-1,LIF_FORMS.IMPORT_LOG_HEADERS.length).getDisplayValues().some(r=>r[0]===review.responseKey&&r[4]===SEASON2_HELD_);
    season2Assert_(held,"Original response was not held for Season 2 review.");
    if(lifWasImported_(log,review.responseKey)){props.deleteProperty("LIF_SEASON2_FORM_REVIEW");return {success:true,status:"Already Imported"};}
    const responses=SpreadsheetApp.openById(lifRequireProperty_(LIF_FORMS.PROPERTIES.RESPONSE_SPREADSHEET_ID));
    const sheet=responses.getSheets().find(s=>String(s.getSheetId())===m[1]);
    season2Assert_(sheet&&lifResolveFormType_(sheet)===LIF_FORMS.TYPES.LEAGUE&&Number(m[2])<=sheet.getLastRow(),"Original League response missing.");
    const width=sheet.getLastColumn(),headers=sheet.getRange(1,1,1,width).getDisplayValues()[0],values=sheet.getRange(Number(m[2]),1,1,width).getDisplayValues()[0];
    const named=lifCollapseCasualResponseColumns_(headers,values);
    const timestamp=sheet.getRange(Number(m[2]),1).getValue();
    const dateIndex=headers.indexOf("Played Date");
    season2Assert_(dateIndex>=0&&headers.lastIndexOf("Played Date")===dateIndex,"Original response has no unambiguous Played Date.");
    const formDate=season2NormalizeDate_(sheet.getRange(Number(m[2]),dateIndex+1).getValue());
    season2Assert_(formDate===review.playedDate,"Reviewed play date must match original native response date.");
    const submission=lifReadSubmission_(named,LIF_FORMS.TYPES.LEAGUE,timestamp,ss,true);
    const command={source:"google-form",workflow:LIF_FORMS.TYPES.LEAGUE,submission:submission,targetSpreadsheet:ss,importLog:log,responseKey:review.responseKey,season2Review:{authorized:true,reason:review.reason,playedDate:review.playedDate}};
    const result=submitCanonicalGame(command);
    season2Assert_(result.success,"Reviewed form result rejected.");
    lifWriteImportLog_(log,review.responseKey,LIF_FORMS.TYPES.LEAGUE,result.targetRow||"","Season 2 Verified Review","Commissioner verified identity and played date; audit: "+season2String_(review.reason));
    props.deleteProperty("LIF_SEASON2_FORM_REVIEW");
    const output={success:true,status:result.status,targetRow:result.targetRow};Logger.log(JSON.stringify(output));return output;
  });
}
function season2ScheduleId_(fixture,uuid){
  return "schedule-s2|"+fixture.drawVersion+"|"+fixture.fixtureId+"|"+uuid;
}
function season2SchedulingRequestValid_(request,context){
  if(request.eventId!==SEASON2_EVENT_ID_)return context.eventId!==SEASON2_EVENT_ID_;
  if(context.eventId!==SEASON2_EVENT_ID_||![season2Key_(request.fromPlayer),season2Key_(request.toPlayer)].includes(season2Key_(context.participantKey)))return false;
  try{
    const parts=String(request.id||"").split("|");
    season2Assert_(parts.length===4&&parts[0]==="schedule-s2","Missing fixture binding.");
    season2ValidateFixtureRequest_({eventId:SEASON2_EVENT_ID_,drawVersion:parts[1],fixtureId:parts[2],player:request.fromPlayer,opponent:request.toPlayer,proposedDate:request.proposedDate},request.fromPlayer,"","arrange");
    return true;
  }catch(err){return false;}
}
function season2BuildSchedulingPayload_(context){
  const d=season2ReadApprovedDraw_(null,true);
  const rows=season2ReadGameRows_(lifGetTargetSpreadsheet_());
  const p=season2ResolvePlayer_(d,context.participantKey);
  const projection=season2ProjectDraw_(d,rows),s=projection.standings.find(x=>x.id===p.id);
  const base=buildGenericEventSchedulingPayload(context);
  const fixtures=projection.draw.fixtures.filter(f=>f.kind==="match"&&[f.playerA,f.playerB].includes(p.id));
  const opponents=fixtures.map(f=>{
    const o=d.players.find(x=>x.id===(f.playerA===p.id?f.playerB:f.playerA));
    const r=d.rounds.find(x=>x.id===f.roundId);
    return {player:o.name,displayName:o.name,division:SEASON2_DIVISION_NAMES_[o.parent],subdivision:o.subdivision,status:f.status==="completed"?"Already Played":"Remaining",fixtureId:f.id,drawVersion:d.drawVersion,roundId:r.id,startDate:r.start,endDate:r.end};
  });
  base.currentSeason="Lobo League Season 2";base.player={player:p.name,displayName:p.name,division:SEASON2_DIVISION_NAMES_[p.parent],rank:s.rank,games:s.games,wins:s.wins,draws:s.draws,losses:s.losses,tp:s.tp,op:s.op,vp:s.vp};
  base.opponents=opponents;base.completedOpponents=opponents.filter(o=>o.status==="Already Played");base.remainingOpponents=opponents.filter(o=>o.status!=="Already Played");
  const required=fixtures.length,remaining=required-s.games,percent=s.games*100/required;
  base.progress={gamesRequired:required,gamesCompleted:s.games,gamesRemaining:remaining,opponentsCompleted:s.games,opponentsRemaining:remaining,midseasonProgress:Math.min(100,percent*2),seasonProgress:percent,completionPercentage:percent};
  base.recommendations=[]; // Do not use legacy nine-opponent recommendation engine.
  const requests=getSchedulingRequestsForPlayer(p.name,SEASON2_EVENT_ID_).filter(x=>season2SchedulingRequestValid_(x,context));
  base.requests=buildSchedulingRequestGroups(requests,p.name);base.activity=buildSchedulingActivity(requests,SEASON2_EVENT_ID_);
  return base;
}
/* Owner-only in-place Form update. No calls to createLeagueSubmissionForm or
 * refreshLeagueSubmissionForm (which delete questions). Existing IDs retained.
 */
function synchronizeSeason2LeagueFormInPlace(){
  const draw=season2ReadApprovedDraw_(null,true);
  const form=FormApp.openById(lifRequireProperty_(LIF_FORMS.PROPERTIES.LEAGUE_FORM_ID));
  const f=LIF_FORMS.FIELDS, players=draw.players.map(p=>p.name).sort((a,b)=>a.localeCompare(b));
  const missionNames=draw.rounds.flatMap(r=>r.missions.map(m=>m.name));
  const mapChoices=draw.rounds.flatMap(r=>r.maps.map(m=>season2FormMapLabel_(m,r)));
  const specs=[{title:f.PLAYER,choices:players},{title:f.OPPONENT,choices:players},{title:f.MISSION,choices:missionNames},{title:f.WORKSHOP_MAP,choices:mapChoices}];
  const items=form.getItems(), target=specs.map(spec=>{
    const found=items.filter(i=>String(i.getTitle()).trim()===spec.title);
    season2Assert_(found.length===1&&String(found[0].getType())===String(FormApp.ItemType.LIST),"Expected exactly one existing League dropdown: "+spec.title);
    return {item:found[0].asListItem(),choices:spec.choices};
  });
  const date=items.filter(i=>String(i.getTitle()).trim()==="Played Date");
  season2Assert_(date.length<=1&&(!date.length||String(date[0].getType())===String(FormApp.ItemType.DATE)),"Played Date question conflict.");
  target.forEach(entry=>entry.item.setChoiceValues(entry.choices).setRequired(true));
  const dateItem=date.length?date[0].asDateItem():form.addDateItem().setTitle("Played Date");
  dateItem.setIncludesYear(true).setRequired(true).setHelpText("Actual date the game was played (original round or March makeup period), not today's report date.");
  form.setDescription("Lobo League Season 2: report a completed approved fixture only. For a historical event correction, contact the league commissioner. Existing submissions are retained.")
    .setConfirmationMessage("Your League result was received and is held for verified fixture and participant review before scoring. Do not submit again unless instructed.");
  const receipt={success:true,players:players.length,missions:missionNames.length,maps:mapChoices.length,playedDateRequired:true,formIdUnchanged:true};
  Logger.log(JSON.stringify(receipt));return receipt;
}
function season2CanonicalFirstTurn_(value,player,opponent){
  const v=season2Key_(value);
  if(v==="player"||v===season2Key_(player))return player;
  if(v==="opponent"||v===season2Key_(opponent))return opponent;
  throw new Error("Select the reporting player or opponent for First Turn.");
}
/* Exact rollback ONLY before any accepted Season 2 result. The staged bytes
 * remain for audit. Never restore older unguarded scoring code after activation.
 * Review/restore the existing Form separately; rebuild and verify public snapshot.
 */
function deactivateSeason2StagedDrawBeforeResults(){
  return withGamePipelineLock_(function(){
    const expected=season2ExpectedDraw_(),pointer=season2ReadPointer_();
    season2Assert_(pointer&&pointer.version===expected.version&&pointer.sha256===expected.sha256,"Exact active draw receipt required for rollback.");
    const ss=lifGetTargetSpreadsheet_(),d=season2ReadApprovedDraw_(ss,true);
    const rows=season2ReadGameRows_(ss);
    season2Assert_(!rows.some(r=>season2String_(r[FORM.EVENT_ID])===SEASON2_EVENT_ID_),"Season 2 game exists; fail closed and fix forward.");
    season2BuildResultIndex_(d,rows);
    PropertiesService.getScriptProperties().deleteProperty(SEASON2_POINTER_);
    season2Assert_(!season2ReadPointer_(),"Season 2 pointer rollback failed.");
    const outcome={success:true,activated:false,version:expected.version,stagedBytesPreserved:true,requiresSnapshotRefresh:true};
    Logger.log(JSON.stringify(outcome));return outcome;
  });
}

function season2AppendDrawRows_(spreadsheet,sheet,draw,drawJson,sha){
    // Base JSON chunks are raw text, not spreadsheet formula expressions.
    // Store each chunk prefixed as text; getDisplayValues returns exact string.
    const chunks=[];for(let i=0;i<drawJson.length;){let end=Math.min(i+16000,drawJson.length);if(end<drawJson.length&&/[\uD800-\uDBFF]/.test(drawJson[end-1]))end--;chunks.push("json:"+drawJson.slice(i,end));i=end;}
    const rows=chunks.map((c,i)=>[SEASON2_EVENT_ID_,draw.drawVersion,sha,i+1,chunks.length,c]);
    const range=sheet.getRange(sheet.getLastRow()+1,1,rows.length,6);
    range.setNumberFormat("@");range.setValues(rows);
    SpreadsheetApp.flush();
    season2ReadDrawRows_(spreadsheet,draw.drawVersion,sha);
}

// Owner editor only. This is a one-time, digest-pinned transition. The ordinary
// staging and activation APIs continue to reject all replacement draws.
function preflightSeason2C12() { return season2C12Transition_(false); }
function activateSeason2C12() { return season2C12Transition_(true); }

function season2C12Transition_(commit) {
  return withGamePipelineLock_(function(){
    const from={version:"season2-preview-v1",sha256:"41b9d9fc8efc0fd85a00ceaf6cbb57f3b565d86267ca882ced2c8947bbe21330"};
    const to={version:"season2-c12-v2",sha256:"3ee597ce2118d0786376d32523adb34bdcc4d535b0e7259a5cacba0a4fe826db"};
    const same=(a,b)=>!!a&&a.version===b.version&&a.sha256===b.sha256;
    const ss=lifGetTargetSpreadsheet_(), current=season2ReadPointer_();
    const live=same(current,to);
    season2Assert_(live||same(current,from),"Approved Season 2 draw changed. Stop and review.");
    const original=season2ReadDrawRows_(ss,from.version,from.sha256);
    season2CheckRoster_(ss,original);
    const draw=SEASON2_CORE_.expandSeason2C(original);
    SEASON2_CORE_.validateImportedDraw(draw,SEASON2_CATALOG_);
    const raw=JSON.stringify(draw,null,2);
    season2Assert_(draw.drawVersion===to.version&&season2Sha_(raw)===to.sha256,"Unexpected expanded draw digest.");
    const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    season2Assert_(equal(draw.rounds,original.rounds)&&equal(original.players,draw.players.slice(0,40)),"Round options or original placements changed.");
    let kept=0,byes=0,filled=0;
    original.fixtures.forEach((old,i)=>{
      const f=draw.fixtures[i];
      if(old.kind==="match"||old.parent!=="pgc"){
        season2Assert_(equal(old,f),"An existing fixture changed.");
        if(old.kind==="match")kept++;else byes++;
      }else{
        season2Assert_(f.kind==="match"&&f.parent===old.parent&&f.subdivision===old.subdivision&&f.roundId===old.roundId&&f.playerA===old.playerA&&
          f.playerB===(old.subdivision==="A"?"pgc-11":"pgc-12"),"Invalid bye replacement.");
        filled++;
      }
    });
    season2Assert_(kept===80&&byes===30&&filled===10,"Unexpected transition counts.");
    const receipt={version:to.version,sha256:to.sha256,players:42,originalMatches:kept,newMatches:filled,byes:byes,activated:live};
    if(live){
      season2CheckRoster_(ss,season2ReadApprovedDraw_(ss,true));
      Logger.log(JSON.stringify(receipt));return receipt;
    }
    const noGames=()=>{
      const rows=season2ReadGameRows_(ss);
      season2Assert_(!rows.some(r=>season2String_(r[FORM.EVENT_ID])===SEASON2_EVENT_ID_),"Season 2 results already exist.");
      const sheet=ss.getSheetByName(CONFIG.SHEETS.SCHEDULING_REQUESTS);
      season2Assert_(sheet&&sheet.getRange(1,12).getDisplayValues()[0][0]==="Event ID","Cannot confirm schedule bindings.");
      if(sheet.getLastRow()>1)season2Assert_(!sheet.getRange(2,12,sheet.getLastRow()-1,1).getDisplayValues().some(r=>season2String_(r[0])===SEASON2_EVENT_ID_),"Season 2 scheduling requests require review.");
    };
    noGames();
    const people=lifReadSheetObjects_(ss,"Players"),reg=lifReadSheetObjects_(ss,"Event Participants");
    const missing=draw.players.slice(40).filter(p=>{
      const matches=people.filter(x=>season2Key_(x.Player)===season2Key_(p.name));
      season2Assert_(matches.length===1&&matches[0].Player===p.name&&["true","yes","active"].includes(season2Key_(matches[0].Active)),"Expected one active Portal profile per addition.");
      const entries=reg.filter(x=>x["Event ID"]===SEASON2_EVENT_ID_&&season2Key_(x.Player)===season2Key_(p.name));
      season2Assert_(!entries.length||(entries.length===1&&entries[0].Player===p.name&&season2Key_(entries[0].Status)==="registered"),"Registration conflict.");
      return !entries.length;
    });
    const storage=ss.getSheetByName(SEASON2_DRAW_SHEET_);
    const stored=storage.getDataRange().getDisplayValues().some(r=>r[0]===SEASON2_EVENT_ID_&&r[1]===to.version);
    if(stored)season2ReadDrawRows_(ss,to.version,to.sha256);
    receipt.registrationsNeeded=missing.length;
    if(!commit){Logger.log(JSON.stringify(receipt));return receipt;}
    if(!stored)season2AppendDrawRows_(ss,storage,draw,raw,to.sha256);
    missing.forEach(p=>upsertEventRegistrationRow(SEASON2_EVENT_ID_,{leaguePlayer:p.name,playerDisplayName:p.name},{},"Registered"));
    if(missing.length)invalidateEventRegistrationCaches();
    SpreadsheetApp.flush();
    season2CheckRoster_(ss,season2ReadDrawRows_(ss,to.version,to.sha256));
    noGames();
    season2Assert_(same(season2ReadPointer_(),from),"Approved draw changed during activation.");
    const values={};
    values["LIF_SEASON2_STAGED_DRAW_EXPECTED"]=JSON.stringify(to);
    values[SEASON2_POINTER_]=JSON.stringify({...to,activatedAt:new Date().toISOString()});
    PropertiesService.getScriptProperties().setProperties(values,false);
    season2Assert_(same(season2ReadPointer_(),to)&&same(season2ExpectedDraw_(),to),"Activation readback failed.");
    receipt.activated=true;
    Logger.log(JSON.stringify(receipt));return receipt;
  });
}
