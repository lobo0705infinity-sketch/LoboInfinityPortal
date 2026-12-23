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
