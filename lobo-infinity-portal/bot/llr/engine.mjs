import {isHackable} from './hackability.mjs'
import {opening,strategosLevel} from './initiative.mjs'
import {workerData} from 'node:worker_threads'
import {assessTeam,linkedRating} from './effectiveness.mjs'
const legacy=workerData?.details?.frozen===true
import {recovery} from './recovery.mjs'
import {classify} from './archetypes.mjs'
import {assessInfListClassifieds as cards} from './cards.mjs'
import {surviving,enumerate,configurations,regroup,balance} from './teams.mjs'
const sum=a=>a.reduce((x,y)=>x+y,0),cap=(v,n=1)=>Math.max(0,Math.min(v,n)),round=x=>Math.round(x*100)/100
const top=(a,n=1)=>a.sort((a,b)=>b-a).slice(0,n)
const weighted=(values,weights)=>sum(weights.map((w,i)=>w*(values[i]??0)))
const depth=(count,weights)=>sum(weights.slice(0,count))
export const limits=[20,15,20,20,10,5,5,5]
export function prepare(raw){
 return raw.map(m=>{
 const text=[...m.skills,...m.equipment,...m.weapons.map(w=>w.name),...m.hackingPrograms].join('|')
 const has=r=>r.test(text),peripheral=has(/Peripheral/i)
 const parent=m.parent??null
 const roles=['Doctor','Paramedic','Engineer','Forward Observer','Chain of Command','Hacker','Specialist Operative'].filter(k=>m.skills.some(s=>s===k||s.startsWith(k+' ')))
 const specialist=roles.length>0&&(!peripheral||has(/Peripheral (Ancillary|Control|Synchronized)/))
 const vision=[/disco ?baller/i,/smoke grenades?\b(?! launcher)/i,/smoke grenade launcher/i,/eclipse grenade/i,/white noise|hacking device plus/i,/mirrorball|symbiobomb/i].flatMap((r,i)=>has(r)?[['Disco Baller','Smoke','Smoke launcher','Eclipse','White Noise','Mirrorball'][i]]:[])
 const hidden=has(/Hidden Deployment/i),cam=has(/Camouflage/i),net=/NETROD|IMETRON/.test(m.unitName)
 const base=Math.max(has(/Forward Deployment \+(20|8)/)?.5:has(/Forward Deployment/)?.25:0,has(/Infiltration (PH|ReRoll)/)?1:has(/Infiltration/)?.75:0,has(/Parachutist.*Dep\. Zone/)?1.25:has(/Parachutist/)?.75:0,has(/Combat Jump (\+3|Explosion)/)?1:has(/Combat Jump/)?.75:0,has(/Impersonation.*IMP-2/)?1.25:has(/Impersonation/)?1.5:0)
 const dep=net||peripheral?0:Math.max(base,.75*hidden)
 const mobility=has(/Super-Jump|Climbing Plus|Motorcycle/),dur=cap(((m.w||1)-1)*.35+m.arm*.05+.3*has(/No Wound|Dogged|Transmutation|Regeneration/)+.2*has(/Immunity ARM|Nanoscreen/))
 return {...m,reg:!peripheral&&m.orders.includes('REGULAR'),lt:m.orders.includes('LIEUTENANT'),text,has,parent,peripheral,vision,roles,specialist,hidden,cam,mobility,dur,dep}
 })
}
function sharedOrders(ms){
 return Math.max(0,ms.filter(m=>m.reg&&m.has(/G: Jumper/)).length-1)
}
function base(ms){
 const count=f=>ms.filter(f).length,n=r=>count(m=>m.has(r)),reg=count(m=>m.reg)-sharedOrders(ms),lie=sum(ms.filter(m=>m.lt).map(m=>m.has(/Lieutenant \+1 Order/)?2:1))
 const eligible=ms.filter(m=>!m.peripheral)
 const effective=reg+.65*eligible.filter(m=>!m.reg&&m.orders.includes('IRREGULAR')).length+.85*eligible.filter(m=>m.orders.includes('TACTICAL')||m.has(/Tactical Awareness/)).length+lie*(ms.some(m=>m.lt&&m.has(/Strategos/))?1:n(/\bNCO\b/)?.9:0)
 const deck=cards(ms).cards,coverage=deck.filter(c=>c.possible).map(c=>c.name),spec=[...new Map(ms.filter(m=>m.specialist).sort((a,b)=>a.wip-b.wip).map(m=>[m.parent??m.id,m])).values()],roles=ms.filter(m=>m.specialist).flatMap(m=>m.roles),unique=[...new Set(roles)]
 const backups=deck.filter(c=>new Set(c.eligibleModels.map(m=>m.parent??m.id)).size>=2).length
 const mission=[8*coverage.length/deck.length,3*backups/deck.length,cap(unique.length*.75,3),depth(spec.length,[1,.75,.55,.4,.2,.1]),sum(top(spec.map(m=>cap((m.wip-10)/5)),3))]
 const sources=ms.filter(m=>m.vision.length),methods=[...new Set(sources.flatMap(m=>m.vision))]
 const vision=[depth(sources.length,[2,.75,.25]),depth(new Set(methods.map(x=>x.startsWith('Smoke')?'Smoke':x)).size,[0,1,.5,.5])]
 if(!legacy)vision.splice(0,2,depth(sources.length,[2.25,1,.25]),depth(new Set(methods.map(x=>x.startsWith('Smoke')?'Smoke':x)).size,[0,1.5]))
 const combatants=ms.filter(m=>!m.ancillary),cc=combatants.map(m=>cap((m.melee??(m.cc-12)*6)/100))
 const assault=combatants.map((m,i)=>({m,skill:cc[i],template:m.has(/Chain Rifle|Chain-colt|Pulzar|Nanopulser|Flamethrower|Riotstopper|E\/Marat|Zapper/)}))
 const close=[weighted(top(cc,3),[3,1.5,.5]),depth(assault.filter(x=>x.template).length,[1,.6,.3,.1]),depth(assault.filter(x=>(x.skill>=.75||x.template)&&(x.m.mobility||x.m.has(/Berserk|Dodge \+/))).length,[1.5,1,.5])]
 if(!legacy){
  // Distinguish specialist assault profiles from incidental template coverage.
  const delivery=assault.map(({m,skill,template})=>{
   const access=cap(.2+.25*Number(m.mobility||m.fast)+.35*Math.min(1,m.dep)+.2*Number(m.cam||m.has(/Berserk|Dodge \+/))+.25*m.dur)
   return access*Math.max(skill,template ? .65 : 0)
  })
  close[0]=weighted(top(cc.map(q=>q**3),3),[2.5,1.5,1])
  close[2]=weighted(top(delivery,3),[1.5,1,.5])
 }
 const hackers=eligible.filter(m=>m.roles.includes('Hacker')||m.has(/Hacking Device/))
 const exposed=sum(eligible.map(m=>isHackable(m)?m.points*(m.has(/Firewall|ECM: Hacker|TinBot/)?.5:1):0))
 const hack=[depth(hackers.length,[1,.5,.25]),hackers.some(m=>m.has(/Trinity|Killer Hacking|Zero Pain/))?.75:0,hackers.length?depth(n(/Repeater|Pitcher/),[.5,.25,.15,.1]):0,1.5*cap(1-exposed/Math.max(1,sum(eligible.map(m=>m.points))))]
 const command=[+!!n(/Chain of Command|Mnemonica/),.75*!!n(/Counterintelligence/),.75*ms.some(m=>m.lt&&(m.cam||m.has(/Holomask/)||ms.some(x=>!x.lt&&x.unitName===m.unitName&&x.weapons[0]?.name===m.weapons[0]?.name))),.5*!!n(/Command Token/)]

 if(!legacy){
  const leader=eligible.find(m=>m.lt)
  if(leader)command.push(opening(leader.wip,strategosLevel(leader.skills),new Set(eligible.map(m=>m.group)).size).credit)
  command[1]=Math.max(command[1],leader?.has(/Strategos|Lieutenant \+1 Order/) ? .5 : 0)
  command[2]=Math.max(command[2],.75*(leader?.dur||0))
  command[3]=Math.max(command[3],eligible.some(m=>m.has(/\bNCO\b|Number 2/)) ? .35 : 0)
 }
 return {mission,close,vision,hack,command,coverage,methods,effective}
}

