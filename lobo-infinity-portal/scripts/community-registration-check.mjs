import assert from 'node:assert/strict'
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHmac} from 'node:crypto'
import vm from 'node:vm'
import {communityConflict,validateCommunitySignup,requestCommunityRegistration} from '../bot/community-registration.mjs'
import {privateProfiles} from '../bot/profile-directory.mjs'
import {createPortalRegistration,PORTAL_ORIGIN} from '../bot/aurora-portal-registration.mjs'
import {Readable} from 'node:stream'

const A='123456789012345678',B='123456789012345679',C='123456789012345680',D='123456789012345681'
const source=await readFile(new URL('../backend/PortalCommunityRegistration.gs',import.meta.url),'utf8')
function fixture(){
 const rows=[['Player','Display Name'],['Historical','Old Alias']],props={join:'fixture-form'},legacy=['L1234'],triggers=[]
 let locked=false,createCount=0,crash=false
 const context=vm.createContext({
  jsonOutput:x=>x,isAuthorizedArmyIntelligenceWorkerRequest:e=>e.parameter.workerToken==='fixture-token',
  getApiParameters:e=>e.parameter,getApiParameter:(p,k)=>p[k],
  LockService:{getScriptLock:()=>({tryLock:()=>{if(locked)return false;locked=true;return true},releaseLock:()=>locked=false,waitLock:()=>{locked=true}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null,setProperty:(k,v)=>props[k]=v,getProperties:()=>({...props})})},
  Utilities:{computeHmacSha256Signature:(x,key)=>createHmac('sha256',key).update(x).digest(),base64EncodeWebSafe:b=>b.toString('base64url')},
  CONFIG:{SHEETS:{PLAYERS:'Players'}},LIF_FORMS:{PROPERTIES:{JOIN_FORM_ID:'join'},FIELDS:{CB_CODE:'code'}},
  lifGetTargetSpreadsheet_:()=>({getSheetByName:()=>({getDataRange:()=>({getValues:()=>rows})})}),getPlayerRegistryColumns:()=>({player:0,displayName:1}),
  FormApp:{openById:()=>({getResponses:()=>legacy.map(code=>({getItemResponses:()=>[{getItem:()=>({getTitle:()=>'code'}),getResponse:()=>code}]}))})},
  createCanonicalPlayer:player=>{rows.push([player,player]);createCount++;if(crash)throw Error('simulated crash');return {success:true,player}},
  ScriptApp:{getProjectTriggers:()=>triggers,newTrigger:handler=>({timeBased:()=>({after:()=>({create:()=>triggers.push({getHandlerFunction:()=>handler,getUniqueId:()=>String(triggers.length)})})})})},
  Logger:{log:()=>{}}
 })
 vm.runInContext(source,context)
 const invoke=(discordId,player,code,extra={})=>context.portalCommunityRegistration_({parameter:{workerToken:'fixture-token',discordId,player,code,...extra}})
 return {rows,props,triggers,invoke,created:()=>createCount,crash:()=>{crash=true}}
}
{
 const x=fixture()
 assert.equal(x.invoke(A,'Test Wolf','A1234',{workerToken:'wrong'}).success,false)
 assert.equal(x.created(),0)
 assert.equal(x.invoke(A,'','',{mode:'ready'}).ready,true)
 assert.equal(x.invoke(A,'=IMPORTXML(...)','A1234').status,'invalid')
 assert.equal(x.invoke('fake','Test Wolf','A1234').status,'invalid')
 assert.equal(x.invoke(A,'Historical','A1234').status,'review')
 assert.equal(x.invoke(A,' old alias ','A1234').status,'review')
 assert.equal(x.invoke(A,'Historic only','A1234',{existingSnapshot:'true'}).status,'review')
 assert.equal(x.invoke(A,'Test Wolf','L1234').status,'review')
 assert.equal(x.created(),0)
 assert.equal(x.invoke(A,'Test Wolf','A1234').status,'registered')
 assert.equal(x.invoke(A,'Test Wolf','A1234',{existingSnapshot:'true'}).status,'registered')
 assert.equal(x.created(),1)
 assert.equal(x.triggers.length,1)
 assert.equal(x.invoke(A,'Different','A1234').status,'review')
 assert.equal(x.invoke(A,'Test Wolf','X1234').status,'review')
 assert.equal(x.invoke(B,'TEST WOLF','B1234').status,'review')
 assert.equal(x.invoke(C,'New Wolf','A1234').status,'review')
 assert.equal(x.created(),1)
 assert.equal(x.invoke(B,'New Wolf','B1234').status,'registered')
 assert.equal(x.created(),2)
 assert.equal(x.triggers.length,1)
 assert.ok(!JSON.stringify(x.props).includes('A1234'))
}
{
 const x=fixture();x.crash()
 assert.equal(x.invoke(A,'Interrupted','A1234').status,'unavailable')
 assert.equal(x.invoke(A,'Interrupted','A1234').status,'review')
 assert.equal(x.invoke(B,'Interrupted','B1234').status,'review')
 assert.equal(x.created(),1)
}
assert.deepEqual(validateCommunitySignup(A,{player:' New Wolf ',code:'a1234',id:B}),{id:A,player:'New Wolf',code:'A1234'})
assert.equal(validateCommunitySignup(A,{player:'__proto__',code:'A1234'}),null)
assert.equal(validateCommunitySignup(A,{player:'A\nB',code:'A1234'}),null)
assert.equal(validateCommunitySignup(A,{player:'Wolf',code:'no data'}),null)
assert.equal(communityConflict({id:A,player:'Wolf',links:{wolf:{userId:B}},registrations:[]}),true)
assert.equal(communityConflict({id:A,player:'Wolf',links:{other:{userId:A}},registrations:[]}),true)
assert.equal(communityConflict({id:A,player:'Wolf',links:{wolf:{metaId:'m'}},registrations:[]}),false)
assert.equal(communityConflict({id:A,player:'Wolf',links:{},registrations:[{name:'Wolf',userId:B}]}),true)
let body
const gateway=async (url,options)=>{body=options.body;return {ok:true,json:async()=>({success:true,status:'registered',player:'Wolf'})}}
assert.deepEqual(await requestCommunityRegistration({id:A,player:'Wolf',code:'A1234'},{apiUrl:'https://script.google.com/macros/s/fixture/exec',workerToken:'fixture',fetchObject:gateway}),{status:'registered',player:'Wolf'})
assert.equal(body.get('discordId'),A)
assert.equal(body.get('action'),'joinPortalCommunity')
await assert.rejects(requestCommunityRegistration({id:A,player:'Wolf',code:'A1234'},{apiUrl:'https://example.com/macros/s/fixture/exec',workerToken:'fixture',fetchObject:gateway}))
const folder=await mkdtemp(join(tmpdir(),'community-signup-'))
try{
 const file=join(folder,'codes.json')
 await writeFile(file,JSON.stringify([{key:'existing',code:'E1234'}]))
 const profiles=privateProfiles(file,Date.now,'')
 const cannot=async()=>{throw Error('must not invoke registration')}
 assert.equal((await profiles.claimNew('Other','E1234',cannot)).status,'review')
 assert.equal((await profiles.claimNew('Existing','X1234',cannot)).status,'review')
 assert.equal((await profiles.claimNew('Wolf','A1234',async()=>({status:'review'}))).status,'review')
 assert.equal(JSON.parse(await readFile(file)).length,1)
 const success=async()=>({status:'registered',player:'Wolf'})
 await profiles.claimNew('Wolf','A1234',success)
 await profiles.claimNew('Wolf','A1234',success)
 assert.deepEqual(JSON.parse(await readFile(file)),[{key:'existing',code:'E1234'},{key:'wolf',code:'A1234'}])
 assert.equal((await profiles.claimNew('Other','A1234',cannot)).status,'review')
}finally{await rm(folder,{recursive:true,force:true})}
// OAuth return path must use identify scope only; no guild-join permission.
const oauth=createPortalRegistration({clientId:'fixture',secret:'fixture-secret',player:async()=>null,summary:async()=>({}),register:async()=>{throw Error('no campaign signup')},joinServer:async()=>{throw Error('no guild join')}})
const req=Readable.from([JSON.stringify({returnPath:'/join'})]);Object.assign(req,{url:'/aurora-vii/portal?action=login',method:'POST',headers:{origin:PORTAL_ORIGIN,'content-type':'application/json'}})
let response
await oauth(req,{setHeader(){},writeHead(){},end(body){response=JSON.parse(body)}})
const auth=new URL(response.authorizeUrl)
assert.equal(auth.searchParams.get('scope'),'identify')
const worker=await readFile(new URL('../bot/portal-llh.mjs',import.meta.url),'utf8')
assert.ok(worker.includes('const account=session(req), id=account?.id'))
assert.ok(worker.includes("client.playerRatings.communityRegister(id,input)"))
const api=await readFile(new URL('../backend/API.gs',import.meta.url),'utf8')
assert.equal((api.match(/case "joinPortalCommunity":/g)||[]).length,1)
assert.ok(api.indexOf('case "joinPortalCommunity":')>api.indexOf('function handleApiPost'))
console.log('Community signup: unauthenticated rejection, new creation, idempotent retry, legacy/duplicate profiles and codes, interruption, private storage, identity-only OAuth, and authenticated session binding PASS')

