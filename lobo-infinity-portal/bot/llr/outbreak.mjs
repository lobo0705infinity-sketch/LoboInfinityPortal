// Conditional on reaching the target. The WIP probability and access estimate stay separate.
export const bonus=m=>m.roles.includes('Doctor')||m.roles.includes('Paramedic')
export function wip(m,sd=true,mod=0){
 const p=Math.max(0,Math.min(1,(m.wip+mod)/20))
 return sd&&bonus(m)?1-(1-p)**2:p
}
export function outbreak(units,civ,move,contest,sd=true){
 const med=units.filter(m=>bonus(m)||m.roles.includes('Specialist Operative'))
 const best=(group,f,weights)=>group.map(f).sort((a,b)=>b-a).slice(0,weights.length).reduce((s,x,i)=>s+x*weights[i],0)
 const repeat=(group,f)=>best(group,f,[.75,.17,.08])
 const scan=repeat(med,m=>.7*wip(m,sd)+.2*move(m)+.1*m.dur)
 const direct=repeat(med,m=>.55*wip(m,sd)+.32*move(m)+.13*m.dur)
 const carry=m=>.45*wip(m,sd)+.4*move(m)+.15*m.dur
 const zone=best(civ,m=>carry(m)*(.5+.5*move(m)),[.5,.3,.2])
 const medical=Math.max(direct,zone)
 const escort=best(civ,carry,[.5,.3,.2])
 const alpha=Math.sqrt(medical*best(civ,m=>carry(m)*(.6+.4*m.dur),[.75,.25]))
 return {scan,medical,escort,alpha,contest:contest*Math.min(1,2*Math.max(medical,escort))}
}
