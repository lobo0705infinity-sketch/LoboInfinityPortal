import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createListExchangeStore} from '../bot/list-exchange-store.mjs'
import {predict,settle,dashboard} from '../bot/llr/private.mjs'
import {calculate} from '../bot/llr/run.mjs'
import {briefSummary} from '../bot/response-details.mjs'
const code='Zw9taWxpdGFyeS1vcmRlcnMJIDIgc2VyYXBogSwBAQEACgAoAQMAAACF0QEDAAAAHgECAAAAIgEBAAAAIgEBAAAAg6cBAgAAAIY0AQEAAAATAQEAAAAmAQEAAAAmAQIAAA=='
const start=Date.now()
const [rating,invalid]=await calculate([code,'QUJDRA=='],true)
assert.equal(rating.capability,67.36)
assert.equal(invalid.issue,'decode')
assert.ok(rating.views.missions.payload.content.includes('The Dig'))
assert.ok(Object.values(rating.views).every(v=>v.payload.content.length<=2000))
const summary=briefSummary(null,{cards:[{name:'A',possible:true},{name:'B',possible:false}]},rating)
assert.match(summary,/1\/2 · Missing B/);assert.match(summary,/Gunfighters.*#\d+/)
assert.doesNotMatch(summary,/Matched rating|candidate|prediction/i)
const root=await mkdtemp(join(tmpdir(),'llr-')),file=join(root,'private.json')
const A='111111111111111111',B='222222222222222222',guildId='111111111111111112'
const context={time:1000,snapshot:'test',people:new Map([['one',1500],['two',1600]]),results:new Map()}
const players=[{name:'One',armyCode:code},{name:'Two',armyCode:code}]
const score=async()=>[rating,{...rating,scores:rating.scores.map((v,i)=>i===1?v-1:v)}]
const projection=await predict(players,context,1001,score)
assert.ok(projection.candidate>projection.baseline)
assert.ok((await predict(players,context,999999,score)).issue)
assert.ok((await predict(players,null,1001,score)).issue)
let now=1100
try{
 const store=createListExchangeStore(file,{now:()=>now,predict:(p,t)=>predict(p,context,t,score)})
 const game=await store.create({guildId,userId:A,opponentId:B,name:'One',title:'test',armyCode:code})
 const locked=await store.join(game.code,B,guildId,'Two',code)
 assert.equal(locked.status,'locked');assert.equal(locked.opponent.armyCode,undefined)
 assert.doesNotMatch(JSON.stringify(locked),/candidate|baseline|validation|scores/)
 const read=async()=>JSON.parse(await readFile(file,'utf8'))
 assert.equal((await stat(file)).mode&0o777,0o600)
 const v=(await read()).games[0].validation
 assert.equal(v.candidate,projection.candidate)
 assert.equal(v.lockedAt,now)
 const restart=createListExchangeStore(file,{now:()=>++now})
 const receipt={id:'portal:21',code:game.code,submittedAt:1200,accepted:true,players:['Two','One']}
 now=1400
 await restart.reconcile([{...receipt,accepted:false}])
 await restart.validateResults(context)
 assert.equal((await read()).games[0].validation.outcome,undefined)
 await restart.reconcile([receipt])
 await restart.validateResults(context)
 assert.equal((await read()).games[0].validation.outcome,undefined)
 context.results.set(receipt.id,{player1:'Two',player2:'One',winner:'One',mission:'<img>',eventId:'cup'})
 await restart.validateResults(context)
 await restart.validateResults(context)
 const state=await read(),saved=state.games[0]
 assert.equal(saved.validation.outcome.y,1)
 assert.equal(saved.validation.candidate,v.candidate)
 const html=(await restart.validationReport()).files[0].attachment.toString()
 assert.doesNotMatch(html,/LLH-|<img>|One|Two|Zw9t/)
 const x={games:[]}
 for(let i=0;i<100;i++){
 const row=structuredClone(saved);delete row.validation.outcome;row.report.id='portal:'+i
 context.results.set(row.report.id,{player1:'One',player2:'Two',winner:i%2?'Draw':'Two',mission:'The Dig'})
 x.games.push(row)
 }
 settle(x,context,2000);settle(x,context,2000)
 assert.deepEqual(x.reviews.map(r=>r.n),[50,100])
 assert.equal(x.reviews[1].table[0][3],50)
 assert.match(dashboard(x).content,/100 confirmed/)
 const bad=structuredClone(saved);delete bad.validation.outcome;bad.report.submittedAt=v.lockedAt
 settle({games:[bad]},context,2000);assert.ok(bad.validation.issue)
 console.log('PASS scoring, privacy, restart, timing, identity, checkpoints and summary',Date.now()-start,'ms')
}finally{await rm(root,{recursive:true,force:true})}
const live=briefSummary(null,null,null,[{unitName:'Kulak',rosterPosition:1,weapons:[{name:'Disco Baller'}]},{unitName:'Test',rosterPosition:2,equipment:['SymbioBomb'],hackingPrograms:['White Noise'],skills:['Impersonation (IMP-2)']}])
assert.match(live,/Disco Baller · Kulak #1/)
assert.match(live,/Mirrorball · Test #2/)
assert.match(live,/White Noise · Test #2/)
assert.match(live,/Superior Deployment\*\* Test #2/)
const {createPlayerRatings}=await import('../bot/player-ratings.mjs')
const {AURORA_DISCORD_GUILD_ID}=await import('../shared/aurora-registration.mjs')
let calls=0
const ratings=createPlayerRatings({validationReport:async()=>{calls++;return {content:'private fixture'}}})
for(const id of ['other',process.env.LLR_COMMISSIONER_ID||'owner']){
 let response
 await ratings.handler({isChatInputCommand:()=>true,commandName:'ratings',guildId:AURORA_DISCORD_GUILD_ID,guild:{ownerId:'owner'},user:{id},memberPermissions:{has:()=>true},options:{getSubcommand:()=>'validation'},deferReply:async opts=>assert.ok(opts.ephemeral),editReply:async payload=>{response=payload}})
 assert.equal(response.content==='private fixture',id!=='other')
}
assert.equal(calls,1)
const {createInfListResponse}=await import('../bot/inf-list-command.mjs')
const {prepareInteractiveResponse}=await import('../bot/response-details.mjs')
const d=await mkdtemp(join(tmpdir(),'llr-response-'))
try{
 const response=await createInfListResponse({armyCode:code,render:async()=>({legality:{},officialArmyUrl:'https://example.org',readableImageBuffer:Buffer.from('sample'),classifiedCoverage:{cards:[],possible:0,total:0}})})
 const reply=await prepareInteractiveResponse(response,{}, {dir:d})
 assert.match(reply.content,/Capability\*\* 67.4/)
 assert.ok(reply.content.length<=2000)
 assert.ok(reply.files.every(f=>!f.name.endsWith('.json')))
 assert.ok(reply.components.length<=4&&reply.components.every(row=>row.components.length<=5))
 assert.ok(reply.components.flatMap(r=>r.components).some(c=>c.label==='Mission fit'))
 console.log('PASS owner check and compact response',reply.content.length,'characters',reply.components.length,'button rows')
}finally{await rm(d,{recursive:true,force:true})}
