import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createListExchangeStore} from '../bot/list-exchange-store.mjs'
import {predict,settle,dashboard} from '../bot/llr/private.mjs'
import {calculate} from '../bot/llr/run.mjs'
import {briefSummary} from '../bot/response-details.mjs'
import {gunzipSync} from 'node:zlib'
const {db}=JSON.parse(gunzipSync(Buffer.from(await readFile(new URL('../bot/llr/catalog.b64',import.meta.url),'utf8'),'base64')))
for(const [id,key,cost] of [[801,'1940.1.2',33],[404,'1546.1.1',60],[404,'1548.1.1',26]]) {
  assert.equal(db[id].models.find(m=>m.key===key)?.points,cost,`Army cost for ${id} / ${key}`)
}
const code='Zw9taWxpdGFyeS1vcmRlcnMJIDIgc2VyYXBogSwBAQEACgAoAQMAAACF0QEDAAAAHgECAAAAIgEBAAAAIgEBAAAAg6cBAgAAAIY0AQEAAAATAQEAAAAmAQEAAAAmAQIAAA=='
const start=Date.now()
const [rating,invalid]=await calculate([code,'QUJDRA=='],true)
assert.equal(rating.capability,(await import('../bot/llr/calibration.mjs')).percentile('Capability',rating.rawCapability))
assert.match(rating.views.capability.payload.content,/Lieutenant WIP \d+ · \d+\.\d% initiative vs WIP 13/)
assert.equal(rating.rawCapability,Math.round(rating.scores.reduce((a,b)=>a+b,0)*100)/100)
assert.equal((await calculate([code],{frozen:true}))[0].capability,67.36)
assert.equal(invalid.issue,'decode')
assert.ok(rating.views.missions.payload.embeds.some(e=>e.description.includes('The Dig')))
assert.ok(Object.values(rating.views).every(v=>v.payload.content.length<=2000))
const summary=briefSummary(null,{cards:[{name:'A',possible:true},{name:'B',possible:false}]},rating)
assert.match(summary,/1\/2 · Missing B/);assert.match(summary,/Active turn.*\n.*Top \d+%/)
assert.match(summary,/Reactive turn · ARO.*\n.*Top \d+%/)
assert.doesNotMatch(summary,/#\d+/)
assert.match(rating.rankText,/#\d+/)
assert.equal(rating.views.matchups.payload.embeds.map(e=>e.description).join('').match(/\n\d+\/100 ·/g).length,12)
assert.doesNotMatch(summary,/Matched rating|candidate|prediction/i)
const root=await mkdtemp(join(tmpdir(),'llr-')),file=join(root,'private.json')
const A='111111111111111111',B='222222222222222222',guildId='111111111111111112'
const context={time:1000,cutoff:new Date(900).toISOString(),snapshot:'test',people:new Map([['one',1500],['two',1600]]),results:new Map()}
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
 context.time=1350;context.cutoff=new Date(1300).toISOString()
 context.results.set(receipt.id,{date:'1969-12-31',player1:'Two',player2:'One',winner:'One',mission:'<img>',eventId:'cup'})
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
 context.results.set(row.report.id,{date:'1969-12-31',player1:'One',player2:'Two',winner:i%2?'Draw':'Two',mission:'The Dig'})
 x.games.push(row)
 }
 settle(x,context,2000);settle(x,context,2000)
 assert.deepEqual(x.reviews.map(r=>r.n),[50,100])
 assert.equal(x.reviews[1].table[0][3],50)
 assert.match(dashboard(x).content,/100 confirmed/)
 const bad=structuredClone(saved);delete bad.validation.outcome;bad.report.submittedAt=v.lockedAt
 settle({games:[bad]},context,2000);assert.ok(bad.validation.resultIssue)
 const result=context.results.get('portal:0')
 result.winner='One';settle(x,context,2000)
 assert.equal(x.games[0].validation.outcome.y,1)
 assert.equal(x.reviews[1].table[0][3],50)
 context.results.delete('portal:0');context.cutoff=new Date(1320).toISOString()
 settle(x,context,2000);assert.equal(x.reviews.length,1)
 assert.equal(x.games[0].validation.outcome,undefined)
 context.results.set('portal:0',{...result,date:'1969-12-30'})
 settle(x,context,2000);assert.match(x.games[0].validation.resultIssue,/date/)
 context.results.set('portal:0',result);settle(x,context,2000)
 assert.equal(x.reviews.length,2);assert.equal(settle(x,context,2000),false)
 assert.match((await predict(players,{...context,cutoff:'invalid'},1400,score)).issue,/cutoff/)
 console.log('PASS scoring, privacy, restart, timing, identity, checkpoints and summary',Date.now()-start,'ms')
}finally{await rm(root,{recursive:true,force:true})}
const live=briefSummary(null,null,null,[{unitName:'Kulak',rosterPosition:1,weapons:[{name:'Disco Baller'}]},{unitName:'Test',rosterPosition:2,equipment:['SymbioBomb'],hackingPrograms:['White Noise'],skills:['Impersonation (IMP-2)']}])
assert.match(live,/Disco Baller · Kulak/)
assert.match(live,/Mirrorball · Test/)
assert.match(live,/White Noise · Test/)
assert.match(live,/Superior Deployment\*\* Test/)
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
 const reply=await prepareInteractiveResponse(response,{requesterId:"test"}, {dir:d})
 const {capabilityLine}=await import('../bot/llr/calibration.mjs')
 assert.equal(capabilityLine(76.47),'🔷 **Capability 76.47/100 · Global top 34%**')
 assert.equal(reply.embeds[0].description.split('\n')[0],capabilityLine(rating.rawCapability))
 assert.ok(rating.views.capability.payload.content.startsWith(capabilityLine(rating.rawCapability)))
 assert.ok(reply.content.length<=2000)
 assert.ok(reply.files.every(f=>!f.name.endsWith('.json')))
 assert.ok(reply.components.length<=4&&reply.components.every(row=>row.components.length<=5))
 assert.equal(reply.embeds.length,3)
 assert.equal(reply.components.length,2)
 assert.equal(reply.files.length,0)
 assert.deepEqual(reply.components[0].components.map(b=>b.label),['Army List','Classifieds','Create ID Sheet','Copy Code'])
 const menu=reply.components[1].components[0]
 assert.equal(menu.type,3);assert.equal(menu.options.length,9)
 assert.ok(menu.options.some(o=>o.label==='Missions'))
 assert.ok(reply.embeds.reduce((n,e)=>n+e.title.length+e.description.length+(e.footer?.text.length||0),0)<=6000)
 for(const e of reply.embeds)assert.doesNotMatch(e.description,/undefined|NaN/)
 const tactical=reply.embeds[1].description, missions=reply.embeds[2].description
 assert.match(tactical,/Best matchup/)
 assert.equal(tactical.match(/Favorable ·|Balanced ·|Challenging ·/g)?.length,1)
 assert.match(missions,/Strongest mission\*\*/)
 assert.match(missions,/Weakest mission\*\*/)
 assert.equal(missions.match(/% of the score comes from/g)?.length,2)
 const allMissions=rating.views.missions.payload.embeds.flatMap(e=>[...e.description.matchAll(/\*\*[\d.]+ · (.*?)\*\*/g)].map(m=>m[1]))
 assert.ok(allMissions.length>2)
 assert.ok(rating.panels.missions.includes('**'+allMissions[0]+'**'))
 assert.ok(rating.panels.missions.includes('**'+allMissions.at(-1)+'**'))
 assert.ok(rating.panels.tactical.includes(rating.views.matchups.payload.embeds[0].description.split('\n')[0]))
 const {createDetailInteractionHandler}=await import('../bot/response-details.mjs')
 const handle=createDetailInteractionHandler({handlers:{},report:async x=>x,dir:d})
 for(const opt of menu.options){
  let out
  await handle({customId:menu.custom_id,values:[opt.value],isStringSelectMenu:()=>true,user:{id:'test'},client:{user:{id:'bot'}},message:{author:{id:'bot'}},deferReply:async p=>assert.equal(p.flags,64),editReply:async p=>{out=p}})
  assert.ok(out&&!out.content.includes('could not be loaded'),opt.value)
 }
 console.log('PASS owner check and compact response',reply.content.length,'characters',reply.components.length,'button rows')
}finally{await rm(d,{recursive:true,force:true})}

