import {Readable} from 'node:stream'
import assert from 'node:assert/strict'
import {serveLLH} from '../bot/portal-llh.mjs'
import {createPortalRegistration,PORTAL_ORIGIN} from '../bot/aurora-portal-registration.mjs'
import {verifiedPortalIdentities} from '../bot/verified-identities.mjs'
import {AURORA_DISCORD_GUILD_ID} from '../shared/aurora-registration.mjs'
process.env.ARMY_INTELLIGENCE_WORKER_TOKEN='test-only-worker-token'
const one='123456789012345678',two='223456789012345678'
const roster=[{player:'Synthetic A'},{player:'Synthetic B'}]
let links=[{userId:one,playerName:'Synthetic A'},{userId:two,playerName:'Synthetic B'}]
let resolveCalls=0
const client={playerRatings:{
 async confirmedExchangePlayers(guild){assert.equal(guild,AURORA_DISCORD_GUILD_ID);resolveCalls++;return verifiedPortalIdentities(roster,{},links).confirmed},
 async isVerifiedPlayer(){throw Error('Owner shortcut must not be used for own canonical identity')}
}}
async function req(id,body={action:'season2-my-identity',player:'Synthetic B',userId:two},token='test-only-worker-token'){
 const request=Readable.from([JSON.stringify(body)])
 request.method='POST';request.headers={authorization:'Bearer '+token,'x-helper-client':'test-ip'}
 let status,text
 const res={writeHead(s){status=s},end(t){text=t}}
 await serveLLH(request,res,()=>id?{id}:null,client,{ownerId:one})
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