function rate(ms,chart,b,reserve,free=false,locked=null,continuing=[]){
 const all=locked??enumerate(ms,chart,free)
 for(const t of continuing)if(!all.some(x=>x.name===t.name&&x.type===t.type&&x.level===t.level&&x.ids.join()===t.ids.join()))all.push(t)
 let best,tries=0; const fixed=recovery(ms)
 const assessed=new Map()
 const evaluate=selection=>{
 const teams=legacy?selection:selection.map(t=>{
  if(!assessed.has(t))assessed.set(t,{...t,effect:assessTeam(t,ms)})
  return assessed.get(t)
 })
 tries++
 const plan=free?regroup(ms,teams):null
 if(free&&!plan)return
 const g=m=>plan?plan.group1.includes(m.id)?1:2:m.group
 const support=plan?recovery(ms,g):fixed
 const linked=new Map(teams.flatMap(t=>t.ids.map(id=>[id,t])))
 function ranked(k){return ms.filter(m=>!m.ancillary).map(m=>{
 const t=linked.get(m.id),solo=m[k][0]??0
 const gain=t?.level>=2&&m[k][1]!=null?linkedRating(m,k,t.level)-solo:0
 const v=solo+gain*(gain>0&&t?.effect?t.effect.score/100:1)
 return {id:m.id,q:cap(v/100),d:m.dur}
 }).sort((a,b)=>b.q-a.q||b.d-a.d||a.id-b.id)}
 const guns=ranked('gun'),aro=ranked('aro')
 const combat=(a,weights)=>sum(weights.map((w,i)=>w*(a[i]?.q||0)))
 // Rank durability independently so improving a fragile shooter's
 // attack cannot displace a tougher gun and reduce the army's score.
 const durability=(a,w)=>w*weighted(legacy?a.slice(0,3).map(x=>x.d*x.q):top(a.map(x=>x.d*x.q),3),[.5,.3,.2])
 const active=[combat(guns,[7,4,2.5,1.5]),durability(guns,3.5),support.total/2]
 const blockers=ms.filter(m=>m.has(/Mine\b|Mines\b|CrazyKoala|MadTrap|Drop Bear|Decoy|Camouflage/i))
 const reactive=[combat(aro,[5,3,1.5]),depth(blockers.length,[1.25,.75,.35,.15]),durability(aro,1.5),support.total/2]
 const converted=new Set(teams.flatMap(t=>t.converted))
 const effective=b.effective-.5*ms.filter(m=>m.ancillary).length+.35*(legacy?converted.size:sum(teams.map(t=>t.converted.length*t.effect.score/100)))+.35*ms.filter(m=>!m.peripheral&&m.orders.includes('IMPETUOUS')&&!linked.has(m.id)).length
 const counts=[1,2,3].filter(i=>i<=2||ms.some(m=>g(m)===i)).map(i=>ms.filter(m=>g(m)===i&&(m.reg||converted.has(m.id))).length-sharedOrders(ms.filter(m=>g(m)===i)))
 const deployment=new Map(ms.map(m=>[m.id,m.dep]))
 for(const t of teams)if(ms.some(m=>t.ids.includes(m.id)&&m.has(/Strategic Deployment/)))for(const id of t.ids)deployment.set(id,Math.max(.25*(legacy?1:t.effect.score/100),deployment.get(id)))
 const dep=weighted(top([...deployment.values()],ms.length),ms.map((_,i)=>i<3?1:i<6?.75:.5))
 const orders=[cap(effective*2/3,12),balance(...counts.slice().sort((a,b)=>b-a)),cap(dep,5)]
 if(!legacy){
  orders[0]=cap(effective*.75,12)
  orders[2]=cap(dep*1.25,5)
 }
 const command=[...b.command,reserve]
 if(teams.some(t=>t.effect?.sharedBackup))command[0]*=.5
 if(!legacy)command.push(cap(sum(command),5)-sum(command))
 const components=[active,reactive,orders,b.mission,b.close,b.vision,b.hack,command]
 const scores=components.map(a=>round(sum(a))),total=round(sum(scores))
 const tie=teams.reduce((s,t)=>s+t.level*t.ids.length*(legacy?1:(t.effect.score-45)/100),0)
 if(!best||total>best.total||total===best.total&&((plan?.moves.length||0)<best.moves.length||(plan?.moves.length||0)===best.moves.length&&tie>best.tie))
 best={total,recovery:support,scores,components:components.map(a=>a.map(round)),teams,tie,moves:plan?.moves||[],counts,effective:round(effective),guns,aro,coverage:b.coverage,methods:b.methods}
 }
 if(locked)evaluate(locked)
 else configurations(all,chart,evaluate)
 return {...best,tries}
}
export function analyze({models,chart,name},optimize=true){
 const ms=prepare(models),b=base(ms)
 const cuts=ms.map(m=>ms.filter(x=>x!==m&&x.parent!==m.id)),losses=cuts.map(base)
 const reserve=orderReserve(ms),current=rate(ms,chart,b,reserve)
 const removals=cuts.map((cut,i)=>{
 const gone=ms.filter(m=>!cut.includes(m)).map(m=>m.id)
 const survivors=current.teams.map(t=>surviving(t,gone)).filter(Boolean)
 const immediate=rate(cut,chart,losses[i],orderReserve(cut),false,survivors)
 const rebuilt=rate(cut,chart,losses[i],orderReserve(cut),false,null,survivors)
 const a=immediate.total>=rebuilt.total?immediate:rebuilt
 const leaderLoss=current.teams.map(t=>surviving(t,gone,ms[i].id)).filter(Boolean)
 const leaderTotal=leaderLoss.length===survivors.length?immediate.total:rate(cut,chart,losses[i],orderReserve(cut),false,leaderLoss).total
 return {leaderTotal,continuing:survivors,immediateTotal:immediate.total,rebuiltTotal:rebuilt.total,id:ms[i].id,name:ms[i].unitName,delta:round(current.total-a.total),lost:b.coverage.filter(k=>!a.coverage.includes(k)),lostVision:b.methods.filter(k=>!a.methods.includes(k)),lieutenant:ms[i].lt,successor:ms[i].lt&&cut.some(m=>m.has(/Chain of Command|Mnemonica/)),...a}
 }).sort((a,b)=>b.delta-a.delta)
 return {name,archetypes:classify(ms,current),current,legal:enumerate(ms,chart),optimized:optimize?[current,rate(ms,chart,b,reserve,true)].sort((x,y)=>y.total-x.total)[0]:null,removals}
}
function orderReserve(ms){
 const roles=[m=>m.gun[0]>=70,m=>m.aro[0]>=70,m=>m.vision.length,m=>m.roles.includes('Hacker')]
 const owners=roles.map(f=>new Set(ms.filter(f).map(m=>m.parent??m.id))).filter(s=>s.size)
 if(!owners.length)return 0
 return .5*owners.filter(s=>s.size>=2).length
}
export function screen({models,chart}){
 const ms=prepare(models)
 return rate(ms,chart,base(ms),orderReserve(ms))
}
export function fixedScore(ms,chart,teams){return rate(ms,chart,base(ms),orderReserve(ms),false,teams)}
