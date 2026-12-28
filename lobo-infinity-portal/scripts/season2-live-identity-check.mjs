import {Readable} from 'node:stream'
import assert from 'node:assert/strict'
import {serveLLH} from '../bot/portal-llh.mjs'
import {createPortalRegistration,PORTAL_ORIGIN} from '../bot/aurora-portal-registration.mjs'
import {verifiedPortalIdentities,auditVerifiedPortalIdentities,explainProfileConflict,planAuroraMentionRepair} from '../bot/verified-identities.mjs'
import {AURORA_DISCORD_GUILD_ID} from '../shared/aurora-registration.mjs'
process.env.ARMY_INTELLIGENCE_WORKER_TOKEN='test-only-worker-token'
const one='123456789012345678',two='223456789012345678'
const roster=[{player:'Synthetic A'},{player:'Synthetic B'}]
let links=[{userId:one,playerName:'Synthetic A'},{userId:two,playerName:'Synthetic B'}]
let resolveCalls=0
const client={playerRatings:{
 async confirmedExchangePlayers(guild,options){assert.equal(guild,AURORA_DISCORD_GUILD_ID);assert.equal(options.requireReady,true);resolveCalls++;return verifiedPortalIdentities(roster,{},links).confirmed},
 async isVerifiedPlayer(){throw Error('Owner shortcut must not be used for own canonical identity')}
}}
async function req(id,body={action:'season2-my-identity',player:'Synthetic B',userId:two},token='test-only-worker-token'){
 const request=Readable.from([JSON.stringify(body)])
 request.method='POST';request.headers={authorization:'Bearer '+token,'x-helper-client':'test-ip'}
 let status,text
 const res={writeHead(s){status=s},end(t){text=t}}
 await serveLLH(request,res,()=>id?{id}:null,client,{ownerId:one,id:AURORA_DISCORD_GUILD_ID})
 return {status,data:JSON.parse(text)}
}
assert.deepEqual(await req(null),{status:200,data:{signedIn:false,verified:false}})
assert.equal(resolveCalls,0)
assert.deepEqual(await req(one),{status:200,data:{signedIn:true,verified:true,player:'Synthetic A'}})
assert.deepEqual(await req(two),{status:200,data:{signedIn:true,verified:true,player:'Synthetic B'}})
assert.equal((await req(one,undefined,'invalid')).status,403)
links=[]
assert.deepEqual(await req(one),{status:200,data:{signedIn:true,verified:false}})
links=[{userId:one,playerName:'Synthetic A'},{userId:one,playerName:'Synthetic B'}]
assert.deepEqual(await req(one),{status:200,data:{signedIn:true,verified:false}})
links=[{userId:one,playerName:'Synthetic A'},{userId:two,playerName:'Synthetic A'}]
assert.deepEqual(await req(one),{status:200,data:{signedIn:true,verified:false}})
assert.deepEqual(await req(two),{status:200,data:{signedIn:true,verified:false}})
const portal=createPortalRegistration({clientId:'fake',secret:'test-secret',player:async()=>null,summary:async()=>({}),joinServer:async()=>{throw Error('Login must not join')},register:async()=>{throw Error('Login must not register')},fetchObject:async url=>url.endsWith('/token')?{ok:true,json:async()=>({access_token:'fake-token',scope:'identify'})}:{ok:true,json:async()=>({id:one,username:'Synthetic'})}})
async function oauth(action,{method='GET',body,cookie='',query=''}={}){
 const request=Readable.from(body?[JSON.stringify(body)]:[]);request.method=method;request.url='/aurora-vii/portal?action='+action+query;request.headers={'content-type':'application/json',origin:PORTAL_ORIGIN,cookie}
 let status=200,text='',headers={}
 await portal(request,{setHeader(k,v){headers[k]=v},writeHead(s,h={}){status=s;Object.assign(headers,h)},end(v){text=v??''}})
 return {status,text,headers}
}
const returnPath='/event/event-league-season-2'
const start=await oauth('login',{method:'POST',body:{returnPath}})
const url=new URL(JSON.parse(start.text).authorizeUrl)
assert.equal(url.searchParams.get('scope'),'identify')
const state=url.searchParams.get('state'),callback=await oauth('callback',{cookie:'aurora_state='+state,query:'&state='+state+'&code=test'})
assert.equal(callback.headers.location,PORTAL_ORIGIN+returnPath+'?signup=verified')
assert(!callback.text.includes(one)&&!callback.text.includes('fake-token'))
console.log('PASS worker identity auth, own player only, forged caller fields ignored, owner shortcut disabled, unlinked and collision denied; Season2 identify-only OAuth exact return without join/registration.')

