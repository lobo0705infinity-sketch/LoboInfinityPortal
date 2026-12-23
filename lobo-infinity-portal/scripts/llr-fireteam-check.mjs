import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {screen,prepare,fixedScore} from '../bot/llr/engine.mjs'
import {enumerate,eligible} from '../bot/llr/teams.mjs'
import {linkedRating} from '../bot/llr/effectiveness.mjs'
const {db}=JSON.parse(gunzipSync(Buffer.from(readFileSync(new URL('../bot/llr/catalog.b64',import.meta.url),'utf8'),'base64')))
const a=db[202],chart=a.chart
let models='145.1.10 132.1.30 1869.1.1 145.1.8 135.1.7 51.1.3 198.1.3 125.1.3 146.2.1 1540.1.1 146.1.1 146.1.1 146.1.1 146.1.1 141.1.1'.split(' ').map((k,i)=>({...a.models.find(m=>m.key===k),id:i+1,group:i<5?1:2}))
let ms=prepare(models),all=enumerate(ms,chart)
const best=screen({models,chart})
function plan(sets){
 return fixedScore(ms,chart,sets.map(([type,ids])=>{
  const team=all.find(t=>t.type===type&&t.ids.join()===ids)
  assert.ok(team,ids)
  return team
 }))
}
const duo=['DUO','2,3']
const old=plan([duo,['HARIS','7,8,10'],['CORE','9,11,12,13']])
const alternative=plan([duo,['HARIS','6,7,8'],['CORE','9,10,11,12,13']])
assert.equal(best.total,alternative.total)
assert.ok(best.total>old.total)
assert.ok(best.teams.some(t=>t.type==='CORE'&&t.level===4&&t.ids.includes(10)))
console.log(best.total,old.total,best.teams.map(t=>[t.ids,t.level,t.effect.score]))
let teams=0,profiles=0
for(const faction of Object.values(db)){
 for(const m of faction.models){
  profiles++
  for(const key of ['gun','aro']){
   const base=m[key][1]??m[key][0]
   assert.equal(linkedRating(m,key,3),base)
   const upgraded=linkedRating(m,key,4)
   assert.equal(linkedRating(m,key,5),upgraded)
   if(base!=null)assert.ok(upgraded>=base&&upgraded<=100)
  }
 }
 // Smoke-test a small chart-derived pool, without asserting roster legality.
 const pool=faction.chart.teams.flatMap(t=>t.units.map(r=>faction.models.find(m=>eligible(m,r)))).filter(Boolean)
 const sample=[...new Set([...pool,...faction.models])].slice(0,8).map((m,id)=>({...m,id:id+1,group:1}))
 const result=screen({models:sample,chart:faction.chart})
 assert.ok(Number.isFinite(result.total))
 teams+=result.teams.length
}
console.log(Object.keys(db).length,profiles,teams)
