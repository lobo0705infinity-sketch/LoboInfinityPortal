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
export { EVENT_ID,PARENTS,WINDOWS,MAKEUP,seededRandom,shuffle,makeDraw,expandSeason2C,validateDraw,resolveFixture,simulateAction };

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
export {validateImportedDraw};
