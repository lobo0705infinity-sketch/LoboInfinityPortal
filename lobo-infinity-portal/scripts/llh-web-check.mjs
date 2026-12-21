import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {serveLLH,notifyMiss} from '../bot/portal-llh.mjs'
import {webRuling} from '../bot/rules-desk.mjs'
process.env.ARMY_INTELLIGENCE_WORKER_TOKEN='test'
const sent=[]
const client={playerRatings:{isVerifiedPlayer:async id=>id==='linked'},users:{send:async(...a)=>sent.push(a)}}
async function request(action,id,token='test'){
  const req=Readable.from([JSON.stringify({action,verified:true,ai:true})])
  Object.assign(req,{method:'POST',headers:{authorization:'Bearer '+token}})
  let status,data
  await serveLLH(req,{writeHead:n=>status=n,end:s=>data=JSON.parse(s)},()=>({id}),client,{})
  return {status,data}
}
for(const id of [undefined,'unlinked'])for(const action of ['ai','build','choices','analyze'])assert.equal((await request(action,id)).status,403)
assert.equal((await request('status','linked','wrong')).status,403)
assert.equal((await request('status','linked')).data.verified,true)
let calls=0
const opts={guild:'test',question:'Example?',its:true,notify:()=>notifyMiss(client,{ownerId:'mock'},'Example?',true,false)}
const miss=({pending})=>pending('test',{},async()=>{calls++;return {status:'UNAVAILABLE'}})
assert.ok((await webRuling(miss,opts)).needsAI)
assert.equal(calls,0)
await webRuling(miss,{...opts,ai:true})
assert.equal(calls,1)
assert.equal(sent.length,1)
assert.ok(sent[0][1].content.includes('Example?'))
assert.deepEqual(sent[0][1].allowedMentions.parse,[])
assert.equal((await webRuling(async()=>({deepSeek:{answer:'Local'}}),{...opts,notify:assert.fail})).answer,'Local')
console.log('LLH web access, AI gate and private DM checks passed')
