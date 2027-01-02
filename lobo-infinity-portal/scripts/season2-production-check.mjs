import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
const now='2027-03-31', EVENT='event-league-season-2';
const FORM={TIMESTAMP:0,DIVISION:1,DATE:2,MISSION:3,PLAYER1:4,PLAYER2:5,P1TP:6,P2TP:7,P1OP:8,P2OP:9,P1VP:10,P2VP:11,FIRSTTURN:12,WINNINGFACTION:13,LOSINGFACTION:14,MOMENT:15,EVENT_ID:16,GAME_TYPE:17,GAME_RESULT:18,PLAYER1_ARMY_CODE:19,PLAYER2_ARMY_CODE:20,WINNER_ARMY_LIST_ID:21,LOSER_ARMY_LIST_ID:22,WORKSHOP_MAP_SLUG:23,MAP_RATING:24};
const props=new Map(), state={exchange:0,automation:0,schedule:0,auth:null,event:{id:EVENT,type:'League',status:'Active',lifecycleStage:'Active'},draw:null};
const s=v=>String(v??'').trim(),n=v=>s(v).toLowerCase();
const fmt=(d,t,f)=>f==='yyyy-MM-dd'? (d?.getUTCFullYear?.()===2026?now:new Date(d).toISOString().slice(0,10)):new Date(d).toISOString();
class Sheet{
 constructor(rows=[],id=1){this.rows=rows;this.id=id}
 getLastRow(){return this.rows.length}
 getLastColumn(){return Math.max(0,...this.rows.map(r=>r.length))}
 getSheetId(){return this.id}
 getMaxColumns(){return 35}
 getFormUrl(){return 'https://forms.example.invalid/league-form'}
 getName(){return 'League responses'}
 getDataRange(){return this.getRange(1,1,this.getLastRow(),this.getLastColumn())}
 getRange(row,col,h=1,w=1){
   const values=()=>Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>this.rows[row+i-1]?.[col+j-1]??''));
   const view={getValues:values,getDisplayValues:()=>values().map(r=>r.map(v=>v instanceof Date?v.toISOString():String(v))),getValue:()=>values()[0][0],setNumberFormat:()=>view,setValue:v=>view.setValues([[v]]),setValues:v=>{for(let i=0;i<h;i++){this.rows[row+i-1]??=[];for(let j=0;j<w;j++)this.rows[row+i-1][col+j-1]=v[i][j]}return view},getSheet:()=>this,getRow:()=>row};return view;
 }
 appendRow(r){this.rows.push([...r])}
}
const games=new Sheet([Array(30).fill('')]); games.rows[0][28]='LLH List Exchange Code'; games.rows[0][29]='LLH Report Submitted At';
const log=new Sheet([['Response Key','Type','Timestamp','Target Row','Status','Message']]);
const sheets=new Map([['Form Responses',games],['Import Log',log]]);
const ss={getSheetByName:name=>sheets.get(name)||null,insertSheet:name=>{const sh=new Sheet();sheets.set(name,sh);return sh}};
const responseSheet=new Sheet([],777);
const responses={getSheets:()=>[responseSheet]};
const fields={PLAYER:'Player',OPPONENT:'Opponent',PLAYER_FACTION:'Player Faction',OPPONENT_FACTION:'Opponent Faction',PLAYER_ARMY_CODE:'Player Army Code',OPPONENT_ARMY_CODE:'Opponent Army Code',MISSION:'Mission',GAME_RESULT:'Game Result',FIRST_TURN:'First Turn',PLAYER_TP:'Player TP',OPPONENT_TP:'Opponent TP',PLAYER_OP:'Player OP',OPPONENT_OP:'Opponent OP',PLAYER_VP:'Player VP',OPPONENT_VP:'Opponent VP',WORKSHOP_MAP:'Workshop Map',MAP_RATING:'Map Rating',BEST_MOMENT:'Best Moment',NOTES:'Notes'};
const LIF={FIELDS:fields,TYPES:{LEAGUE:'league',CASUAL:'casual',TEAM:'team-tournament',TOP40:'top-40',JOIN:'join'},PROPERTIES:{TARGET_SPREADSHEET_ID:'target',RESPONSE_SPREADSHEET_ID:'responses',LEAGUE_FORM_ID:'leagueForm'},TARGET_SHEET:'League responses',IMPORT_LOG_SHEET:'Import Log',IMPORT_LOG_HEADERS:['Response Key','Type','Timestamp','Target Row','Status','Message'],CANONICAL_HEADERS:Array(25).fill('')};
const context=vm.createContext({console,FORM,LIF_FORMS:LIF,CONFIG:{SHEETS:{FORM:'Form Responses'}},EVENT_ENGINE_DEFAULT_EVENT_ID:'event-current-league',
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null,setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)})},
 SpreadsheetApp:{openById:id=>id==='responses'?responses:ss,flush:()=>{}},
 LockService:{getScriptLock:()=>({hasLock:()=>true,waitLock:()=>{},releaseLock:()=>{}})},
 Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(_a,v)=>[...crypto.createHash('sha256').update(v).digest()],formatDate:fmt,getUuid:()=>crypto.randomUUID()},
 Session:{getScriptTimeZone:()=> 'America/New_York'},Logger:{log:()=>{}},lifGetTargetSpreadsheet_:()=>ss, lifRequireProperty_:k=>k,lifGetProperties_:()=>({getProperty:k=>k==='leagueForm'?'league-form':null}),
 lifNormalize_:n,lifNormalizeArmyCode_:s,normalizeResultSubmissionValue:n,resolveEventId:v=>s(v)||'event-current-league',
 getEventByIdSnapshot:id=>id===EVENT?state.event:null,getCurrentLeagueEventSnapshot:()=>({id:'event-current-league',status:'Active'}),
 getCanonicalPlayerFromUser:u=>u?.canonicalPlayer||'',getEventRegistrationRows:id=>state.draw.players.map(p=>({player:p.name,status:'Registered'})),
 isResultSubmissionRegisteredPlayer:(rows,p)=>rows.some(x=>n(x.player)===n(p)),
 hasExistingLeagueResult:()=>false,canonicalizeArmyName:s,
 buildCanonicalArmyCodeArmyListId:c=>'list-'+c,
 getRequestUser:()=>state.auth,getApiParameters:e=>e,jsonOutput:x=>x,requireApiPermission:()=>false,
 coordinateCanonicalRebuild:()=>{},invalidatePortalCacheGroup:()=>{},markCanonicalRebuildRequired_:()=>null,
 resolveListExchangeSubmission_:()=>{state.exchange++;throw new Error('MOCK unexpected exchange resolution');}
});
for(const name of ['Season2Draw.gs','GameFactory.gs','GamePipelineReliability.gs','ResultSubmissionApi.gs','CanonicalValidationService.gs','CanonicalSubmissionAdapter.gs','CanonicalSubmissionService.gs','ResponseImporter.gs','SchedulingApi.gs']){
 vm.runInContext(fs.readFileSync('backend/'+name,'utf8'),context,{filename:name});
}
// Override only environment-dependent adapters and legacy registry projection.
Object.assign(context,{
 ensureCanonicalGameIdentities_:()=>games.rows.length-1,
 ensureResultSubmissionArmyListHeaders:()=>{},
 lifEnsureCanonicalSheet_:()=>games,
 validateResultSubmissionArmyListId:(_id,_p,_f,code)=>({valid:!!s(code),error:'Army code required',list:null}),
 canonicalSubmissionEnqueueGameAutomation_:()=>state.automation++,
 invalidateResultSubmissionCaches:()=>{},
 canonicalSubmissionRecordPortalAudit_:()=>{},
 getSchedulingEventId:e=>s(e.eventId)||'event-current-league',getSchedulingEvent:()=>state.event,
 saveSchedulingRequestRecord:record=>{state.lastSchedule=record;state.schedule++},
 getSchedulingRequestsForPlayer:()=>state.lastSchedule?[state.lastSchedule]:[],
 getSchedulingCenter:()=>({success:true}),
 lifResolveFormType_:()=>LIF.TYPES.LEAGUE,
 lifReadSheetObjects_:(spreadsheet,name)=>name==='Players'?state.draw.players.map(p=>({Player:p.name,Active:'yes'})):name==='Event Participants'?state.draw.players.map(p=>({'Event ID':EVENT,Player:p.name,Status:'Registered'})):name==='Events'?[{ID:EVENT,Status:'Active'}]:[],
 determineWinner:row=>row[FORM.GAME_RESULT]==='Draw'?0:row[FORM.GAME_RESULT]==='Player 1 Victory'?1:row[FORM.GAME_RESULT]==='Player 2 Victory'?2:0
});
const draw=vm.runInContext(`(function(){
 const names=Object.fromEntries(SEASON2_CORE_.PARENTS.map(p=>[p,Array.from({length:10},(_,i)=>"SYNTH-"+p+"-"+(i+1))]));
 const candidates=SEASON2_CATALOG_.missions.filter(m=>SEASON2_CATALOG_.maps.filter(w=>w.missionIds.includes(m.id)).length>=2).slice(0,10);
 const used=new Set();const roundOptions=[];
 for(let i=0;i<10;i+=2){const missions=candidates.slice(i,i+2),maps=[];for(const m of missions){const selected=SEASON2_CATALOG_.maps.filter(w=>w.missionIds.includes(m.id)&&!used.has(w.id)).slice(0,2);for(const w of selected){used.add(w.id);maps.push({...w,assignedMissionId:m.id});}}roundOptions.push({missions,maps});}
 return SEASON2_CORE_.makeDraw(names,"synthetic-review",{roundOptions,requireOptions:true});
 })()`,context);