import {encodeArmyCode} from './infinity-army-encode.mjs'
import {snapshotMonitor} from '../bot/llr/refresh.mjs'
const bakunin=encodeArmyCode({sectorialId:503,sectorialSlug:'bakunin',combatGroups:[
 ['1931.2.4','1931.1.6','1931.3.1','1601.1.3','1605.1.1','422.1.4','412.1.1','410.1.1','426.1.1','403.1.1'],
 ['399.1.1','414.1.1','414.1.9','403.1.1','1762.1.4']
].map(group=>({members:group.map((k,i)=>{
 const [unitId,groupId,optionId]=k.split('.').map(Number)
 return {unitId,groupId,optionId,modifiers:unitId===1931&&i===0?[[{type:'skill',id:213}]]:[]}
})}))})
const [custom]=await calculate([bakunin],true)
assert.ok(Number.isFinite(custom.capability),custom.issue)
assert.match(custom.summary.join(' '),/White Noise/)
assert.match(custom.views.teams.payload.content,/DUO L1.*STIGMATON/)
assert.ok(!custom.linkedKeys.some(k=>k.startsWith('503:1605:')))
assert.ok(custom.linkedKeys.some(k=>k.startsWith('503:1762:')))
assert.equal(custom.summary.join('\n').split('\n').filter(x=>x.startsWith('STIGMATON')&&!x.includes('linked')).length,2)
assert.match(custom.summary.join(' '),/MORLOCK ×2/)
assert.match(custom.summary.join(' '),/ROUNDER .*linked/)
let requests=0
const snapshot={snapshotId:'same',sourceCutoff:new Date(100).toISOString()}
const monitor=snapshotMonitor({workerToken:'test',apiUrl:'test',logger:{},fetchObject:async(_,options)=>{
 requests++
 assert.equal(options.body.get('snapshots'),'[]')
 return {ok:true,json:async()=>({success:true,publication:{success:true,unchanged:true,current:snapshot,sourceCutoff:new Date(90000000).toISOString()}})}
}})
assert.ok(monitor(snapshot,90000001).stale)
await new Promise(resolve=>setImmediate(resolve))
assert.equal(monitor(snapshot,90000002).stale,false)
assert.ok(monitor({...snapshot,snapshotId:'other'},90000003).stale)
assert.equal(requests,1)
console.log('PASS Bakunin Team-Ops, White Noise and unchanged publication confirmation')

