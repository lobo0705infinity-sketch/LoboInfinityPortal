export function classify(raw,r){
 const ms=raw.filter(m=>!m.peripheral), n=f=>ms.filter(f).length, has=re=>n(m=>m.has(re))
 const linked=new Set(r.teams.filter(t=>t.level>=2).flatMap(t=>t.ids)),members=new Set(r.teams.flatMap(t=>t.ids))
 const rank=(m,k)=>m[k][+linked.has(m.id)]??m[k][0]
 const hi=ms.filter(m=>m.troopType===3),tags=ms.filter(m=>m.troopType===4)
 const delivery=n(m=>m.mobility||m.dep||m.vision.length)
 const specialists=raw.filter(m=>m.specialist)
 const tests={
 'Premium conventional firepower':[n(m=>m.troopType!==4&&rank(m,'gun')>=90),2],
 'Heavy infantry':[hi.length,6,hi.reduce((v,m)=>v+m.points,0),150],
 'Premium TAG':[Math.max(0,...tags.map(m=>m.packagePoints??m.points)),75],
 'Multiple TAGs':[tags.length,2],
 'Defensive Fireteam':[Math.max(0,...r.teams.filter(t=>t.ids.length>=4).map(t=>n(m=>t.ids.includes(m.id)&&rank(m,'aro')>=80))),2],
 'Distributed ARO':[n(m=>!members.has(m.id)&&m.aro[0]>=75),4],
 'Camouflage saturation':[n(m=>m.cam),7],
 'Hidden Deployment':[n(m=>m.hidden),3],
 'Impersonation':[has(/Impersonation/i),2],
 'Airborne deployment':[n(m=>m.has(/Parachutist|Combat Jump/)&&! /NETROD|IMETRON/i.test(m.unitName)),3],
 'Midfield presence':[has(/Forward Deployment|Infiltration|Strategic Deployment/),5],
 'Hacking dominance':[n(m=>m.roles.includes('Hacker')),3,has(/Repeater|Pitcher/),4],
 'Guided':[has(/BS Attack [^|]*Guided/i),1,has(/Spotlight/i),1,has(/Repeater|Pitcher/),1],
 'Smoke and MSV':[n(m=>m.vision.some(x=>x.startsWith('Smoke'))),2,has(/Multispectral Visor L[23]/),2],
 'Mimetism saturation':[has(/Mimetism [^|]*[-−]6/),5],
 'Elite close combat':[n(m=>m.melee>90),3,delivery,1],
 'Disposable assault':[n(m=>m.points>0&&m.points<=15&&m.has(/Berserk|Martial Arts|Chain Rifle|Chain-colt|Flamethrower|Nanopulser/)),5],
 'Order efficiency':[r.effective,17],
 'Resilient assault':[n(m=>m.dur>=.5&&(m.mobility||m.dep||m.melee>=75)),3],
 'Specialist depth':[new Set(specialists.map(m=>m.parent??m.id)).size,7,new Set(specialists.flatMap(m=>m.roles)).size,4]}
 const evidence=Object.fromEntries(Object.entries(tests).map(([key,a])=>[key,{actual:a.filter((_,i)=>!(i%2)),minimum:a.filter((_,i)=>i%2),match:a.every((v,i)=>i%2||v>=a[i+1])}]))
 return {labels:Object.keys(evidence).filter(k=>evidence[k].match),evidence}
}
export function aggregate(scores,frequency){
 const keys=Object.keys(scores)
 if(keys.length!==20)throw Error('Expected all 20 archetypes')
 let sum=0,w=0
 for(const k of keys){
 const a=['historical','optimized','extreme'].map(role=>scores[k][role]),f=frequency?frequency[k]:1
 if(!a.every(Number.isFinite)||!Number.isFinite(f)||f<0)throw Error('Incomplete '+k)
 sum+=f*a.reduce((x,y)=>x+y)/3;w+=f
 }
 if(!w)throw Error('Empty distribution')
 return sum/w
}
