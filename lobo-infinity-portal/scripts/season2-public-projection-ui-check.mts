import assert from 'node:assert/strict'
import { makeDraw } from '../shared/season2-core.mjs'
import { validateSeason2Projection } from '../src/public/season2LeagueTypes.ts'
import type { Season2Draw, Season2Standing } from '../src/public/season2LeagueTypes.ts'

// Synthetic names and fake-but-structurally-valid reference URLs only.
// No requests are made to those URLs or to any production service.
const names=Object.fromEntries(['main','pga','pgb','pgc'].map(parent=>[parent,Array.from({length:10},(_,i)=>'Test '+parent+' '+String(i+1).padStart(2,'0'))]))
const roundOptions=Array.from({length:5},(_,r)=>{
 const missions=Array.from({length:2},(_,m)=>({id:`s18_test_${r}_${m}`,name:`Test mission ${r}-${m}`,url:`https://infinitygeist.com/mission/s18_test_${r}_${m}`}))
 const maps=missions.flatMap((m,i)=>Array.from({length:2},(_,j)=>({id:`map-${r}-${i}-${j}`,name:`Test map ${r}-${i}-${j}`,url:`https://lobo-infinity-portal.vercel.app/maps/test-map-${r}-${i}-${j}`,missionIds:[m.id],assignedMissionId:m.id})))
 return {missions,maps}
})
const draw=makeDraw(names,'synthetic-only-projection-test',{roundOptions,requireOptions:true}) as Season2Draw
delete draw.seed
const rows:Season2Standing[]=draw.players.map(p=>({...p,games:0,wins:0,losses:0,draws:0,tp:0,op:0,vp:0,rank:null,subdivisionRank:null}))
assert(validateSeason2Projection(draw,rows),'valid draw with omitted private seed')
const mutations: Array<(d:Season2Draw)=>void>=[
 d=>{d.rounds[1].id=d.rounds[0].id},
 d=>{d.fixtures[1].id=d.fixtures[0].id},
 d=>{d.fixtures[1].playerA=d.fixtures[0].playerA},
 d=>{d.rounds[0].maps[0].url='https://evil.example/'},
 d=>{d.rounds[0].maps.pop()},
 d=>{d.fixtures.find(f=>f.kind==='match')!.status='completed'},
 d=>{d.players[1].subdivision=d.players[1].subdivision==='A'?'B':'A'},
 d=>{delete (d.rounds[0] as Partial<Season2Draw['rounds'][number]>).maps},
]
for(const mutate of mutations){const changed=structuredClone(draw);mutate(changed);assert.equal(validateSeason2Projection(changed,rows),false)}
const fixture=draw.fixtures.find(f=>f.kind==='match')!
fixture.status='completed';fixture.resultId='123456'
assert(!validateSeason2Projection(draw,rows),'completed fixture accepted without matching standings')
for(const player of [fixture.playerA,fixture.playerB]){const r=rows.find(x=>x.id===player)!;r.games=1;r.draws=1;r.rank=1;r.subdivisionRank=1;r.tp=1;r.op=5;r.vp=100}
assert(validateSeason2Projection(draw,rows),'accepted result and matching standings')
const corrupt=structuredClone(draw);corrupt.fixtures.find(f=>f.kind==='match')!.resultId='not-a-game'
assert(!validateSeason2Projection(corrupt,rows))
console.log('PASS public projection: valid draw with private seed omitted; duplicate rounds/fixtures, repeated appearances, bad URL, missing map, improper assignment, incomplete result, malformed draw rejected; accepted completed result and standings verified.')