import proxy from '../api/aurora-signup.mjs'
const originalFetch=globalThis.fetch
async function proxyCallback(upstream){
 const headers={},res={statusCode:200,setHeader(key,value){headers[key]=value},status(code){this.statusCode=code;return this},send(body){this.body=body;return this},json(body){this.body=body;return this}}
 globalThis.fetch=async (url,options)=>{
  assert.equal(new URL(url).pathname,'/aurora-vii/portal')
  assert.equal(options.redirect,'manual')
  return {status:upstream.status,headers:{getSetCookie:()=>[upstream.headers['set-cookie']].flat().filter(Boolean),get:key=>upstream.headers[key]??null},text:async()=>upstream.text}
 }
 try {await proxy({method:'GET',url:'/api/aurora-signup?action=callback',headers:{}},res)}
 finally {globalThis.fetch=originalFetch}
 return {status:res.statusCode,headers,body:res.body}
}
const redirected=await proxyCallback(callback)
assert.equal(redirected.status,callback.status)
assert.equal(redirected.headers.location,PORTAL_ORIGIN+returnPath+'?signup=verified')
assert.deepEqual(redirected.headers['set-cookie'],[callback.headers['set-cookie']].flat())
const cancelledStart=await oauth('login',{method:'POST',body:{returnPath}})
const cancelledState=new URL(JSON.parse(cancelledStart.text).authorizeUrl).searchParams.get('state')
const cancelled=await oauth('callback',{cookie:'aurora_state='+cancelledState,query:'&state='+cancelledState+'&error=access_denied'})
const cancelledProxy=await proxyCallback(cancelled)
assert.equal(cancelledProxy.status,cancelled.status)
assert.equal(cancelledProxy.headers.location,PORTAL_ORIGIN+returnPath+'?signup=cancelled')
for(const location of ['https://example.invalid/event/event-league-season-2',PORTAL_ORIGIN+'/event/event-league-season-2-other',PORTAL_ORIGIN+'/event/event-league-season-2/admin']){
 const rejected=await proxyCallback({...callback,headers:{...callback.headers,location}})
 assert.equal(rejected.status,503)
 assert.equal(rejected.headers.location,undefined)
}
console.log('PASS real worker callback through Vercel proxy: verified and cancelled Season2 redirect; cookies preserved, external and non-allowlisted destinations rejected.')

// Audit is read-only and owner-only. It checks exact expected account IDs, not
// roles, names alone or a generic verified-LLH enrollment.
const three='323456789012345678',four='423456789012345678'
const auditRoster=[...roster,{player:'Synthetic C'},{player:'Synthetic D'}]
const auditLinks=verifiedPortalIdentities(auditRoster,{'Synthetic A':{userId:one},'Synthetic C':{userId:three}},[{name:'Synthetic C',userId:four}])
const checkInput=[{player:'Synthetic A',account:one},{player:'Synthetic B',account:two},{player:'Synthetic C',account:three}]
assert.deepEqual(auditVerifiedPortalIdentities(auditRoster,auditLinks,checkInput),[
 {player:'Synthetic A',status:'verified'},{player:'Synthetic B',status:'unlinked'},{player:'Synthetic C',status:'conflict'}])
assert.equal(auditVerifiedPortalIdentities(auditRoster,auditLinks,[{player:'Synthetic A',account:two}])[0].status,'different-link')
assert.equal(auditVerifiedPortalIdentities(auditRoster,auditLinks,[{player:'Synthetic D',account:one}])[0].status,'different-link')
assert.equal(auditVerifiedPortalIdentities(auditRoster,auditLinks,[{player:'Not in directory',account:two}])[0].status,'not-in-directory')
assert.throws(()=>auditVerifiedPortalIdentities(auditRoster,auditLinks,[checkInput[0],checkInput[0]]),TypeError)
assert.throws(()=>auditVerifiedPortalIdentities(auditRoster,auditLinks,[{player:'Synthetic A',account:123}]),TypeError)
assert.throws(()=>auditVerifiedPortalIdentities(auditRoster,null,checkInput))
let auditCalls=0
client.playerRatings.auditProfileLinks=async(id,expected)=>{assert.equal(id,one);auditCalls++;return {snapshotId:'synthetic',results:auditVerifiedPortalIdentities(auditRoster,auditLinks,expected)}}
const auditRequest={action:'workspace-admin-profile-audit',players:checkInput,userId:one}
assert.equal((await req(null,auditRequest)).status,403)
assert.equal((await req(two,auditRequest)).status,403)
assert.equal(auditCalls,0)
const audited=await req(one,auditRequest)
assert.equal(audited.status,200)
assert.match(audited.data.summary,/1\/3 exact/)
assert.equal(audited.data.results.length,3)
assert(!JSON.stringify(audited).includes(one)&&!JSON.stringify(audited).includes(two)&&!JSON.stringify(audited).includes(three))
client.playerRatings.auditProfileLinks=async()=>{throw Error('unavailable')}
assert.equal((await req(one,auditRequest)).status,503)
client.playerRatings.confirmedExchangePlayers=async()=>{throw Error('unavailable')}
assert.equal((await req(one)).status,503)
console.log('PASS owner-only exact profile coverage, missing and conflict classification, no IDs returned, no false unlinked status on source failure.')

