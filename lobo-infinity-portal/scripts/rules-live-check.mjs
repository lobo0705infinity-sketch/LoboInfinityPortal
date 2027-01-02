import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {branchHead,createSync,compileFeed,liveRuling} from '../bot/rules-live.mjs'
import {loadRulesBenchmark} from '../bot/rules-benchmark.mjs'
const sha='a'.repeat(40)
const line=sha+' refs/heads/llh-live-rulings\n'
assert.equal(await branchHead(async(url,options)=>{
  assert.ok(options.body.includes('0014command=ls-refs'))
  return new Response((line.length+4).toString(16).padStart(4,'0')+line+'0000')
}),sha)
const dir=await mkdtemp(join(tmpdir(),'llh-approval-'))
const base=await loadRulesBenchmark(),original=JSON.stringify(base.entries)
const question='Can a reacting model use this test item without sight of the active enemy?'
const event={revision:1,id:'live-test-case',action:'approve',rules:'5.3',scope:'CORE',questions:[question],answer:'No. Test only.',conclusion:'NO',citations:[{sourceId:'infinity-rules-n5.3',section:'Traits',url:'https://infinitythewiki.com/Traits'}]}
const doc=(...events)=>({schema:1,events})
let input=doc(event),checks=0,fail=false
const sync=createSync({dir,head:async()=>'',base:base.entries,log:()=>{},fetcher:async()=>new Response(JSON.stringify(input)),verify:async e=>{
  checks++
  assert.equal(liveRuling(e.questions[0]).answer,e.answer)
  if(fail)throw Error('route')
}})
try{
  await sync.poll()
  assert.equal(checks,1)
  assert.equal(base.live(question.toUpperCase().slice(0,-1),false).answer,event.answer)
  assert.equal(base.live(question.replace('without','with')),null)
  assert.equal(base.live(question.replace('without','without +3')),null)
  const next={...event,revision:2,previous:1,answer:'No. Updated test.'}
  for(const bad of [doc(),doc({...event,answer:'No. Rewritten.'}),doc(event,{...next,questions:['Different test']}),doc(event,{...next,previous:0}),doc(event,{...next,citations:[]}),doc(event,{...next,scope:'ITS18'}),doc(event,{...next,id:'live-conflict',previous:0})]){
    input=bad
    await sync.poll()
    assert.equal(liveRuling(question).revision,1)
  }
  assert.throws(()=>compileFeed(doc(event),[],[{matchedQuestion:question,id:'base'}]))
  input=doc(event,next)
  fail=true
  await sync.poll()
  assert.equal(liveRuling(question).revision,1)
  fail=false
  await sync.poll()
  assert.equal(liveRuling(question).revision,2)
  assert.deepEqual(JSON.parse(await readFile(join(dir,'live-v1.json'),'utf8')),input)
  input=doc(event,next,{action:'withdraw',id:event.id,previous:2,revision:3})
  await sync.poll()
  assert.equal(liveRuling(question),null)
  const its={...event,revision:4,id:'live-its-test',scope:'ITS18',citations:[{...event.citations[0],sourceId:'its-season-18'}]}
  input.events.push(its)
  await sync.poll()
  assert.equal(liveRuling(question,false),null)
  assert.equal(liveRuling(question,true).id,its.id)
  assert.equal(JSON.stringify(base.entries),original)
  console.log('LLH live routing passed, bundled entries unchanged:',base.entries.length,base.contentRevision)
}finally{await rm(dir,{recursive:true,force:true})}