// Exercise the actual worker enrollment functions against an isolated ledger.
// Synthetic Directory/Discord fixtures: no real player is linked or enrolled.
const {communityEnrollment,enrollCommunityAccount}=await import('../bot/community-registration.mjs')
const {verifiedPortalIdentities}=await import('../bot/verified-identities.mjs')
const {ratingKey}=await import('../shared/portal-elo.mjs')
const ratingsSource=await readFile(new URL('../bot/player-ratings.mjs',import.meta.url),'utf8')
const begin=ratingsSource.indexOf('  async function communityStatus(id)')
const end=ratingsSource.indexOf('    async communityReviewRequests(id)',begin)
assert.ok(begin>0&&end>begin)
const methods=ratingsSource.slice(begin,end)
const fixtureFactory=new Function('communityEnrollment','enrollCommunityAccount','communityConflict','validateCommunitySignup','verifiedPortalIdentities','communityKey','ratingKey',`
 return function(state,directory,registrations=[],backendResult={status:'review'},storeFailure=false){
  let guild={},dataIssue=false,linking=false,running=null,backendCalls=0,writeCalls=0
  const owner=()=>DUMMY_OWNER
  const DUMMY_OWNER='999999999999999999'
  const store={read:async()=>structuredClone(state),write:async next=>{if(storeFailure)throw Error('disk failure');Object.assign(state,structuredClone(next));writeCalls++}}
  const linkedPlayers=async()=>registrations
  const confirmedIdentities=async()=>verifiedPortalIdentities(directory,state.links,registrations)
  const validId=id=>/^\\d{17,20}$/.test(id||'')
  const profiles={claimNew:async(name,code,create)=>create()}
  const requestCommunityRegistration=async()=>{backendCalls++;return backendResult}
  const tick=()=>{},report={}
  ${methods}
    counters:()=>({backendCalls,writeCalls})
  }
 }
`)(communityEnrollment,enrollCommunityAccount,communityConflict,validateCommunitySignup,verifiedPortalIdentities,value=>ratingKey(value).replace(/\s+/g,' '),ratingKey)
{
 const initial={links:{alice:{userId:A,playerName:'Alice',metaId:'keep-me'}},deliveries:{},communityReviews:{[C]:{player:'Historical',requestedAt:'2026-12-20T00:00:00Z'}}}
 const state=structuredClone(initial)
 const roster=[{player:'Alice'},{player:'Historical'}]
 const f=fixtureFactory(state,roster)
 assert.equal((await f.communityStatus(A)).status,'linked')
 assert.equal((await f.communityStatus(C)).status,'enrolled')
 assert.equal(await f.hasCommunityEnrollment(C),true)
 assert.equal((await f.communityStatus(B)).status,'ready')
 assert.equal((await f.communityRegister(B,{player:'Alice',code:'A1234'})).status,'enrolled')
 assert.equal(await f.hasCommunityEnrollment(B),true)
 assert.deepEqual(state.links,initial.links)
 assert.equal(f.counters().backendCalls,0)
 assert.equal(verifiedPortalIdentities(roster,state.links).confirmed.some(p=>p.userId===B),false)
 assert.equal(verifiedPortalIdentities(roster,state.links).explicit.alice.userId,A)
 assert.equal((await f.communityStatus(B)).status,'enrolled')
 assert.equal((await f.communityRegister(C,{player:'Historical',code:'H1234'})).status,'enrolled')
 assert.equal(f.counters().backendCalls,1)
 assert.equal(state.communityReviews[C],undefined)
 assert.deepEqual(state.links,initial.links)
 assert.ok(!JSON.stringify(state).includes('A1234')&&!JSON.stringify(state).includes('H1234'))
 assert.deepEqual(state.communityEnrollments[C],{enrolledAt:'2026-12-20T00:00:00Z'})
 assert.equal((await f.communityRegister('not-a-discord-id',{player:'Alice',code:'A1234'})).status,'invalid')
 assert.equal(await f.hasCommunityEnrollment('not-a-discord-id'),false)
}
{
 const state={links:{},deliveries:{}},roster=[{player:'Existing'}]
 const f=fixtureFactory(state,roster,[],{status:'registered',player:'New Wolf'})
 assert.equal((await f.communityRegister(B,{player:'New Wolf',code:'A1234'})).status,'syncing')
 assert.equal(await f.hasCommunityEnrollment(B),true)
 assert.equal((await f.communityStatus(B)).status,'syncing')
 assert.equal((await f.communityRegister(B,{player:'New Wolf',code:'A1234'})).status,'syncing')
 assert.equal(f.counters().backendCalls,1)
 roster.push({player:'New Wolf'})
 assert.equal((await f.communityStatus(B)).status,'linked')
 assert.equal(verifiedPortalIdentities(roster,state.links).explicit['new wolf'].userId,B)
 assert.equal((await f.communityStatus(A)).status,'ready')
}
{
 // An interrupted new enrollment fails closed. No fake success is returned.
 const f=fixtureFactory({links:{},deliveries:{}},[{player:'Existing'}],[],{status:'review'},true)
 assert.equal((await f.communityRegister(B,{player:'Existing',code:'A1234'})).status,'unavailable')
 assert.equal(await f.hasCommunityEnrollment(B),false)
}
{
 // Run the HTTP authorization code itself with a previously enrolled account.
 // The early return on invalid input safely tests access without calls to AI.
 const workerSource=await readFile(new URL('../bot/portal-llh.mjs',import.meta.url),'utf8')
 const {timingSafeEqual,createHash}=await import('node:crypto')
 const serve=new Function('timingSafeEqual','createHash',workerSource
   .replace(/^import .*\n/gm,'').replace(/export (function|async function)/g,'$1')+'\nreturn serveLLH')(timingSafeEqual,createHash)
 const original=process.env.ARMY_INTELLIGENCE_WORKER_TOKEN
 process.env.ARMY_INTELLIGENCE_WORKER_TOKEN='fixture-worker-token'
 const fixtureClient={playerRatings:{isVerifiedPlayer:async id=>id===A,hasCommunityEnrollment:async id=>id===B,communityRegister:async()=>({status:'enrolled'})},users:{send:async()=>{throw Error('enrollment cannot notify Commissioner')}}}
 const guild={ownerId:A}
 const request=async(id,input)=>{
  const req=Readable.from([JSON.stringify(input)]);Object.assign(req,{method:'POST',headers:{authorization:'Bearer fixture-worker-token','x-helper-client':'fixture-identity-gate'}})
  const res={writeHead(code){this.status=code},end(body){this.body=JSON.parse(body)}}
  await serve(req,res,()=>id?{id}:null,fixtureClient,guild)
  return res
 }
 try{
  assert.deepEqual((await request(B,{action:'status'})).body,{verified:false,enrolled:true,signedIn:true})
  assert.equal((await request(B,{action:'ai',question:'x'})).status,400)
  assert.equal((await request(B,{action:'workspace-exchange',mode:'status'})).status,403)
  assert.equal((await request(B,{action:'workspace-admin-health'})).status,403)
  assert.equal((await request(C,{action:'ai',question:'x'})).status,403)
  assert.equal((await request(null,{action:'community-register',id:B,player:'Alice',code:'A1234'})).status,401)
  assert.equal((await request(B,{action:'community-register',id:A,player:'Alice',code:'A1234'})).body.status,'enrolled')
 }finally{if(original===undefined)delete process.env.ARMY_INTELLIGENCE_WORKER_TOKEN;else process.env.ARMY_INTELLIGENCE_WORKER_TOKEN=original}
}
{
 // Commissioner-only historical recovery can look up a nonmember globally.
 // Exercise the browser adapter without Discord networking.
 const source=await readFile(new URL('../bot/portal-workspace-actions.mjs',import.meta.url),'utf8')
 const build=new Function(source.replace(/^import .*\n/gm,'').replace(/export (class|async function)/g,'$1')+'\nreturn workspaceAction')()
 const nonmember={id:B,bot:false},member={user:{id:A,bot:false},permissions:{has:()=>true}}
 let lookups=[],linked=null
 const guild={id:'999999999999999999',ownerId:A,members:{fetch:async id=>{lookups.push(id);if(id!==A)throw Error('not a member');return member}}}
 const client={users:{fetch:async id=>id===B?nonmember:{id,bot:true}},playerRatings:{handler:async interaction=>{linked=interaction.options.getUser('account');await interaction.editReply('fixture');return true}}}
 const opts={matchmaking:()=>{},feedback:()=>{},inventory:()=>{},getArmySource:()=>{}}
 const input={action:'workspace-admin-ratings',mode:'link',player:'Historical',account:B,confirm:true}
 // The Commissioner env can be present on the worker; ensure synthetic owner.
 const original=process.env.LLR_COMMISSIONER_ID;process.env.LLR_COMMISSIONER_ID=A
 try{
  await build({input,id:A,verified:true,client,guild},opts)
  assert.deepEqual(lookups,[A])
  assert.deepEqual(linked,nonmember)
  await assert.rejects(build({input:{...input,account:C},id:A,verified:true,client,guild},opts),/valid human Discord account/)
  await assert.rejects(build({input:{...input,confirm:false},id:A,verified:true,client,guild},opts),/Confirm the exact/)
 }finally{if(original===undefined)delete process.env.LLR_COMMISSIONER_ID;else process.env.LLR_COMMISSIONER_ID=original}
}
console.log('Automatic Discord enrollment, legacy review migration, historical ownership isolation, new-player synchronization, write failure, HTTP access gates, and nonmember lookup PASS')
