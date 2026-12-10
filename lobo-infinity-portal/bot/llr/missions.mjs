import {stagingLimit} from './geist.mjs'
import {outbreak} from './outbreak.mjs'
// Relative objective emphasis. Mutually exclusive branches use one shared weight.
export const plans=[
[43,'Akial Interference',{classified:8,tempo:2}],
[45,'Annihilation',{attack:4,survival:4,hunt:2}],
[46,'Area of Interest',{zones:3,hold:3,activate:3,classified:1}],
[47,'Battleground',{zones:2,hold:3,advance:5}],
[48,'B-Pong',{relocate:2,contest:3,console:3,classified:2}],
[50,'Corporate Appropriation',{carry:3,demolition:3,access:1,classified:3}],
[51,'Critical Intervention · Attack',{activate:1,pack:2,packSurvival:1,returnPack:2,room:2,attack:1,classified:1}],
[51,'Critical Intervention · Defend',{deny:4,room:3,attack:2,classified:1}],
[52,'Crossing Lines',{hold:6,zones:2,activate:2}],
[54,'Cutthroat',{attack:3,duel:3,ltKills:4}],
[55,'Data Harvest',{deepDelivery:2,roundDelivery:3,harvestDenial:2,sweep:1,classified:2}],
[57,'Double Bind · Encryption',{activate:6,attack:2,classified:2}],
[57,'Double Bind · Sabotage',{demolition:6,attack:2,classified:2}],
[57,'Double Bind · Secure Vector',{hold:6,attack:2,classified:2}],
[59,'Evacuation',{evacuate:6,classified:4}],
[60,'Hardlock',{contest:3,deny:1,activate:5,classified:1}],
[61,'Last Launch',{carry:2,extract:2,pressure:2,room:1,classified:3}],
[62,'Neutralization',{deliver:5,contest:3,classified:2}],
[64,'Outbreak',{scan:3,medical:2,escort:2,alpha:2,contest:1}],
[65,'Provisioning',{supply:4,carry:3,deny:2,classified:1}],
[66,'Superiority',{hold:6,activate:4}],
[67,'The Dig',{sequence:6,digTempo:1,activate:1,classified:2}],
[69,'Uplink Center',{activate:4,contest:2,contact:3,leadership:1}]]
const cap=x=>Math.min(1,Math.max(0,x)),sum=a=>a.reduce((a,b)=>a+b,0)
export const round=x=>Math.round(x*100)/100
export function stagedPoints(units){
 const possible=new Set([0])
 for(const m of units)if(m.points>0&&!m.has(/Combat Jump|Parachutist/))
  for(const n of [...possible])if(n+m.points<=75)possible.add(n+m.points)
 return Math.max(...possible)
}
export function features(pool,x,id,sd=true,variant=""){
 const units=pool.filter(m=>!m.peripheral),actors=pool.filter(m=>!m.has(/Peripheral Servant/)),spec=actors.filter(m=>m.specialist),ground=units.filter(m=>!m.has(/Combat Jump|Parachutist/)),civ=ground.filter(m=>![5,8].includes(m.troopType)&&!m.orders.includes('IMPETUOUS')&&!m.has(/Impetuous/))
 const limit=stagingLimit((variant||plans.find(p=>p[0]===id)[1]).toLowerCase().replace(/[^a-z]+/g,' '))
 // Preserve legal forward staging outside the exclusion strip. Crossing Lines
 // instead has a second deployment area with a 75-point allowance.
 const staging=m=>Math.min(limit,m.dep)
 const move=m=>cap(.38+.23*m.mobility+.19*m.fast+.12*m.cam+.32*staging(m))
 const reach=m=>.45*move(m)+.3*m.dur+.25*cap(m.wip/15)
 const depth=(arr,f,w=[.5,.3,.2])=>sum([...arr.reduce((a,m)=>a.set(m.parent??m.id,Math.max(a.get(m.parent??m.id)||0,f(m))),new Map()).values()].sort((a,b)=>b-a).slice(0,w.length).map((v,i)=>v*w[i]))
 const eligible=units.filter(m=>m.has(/D-Charges|\b(?:DA|EXP) CC Weapon/i))
 const med=spec.filter(m=>m.has(/Doctor|Paramedic|Specialist Operative/))
 const lt=units.find(m=>m.lt)||units.find(m=>m.unitName===x.successor)
 const [a,r,,mission,cc,v]=x.scores,attack=.65*a/20+.2*cc/10+.15*cap(x.orders/17)
 const tempo=.6*cap(x.orders/17)+.4*cap(x.regular/14)
 const skill=m=>cap(m.wip/15),button=m=>.52*skill(m)+.33*move(m)+.15*m.dur
 const activate=depth(spec,button),classified=.65*x.cards/20+.35*mission/20
 const baggage=units.filter(m=>m.has(/Baggage/)).length
 const baseZones=cap(sum(pool.map(m=>(m.points+20*m.has(/Baggage/))*(.4+.35*m.dur+.25*move(m))))/260)
 const zones=id===52?.8*baseZones+.2*stagedPoints(units)/75:baseZones
 const hold=.57*zones+.28*r/15+.15*tempo
 const access=depth(units,reach),carry=id===65?.7*access+.2*tempo+.1*cap(baggage/2):.8*access+.2*tempo
 const survival=.5*cap(x.points/300)+.3*depth(units,m=>m.dur)+.2*x.recovery/3
 const pressure=.6*attack+.4*depth(units,move)
 const deny=.6*r/15+.25*attack+.15*v/5
 const contest=.4*access+.35*deny+.25*tempo
 const extract=depth(spec,m=>.65*button(m)+.35*m.dur)
 const deliver=.5*activate+.4*carry+.1*cap(baggage/2)
 const demolition=depth(eligible,m=>.45*move(m)+.35*Math.max((m.melee||0)/100,m.has(/D-Charges/)?.75:0)+.2*m.dur,[.65,.35])
 const room=.45*cc/10+.35*depth(ground.filter(m=>![5,8].includes(m.troopType)),reach)+.2*deny
 const medical=depth(med,m=>button(m)*(m.has(/Doctor|Paramedic/)?1:.8),[.65,.35])
 const escort=depth(civ,m=>.55*move(m)+.25*skill(m)+.2*m.dur)
 const supply=depth(spec,m=>.65*cap(m.wip/20)+.35*move(m))
 const ltKills=lt?.55*Math.max(lt.gun[0],lt.melee||0)/100+.45*reach(lt):0
 const duel=.7*pressure+.3*(lt?.dur||0)
 const evacuate=depth(civ.filter(m=>m.specialist),button)
 const relocate=depth(spec,move,[.4,.35,.25])
 const console=.65*contest+.35*activate
 const contact=.55*contest+.45*depth(ground,m=>.6*move(m)+.4*m.dur)
 const pack=depth(spec,m=>.55*button(m)+.45*cap((m.wip-6+6*activate)/20))
 const packSurvival=depth(spec,m=>button(m)*(.55+.45*m.dur))
 const returnPack=depth(spec,m=>button(m)*(.4+.3*m.dur+.3*move(m)))
 const leadership=lt ? .45+.3*lt.dur+.15*(lt.cam||lt.has(/Holomask/))+.1*units.some(m=>m!==lt&&m.has(/Chain of Command/)):0
 if(id===64)return outbreak(actors,civ,move,contest,sd)
 const spread=depth(actors,m=>.78*move(m)+.22*m.dur,[.35,.3,.2,.15])
 const sequence=Math.sqrt(activate*spread),digTempo=.65*sequence+.35*tempo
 const transit=m=>cap(.38+.23*m.mobility+.19*m.fast+.32*Math.min(1,m.dep))
 const carriers=depth(actors,m=>cap(.65*transit(m)+.35*m.dur+.12*m.has(/Baggage/)))
 const disarm=depth(actors.filter(m=>m.roles.some(k=>['Hacker','Engineer'].includes(k))||m.has(/Deactivator/)),button,[.7,.3])
 const deepDelivery=activate**.3*carriers**.55*tempo**.15,roundDelivery=Math.sqrt(activate*carriers)*(.7+.3*tempo)
 const harvestDenial=.6*deny+.4*disarm,sweep=Math.min(roundDelivery,harvestDenial)
 return {deepDelivery,roundDelivery,harvestDenial,sweep,digTempo,attack,tempo,activate,classified,zones,hold,access,carry,survival,pressure,deny,contest,extract,deliver,demolition,room,medical,escort,supply,ltKills,duel,evacuate,relocate,console,contact,pack,packSurvival,returnPack,leadership,hunt:.7*pressure+.3*attack,advance:.5*zones+.3*depth(units,move)+.2*attack,scan:depth(med,button),sequence}
}
export function score(plan,f){
 const w=Object.entries(plan[2])
 return round(100*sum(w.map(([k,v])=>v*f[k]))/sum(w.map(([,v])=>v)))
}
