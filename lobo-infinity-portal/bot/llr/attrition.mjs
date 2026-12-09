import {bestState} from './packages.mjs'
import {prepare,screen,fixedScore} from './engine.mjs'
import {surviving} from './teams.mjs'
const rnd=x=>Math.round(x*100)/100
const sum=a=>a.reduce((v,x)=>v+x,0)
export function scenario(army,state=bestState(army)){
 const {ms,start}=state,pool=ms.filter(m=>!m.peripheral),lt=pool.find(m=>m.lt)
 if(!lt||pool.filter(m=>m.lt).length!==1)throw Error('Expected one Lieutenant')
 function run(ids,leader=null,tacticalLink=false){
 const lost=ms.filter(m=>ids.includes(m.id)||ids.includes(m.parent)),gone=lost.map(m=>m.id)
 let left=ms.filter(m=>!gone.includes(m.id))
 const points=sum(left.map(m=>m.points)),retreat=points<=75
 const successor=!tacticalLink&&gone.includes(lt.id)&&!retreat?left.find(m=>m.has(/Chain of Command/)&&!m.hiddenState&&!m.isolated&&!m.nullState&&!m.offTable):null
 const lol=!tacticalLink&&(retreat||gone.includes(lt.id)&&!successor)
 const teams=start.teams.map(t=>surviving(t,gone,leader)).filter(Boolean)
 left=left.map(m=>{
 if(m===successor){
 const skills=m.skills.concat('Lieutenant'),text=m.text+'|Lieutenant'
 return {...m,lt:true,orders:m.orders.concat('LIEUTENANT'),skills,text,has:r=>r.test(text)}
 }
 if(!lol||!m.reg||m.skills.some(s=>/^(Warhorse|Veteran)$/.test(s)))return m
 return {...m,reg:false,lt:false,orders:m.orders.filter(k=>k!=='REGULAR'&&k!=='LIEUTENANT').concat('IRREGULAR')}
 })
 const x=fixedScore(left,army.chart,teams)
 return {ids,names:lost.map(m=>m.unitName+' #'+m.id),points,retreat,lol:!!lol,successor:successor?.unitName??null,total:x.total,delta:rnd(start.total-x.total),retained:rnd(100*x.total/start.total),scores:x.scores,orders:x.effective,regular:sum(x.counts),groups:x.counts,cards:x.coverage.length,lostCards:start.coverage.filter(c=>!x.coverage.includes(c)),lostVision:start.methods.filter(c=>!x.methods.includes(c)),specialists:new Set(left.filter(m=>m.specialist).map(m=>m.parent??m.id)).size,recovery:x.recovery.total,teams:teams.map(t=>[t.type,t.level,t.ids])}
 }
 return {pool,start,run,lt}
}
function* sets(ids,k,i=0,path=[]){
 if(!k){yield path;return}
 for(let j=i;j<=ids.length-k;j++)yield* sets(ids,k-1,j+1,path.concat(ids[j]))
}
export function evaluate(army){
 const {pool,start,run,lt}=scenario(army),ids=pool.map(m=>m.id),initial=run([]),stats={},singles=[]
 for(const k of [1,2,3,4,5]){
 const all=[]
 for(const set of sets(ids,k))all.push(run(set))
 all.sort((a,b)=>a.total-b.total)
 if(k===1)singles.push(...all)
 const mean=f=>rnd(sum(all.map(f))/all.length)
 stats[k]={n:all.length,score:mean(x=>x.total),retained:mean(x=>x.retained),orders:mean(x=>x.orders),regular:mean(x=>x.regular),cards:mean(x=>x.cards),recovery:mean(x=>x.recovery),specialists:mean(x=>x.specialists),lolPct:mean(x=>100*Number(x.lol)),retreatCount:all.filter(x=>x.retreat).length,low10:all[Math.ceil(all.length*.1)-1].total,median:all[Math.ceil(all.length*.5)-1].total,worst:all[0]}
 }
 const rank=start.guns.filter(x=>ids.includes(x.id)).map(x=>x.id)
 const providers=new Set(start.recovery.targets.flatMap(t=>[...t.routes,...t.states].map(x=>x.id)))
 const targeted={lieutenant:run([lt.id]),topTwo:run(rank.slice(0,2)),command:run(pool.filter(m=>m.lt||m.has(/Chain of Command/)).map(m=>m.id)),specialists:run(singles.filter(x=>pool.find(m=>m.id===x.ids[0]).specialist).sort((a,b)=>a.cards-b.cards).slice(0,2).flatMap(x=>x.ids)),providers:run([...providers])}
 const leaders=start.teams.flatMap(t=>t.ids.map(id=>run([id],id)))
 return {name:army.name,initial,stats,singles,leaders,targeted}
}
