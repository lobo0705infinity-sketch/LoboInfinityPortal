// Compare successful rolls directly. Ties and double failures restart the roll.
export function initiativeChance(wip, opponent=13){
 let wins=0, losses=0
 for(let i=1;i<=20;i++)for(let j=1;j<=20;j++){
  const a=i<=wip?i:0,b=j<=opponent?j:0
  if(a>b)wins++
  if(a<b)losses++
 }
 return wins/(wins+losses)
}
const chances=Array.from({length:21},(_,i)=>initiativeChance(i))
export const strategosLevel=skills=>skills.includes('Strategos L2')?2:skills.includes('Strategos L1')?1:0
export function opening(wip,level,groups){
 const chance=chances[wip]??.5
 const initiative=Math.max(-.35,Math.min(.35,Math.round((chance-.5)*300)/100))
 const reserve=level>=1?.25:0,transfer=level>=2&&groups>1?.25:0
 return {initiative,chance,reserve,transfer,credit:initiative+reserve+transfer}
}
export function openingText(ms){
 const lt=ms.find(m=>m.lt&&!m.peripheral)
 if(!lt)return ''
 const level=strategosLevel(lt.skills)
 const {chance,initiative,transfer}=opening(lt.wip,level,new Set(ms.filter(m=>!m.peripheral).map(m=>m.group)).size)
 return '\n\n**Command · opening**\nLieutenant WIP '+lt.wip+' · '+(100*chance).toFixed(1)+'% initiative vs WIP 13 ('+(initiative>=0?'+':'')+initiative.toFixed(2)+')'+
 (level?'\nStrategos L'+level+' · second reserve +0.25 · Lieutenant Orders counted as Regular'+(level===2?(transfer?' · group transfer +0.25':' · one group, no transfer credit'):''):'')+'\nCommand is capped at 5 points.'
}
