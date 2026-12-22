import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile,writeFile,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createRulesAnswerCache} from '../bot/rules-answer-cache.mjs'
import {verifiedPortalIdentities} from '../bot/verified-identities.mjs'
import {createListExchangeStore} from '../bot/list-exchange-store.mjs'
import {classifyExchangeDeliveryError,DELIVERY_BATCH_LIMIT,DELIVERY_ATTEMPT_LIMIT,deliveryBackoff} from '../bot/list-exchange-retry.mjs'
import {collectBotInventory} from '../bot/bot-inventory.mjs'
import {isPrivateAnalysis,stripPrivateFeedback} from '../bot/private-analysis-context.mjs'
import {createInfListInteractionHandler} from '../bot/inf-list-command.mjs'
const dir=await mkdtemp(join(tmpdir(),'llh-hardening-'))
const A='111111111111111111',B='222222222222222222',C='333333333333333333',guild='444444444444444444'
try{
  let now=1000
  const path=join(dir,'lists.json')
  const open=()=>createListExchangeStore(path,{now:()=>now})
  let store=open()
  const game=await store.create({userId:A,opponentId:B,guildId:guild,title:'test'})
  await store.submit(game.code,A,guild,'Alice','LIST-A')
  await store.submit(game.code,B,guild,'Bob','LIST-B')
  assert.equal((await store.deliveries()).length,0)
  await store.ready(game.code,A,guild);await store.ready(game.code,B,guild)
  await store.reconcile([{code:game.code,id:'receipt',players:['Alice','Bob'],accepted:true,submittedAt:now+1}])
  let receipt=await store.attempt(game.code,A)
  await store.deliveryFailed(game.code,A,receipt.attemptId,classifyExchangeDeliveryError({code:50007}))
  store=open()
  assert.equal(await store.attempt(game.code,A),null)
  assert.equal((await store.deliveries()).length,1)
  now+=86400000
  receipt=await store.attempt(game.code,A)
  assert.equal(receipt.attempts,2)
  await store.deliveryFailed(game.code,A,receipt.attemptId,classifyExchangeDeliveryError({code:10013}))
  now+=86400000
  assert.equal(await store.attempt(game.code,A),null)
  for(let i=1;i<=DELIVERY_ATTEMPT_LIMIT;i++){
    const x=await store.attempt(game.code,B);assert.equal(x.attempts,i)
    await store.deliveryFailed(game.code,B,x.attemptId,classifyExchangeDeliveryError(Error('unconfirmed')))
    now+=deliveryBackoff(i)
  }
  assert.equal(await store.attempt(game.code,B),null)
  assert.equal((await open().status(game.code,A,guild)).opponent.armyCode,'LIST-B')
  for(let i=0;i<10;i++){
    const g=await store.create({userId:A,opponentId:B,guildId:guild,title:'batch '+i})
    await store.submit(g.code,A,guild,'Alice','A');await store.submit(g.code,B,guild,'Bob','B')
    await store.ready(g.code,A,guild);await store.ready(g.code,B,guild)
    await store.reconcile([{code:g.code,id:'batch'+i,players:['Alice','Bob'],accepted:true,submittedAt:now+1}])
  }
  assert.equal((await store.deliveries({limit:100})).length,DELIVERY_BATCH_LIMIT)
  const players=['Alice','Bob','Charlie'].map(player=>({player}))
  const identity=verifiedPortalIdentities(players,{alice:{userId:A,playerName:'Alice'},charlie:{metaId:123}},[{name:'Bob',userId:B}])
  assert.deepEqual(identity.confirmed.map(x=>x.name).sort(),['Alice','Bob'])
  assert.equal(Object.keys(identity.explicit).length,1)
  assert.equal(verifiedPortalIdentities(players,{alice:{userId:A},bob:{userId:A}}).confirmed.length,0)
  assert.equal(verifiedPortalIdentities(players,{alice:{userId:A}},[{name:'Alice',userId:C}]).confirmed.length,0)
  assert.equal(verifiedPortalIdentities(players,{alias:{userId:A}},[{name:'Bob',userId:A}]).confirmed.length,0)
  assert.equal(isPrivateAnalysis({command:'list',inputs:[{name:'analyse'}]}),true)
  assert.equal(isPrivateAnalysis({command:'inf-list',publicApproved:true}),false)
  const redacted=stripPrivateFeedback({command:'inf-list',inputs:[{value:'LIST-A'}],output:{content:'LIST-B'},sourceMessageUrl:'private',reason:'Wrong army code LLH-ABCDEF1234567890'})
  assert.doesNotMatch(JSON.stringify(redacted),/LIST-A|LIST-B|ABCDEF1234567890/)
  for(const share of [false,true]){
    let deferred
    const handler=createInfListInteractionHandler({render:async()=>{throw Error('private error fixture')},logger:{error(){}}})
    await handler({commandName:'inf-list',guildId:guild,isChatInputCommand:()=>true,options:{getString:()=> 'QUJDRA==',getBoolean:n=>n==='share-public'&&share},deferReply:async x=>{deferred=x},editReply:async()=>{}})
    assert.equal(deferred?.flags,share?undefined:64)
  }
  const file=join(dir,'cache.json')
  const url='https://infinitythewiki.com/Mimetism'
  const request={question:'How does Mimetism work?',corpus:{contentRevision:'corpus-A',manifest:{sources:[{officialUrl:url}]}},modelResolution:{catalogRevision:'model-A'},cacheScope:'guild-test'}
  const index={contentRevision:'benchmark-A'}
  let calls=0
  const provider=async()=>{calls++;return {status:'OPENAI RULES ANSWER',answerSource:'PENDING_OPENAI',deepSeek:{answer:'Apply the listed modifier.',sources:[{url}]}}}
  const create=()=>createRulesAnswerCache({file,providerRevision:'test-policy',now:()=>now,ttlMs:1000,limit:5})
  let cache=create()
  await cache(request,index,provider)
  assert.equal(calls,1);assert.equal((await stat(file)).mode&0o777,0o600)
  assert.doesNotMatch(await readFile(file,'utf8'),/How does Mimetism|guild-test/)
  cache=create();await cache(request,index,provider);assert.equal(calls,1)
  assert.equal((await cache.stats()).hits,1)
  await cache({...request,cacheScope:'guild-other'},index,provider)
  await cache({...request,corpus:{...request.corpus,contentRevision:'corpus-B'}},index,provider)
  await cache(request,{contentRevision:'benchmark-B'},provider)
  await cache({...request,modelResolution:{catalogRevision:'model-B'}},index,provider)
  assert.equal(calls,5)
  now+=1001;await create()(request,index,provider);assert.equal(calls,6)
  const failure=async()=>{calls++;return {status:'ERROR'}}
  const failReq={...request,question:'Another rule?'}
  await cache(failReq,index,failure);await cache(failReq,index,failure);assert.equal(calls,8)
  const privateReq={...request,question:'My private list is secret'}
  await cache(privateReq,index,provider);await create()(privateReq,index,provider);assert.equal(calls,10)
  await writeFile(file,'broken JSON');await create()(request,index,provider);assert.equal(calls,11)
  const empty=new Map(),fixture={id:guild,name:'test',client:{user:{id:A}},members:{cache:empty,list:async()=>empty},roles:{fetch:async()=>empty},fetchWebhooks:async()=>empty,channels:{fetch:async()=>{throw Object.assign(Error('sensitive'),{code:50013})}}}
  const inventory=await collectBotInventory(fixture)
  const scan=inventory.checks.find(x=>x.source==='recent message sample')
  assert.equal(scan.complete,false);assert.equal(scan.totalTextChannels,null);assert.equal(scan.channelListComplete,false)
  assert.doesNotMatch(JSON.stringify(inventory),/sensitive/)
  console.log('PASS: bounded durable retries, release fallback, identity fail-closed, private sharing/redaction, versioned disk cache and incomplete inventory diagnostics.')
}finally{await rm(dir,{recursive:true,force:true})}