state.draw=draw;
const raw=JSON.stringify(draw,null,2)+'\n',sha=crypto.createHash('sha256').update(raw).digest('hex');
const expected={version:draw.drawVersion,sha256:sha};
props.set('LIF_SEASON2_STAGED_DRAW_EXPECTED',JSON.stringify(expected));
const match=draw.fixtures.find(f=>f.kind==='match'),round=draw.rounds.find(r=>r.id===match.roundId);
const a=draw.players.find(x=>x.id===match.playerA),b=draw.players.find(x=>x.id===match.playerB),other=draw.players.find(x=>x.parent===a.parent&&x.subdivision!==a.subdivision);
const base={eventId:EVENT,drawVersion:draw.drawVersion,fixtureId:match.id,player:a.name,opponent:b.name,playedDate:round.start,mission:round.missions[0].name,mapSlug:round.maps[0].id,playerFaction:'Faction A',opponentFaction:'Faction B',playerArmyCode:'armyA',opponentArmyCode:'armyB',playerTournamentPoints:'5',opponentTournamentPoints:'1',playerObjectivePoints:'8',opponentObjectivePoints:'2',playerVictoryPoints:'180',opponentVictoryPoints:'100',firstTurn:'Player',winner:a.name};
state.auth={authenticated:true,user:{canonicalPlayer:a.name}};
const submit=p=>context.submitLeagueResult(p);
let count=0;
const test=(name,fn)=>{fn();count++;console.log('PASS '+name)};
test('no active draw fails closed before optional private list exchange',()=>{const r=submit({...base,listExchangeCode:'LLH-0000000000000000'});assert.equal(r.success,false);assert.equal(state.exchange,0);assert.equal(games.rows.length,1);});
test('stage exact digest, private sheet, preflight read-only, activate',()=>{assert.throws(()=>context.stageSeason2ApprovedDraw(raw,'0'.repeat(64)),/checksum/);assert.equal(context.stageSeason2ApprovedDraw(raw,sha).activated,false);assert.equal(context.preflightSeason2StagedDraw().activated,false);assert.equal(context.activateSeason2StagedDraw().activated,true);assert.equal(context.preflightSeason2StagedDraw().activated,true);});
test('exact rollback before results retains staged bytes, then reactivate',()=>{assert.equal(context.deactivateSeason2StagedDrawBeforeResults().activated,false);assert.equal(context.preflightSeason2StagedDraw().activated,false);assert.equal(context.activateSeason2StagedDraw().activated,true);});
test('public zero standings, no private draw seed or raw fields, safe My Match',()=>{const p=context.season2ProjectDraw_(draw,[]);assert.equal(p.standings.length,40);assert.ok(p.standings.every(x=>x.rank===0&&x.games===0));assert.equal(p.draw.seed,'published');const me=context.getSeason2MyMatch({});assert.equal(me.playerId,a.id);assert.equal(me.openFixtureIds.length,4);});
test('cross-subdivision and stale draw rejected before List Exchange and append',()=>{for(const p of [{...base,opponent:other.name},{...base,drawVersion:'stale'},{...base,fixtureId:'forged'},{...base,mapSlug:round.maps[2].id}]){const r=submit({...p,listExchangeCode:'LLH-0000000000000000'});assert.equal(r.success,false);}assert.equal(state.exchange,0);assert.equal(games.rows.length,1);});
test('unauthenticated or forged actor rejected',()=>{state.auth={authenticated:false,user:{}};assert.equal(submit(base).success,false);state.auth={authenticated:true,user:{canonicalPlayer:other.name}};assert.equal(submit(base).success,false);state.auth={authenticated:true,user:{canonicalPlayer:a.name}};});
test('actual scheduling route rejects wrong opponent, accepts exact fixture and binds request',()=>{const p={eventId:EVENT,drawVersion:draw.drawVersion,fixtureId:match.id,opponent:b.name,proposedDate:round.start,proposedTime:'12:00'};assert.equal(context.createSchedulingRequest({...p,opponent:other.name}).success,false);assert.equal(state.schedule,0);assert.equal(context.createSchedulingRequest(p).success,true);assert.equal(state.schedule,1);assert.ok(state.lastSchedule.id.includes(match.id));});
test('actual Portal route accepts only canonical fixture; one game with stable key and original map/date',()=>{const r=submit(base);assert.equal(r.success,true,JSON.stringify(r));assert.equal(games.rows.length,2);assert.equal(games.rows[1][26],context.season2SubmissionKey_(draw,match));assert.equal(games.rows[1][FORM.DATE],round.start);assert.equal(games.rows[1][FORM.WORKSHOP_MAP_SLUG],context.season2MapSlug_(round.maps[0]));assert.equal(state.automation,1);});
test('retry same fixture idempotent, conflicting report refuses append',()=>{assert.equal(submit(base).success,true);assert.equal(games.rows.length,2);assert.equal(state.automation,1);assert.throws(()=>submit({...base,playerObjectivePoints:'9'}),/different result/);assert.equal(games.rows.length,2);});
test('unidentified Form response held before optional code',()=>{const named={"Played Date":[round.start],"LLH Game Code":["LLH-0000000000000000"]};responseSheet.rows=[['Timestamp','Played Date'],[new Date('2027-03-31T12:00:00Z'),new Date(round.start+'T12:00:00Z')]];context.handleLoboFormSubmit({range:responseSheet.getRange(2,1),namedValues:named,values:responseSheet.rows[1]});assert.equal(log.rows.at(-1)[4],'Season 2 Review Required');assert.equal(state.exchange,0);assert.equal(games.rows.length,2);});
test('reviewed Form cross-channel duplicate uses same key; conflict rejected; no second game',()=>{const submission={eventId:EVENT,formType:'league',timestamp:new Date('2027-03-31T12:00:00Z'),player:a.name,opponent:b.name,mission:round.missions[0].name,mapSlug:context.season2MapSlug_(round.maps[0]),playerFaction:'Faction A',opponentFaction:'Faction B',playerArmyCode:'armyA',opponentArmyCode:'armyB',playerTp:'5',opponentTp:'1',playerOp:'8',opponentOp:'2',playerVp:'180',opponentVp:'100',firstTurn:'Player',gameResult:'Player Victory',listExchangeCode:'',mapRating:''};const command={source:'google-form',workflow:'league',submission:{...submission},targetSpreadsheet:ss,importLog:log,responseKey:'777:3',season2Review:{authorized:true,reason:'synthetic owner review',playedDate:round.start}};const result=context.submitCanonicalGame(command);assert.equal(result.success,true);assert.equal(result.status,'Already Imported');assert.equal(games.rows.length,2);assert.throws(()=>context.submitCanonicalGame({...command,responseKey:'777:4',submission:{...submission,playerOp:'9'}}),/different result/);});
test('actual owner review re-reads exact held native-date row, audits, and clears one-time receipt',()=>{
 const formValues={"Timestamp":new Date("2027-03-31T12:00:00Z"),"Played Date":new Date(round.start+"T12:00:00Z"),"Player":a.name,"Opponent":b.name,"Player Faction":"Faction A","Opponent Faction":"Faction B","Player Army Code":"armyA","Opponent Army Code":"armyB","Mission":round.missions[0].name,"Workshop Map":context.season2FormMapLabel_(round.maps[0],round),"Player TP":"5","Opponent TP":"1","Player OP":"8","Opponent OP":"2","Player VP":"180","Opponent VP":"100","First Turn":"Player","Game Result":"Player Victory","LLH Game Code":""};
 responseSheet.rows=[Object.keys(formValues),Object.values(formValues)];
 const receipt={responseKey:"777:2",playedDate:round.start,identityVerified:true,reason:"synthetic owner verification"};
 props.set("LIF_SEASON2_FORM_REVIEW",JSON.stringify({...receipt,playedDate:"2027-01-02"}));
 assert.throws(()=>context.reviewSeason2HeldLeagueForm(),/must match/);
 props.set("LIF_SEASON2_FORM_REVIEW",JSON.stringify(receipt));
 const result=context.reviewSeason2HeldLeagueForm();assert.equal(result.success,true);assert.equal(result.status,"Already Imported");assert.equal(props.has("LIF_SEASON2_FORM_REVIEW"),false);assert.equal(log.rows.at(-1)[4],"Season 2 Verified Review");assert.equal(games.rows.length,2);
});
test('wrong event with fixture metadata, wrong round and stale version fail closed',()=>{
 assert.equal(submit({...base,eventId:"event-unknown"}).success,false);
 assert.equal(submit({...base,roundId:"round-league-season-2-5"}).success,false);
 assert.equal(submit({...base,drawVersion:"stale"}).success,false);
 assert.equal(games.rows.length,2);
});
test('projection completed fixture, standings exact and no bye counted; rollback refused',()=>{const p=context.season2ProjectDraw_(draw,games.rows.slice(1));assert.equal(p.draw.fixtures.find(x=>x.id===match.id).status,'completed');assert.equal(p.standings.find(x=>x.id===a.id).tp,5);assert.equal(p.standings.find(x=>x.id===a.id).games,1);assert.equal(p.standings.reduce((sum,x)=>sum+x.games,0),2);assert.equal(context.getSeason2MyMatch({}).openFixtureIds.length,3);assert.throws(()=>context.deactivateSeason2StagedDrawBeforeResults(),/game exists/);});
test('actual PublicSnapshotExporter capture/projection splice uses frozen raw games and event-only allowlist',()=>{
 const exporter=fs.readFileSync('backend/PublicSnapshotExporter.gs','utf8');
 const capture=exporter.match(/  const gamesTable = readPublicSnapshotSheet_\(spreadsheet, CONFIG\.SHEETS\.FORM\);[\s\S]*?(?=  const playersTable)/)?.[0];
 const attach=exporter.match(/    if \(frozen\.season2Projection\) \{[\s\S]*?(?=    const projectedEventState)/)?.[0];
 const privacy=exporter.match(/function assertPublicSnapshotSafe_\([\s\S]*?(?=\nfunction validatePublicSnapshotV1_)/)?.[0];
 assert.ok(capture&&attach&&privacy,"Exporter source splice missing.");
 context.readPublicSnapshotSheet_=()=>({headers:games.rows[0],rows:games.rows.slice(1)});
 context.mockSpreadsheet=ss;
 vm.runInContext(privacy,context);
 const projected=vm.runInContext("(function(spreadsheet){"+capture+"; return season2Projection;})(mockSpreadsheet)",context);
 context.mockFrozen={season2Projection:projected};
 context.mockEvents=[{id:EVENT,name:"Season 2"},{id:"event-current-league",name:"Old League"}];
 const result=vm.runInContext("(function(frozen,events){"+attach+"; return events;})(mockFrozen,mockEvents)",context);
 assert.equal(result[0].season2Draw.fixtures.find(x=>x.id===match.id).resultId,"1");
 assert.equal(result[0].season2Standings.length,40);
 assert.equal(Object.hasOwn(result[1],"season2Draw"),false);
 assert.equal(JSON.stringify(result).includes("armyA"),false);
 context.assertPublicSnapshotSafe_({data:result},"snapshot","events.json");
 context.mockFrozen={season2Projection:null};context.mockEvents=[{id:EVENT},{id:"event-current-league"}];
 const unactivated=vm.runInContext("(function(frozen,events){"+attach+"; return events;})(mockFrozen,mockEvents)",context);
 assert.ok(unactivated.every(e=>!Object.hasOwn(e,"season2Draw")));
});

test('first report from held original Form alone with direct codes; explicit identity review, durable single acceptance and duplicate retry',()=>{
 const fresh=draw.fixtures.find(f=>f.kind==="match"&&f.parent!==match.parent);
 const rr=draw.rounds.find(r=>r.id===fresh.roundId);
 const p=draw.players.find(x=>x.id===fresh.playerA),q=draw.players.find(x=>x.id===fresh.playerB);
 const beforeRows=games.rows.length,beforeAutomation=state.automation,beforeExchange=state.exchange;
 const values={"Timestamp":new Date("2027-03-31T12:00:00Z"),"Played Date":new Date(rr.start+"T12:00:00Z"),"Player":p.name,"Opponent":q.name,"Email Address":"unverified-entered@example.invalid","Player Faction":"Faction A","Opponent Faction":"Faction B","Player Army Code":"freshArmyA","Opponent Army Code":"freshArmyB","Mission":rr.missions[0].name,"Workshop Map":context.season2FormMapLabel_(rr.maps[0],rr),"Player TP":"5","Opponent TP":"1","Player OP":"7","Opponent OP":"3","Player VP":"170","Opponent VP":"100","First Turn":"Opponent","Game Result":"Player Victory","LLH Game Code":""};
 responseSheet.rows=[Object.keys(values),...Array.from({length:5},()=>Object.values(values))];
 const named=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,[String(v)]]));
 const e={range:responseSheet.getRange(6,1),namedValues:named,values:responseSheet.rows[5]};
 context.handleLoboFormSubmit(e);context.handleLoboFormSubmit(e);
 assert.equal(log.rows.filter(r=>r[0]==="777:6"&&r[4]==="Season 2 Review Required").length,1);assert.equal(games.rows.length,beforeRows);assert.equal(state.exchange,beforeExchange);
 const receipt={responseKey:"777:6",playedDate:rr.start,identityVerified:true,reason:"synthetic verified participant identity using separate trusted review"};
 props.set("LIF_SEASON2_FORM_REVIEW",JSON.stringify({...receipt,identityVerified:false}));
 assert.throws(()=>context.reviewSeason2HeldLeagueForm(),/identity.*required/);
 assert.equal(games.rows.length,beforeRows);
 props.set("LIF_SEASON2_FORM_REVIEW",JSON.stringify(receipt));
 const accepted=context.reviewSeason2HeldLeagueForm();
 assert.equal(accepted.success,true);assert.equal(accepted.status,"Imported");assert.equal(games.rows.length,beforeRows+1);assert.equal(state.automation,beforeAutomation+1);assert.equal(state.exchange,beforeExchange);
 const saved=games.rows.at(-1);assert.equal(saved[26],context.season2SubmissionKey_(draw,fresh));assert.equal(saved[FORM.DATE],rr.start);assert.equal(saved[FORM.WORKSHOP_MAP_SLUG],context.season2MapSlug_(rr.maps[0]));assert.equal(saved[FORM.PLAYER1_ARMY_CODE],"freshArmyA");assert.equal(saved[FORM.PLAYER2_ARMY_CODE],"freshArmyB");
 assert.equal(log.rows.at(-1)[4],"Season 2 Verified Review");assert.equal(props.has("LIF_SEASON2_FORM_REVIEW"),false);
 const projected=context.season2ProjectDraw_(draw,games.rows.slice(1));
 assert.equal(projected.draw.fixtures.find(f=>f.id===fresh.id).status,"completed");assert.equal(projected.standings.find(x=>x.id===p.id).games,1);assert.equal(projected.standings.find(x=>x.id===p.id).tp,5);assert.equal(projected.standings.find(x=>x.id===q.id).games,1);assert.equal(projected.standings.find(x=>x.id===q.id).tp,1);
 props.set("LIF_SEASON2_FORM_REVIEW",JSON.stringify(receipt));assert.equal(context.reviewSeason2HeldLeagueForm().status,"Already Imported");assert.equal(games.rows.length,beforeRows+1);assert.equal(state.automation,beforeAutomation+1);assert.equal(props.has("LIF_SEASON2_FORM_REVIEW"),false);
});

