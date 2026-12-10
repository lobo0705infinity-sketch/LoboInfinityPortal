import {percentile} from './calibration.mjs'
const definitions={
 'Heavy armor':'Durable troops rely on armor to win exchanges.',
 'Elite firepower':'A few exceptional shooters dominate open lanes.',
 'Camouflage saturation':'Many markers hide threats and cost orders to reveal.',
 'Hacking dominance':'Hackers use repeaters to restrict movement and disable targets.',
 'Impersonation':'Disguised attackers start close to vulnerable troops.',
 'Smoke and MSV':'Visor-equipped shooters use smoke to limit return fire.',
 'Aggressive assault':'Fast attackers rush your deployment zone at close range.',
 'Defensive Fireteams':'Linked defenders cover lanes and slow your advance.',
 'Order efficiency':'Extra orders and coordinated movement stretch each turn.',
 'Combined arms':'A mix of shooters, specialists and support can switch plans.',
 'Multiple TAGs':'Several armored platforms threaten different lanes.',
 'Asymmetric warfare':'Indirect threats and surprise attacks bypass your best shooters.'
}
const times=(s,n)=>n>1?s+' ×'+n:s
const group=ms=>{
 const names=ms.map(m=>m.unitName)
 return [...new Set(names)].slice(0,3).map(n=>times(n,names.filter(x=>x===n).length)).join(', ').slice(0,75)
}
const band=n=>n>=75?'🟢 Favorable':n>=55?'🟡 Balanced':'🔴 Challenging'
const benefit={
 'active fire':'challenge exposed shooters','ARO depth':'make enemy advances cost orders',orders:'keep the group moving after early losses',specialists:'cover objectives if one specialist falls',assault:'fight at close range',vision:'screen an exposed crossing','electronic warfare':'pressure hackable targets',command:'protect the order pool',
 'armor counters':'threaten heavily armored targets',discovery:'help reveal markers',templates:'cover close approaches','area denial':'guard routes into your deployment zone','hacking protection':'counter hostile hacking','independent attackers':'operate outside the hacking fight','alternate routes':'approach from unexpected angles','visor counters':'contest visor-assisted attacks','repair and healing':'restore damaged or unconscious troops','midfield pressure':'start closer to key lanes'
}
const limits={
 'midfield pressure':'You have fewer ways to start near key lanes.',
 'alternate routes':'Limited alternate approaches can force you through watched lanes.',
 'independent attackers':'Few strong shooters can ignore the hacking network.',
 'area denial':'Few deployables cover routes around your ARO pieces.',
 'hacking protection':'Limited hacking protection leaves exposed targets dependent on support.',
 discovery:'Revealing markers can cost extra orders.',templates:'Close approaches have little template coverage.',
 'repair and healing':'Losing a key piece may leave few recovery options.',
 vision:'Crossing watched lanes may cost extra orders.',
 'armor counters':'Losing a single anti-armor option can leave you short of answers.'
}
export function explainMatches(match,ms,r,methods,deploy){
 const evidence={
  'armor counters':/\bAP\b|\bK1\b|Panzerfaust|Missile Launcher|E\/M|D-Charges|Adhesive|Monofilament/i,
  discovery:/Sensor|Multispectral Visor|Discover \+/i,templates:methods.Templates,'area denial':methods.Deployables,
  'hacking protection':/Firewall|TinBot|Killer Hacking|Trinity|Zero Pain/i,
  'alternate routes':/Super-Jump|Climbing Plus|Parachutist|Combat Jump|Infiltration|Impersonation/i,
  'visor counters':/White Noise|Hacking Device Plus|Eclipse|Albedo|Sixth Sense/i,
  'repair and healing':/Doctor|Engineer|Medikit|GizmoKit/i,'midfield pressure':deploy,
  'electronic warfare':/Hacker|Hacking Device|Repeater|Pitcher/i
 }
 const label={'active fire':'active shooting','ARO depth':'reactive fire',orders:'order economy',specialists:'objective play',assault:'close combat',vision:'vision control','electronic warfare':'hacking support',command:'command resilience','armor counters':'anti-armor options',discovery:'marker detection',templates:'template coverage','area denial':'deployable defenses','hacking protection':'hacking protection','independent attackers':'independent attackers','alternate routes':'alternate approaches','visor counters':'visor counters','repair and healing':'recovery','midfield pressure':'advanced deployment'}
 const providers=k=>{
  if(evidence[k])return ms.filter(m=>m.has(evidence[k]))
  if(k==='vision')return ms.filter(m=>m.vision.length)
  if(k==='specialists')return ms.filter(m=>m.specialist)
  if(k==='independent attackers')return ms.filter(m=>![3,4,5].includes(m.troopType)&&!m.has(/Hackable|Hacking Device|\bHacker\b/i)&&m.gun[0]>=65)
  if(k==='command')return ms.filter(m=>m.has(/Chain of Command|Veteran|Strategos/i))
  if(k==='orders')return ms.filter(m=>m.orders.includes('TACTICAL')||m.has(/Tactical Awareness|NCO/i))
  const stat=k==='active fire'?'gun':k==='ARO depth'?'aro':'melee'
  return [...ms].sort((a,b)=>(b[stat]?.[0]??b[stat]??0)-(a[stat]?.[0]??a[stat]??0)).slice(0,2)
 }
 const rows=match.map(({name,score,checks,reason})=>{
  const [strong,v]=checks[0],[weak,w]=checks.at(-1)
  const source=group(providers(strong))
  let why=v<.55?'Even your strongest check, '+label[strong]+', scores only '+Math.round(100*v)+'/100.':
   source?source+' can '+benefit[strong]+'.':'Your best check is '+label[strong]+' ('+Math.round(v*100)+'/100).'
  if(w<.75)why+=' '+(limits[weak]||'The weakest check is '+label[weak]+' ('+Math.round(w*100)+'/100).')
  else why+=' You also have strong '+label[checks[1][0]]+'.'
  return {name,score,reason,block:'**'+band(score)+' · '+name+'**\n*'+definitions[name]+'*\n'+why}
 })
 return {intro:rows[0]?.block??'',all:rows.map(x=>x.block+'\n'+x.score+'/100 · '+x.reason)}
}
const objectives={
 classified:'Classified coverage and specialist depth',tempo:'available orders',attack:'active fire and assault',survival:'durability and recovery',hunt:'mobile attack power',zones:'durable points in zones',hold:'holding ground under fire',activate:'specialist access and WIP',advance:'advancing into zones',carry:'moving objectives',contest:'contesting objectives',demolition:'delivering demolition tools',access:'reaching objectives',extract:'specialist extraction',room:'close-range room control',deny:'denying enemy access',ltKills:'Lieutenant attack potential',duel:'Lieutenant exchanges',evacuate:'specialists who can escort',relocate:'independent specialist movement',console:'console contact and activation',alpha:'escorting the stabilized Alpha',contact:'uncontested contact',pack:'Data Pack extraction',packSurvival:'extractor survival',returnPack:'extractor return',pressure:'mobile pressure',deepDelivery:'moving carriers deep',roundDelivery:'repeated deliveries',harvestDenial:'denial and disarming',sweep:'delivery and denial together',escort:'eligible escorts and mobility',deliver:'specialist delivery',scan:'scanning access and WIP',medical:'medical checks and delivery',supply:'supply collection',sequence:'sequential objectives',digTempo:'movement between objectives',leadership:'Lieutenant resilience'
}
export function missionFit(plans,states,features,score){
 return plans.map(p=>{
  const candidates=states.map(({ms,x})=>{
   const f=features(ms,x,p[0],true,p[1])
   return {ms,x,f,value:score(p,f)}
  })
  const {ms,x,f,value}=candidates.sort((a,b)=>b.value-a.value)[0]
  const weights=Object.entries(p[2]),total=weights.reduce((a,b)=>a+b[1],0)
  const checks=weights.map(([k,w])=>({k,w:Math.round(100*w/total),v:f[k]}))
  const core=ms.filter(m=>!m.peripheral),eligible=core.filter(m=>m.has(/D-Charges|\b(?:DA|EXP) CC Weapon/i))
  const med=ms.filter(m=>m.roles.some(role=>['Doctor','Paramedic','Specialist Operative'].includes(role)))
  const specialists=ms.filter(m=>m.specialist)
  const detail=k=>{
   if(k==='classified')return 'Your specialists cover '+x.cards+' of 20 Classifieds.'
   if(k==='demolition')return eligible.length?'Delivery depends on movement and durability. Carriers include '+group(eligible)+'.':'No qualifying demolition carrier was found.'
   if(k==='scan'||k==='medical')return med.length?'Eligible options include '+group(med)+(med.some(m=>m.ancillary)?' with the ancillary deployed':'')+'. '+(med.length<3?'There is limited backup.':'Movement and WIP affect repeat attempts.'):'No Doctor, Paramedic or Specialist Operative was found.'
   if(k==='ltKills'||k==='duel')return 'Lieutenants are public. Their own eliminations decide four points.'
   if(k==='alpha')return 'Two points require escorting the stabilized Alpha at game end.'
   if(k==='evacuate')return 'The Specialist using the Console must escort the target personally.'
   if(k==='supply')return specialists.length?'Normal WIP extraction. Eligible specialists include '+group(specialists)+'.':'No available extraction specialist.'
   if(k==='hold'||k==='zones'||k==='survival'){
    const pieces=group([...core].sort((a,b)=>b.points-a.points).slice(0,2))
    if(k==='survival')return pieces+' carry the most points. '+(x.recovery>0?'Recovery support helps preserve them.':'No recovery support scored.')
    return pieces+' bring the most points to a zone. '+(x.scores[1]>=10?'Your AROs help defend it.':'Holding it may stretch your ARO coverage.')
   }
   if(k==='attack'||k==='hunt')return 'Your leading active pieces include '+group([...core].sort((a,b)=>b.gun[0]-a.gun[0]).slice(0,2))+'.'
   if(['activate','sequence','deliver','extract','roundDelivery','deepDelivery'].includes(k))return ms.some(m=>m.specialist)?'Specialists include '+group(ms.filter(m=>m.specialist))+'.':'No available specialist to complete activations.'
   return 'The model counts '+x.regular+' regular orders and '+core.filter(m=>m.mobility||m.fast||m.dep).length+' mobile or advanced troops.'
  }
  return {name:p[1],value:percentile(p[1],value),raw:value,checks,detail}
 }).sort((a,b)=>b.value-a.value||b.raw-a.raw)
}
export function missionText(fit){
 const explain=(row,low)=>{
  const focus=[...row.checks].sort((a,b)=>b.w*(low?1-b.v:b.v)-a.w*(low?1-a.v:a.v))[0]
  return '**'+row.name+'** · '+row.value.toFixed(2)+'/100 global · Raw '+row.raw.toFixed(2)+'/100\n'+row.detail(focus.k)+' '+focus.w+'% of the score comes from '+objectives[focus.k]+' ('+Math.round(focus.v*100)+'/100).'
 }
 const blocks=[fit[0],fit.at(-1)].map((row,j)=>['🟢 **Strongest mission**','🔴 **Weakest mission**'][j]+'\n'+explain(row,j))
 return {intro:blocks.join('\n\n'),all:fit.map(row=>'**'+row.value.toFixed(2)+' · '+row.name+'** · Raw '+row.raw.toFixed(2)+'/100\n'+row.checks.map(({k,w,v})=>objectives[k]+' '+Math.round(v*100)+' ('+w+'%)').join(' · '))}
}
export function pages(lines,color){
 const embeds=[]
 for(const line of lines){
  if(!embeds.length||embeds.at(-1).description.length+line.length>3600)embeds.push({color,description:''})
  const page=embeds.at(-1)
  page.description+=(page.description?'\n\n':'')+line
 }
 return embeds
}
