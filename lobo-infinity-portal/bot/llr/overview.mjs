import {percentile,standing} from './calibration.mjs'
import {assessTeam,explain,roleLine} from './effectiveness.mjs'
import {explainMatches,missionText,pages} from './presentation.mjs'
import {classify} from './archetypes.mjs'
import {enumerate} from './teams.mjs'
import {loadAroBenchmarkCatalog} from '../aro-catalog-store.mjs'

export function quantities(items){
 const counts=new Map()
 for(const s of items)counts.set(s,(counts.get(s)||0)+1)
 return Array.from(counts,([s,n])=>s+(n>1?' ×'+n:'')).join(', ')||'None'
}
const names=items=>quantities(items.map(m=>m.unitName))
const top=p=>'Top '+Math.max(1,Math.ceil(100-p))+'%'
const deploy=/Forward Deployment|Strategic Deployment|Parachutist|Combat Jump|Hidden Deployment|Impersonation/i
const methods={
 'Flash Pulse':/Flash Pulse/i,'Templates':/Chain Rifle|Chain-colt|Flamethrower|Nanopulser|Pulzar|Boarding Shotgun.*Template/i,
 'Deployables':/\bMines?\b|CrazyKoala|MadTrap|WildParrot/i,'Hacking':/Hacking Device|\bHacker\b/i,
 'Total Reaction':/Total Reaction/i,Neurocinetics:/Neurocinetics/i
}
function readiness(ms,r){
 const count=re=>ms.filter(m=>m.has(re)).length
 const depth=(re,n=2)=>Math.min(1,count(re)/n)
 const [fire,aro,tempo,mission,cc,vision,ew,command]=r.scores.map((s,i)=>s/[20,15,20,20,10,5,5,5][i])
 const tools={
  'active fire':fire,'ARO depth':aro,'orders':tempo,'specialists':mission,'assault':cc,'vision':vision,'electronic warfare':ew,'command':command,
  'armor counters':depth(/\bAP\b|\bK1\b|Panzerfaust|Missile Launcher|E\/M|D-Charges|Adhesive|Monofilament/i,3),
  'discovery':depth(/Sensor|Multispectral Visor|Discover \+/i),
  'templates':depth(methods.Templates,3),'area denial':depth(methods.Deployables),
  'hacking protection':depth(/Firewall|TinBot|Killer Hacking|Trinity|Zero Pain/i),
  'independent attackers':Math.min(1,ms.filter(m=>![3,4,5].includes(m.troopType)&&!m.has(/Hackable|Hacking Device|\bHacker\b/i)&&m.gun[0]>=65).length/2),
  'alternate routes':depth(/Super-Jump|Climbing Plus|Parachutist|Combat Jump|Infiltration|Impersonation/i),
  'visor counters':depth(/White Noise|Hacking Device Plus|Eclipse|Albedo|Sixth Sense/i),
  'repair and healing':depth(/Doctor|Engineer|Medikit|GizmoKit/i),
  'midfield pressure':depth(deploy,3)
 }
 const tests=[
 ['Heavy armor','armor counters','electronic warfare','assault','active fire'],
 ['Elite firepower','vision','alternate routes','active fire','ARO depth'],
 ['Camouflage saturation','discovery','templates','area denial','orders'],
 ['Hacking dominance','hacking protection','independent attackers','electronic warfare','repair and healing'],
 ['Impersonation','area denial','command','templates','discovery'],
 ['Smoke and MSV','visor counters','ARO depth','alternate routes','area denial'],
 ['Aggressive assault','templates','area denial','ARO depth','assault'],
 ['Defensive Fireteams','vision','alternate routes','active fire','midfield pressure'],
 ['Order efficiency','midfield pressure','area denial','ARO depth','orders'],
 ['Combined arms','active fire','ARO depth','specialists','orders'],
 ['Multiple TAGs','armor counters','electronic warfare','independent attackers','repair and healing'],
 ['Asymmetric warfare','command','templates','specialists','alternate routes']]
 return tests.map(([name,...keys])=>{
  keys.sort((a,b)=>tools[b]-tools[a])
  const score=Math.round(100*keys.reduce((s,k)=>s+tools[k],0)/keys.length)
  return {name,score,checks:keys.map(k=>[k,tools[k]]),reason:keys.map(k=>k+' '+Math.round(100*tools[k])).join(' · ')}
 }).sort((a,b)=>b.score-a.score)
}
export async function overview({army,best,options,fit,risk,plan,lookup,total}){
 const {ms,start:r}=best,core=ms.filter(m=>!m.peripheral&&!m.ancillary)
 const legal=enumerate(ms,army.chart).sort((a,b)=>b.level-a.level)
 const linked=new Set(legal.filter(t=>t.level>=2).flatMap(t=>t.ids))
 const catalog=await loadAroBenchmarkCatalog()
 const entries=new Map((catalog?.entries||[]).map(e=>[e.key,e.result.states]))
 const ratings=[...entries.values()].flat().map(s=>s.rating)
 const ranks=[]
 function leaders(k,label){
  const rows=core.filter(m=>Number.isFinite(m[k][0])).map(m=>{
   const [solo,bonus]=m[k],link=linked.has(m.id)&&Number.isFinite(bonus)
   const values=k==='gun'?m.ranks||lookup[m.combinedId]:m.aroRanks||['normal','fireteam'].map(id=>{
    const s=entries.get(m.combinedId)?.find(s=>s.id===id)
    return s?1+ratings.filter(x=>x>s.rating).length:null
   })
   const strength=link?bonus:solo
   return {key:m.combinedId+'-'+solo+'-'+strength,name:m.unitName,strength,
    text:top(solo)+(link?' solo / '+top(bonus)+' linked':''),
    rank:values?.[0]?'#'+values[0]+(link&&values[1]?' solo / #'+values[1]+' linked':''):''}
  }).sort((a,b)=>b.strength-a.strength)
  const unique=[...new Map(rows.map(x=>[x.key,x])).values()].slice(0,3)
  ranks.push('**'+label+' · global ranks out of '+(k==='gun'?total:ratings.length).toLocaleString('en-US')+' states**',...unique.map(x=>x.name+' '+(x.rank||x.text)))
  return '**'+label+' · global**\n'+unique.map(x=>x.name+' '+(rows.filter(y=>y.key===x.key).length>1?'×'+rows.filter(y=>y.key===x.key).length+' ':'')+'· '+x.text).join('\n')
 }
 const active=leaders('gun','Active turn'),reactive=leaders('aro','Reactive turn · ARO')
 const byId=id=>ms.find(m=>m.id===id)?.unitName||'Unknown'
 const member=id=>{
  const m=ms.find(m=>m.id===id)
  return byId(id)+(m?.lt?' (Lt)':m?.roles.includes('Chain of Command')?' (CoC)':m?.has(/\bNCO\b/)?' (NCO)':m?.roles.includes('Doctor')?' (Doctor)':'')
 }
 const team=t=>t.type+' L'+t.level+' · '+quantities(t.ids.map(member))
 const combos=[...new Set(legal.map(t=>{
  const e=assessTeam(t,ms)
  return team(t)+' · '+e.role+' '+e.score+'/100\n'+roleLine(e)
 }))]
 const concentrated=legal.find(t=>!r.teams.some(x=>x.type===t.type&&x.ids.join()===t.ids.join())&&t.ids.some(id=>ms.find(m=>m.id===id)?.lt)&&t.ids.some(id=>ms.find(m=>m.id===id)?.roles.includes('Chain of Command')))
 const caution=concentrated?'\n\n**Alternative with shared command risk**\n'+team(concentrated)+'\n'+explain({...concentrated,effect:assessTeam(concentrated,ms)}):''
 const archetypes=classify(ms,r).labels
 const orders=[...new Set(core.map(m=>m.group))].map(g=>{
  const group=core.filter(m=>m.group===g),converted=r.teams.flatMap(t=>t.converted||[])
  const values=[r.counts[g-1]||0,group.filter(m=>m.orders.includes('IRREGULAR')&&!converted.includes(m.id)).length,group.filter(m=>m.orders.includes('TACTICAL')||m.has(/Tactical Awareness/)).length,group.filter(m=>m.orders.includes('IMPETUOUS')&&!r.teams.some(t=>t.ids.includes(m.id))).length]
  return 'G'+g+' · '+values.map((n,i)=>n+' '+['regular','irregular','tactical','impetuous'][i]).filter((_,i)=>!i||values[i]).join(' · ')
 })
 const ancillary=options.find(o=>o.active.length===0)?.ms||ms
 const bots=[...new Map(options.flatMap(o=>o.ms.filter(m=>m.ancillary&&m.specialist)).map(m=>[m.id,m])).values()]
 const specialists=ancillary.filter(m=>m.specialist&&!m.ancillary)
 const vision=[...new Set(ms.flatMap(m=>m.vision))].map(v=>v+' · '+names(ms.filter(m=>m.vision.includes(v))))
 const def=Object.entries(methods).flatMap(([k,re])=>ms.some(m=>m.has(re))?[k+' · '+names(ms.filter(m=>m.has(re)))]:[])
 const lt=core.find(m=>m.lt),backup=core.filter(m=>m.has(/Chain of Command/i))
 const security=backup.length?'Chain of Command · '+names(backup):'No Chain of Command'
 const exposure=core.filter(m=>[3,4,5].includes(m.troopType)||m.has(/Hacker|Hackable/i))
 const cost=core.slice().sort((a,b)=>(b.packagePoints??b.points)-(a.packagePoints??a.points)).slice(0,2)
 const share=Math.round(100*cost.reduce((s,m)=>s+(m.packagePoints??m.points),0)/army.models.reduce((s,m)=>s+m.points,0))
 const cats=['Active fire','ARO','Orders and deployment','Specialists','Assault','Vision','Electronic warfare','Command'].map((name,i)=>({name,value:r.scores[i]/[20,15,20,20,10,5,5,5][i]})).sort((a,b)=>b.value-a.value)
 const match=readiness(core,r)
 const matchText=explainMatches(match,core,r,methods,deploy)
 const missions=missionText(fit)
 const strengths=cats.slice(0,2).map(x=>'• '+x.name+' · '+Math.round(x.value*100)+'% of available points')
 if(r.coverage.length===20)strengths.push('• All 20 Classifieds covered')
 if(vision.length>=2)strengths.push('• '+vision.length+' ways to control vision')
 const warnings=['• '+share+'% of points in '+names(cost),'• Lieutenant · '+(lt?.unitName||'Unknown')+' · '+security]
 if(!core.some(m=>m.has(deploy)))warnings.push('• No superior deployment')
 if(exposure.length)warnings.push('• '+exposure.length+' hackable profiles, including '+names(exposure.slice(0,2)))
 const panels={
  tactical:['**Strengths**',...strengths,'','**Vulnerabilities**',...warnings,'','**Best matchup**',matchText.intro,'','Explore analysis → Matchups for all 12 opponents.'].join('\n'),
  missions:missions.intro
 }
 const summary=[
  '**Capability** '+percentile('Capability',r.total).toFixed(2)+'/100 · '+standing(percentile('Capability',r.total))+' · Raw '+r.total.toFixed(2)+'/100\n'+(archetypes.slice(0,2).join(' · ')||'Mixed force'),
  '**Order economy**\n'+orders.join('\n'),active,reactive,
  '**Defensive tools** '+(def.map(x=>x.split(' · ')[0]).join(' · ')||'None identified'),
  '**Specialists** '+specialists.length+' · '+quantities(specialists.flatMap(m=>m.roles))+(bots.length?' · '+bots.length+' optional ancillary':''),
  '**Vision Control** '+(vision.join(' · ')||'None'),
  '**Superior Deployment** '+names(core.filter(m=>m.has(deploy))),
  '**Fireteams · modeled opening**\n'+(r.teams.map(t=>team(t)+' · '+t.effect.role+' '+t.effect.score+'/100').join('\n')||'No team selected')]
 const views={
  matchups:['Matchups','**Matchup readiness** · Four equal checks per opponent. Favorable ≥75 · Balanced 55–74 · Challenging <55. Scores estimate available tools, not win odds.',pages(matchText.all,0x347bc1)],
  missions:['Missions','**Mission fit** · Global percentiles by mission. Raw scores and component weights follow. Best ancillary choice per mission. Terrain and opposition can change the result.',pages(missions.all,0x8555bb)],
  teams:['Fireteams','**Modeled opening**\n'+(r.teams.map(t=>team(t)+' · '+t.bonuses.join(', ')+'\n'+explain(t)).join('\n\n')||'No team selected')+caution+'\n\n**Available combinations · '+combos.length+'**\n'+(combos.join('\n')||'None')+'\n\nRange estimates use benchmark bands. Parentheses show role weights. Only positive linked gains are scaled. Alternatives may compete for members. Linked benchmarks require L2 or higher. Deploying an ancillary removes its controller from the team.'],
  risks:['Vulnerabilities',['**Lieutenant** '+lt?.unitName+' · '+security,'Veteran · '+names(core.filter(m=>m.has(/\bVeteran\b/i))),'Hackable profiles · '+names(exposure),'Points concentration · '+names(cost)+' account for '+share+'%','Recovery · '+names(ms.filter(m=>m.has(/Doctor|Engineer|MediKit|GizmoKit|Tech Recovery|Technoorganic/i))),'Marker options · '+names(ms.filter(m=>m.has(/Camouflage|Hidden Deployment|Impersonation|Holoprojector/i))),'**Defensive tools**',...def,'**Capability lost on removal**',...risk.map(([n,v])=>n+' · '+v.toFixed(1))].join('\n')],
  orders:['Orders',orders.join('\n')+'\nEffective orders · '+r.effective+'\nAncillary specialists · '+names(bots)+'\n'+(plan?.moves.length?'Proposed group 1 · '+quantities(plan.group1.map(byId))+'\nRemaining models in group 2.':'Retain submitted groups.')+'\n\n'+core.map(m=>'G'+m.group+' · '+m.unitName+' · '+m.orders.join(', ')+(m.has(/Tactical Awareness/)&&!m.orders.includes('TACTICAL')?' · Tactical Awareness':'')).join('\n')]
 }
 return {summary,panels,views,linkedKeys:core.filter(m=>linked.has(m.id)).map(m=>m.combinedId),rankText:ranks.join('\n')+'\nLinked figures show eligible alternatives in the modeled opening. Percentile bands round up. Exact ranks count benchmark states, including ties.'}
}