test('scheduled form accepts once, holds mismatches and conflicting retries',()=>{
 const f=draw.fixtures.find(f=>f.kind==="match"&&!games.rows.some(r=>r[26]===context.season2SubmissionKey_(draw,f)));
 const r=draw.rounds.find(r=>r.id===f.roundId), name=id=>draw.players.find(p=>p.id===id).name;
 const user={"Display Name":name(f.playerA),"Google Email":"scheduled@example.invalid",Enabled:"TRUE"};
 sheets.set("Users",new Sheet());
 const read=context.lifReadSheetObjects_;
 context.lifReadSheetObjects_=(ss,n)=>n==="Users"?[user]:read(ss,n);
 const send=patch=>{
   const values={...Object.fromEntries(responseSheet.rows[0].map((k,i)=>[k,responseSheet.rows[5][i]])),
     Player:name(f.playerA),Opponent:name(f.playerB),"Email Address":user["Google Email"],
     "Played Date":new Date(r.start+"T12:00:00Z"),Mission:r.missions[0].name,
     "Workshop Map":context.season2FormMapLabel_(r.maps[0],r),...patch};
   responseSheet.rows.push(responseSheet.rows[0].map(k=>values[k]));
   context.handleLoboFormSubmit({range:responseSheet.getRange(responseSheet.rows.length,1),namedValues:{"Played Date":[r.start]}});
   return log.rows.at(-1)[4];
 };
 const before=games.rows.length;
 for(const patch of [{"Email Address":"wrong@example.invalid"},{"Player OP":""},{"Game Result":"Draw"},
   {"Played Date":new Date("2026-12-01")},{Mission:"unknown"},{"Workshop Map":"unknown"},{Opponent:user["Display Name"]}])
   assert.equal(send(patch),"Season 2 Review Required");
 assert.equal(games.rows.length,before);
 assert.equal(send({}),"Imported");
 assert.equal(send({}),"Duplicate");
 assert.equal(send({"Player VP":"88"}),"Season 2 Review Required");
 assert.equal(games.rows.length,before+1);
});

console.log('Season 2 production boundary checks: '+count+' passed; no actual external requests or writes.');
