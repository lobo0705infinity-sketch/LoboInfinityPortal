import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {plans,score,features,stagedPoints} from '../bot/llr/missions.mjs'
import {wip} from '../bot/llr/outbreak.mjs'
import {missionPlan,missionScore} from '../bot/build-list-missions.mjs'
const reference=JSON.parse(readFileSync(new URL('./geist-s18-20261210.json',import.meta.url)))
const expected=['82','442','3331','235','2332','3313','1212211','4321','622','334','23212','622','622','622','64','3151','22213','532','32221','4321','64','6112','4231']
assert.equal(plans.length,23)
assert.equal(Object.keys(reference).length,20)
for(const [i,p] of plans.entries()){
 const name=p[1].split(' · ')[0],id='s18_'+name.toLowerCase().replace(/[^a-z]+/g,'_').replace('hardlock','hard_lock')
 assert.ok(reference[id],id)
 assert.equal(Object.values(p[2]).join(''),expected[i],name)
 assert.ok(missionPlan(name).verified)
 const zero=Object.fromEntries(Object.keys(p[2]).map(k=>[k,0]))
 for(const [k,v] of Object.entries(p[2]))assert.equal(score(p,{...zero,[k]:1}),10*v,name+' '+k)
}
const m={unitName:'test',id:1,points:35,has:()=>false,orders:[],roles:[],specialist:true,dep:1,mobility:0,fast:0,cam:0,dur:.5,wip:13,gun:[90],lt:true}
const x={scores:[12,12,0,15,7,3],cards:18,regular:12,orders:15,recovery:1,points:300}
const f=(id,o={},variant)=>features([{...m,...o}],x,id,true,variant)
for(const role of ['Forward Observer','Doctor','Paramedic','Specialist Operative','Engineer','Hacker','Chain of Command']){
 const a={roles:[role]}
 assert.equal(f(65,a).supply,f(65).supply)
 assert.equal(wip({...m,...a}),['Doctor','Paramedic'].includes(role)?1-(1-.65)**2:.65)
}
assert.equal(f(59,{specialist:false}).evacuate,0)
assert.equal(f(54,{lt:false}).ltKills,0)
assert.equal(f(48,{specialist:false}).relocate,0)
assert.equal(f(51,{},'Critical Intervention · Attack').access<f(51,{},'Critical Intervention · Defend').access,true)
for(const id of [48,50,52,57,62])assert.ok(f(id).access<f(65).access)
assert.equal(stagedPoints([m,{...m,points:40},{...m,points:76}]),75)
for(const n of ['Provisioning','Superiority']){
 const p=missionPlan(n),a={slots:1,specialist:true,engineer:true}
 assert.equal(missionScore([a],p),missionScore([{...a,engineer:false,hacker:true}],p))
}
console.log('PASS 20 missions, 23 scoring plans, isolated weights, eligibility, deployment and specialist modifiers')