// Read-only diagnostic distinguishes actual registry origins and never emits IDs.
const diagRoster=[{player:'Synthetic A'},{player:'Synthetic C'},{player:'Unrelated'}]
const diagExplicit={'Synthetic A':{userId:one},'Unrelated':{userId:two}}
const diagRegs=[{name:'Synthetic C',userId:one,registrationSource:'top40'},{name:'Synthetic C',userId:three,registrationSource:'aurora'},{name:'Unrelated',userId:two,registrationSource:'aurora'}]
const diagPair={player:'Synthetic C',account:three}
assert.equal(auditVerifiedPortalIdentities(diagRoster,verifiedPortalIdentities(diagRoster,diagExplicit,diagRegs),[diagPair])[0].status,'conflict')
const details=explainProfileConflict(diagRoster,diagExplicit,diagRegs,diagPair)
assert.deepEqual(details,['Commissioner ratings link: Synthetic A (other account 1)','Top 40 notification link: Synthetic C (other account 1)','Aurora registration: Synthetic C (expected Discord account)'])
for(const id of [one,two,three])assert(!JSON.stringify(details).includes(id))
assert(!JSON.stringify(details).includes('Unrelated'))
const missing=explainProfileConflict(diagRoster,{},[{name:'Retired alias',userId:three,registrationSource:'top40'}],diagPair)
assert.deepEqual(missing,['Top 40 notification link: Retired alias (expected Discord account; not in canonical directory)'])
assert(explainProfileConflict([{player:'Synthetic C'},{player:'Synthetic C'}],{},[],diagPair)[0].includes('Duplicate canonical'))
const mismatch=explainProfileConflict(diagRoster,{'Synthetic C':{userId:three,playerName:'Synthetic A'}},[],diagPair)
assert.equal(mismatch.length,2)
assert(mismatch.every(line=>line.includes('stored name/key mismatch')))
console.log('PASS single-pair conflict diagnosis: source classification, connected component only, no IDs or unrelated profiles, mismatch and canonical duplicate checks.')

client.playerRatings.auditProfileLinks=async(id,expected)=>{
  assert.equal(id,one);assert.deepEqual(expected,[diagPair])
  return {snapshotId:'synthetic',results:[{player:diagPair.player,status:'conflict',details}]}
}
const singleAudit={action:'workspace-admin-profile-audit',players:[diagPair]}
assert.equal((await req(two,singleAudit)).status,403)
const diagnostic=await req(one,singleAudit)
assert.equal(diagnostic.status,200)
assert.match(diagnostic.data.results[0].content,/Top 40 notification link/)
assert.match(diagnostic.data.results[0].content,/Aurora registration/)
for(const account of [one,two,three])assert(!JSON.stringify(diagnostic).includes(account))
assert(!JSON.stringify(diagnostic).includes('Unrelated'))
console.log('PASS owner-only diagnostic rendering; no account IDs or unrelated profiles in response.')

const repairRoster=[{player:'Synthetic C'},{player:'Unrelated'}]
const proposedLinks={'synthetic c':{userId:three,playerName:'Synthetic C'},unrelated:{userId:two,playerName:'Unrelated'}}
const rawMention={userId:three,name:'<@'+three+'>',registrationSource:'aurora',faction:'pano'}
const repairPair={player:'Synthetic C',account:three}
const plan=planAuroraMentionRepair(repairRoster,proposedLinks,[rawMention],repairPair)
assert.deepEqual(plan,{userId:three,expectedName:rawMention.name,name:'Synthetic C'})
assert.equal(rawMention.name,'<@'+three+'>')
for(const bad of [
 {...rawMention,name:'<@'+one+'>'},
 {...rawMention,registrationSource:'top40'},
 {...rawMention,name:'Other actual claimant'},
 {...rawMention,playerName:'Other identity'}
])assert.equal(planAuroraMentionRepair(repairRoster,proposedLinks,[bad],repairPair),null)
assert.equal(planAuroraMentionRepair(repairRoster,proposedLinks,[rawMention,{name:'Synthetic C',userId:one,registrationSource:'top40'}],repairPair),null)
assert.equal(planAuroraMentionRepair(repairRoster,proposedLinks,[rawMention,{name:'Unrelated',userId:three,registrationSource:'top40'}],repairPair),null)
assert.equal(planAuroraMentionRepair([...repairRoster,{player:'Synthetic C'}],proposedLinks,[rawMention],repairPair),null)
assert.equal(planAuroraMentionRepair(repairRoster,proposedLinks,[rawMention],{...repairPair,player:'synthetic c'}),null)
console.log('PASS exact self-mention repair planning, denial of real claimants, duplicates, other registration types and unrelated ownership changes.')
