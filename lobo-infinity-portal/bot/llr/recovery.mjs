const prob=n=>Math.min(1,Math.max(0,n/20))
const round=x=>Math.round(x*10000)/10000
function stat(label,n){
 const a=label.match(/(?:PH|WIP)\s*=\s*(\d+)/i),b=label.match(/(?:^|\s|\()\+([1-9])\b/)
 return a?+a[1]:n+(b?+b[1]:0)
}
export function recovery(ms,g=m=>m.group){
 const providers=ms.filter(m=>!m.peripheral).map(m=>({
 m,doctor:m.skills.find(s=>/^Doctor\b/i.test(s)),engineer:m.skills.find(s=>/^Engineer\b/i.test(s)),
 med:m.equipment.some(s=>/^MediKit\b/i.test(s)),giz:m.equipment.some(s=>/^GizmoKit\b/i.test(s))}))
 const targets=ms.map(t=>{
 const dual=t.has(/techn(?:o[- ]?)?organic/i),tech=t.has(/tech[- ]?recovery/i),remote=t.structure&&t.has(/Remote Presence/i)
 const tag=t.troopType===4?Math.max(0,...ms.filter(m=>m!==t&&g(m)===g(t)).map(m=>+(m.text.match(/TAGCom[^|]*GizmoKit\s*\(PH\+(\d+)/i)?.[1]||0))):0
 const kit=k=>prob(stat(t.skills.find(x=>x.toLowerCase().startsWith(k))||'',t.ph)+(k==='gizmokit'?tag:0))
 const routes=[],states=[]
 for(const {m,doctor,engineer,med,giz} of providers){
 if(m.id===t.id||m.id===t.parent)continue
 const servant=ms.some(s=>s!==t&&s.has(/Peripheral Servant/i)&&g(s)===g(m)&&(!s.parent||s.parent===m.id))
 function add(method,p,reroll=false,state=false){
 if(!Number.isFinite(p))return
 const skill=method==='Doctor'||method==='Engineer'
 const adjusted=p+(reroll?.5*p*(1-p):0)
 const value=adjusted*(skill&&servant?1.08:1)
 ;(state?states:routes).push({id:m.id,provider:m.unitName,method,p,withToken:reroll?round(1-(1-p)**2):null,servant:skill&&servant,value})
 }
 if(t.vita||dual){
 if(doctor)add('Doctor',prob(stat(doctor,m.wip)),t.cube)
 if(med)add('MediKit',kit('medikit'))
 }
 if(t.structure||dual){
 if(engineer)add('Engineer',prob(stat(engineer,m.wip)),remote)
 if(giz)add('GizmoKit',kit('gizmokit'))
 }
 if(engineer)add('Engineer',prob(stat(engineer,m.wip)),false,true)
 if(tech&&giz)add('Tech-Recovery',kit('gizmokit'),false,true)
 }
 function score(a){
 const values=[...new Map(a.sort((x,y)=>x.value-y.value).map(x=>[x.id,x.value])).values()].sort((x,y)=>y-x)
 return Math.min(1,(values[0]||0)+.15*(values[1]||0)+.05*(values[2]||0))
 }
 return {id:t.id,name:t.unitName,points:t.points,dual,tech,remote,tag,routes,states,revive:Math.min(1,score(routes)*(remote?1.15:1)),clear:score(states)}
 })
 const avg=k=>targets.reduce((s,t)=>s+t.points*t[k],0)/Math.max(1,targets.reduce((s,t)=>s+t.points,0))
 const revive=round(2.5*avg('revive')),clear=round(.5*avg('clear'))
 return {targets,revive,clear,total:round(revive+clear)}
}
