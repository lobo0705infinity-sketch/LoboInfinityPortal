import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Readable} from 'node:stream'
import {readArtifact} from './benchmark-artifacts.mjs'
import {decodeArmyCode} from './infinity-army-decode.mjs'
import {validateInfListLegality} from '../bot/inf-list-legality.mjs'
import {workspaceAction,WorkspaceError} from '../bot/portal-workspace-actions.mjs'
import {createListExchangeService} from '../bot/list-exchange.mjs'
import {createListExchangeStore} from '../bot/list-exchange-store.mjs'
import {createMatchmakingInteractionHandler} from '../bot/matchmaking-command.mjs'
import {serveLLH} from '../bot/portal-llh.mjs'
import {createPortalRegistration} from '../bot/aurora-portal-registration.mjs'

const A='111111111111111111', B='222222222222222222', C='333333333333333333', guildId='444444444444444444'
const army='gr8Kb3BlcmF0aW9ucwhGb3IgV29ya4EsAgEBAAUAhK0BAgAAhusBAgAAh2oBBQAAgkgBBgAAh1IBAQACAQAKAIJQAQEAAIJTAQEAAIJTAQEAADIBAQAAh28CAQAAh28CAQAAh28BAgAAh0YBAgAAglQBAQAAh2YBAgA='
const army2='Zw9taWxpdGFyeS1vcmRlcnMJIDIgc2VyYXBogSwBAQEACgAoAQMAAACF0QEDAAAAHgECAAAAIgEBAAAAIgEBAAAAg6cBAgAAAIY0AQEAAAATAQEAAAAmAQEAAAAmAQIAAA=='
const names={[A]:'Alice',[B]:'Bob',[C]:'Charlie'},verifiedUsers=new Set([A,B,C])
const members=new Map([A,B,C].map(id=>[id,{user:{id,username:names[id],bot:false},displayName:names[id],permissions:{has:()=>true}}]))
const guild={id:guildId,ownerId:A,name:'Fixture guild',members:{fetch:async id=>members.get(id)}}
const notifications=[]
const client={user:{id:'bot'},users:{fetch:async id=>({...members.get(id).user,createDM:async()=>({messages:{fetch:async()=>new Map()},send:async p=>{notifications.push({id,p});return{id:'fixture-'+notifications.length,createdTimestamp:Date.now()}}})})},playerRatings:{isVerifiedPlayer:async id=>verifiedUsers.has(id),publicSummary:()=>({status:'ready'})}}
const folder=await mkdtemp(join(tmpdir(),'portal-workspace-'))
const store=createListExchangeStore(join(folder,'private.json'))
client.listExchange=createListExchangeService({store,reports:{configured:true,load:async()=>[]},linkedPlayers:async()=>[{name:'Alice',userId:A},{name:'Bob',userId:B}],logger:{error(){}}})
const availability=[]
const matchmaking=createMatchmakingInteractionHandler({resolveChannel:async()=>({}),createStore:async()=>({load:async()=>availability,upsert:async r=>{availability.push(r)},remove:async id=>{const i=availability.findIndex(r=>r.userId===id);if(i<0)return false;availability.splice(i,1);return true}}),logger:{error(){}}})
const exec=(id,input,verified=true)=>workspaceAction({input,id,verified,client,guild},{matchmaking,feedback:async i=>{assert.equal(i.user.id,A);await i.editReply('Private fixture report');return true}})
const content=r=>r.results.map(x=>x.content).join(' ')
const token='synthetic-portal-worker-token';process.env.ARMY_INTELLIGENCE_WORKER_TOKEN=token
async function request(id,input,authenticated=true){
 const req=Readable.from([JSON.stringify(input)])
 Object.assign(req,{headers:{authorization:'Bearer '+(authenticated?token:'bad'),'x-helper-client':'fixture'},method:'POST'})
 const out={writeHead(code){this.status=code},end(data){this.value=JSON.parse(data)}}
 await serveLLH(req,out,()=>id?{id}:null,client,guild)
 return out
}
try{
 await assert.rejects(exec(A,{action:'workspace-exchange',mode:'create',title:'Fixture',opponent:B,code:army,confirm:true},false),WorkspaceError)
 await assert.rejects(exec(A,{action:'workspace-exchange',mode:'create',title:'Fixture',opponent:B,code:army,confirm:false}),/Confirm/)
 assert.equal(notifications.length,0)
 const create=await exec(A,{action:'workspace-exchange',mode:'create',title:'Synthetic game',opponent:B,code:army,confirm:true})
 const code=content(create).match(/LLH-[A-F0-9]{16}/)?.[0];assert.ok(code);assert.equal(notifications.length,1)
 assert.match(content(await exec(B,{action:'workspace-exchange',mode:'status'})),/Synthetic game/)
 assert.match(content(await exec(C,{action:'workspace-exchange',mode:'status',game:code})),/Only the two/)
 const joined=await exec(B,{action:'workspace-exchange',mode:'join',game:code,code:army2,confirm:true})
 assert.match(content(joined),/Both lists are locked/);assert.equal(notifications.length,2)
 const locked=await exec(A,{action:'workspace-exchange',mode:'status',game:code})
 assert.match(content(locked),/locked/)
 assert.ok(!JSON.stringify(locked).includes(army2))
 assert.equal(locked.results.flatMap(r=>r.files).length,0)
 await store.reconcile([{code,id:'portal:1',players:['Alice','Bob'],submittedAt:Date.now()+100,accepted:false}])
 assert.ok(!JSON.stringify(await exec(A,{action:'workspace-exchange',mode:'status',game:code})).includes(army2))
 await store.reconcile([{code,id:'portal:1',players:['Alice','Bob'],submittedAt:Date.now()+100,accepted:true}])
 const released=await exec(A,{action:'workspace-exchange',mode:'status',game:code})
 assert.equal(Buffer.from(released.results[0].files[0].data,'base64').toString(),army2)
 assert.equal((await exec(C,{action:'workspace-exchange',mode:'status',game:code})).results.flatMap(r=>r.files).length,0)
 const available=await exec(A,{action:'workspace-availability',mode:'set',weekday:'monday',start:'19:00',end:'22:00',timezone:'America/New_York',points:300,mention:false})
 assert.match(content(available),/Saved/);assert.equal(availability[0].userId,A)
 assert.match(content(await exec(A,{action:'workspace-availability',mode:'show'})),/Monday/i);assert.doesNotMatch(content(await exec(B,{action:'workspace-availability',mode:'show'})),/19:00/)
 await exec(A,{action:'workspace-availability',mode:'clear',weekday:'monday'})
 assert.equal(availability.length,0)
 await assert.rejects(exec(B,{action:'workspace-admin-reports'}),/Commissioner account required/)
 assert.match(content(await exec(A,{action:'workspace-admin-reports'})),/Private fixture report/)
 assert.equal((await request(B,{action:'workspace-admin-health'})).status,403)
 assert.equal((await request(null,{action:'workspace-tts',code:army})).status,403)
 assert.equal((await request(A,{action:'workspace-identify',code:army,externalConsent:false})).status,400)
 assert.equal((await request(A,{action:'workspace-admin-health'},false)).status,403)
 assert.equal((await request(A,{action:'workspace-admin-health'})).status,200)
 // OAuth route allowlist and minimum scope; no real network or callback.
 const portal=createPortalRegistration({clientId:'fixture',secret:'fixture-secret',player:async()=>null,summary:async()=>({factions:[]})})
 async function login(returnPath){
  const req=Readable.from([Buffer.from(JSON.stringify({returnPath}))])
  Object.assign(req,{url:'/?action=login',method:'POST',headers:{origin:'https://lobo-infinity-portal.vercel.app','content-type':'application/json'}})
  const res={setHeader(){},writeHead(status){this.status=status},end(body){this.body=JSON.parse(body)}}
  await portal(req,res)
  assert.equal(res.status,200);return new URL(res.body.authorizeUrl)
 }
 for(const p of ['/army-lab','/game-workspace','/scouting','/rules-missions','/commissioner/system/llh'])assert.equal((await login(p)).searchParams.get('scope'),'identify')
 assert.notEqual((await login('https://evil.example')).searchParams.get('scope'),'identify')
 const capture=await readArtifact(new URL('../data/infinity-army/benchmark-official-source.json.gz.b64',import.meta.url).pathname)
 const payload=capture.payloads.find(p=>p.url.endsWith('/502'))
 const getArmySource=async id=>{assert.equal(id,'502');return {faction:capture.metadata.factions.find(f=>Number(f.id)===502),payload,metadata:capture.metadata}}
 const random=await workspaceAction({input:{action:'workspace-random',faction:'502',points:150,swc:3},id:A,verified:true,client,guild},{getArmySource})
 assert.equal(validateInfListLegality({decoded:decodeArmyCode(random.lists[0].code),payload}).status,'legal')
 const ttsCode='gfYKY29ycmVnaWRvcgxORSBUb3VybmV5IDGBLAIBAQAJAIGlAQQAAACBpQEEAAAAh2gBCQAAAIEoAQEAAACGDwABAAAAgYsBBgAAAIGUAQEAAACBlAEDAAAAgRsBAQAAAgEABQCBqgEBAAAAgX8BAgAAAIdlAQEAAACBKAEKAAAAgZoBAQAA'
 const tts=await workspaceAction({input:{action:'workspace-tts',code:ttsCode},id:A,verified:true,client,guild},{getArmySource})
 const bag=JSON.parse(Buffer.from(tts.files.find(f=>f.name.endsWith('.json')).data,'base64'))
 assert.equal(bag.ObjectStates[0].ContainedObjects.length,18)
 const counters=await workspaceAction({input:{action:'workspace-counters',target:'102:25:1:7:1',army:'502',range:'32-40'},verified:false,client,guild})
 assert.ok(counters.results.length>0);assert.ok(counters.results.every(r=>r.bands.every(b=>b.range==='32-40')))
 console.log('PASS - random roster legality, private TTS export, exact ARO counter ranker')
 console.log('PASS - private game exchange synthetic creation, lock/release, unauthorized denial, same scheduling handler, explicit ID consent, commissioner security, bounded OAuth tool paths')
}finally{client.listExchange.stop();await rm(folder,{force:true,recursive:true})}
