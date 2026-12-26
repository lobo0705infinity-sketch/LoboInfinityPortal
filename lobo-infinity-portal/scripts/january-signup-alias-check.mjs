import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const src=fs.readFileSync(process.env.JANUARY_SIGNUP_SOURCE||'backend/January2027Signup.gs','utf8')
const HEADER=['Player','Display Name','Division','Active','Google Email']
const canonical=['Blitchga','Blitchga','Proving Grounds A','TRUE','fixture-linked-account.invalid']
const duplicate=['Blitchga (Bradford)','Blitchga (Bradford)','','TRUE','']
const eventId='event-league-season-2'
const response=(name,region,combined)=>({getItemResponses:()=>[
  {getResponse:()=>name,getItem:()=>({getId:()=>0})},
  ...(region?[{getResponse:()=>region,getItem:()=>({getId:()=>2080802448})}]:[]),
  ...(combined?[{getResponse:()=>combined,getItem:()=>({getId:()=>1717887981})}]:[])
]})
function fixture({rows=[canonical,duplicate],regs=[{player:'Blitchga',status:'Registered'},{player:'Blitchga (Bradford)',status:'Registered'}],responses=[]}={}){
 let state={rows:[HEADER.slice(),...rows.map(r=>r.slice())],regs:regs.map(r=>({...r})),creates:[],upserts:[],invalidates:0,held:false,published:0,responses:responses.slice(),warnings:0}
 const ctx=vm.createContext({
  CONFIG:{SHEETS:{PLAYERS:'Players'}},
  lifGetTargetSpreadsheet_:()=>({getSheetByName:()=>({getDataRange:()=>({getDisplayValues:()=>state.rows.map(r=>r.slice())})})}),
  getPlayerRegistryColumns:()=>({player:0,displayName:1,division:2,active:3}),
  LockService:{getScriptLock:()=>({waitLock(){assert(!state.held);state.held=true},releaseLock(){assert(state.held);state.held=false}})},
  SpreadsheetApp:{flush(){assert(state.held)}},
  getEventRegistrationRows:id=>{assert.equal(id,eventId);return state.regs.map(r=>({...r}))},
  getEventRegistrationForPlayer:(id,player)=>{assert(state.held);assert.equal(id,eventId);return state.regs.find(r=>r.player.toLowerCase()===player.toLowerCase())||null},
  createCanonicalPlayer:name=>{assert(state.held);state.creates.push(name);state.rows.push([name,name,'','TRUE',''])},
  upsertEventRegistrationRow:(id,user,fields,status)=>{assert(state.held);assert.equal(id,eventId);assert.deepEqual(Object.keys(fields),[]);assert.equal(status,'Registered');state.upserts.push(user.leaguePlayer);state.regs.push({player:user.leaguePlayer,status})},
  invalidateEventRegistrationCaches:()=>{assert(state.held);state.invalidates++},
  FormApp:{openById:()=>({getResponses:()=>state.responses})},
  console:{log(){},warn(){state.warnings++}}
 })
 vm.runInContext(src,ctx);ctx.publishJanuary2027Roster=()=>state.published++
 return{state,ctx}
}
const same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b))
let tests=0
function test(label,fn){fn();tests++;console.log('PASS: '+label)}
test('baseline same canonical registration remains unchanged',()=>{const{ctx,state}=fixture();const before=JSON.stringify(state.rows);ctx.importJanuary2027Signup_(response('Blitchga'));assert.equal(JSON.stringify(state.rows),before);same(state.creates,[]);same(state.upserts,[]);assert(!state.held)})
test('raw approved alias with existing duplicate cannot create or upsert',()=>{const{ctx,state}=fixture();const before=JSON.stringify(state.rows);ctx.importJanuary2027Signup_(response('  BLITCHGA (BRADFORD)  '));same(state.creates,[]);same(state.upserts,[]);assert.equal(JSON.stringify(state.rows),before)})
test('duplicate rows archived: repeated form replay never recreates them',()=>{const{ctx,state}=fixture({rows:[canonical],regs:[{player:'Blitchga',status:'Registered'}],responses:[response('Blitchga (Bradford)'),response('BLITCHGA'),response('blitchga (bradford)')]});ctx.reconcileJanuary2027Signups();ctx.reconcileJanuary2027Signups();same(state.creates,[]);same(state.upserts,[]);assert.equal(state.regs.length,1);assert.equal(state.rows.length,2);assert.equal(state.published,2)})
test('canonical registration absent: alias inserts one canonical registration, not a new player',()=>{const{ctx,state}=fixture({rows:[canonical],regs:[],responses:[response('Blitchga (Bradford)'),response('Blitchga')]});ctx.reconcileJanuary2027Signups();ctx.onJanuary2027Signup({response:response('Blitchga (Bradford)')});same(state.creates,[]);same(state.upserts,['Blitchga']);assert.equal(state.invalidates,1);assert.equal(state.regs.length,1)})
test('canonical registration withdrawn is not implicitly reactivated',()=>{const{ctx,state}=fixture({rows:[canonical],regs:[{player:'Blitchga',status:'Withdrawn'}]});ctx.importJanuary2027Signup_(response('Blitchga (Bradford)'));same(state.upserts,[]);assert.equal(state.regs[0].status,'Withdrawn')})
test('unknown genuine handle still creates and registers exactly once',()=>{const{ctx,state}=fixture({rows:[canonical],regs:[]});ctx.importJanuary2027Signup_(response('New unique handle'));ctx.importJanuary2027Signup_(response('NEW UNIQUE HANDLE'));same(state.creates,['New unique handle']);same(state.upserts,['New unique handle']);assert.equal(state.regs.length,1)})
test('unconfirmed similar alias not auto-mapped',()=>{const{ctx,state}=fixture({rows:[canonical],regs:[]});ctx.importJanuary2027Signup_(response('Blitchga (Other)'));same(state.creates,['Blitchga (Other)']);same(state.upserts,['Blitchga (Other)'])})
test('missing, duplicate, inactive target fails closed and releases lock',()=>{for(const rows of [[duplicate],[canonical,canonical.slice(),duplicate],[[...canonical.slice(0,3),'FALSE',canonical[4]],duplicate]]){const{ctx,state}=fixture({rows,regs:[]});assert.throws(()=>ctx.importJanuary2027Signup_(response('Blitchga (Bradford)')),/review required/);same(state.creates,[]);same(state.upserts,[]);assert(!state.held)}})
test('linked or independently divided alias, duplicate alias, distinct display fails closed',()=>{for(const rows of [[canonical,[...duplicate.slice(0,4),'fixture-collision.invalid']],[canonical,['Blitchga (Bradford)','Blitchga (Bradford)','Other division','TRUE','']],[canonical,duplicate,duplicate.slice()],[canonical,['Blitchga (Bradford)','Different person','','TRUE','']]]){const{ctx,state}=fixture({rows,regs:[]});assert.throws(()=>ctx.importJanuary2027Signup_(response('Blitchga (Bradford)')),/review/);same(state.creates,[]);same(state.upserts,[]);assert(!state.held)}})
test('alias participant with independent contact or status/conflicting duplicate fails closed',()=>{for(const regs of [[{player:'Blitchga (Bradford)',status:'Registered',discord:'fixture-contact.invalid'}],[{player:'Blitchga (Bradford)',status:'Approved'}],[{player:'Blitchga (Bradford)',status:'Registered'},{player:'Blitchga (Bradford)',status:'Registered'}]]){const{ctx,state}=fixture({regs});assert.throws(()=>ctx.importJanuary2027Signup_(response('Blitchga (Bradford)')),/participation/);same(state.creates,[]);same(state.upserts,[]);assert(!state.held)}})
test('canonical choices take precedence regardless of duplicate response order; alias fills unanswered option only',()=>{for(const responses of [[response('Blitchga','Americas','No'),response('Blitchga (Bradford)','Rest of the World','Yes')],[response('Blitchga (Bradford)','Rest of the World','Yes'),response('Blitchga','Americas','No')]]){const{ctx}=fixture({responses});same(ctx.january2027FormPreferences_(),[{player:'Blitchga',region:'Americas',combinedLeague:false}])}const{ctx}=fixture({responses:[response('Blitchga','Americas'),response('Blitchga (Bradford)','Rest of the World','Yes')]});same(ctx.january2027FormPreferences_(),[{player:'Blitchga',region:'Americas',combinedLeague:true}])})
test('ambiguous alias cannot change canonical preferences or block unrelated valid roster preferences',()=>{const{ctx,state}=fixture({rows:[canonical,[...duplicate.slice(0,4),'fixture-linked-alias.invalid']],responses:[response('Blitchga','Americas','No'),response('Blitchga (Bradford)','Rest of the World','Yes'),response('Unrelated','Rest of the World','Yes')]});same(ctx.january2027FormPreferences_(),[{player:'Blitchga',region:'Americas',combinedLeague:false},{player:'Unrelated',region:'Rest of the World',combinedLeague:true}]);assert.equal(state.warnings,1);assert.throws(()=>ctx.reconcileJanuary2027Signups(),/review/);assert.equal(state.published,1);same(state.creates,['Unrelated'])})
test('invalid handle rejected before mutation; no account or historical data changes',()=>{const{ctx,state}=fixture();assert.throws(()=>ctx.importJanuary2027Signup_(response('=bad')),/valid player handle/);same(state.creates,[]);same(state.upserts,[]);assert.equal(state.rows[1][4],canonical[4]);assert.equal(state.rows[2][4],'');assert(!state.held)})
console.log(tests+' focused January signup alias/registration/preference tests passed.')