// A limited-use long-range option must not stand in for a dedicated gunner.
import {prepare, fixedScore} from '../bot/llr/engine.mjs'
import {assessTeam,reach} from '../bot/llr/effectiveness.mjs'
const example=prepare(['Rifle','Rifle','Panzerfaust','Heavy Machine Gun'].map((name,i)=>({
 id:i+1,key:String(i),group:1,unitName:'Fixture '+i,skills:i===1?['Chain of Command']:[],
 equipment:[],weapons:[{name}],orders:i===0?['LIEUTENANT','REGULAR']:['REGULAR'],hackingPrograms:[],
 w:1,arm:1,gun:[40,60],aro:[30,55],wip:12,points:15,cc:12
})))
const {initiativeChance,opening}=await import('../bot/llr/initiative.mjs')
assert.equal(initiativeChance(13),.5)
assert.equal(initiativeChance(15),.59375)
assert.equal(opening(13,0,1).credit,0)
const checkLeader=(wip,level=0,groups=1)=>fixedScore(prepare(example.map((m,i)=>({...m,
 group:i===3?groups:1,wip:i?12:wip,skills:i||!level?m.skills:['Strategos L'+level]}))),{},[])
assert.ok(checkLeader(15).scores[7]>checkLeader(13).scores[7])
assert.equal(checkLeader(13,2).scores[7],checkLeader(13,1).scores[7])
assert.equal(checkLeader(13,2,2).scores[7],checkLeader(13,1,2).scores[7]+.25)
assert.equal(checkLeader(13,1).effective,checkLeader(13).effective+1)
assert.equal(checkLeader(13,2).effective,checkLeader(13,1).effective)
const testTeam={ids:[1,2,3],level:2,type:'CORE',converted:[]}
const weak=assessTeam(testTeam,example)
assert.ok(weak.sharedBackup && weak.notes.some(x=>x.includes('No sustained')))
assert.ok(reach(example[2])[3]<reach(example[3])[3])
const safe=assessTeam({...testTeam,ids:[1,3,4]},example)
assert.ok(!safe.sharedBackup && safe.parts[3]>weak.parts[3])
assert.equal(weak.weights.reduce((a,b)=>a+b),100)
const adjusted=fixedScore(example,{},[testTeam])
assert.ok(Math.abs(adjusted.guns.find(x=>x.id===1).q-(40+20*weak.score/100)/100)<1e-8)
assert.equal(adjusted.guns.find(x=>x.id===4).q,.4)
assert.equal(adjusted.components[7][0],.5)
assert.equal(fixedScore(example,{},[]).components[7][0],1)
const [built]=await calculate([code],{mission:'Hardlock'})
assert.equal(built.capability,rating.capability)
assert.ok(built.teams.length && built.teams.every(t=>t.effect.score>0 && t.effect.score<=100))
console.log('PASS Fireteam range, command, partial linked gains and builder parity')

