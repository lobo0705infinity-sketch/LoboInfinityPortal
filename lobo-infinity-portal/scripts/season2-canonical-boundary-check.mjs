import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {makeDraw,validateImportedDraw,PARENTS,EVENT_ID} from '../shared/season2-core.mjs';
import {previewPortalLeagueResult,previewGoogleFormImport,previewArrangeRequest} from '../shared/season2-preview-adapters.mjs';

const backend=process.argv[2]||'backend';
const read=name=>fs.readFileSync(backend+'/'+name,'utf8');
const str=v=>String(v??'').trim(), norm=v=>str(v).toLowerCase();
const names=Object.fromEntries(PARENTS.map(p=>[p,Array.from({length:10},(_,i)=>'SYNTH-'+p+'-'+(i+1))]));
const roundOptions=Array.from({length:5},(_,r)=>({
 missions:[0,1].map(i=>({id:'m'+(2*r+i),name:'Synthetic mission '+(2*r+i),url:'https://example.invalid/mission/'+(2*r+i)})),
 maps:[0,1,2,3].map(i=>({id:'w'+(4*r+i),name:'Synthetic map '+(4*r+i),url:'https://example.invalid/map/'+(4*r+i),missionIds:['m'+(2*r+Math.floor(i/2))],assignedMissionId:'m'+(2*r+Math.floor(i/2))}))
}));
const draw=makeDraw(names,'canonical-boundary',{roundOptions,requireOptions:true});
const catalog={missions:roundOptions.flatMap(r=>r.missions),maps:roundOptions.flatMap(r=>r.maps)};
const f=draw.fixtures.find(x=>x.kind==='match'),r=draw.rounds.find(x=>x.id===f.roundId);
const a=draw.players.find(x=>x.id===f.playerA),b=draw.players.find(x=>x.id===f.playerB);
const cross=draw.players.find(p=>p.parent===a.parent&&p.subdivision!==a.subdivision);
const eligible=draw.players.map(p=>({player:p.name}));
const event={id:EVENT_ID,type:'League',status:'Active',lifecycleStage:'Active'};
const state={eligible,duplicate:false,rawScheduleSaveAttempts:0};
const actor={testOnly:true,authorizedContext:true,actorId:a.id,authenticated:true,trustedFormTrigger:true,formIdentityVerified:true};
const ctx=vm.createContext({
 EVENT_ENGINE_DEFAULT_EVENT_ID:'event-current-league',
 EVENT_ENGINE_DEFAULT_TEAM_TOURNAMENT_ID:'event-team',
 lifNormalize_:norm, resolveEventId:str,
 getEventByIdSnapshot:id=>id===EVENT_ID?event:null,
 getCurrentLeagueEventSnapshot:()=>event,
 isLeagueResultEventAcceptingResults:e=>e.status==='Active',
 getResultSubmissionString:str,
 getCanonicalPlayerFromUser:u=>u?.player||'',
 normalizeResultSubmissionValue:norm,
 getEventRegistrationRows:()=>state.eligible,
 isResultSubmissionRegisteredPlayer:(rows,p)=>rows.some(x=>norm(x.player)===norm(p)),
 hasExistingLeagueResult:()=>state.duplicate,
 parseResultSubmissionScore:v=>str(v)&&Number.isFinite(+v)&&+v>=0?+v:null,
 canonicalizeArmyName:str,
 validateResultSubmissionArmyListId:(_id,_p,_f,code)=>({valid:!!str(code),error:'Army Code required.',list:null}),
 determineLeagueSubmissionWinner:(p,o,pt,ot)=>pt>ot?p:pt<ot?o:'Draw',
 getSchedulingEventId:()=>EVENT_ID,getSchedulingEvent:()=>event,
 getSchedulingString:str,
 getEventParticipantKey:(_e,u)=>u?.player||'',
 getEventRegistrationForPlayer:(_id,p)=>state.eligible.find(x=>x.player===p),
 getRequestUser:()=>({authenticated:true,user:{player:a.name}}),
 getApiParameters:e=>e,
 jsonOutput:x=>x,
 Utilities:{getUuid:()=> 'synthetic-scheduling-request'},
 getSchedulingTimestamp:()=> '2027-01-01T00:00:00Z',
 saveSchedulingRequestRecord:()=>{state.rawScheduleSaveAttempts++;throw new Error('MOCK persistence boundary (no write)');}
});
vm.runInContext(read('CanonicalValidationService.gs'),ctx);
vm.runInContext(read('SchedulingApi.gs'),ctx);
// SchedulingApi.gs has source-defined helpers that call production services.
// Override only external boundary helpers AFTER loading the actual source.
Object.assign(ctx,{
 getSchedulingEventId:()=>EVENT_ID,getSchedulingEvent:()=>event,getSchedulingString:str,
 getSchedulingTimestamp:()=> '2027-01-01T00:00:00Z',
 saveSchedulingRequestRecord:()=>{state.rawScheduleSaveAttempts++;throw new Error('MOCK persistence boundary (no write)');}
});
const base={
 eventId:EVENT_ID,drawVersion:draw.drawVersion,player:a.name,opponent:b.name,fixtureId:f.id,roundId:r.id,
 playedDate:r.start,mission:r.missions[0].name,mapSlug:r.maps[0].id,
 playerFaction:'Test Faction A',opponentFaction:'Test Faction B',playerArmyCode:'synthetic-a',opponentArmyCode:'synthetic-b',
 playerTournamentPoints:'5',opponentTournamentPoints:'0',playerObjectivePoints:'8',opponentObjectivePoints:'2',playerVictoryPoints:'175',opponentVictoryPoints:'100',
 playerTp:'5',opponentTp:'0',playerOp:'8',opponentOp:'2',playerVp:'175',opponentVp:'100',gameResult:'Player Victory',firstTurn:'Player'
};
function portalCanonical(params){return ctx.validateCanonicalGame({source:'portal',workflow:'league',params,auth:{user:{player:a.name}},commissionerContext:{}});}
function formCanonical(submission){return ctx.validateCanonicalGame({source:'google-form',workflow:'league',submission});}
function gate(fn, canonical, params, context=actor) {
 const old=canonical(params); assert.equal(old.valid,true,JSON.stringify(old));
 return fn(draw,params,context);
}
let count=0;
function test(label,fn){fn();count++;console.log('PASS '+label);}
test('actual canonical Portal validator accepts valid synthetic fixture',()=>assert.equal(gate(previewPortalLeagueResult,portalCanonical,base).fixtureId,f.id));
test('actual canonical Google form validator accepts valid fixture with blank exchange code',()=>assert.equal(gate(previewGoogleFormImport,formCanonical,{...base,listExchangeCode:''}).fixtureId,f.id));
test('same durable idempotency key after both actual canonical validations',()=>assert.equal(gate(previewPortalLeagueResult,portalCanonical,base).submissionKey,gate(previewGoogleFormImport,formCanonical,base).submissionKey));
test('reproduce current cross-group omission in both canonical branches; candidate blocks it',()=>{const wrong={...base,opponent:cross.name};assert.equal(portalCanonical(wrong).valid,true);assert.equal(formCanonical(wrong).valid,true);assert.throws(()=>gate(previewPortalLeagueResult,portalCanonical,wrong),/fixture/);assert.throws(()=>gate(previewGoogleFormImport,formCanonical,wrong),/fixture/);});
test('existing score and Army Code checks remain ahead of fixture validator',()=>{assert.equal(portalCanonical({...base,playerTournamentPoints:'11'}).valid,false);assert.equal(formCanonical({...base,playerTp:'11'}).valid,false);assert.equal(formCanonical({...base,playerArmyCode:''}).valid,false);assert.equal(portalCanonical({...base,playerArmyCode:''}).valid,false);});
test('actual scheduling context recognizes a linked player; candidate limits opponents',()=>{const context=ctx.buildEventSchedulingContext({}, {authenticated:true,user:{player:a.name}});assert.equal(context.canSchedule,true);assert.equal(previewArrangeRequest(draw,{...base,proposedDate:r.start},actor).fixtureId,f.id);assert.throws(()=>previewArrangeRequest(draw,{...base,opponent:cross.name,proposedDate:r.start},actor),/fixture/);assert.equal(state.rawScheduleSaveAttempts,0);});
test('actual schedule create reaches mock save for wrong subdivision, proving gap; candidate blocks before any call',()=>{const wrong={...base,opponent:cross.name,proposedDate:r.start,proposedTime:'12:00'};assert.throws(()=>ctx.createSchedulingRequest(wrong),/MOCK persistence boundary/);assert.equal(state.rawScheduleSaveAttempts,1);assert.throws(()=>previewArrangeRequest(draw,wrong,actor),/fixture/);assert.equal(state.rawScheduleSaveAttempts,1);});
test('strict import exact allowlist accepts own generated draft',()=>assert.equal(validateImportedDraw(draw,catalog).players,40));
test('strict import refuses accidental private fields root/player/fixture/mission',()=>{for(const change of [x=>x.email='synthetic',x=>x.players[0].playerCode='synthetic',x=>x.fixtures[0].privateList='synthetic',x=>x.rounds[0].missions[0].note='synthetic']){const d=structuredClone(draw);change(d);assert.throws(()=>validateImportedDraw(d,catalog),/field outside/);}});
test('strict import rejects malicious link and valid HTTPS unapproved alternate host',()=>{for(const value of ['javascript:alert(1)','https://unapproved.invalid/map']){const d=structuredClone(draw);d.rounds[0].maps[0].url=value;assert.throws(()=>validateImportedDraw(d,catalog),/URL\/label/);}});
test('strict import rejects altered map compatibility and forged result',()=>{const d=structuredClone(draw);d.rounds[0].maps[0].missionIds=['m99'];assert.throws(()=>validateImportedDraw(d,catalog),/compatibility/);const e=structuredClone(draw);e.fixtures.find(x=>x.kind==='match').status='completed';assert.throws(()=>validateImportedDraw(e,catalog),/preseason/);});
test('multi-compatible map still requires exact assigned mission and two-map allocation',()=>{const v=structuredClone(draw);const map=v.rounds[0].maps[2];map.missionIds.push(v.rounds[0].missions[0].id);const localCtx={...actor};assert.throws(()=>previewPortalLeagueResult(v,{...base,mapSlug:map.id},localCtx),/incompatible|not assigned/);});
console.log('SEASON2 CANONICAL BOUNDARY CHECK: '+count+' test cases passed, current source loaded directly; zero actual writes.');