for(const [type,size] of [['DUO',2],['HARIS',3],['CORE',5]]){
 for(const [expected,name,gun,aro] of [['Assault','Submachine Gun',95,15],['Defensive','Sniper Rifle',15,95],['Offensive','Heavy Machine Gun',95,15]]){
  const squad=Array.from({length:size},(_,i)=>({...example[0],id:i+1,key:String(i),lt:false,weapons:[{name}],gun:[gun,gun],aro:[aro,aro]}))
  const result=assessTeam({type,level:1,ids:squad.map(m=>m.id),converted:[]},squad)
  assert.deepEqual(Object.keys(result.ratings).sort(),['Assault','Complementary','Defensive','Offensive','Specialist','Support'])
  assert.equal(result.ratings.Specialist,0)
  assert.ok(result.role.startsWith(expected+' '),JSON.stringify(result.ratings))
  assert.ok(Object.values(result.ratings).every(v=>Number.isFinite(v)&&v>=0&&v<=100))
 }
}
console.log('PASS all six roles on Duo, Haris and Core, including assault and defensive winners')

const {percentile,population}=await import('../bot/llr/calibration.mjs')
const {plans:charts}=await import('../bot/llr/missions.mjs')
assert.equal(population,12609)
for(const name of new Set(['Capability','All Comers',...charts.flatMap(p=>[p[1],p[1].split(' · ')[0]])])){
 const ranks=Array.from({length:101},(_,i)=>percentile(name,i))
 assert.ok(ranks.every((v,i)=>v>=0 && v<=100 && (!i || v>=ranks[i-1])))
}
assert.equal(built.rating,percentile('Hardlock',built.rawRating))
assert.ok(rating.panels.missions.includes('global · Raw'))
assert.doesNotMatch(summary,/faction standing|sectorial standing/i)
assert.ok(percentile('Outbreak',78)>percentile('Akial Interference',85))
console.log('PASS global and mission calibration, including variant curves')
