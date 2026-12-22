import {calculateWorkbench, DEFAULT_MATCHUP_SETTINGS, MATCHUP_STATES, importedMatchup, loadMatchupSource, repeatedOrderOdds} from './matchup-workbench.mjs'
import {STANDARD_RANGE_BANDS, evaluateGunfighterProfile, evaluateAroProfile} from './gunfighter-rating.mjs'
import {DEFENDER_SPECS} from './gunfighter-standard-benchmark.mjs'
import {decodeArmyCode, normalizeArmyCodeInput} from '../scripts/infinity-army-decode.mjs'
import {readArtifact} from '../scripts/benchmark-artifacts.mjs'

export const COMBAT_LAB_ACTIONS = ['combat-catalog','combat-import','combat-matchup','combat-stress','combat-scout']
const ranges=STANDARD_RANGE_BANDS.map(r=>r.id)
const exact=(source,id)=>source.profiles.find(p=>p.id===id)
const asText=(v,max)=>typeof v==='string' && v.length<=max?v.trim():''
const round=v=>Math.round(v*10)/10
const percentage=v=>Number.isFinite(v)?v:0
const risk=c=>c?.retaliation?.neutralizeProbability??c?.retaliation?.neutralize??0
const check=(ok,message)=>{if(!ok)throw new CombatLabInputError(message)}
export class CombatLabInputError extends Error {}
let armyNamesPromise
async function armyNames(){
  armyNamesPromise ||= readArtifact(new URL('../data/infinity-army/benchmark-official-source.json.gz.b64',import.meta.url).pathname).then(capture=>{
    const rows = capture.metadata.factions || capture.metadata.armies || []
    return new Map(rows.filter(r=>r.id!=null).map(r=>[Number(r.id),r.name]))
  }).catch(()=>new Map())
  return armyNamesPromise
}
function pickProfile(profile, names=new Map()){
  return {id:profile.id,name:profile.name,armyId:profile.sectorialId,army:names.get(profile.sectorialId)||String(profile.sectorialId),loadout:[...new Set((profile.weapons||[]).map(w=>w.name))].join(', '),bs:profile.bs,cc:profile.cc,wip:profile.wip,arm:profile.arm,bts:profile.bts,wounds:profile.vitality??profile.structure??1,fireteamCapable:profile.fireteamCapable}
}
function pool(p){
  return p?{burst:p.burst,specialDice:p.specialDice??0,target:p.target??p.successValue,source:p.source,modifiers:p.modifierSources||[]}:null
}
function packCandidate(c){
  if(!c)return null
  return {weapon:c.id,aro:c.aro,aroType:c.aroType,activeWin:c.roll.activeWin??0,reactiveWin:c.roll.reactiveWin??0,noEffect:c.roll.noEffect??0,simultaneous:!!c.roll.simultaneous,
    wounds:[c.effect.onePlus,c.effect.twoPlus,c.effect.threePlus],expectedWounds:c.effect.expectedWounds,
    neutralize:c.effect.neutralize,unconscious:c.effect.unconscious,dead:c.effect.dead,continuation:c.effect.continuation??0,stateProbability:c.effect.stateProbability,states:c.effect.states||[],retaliation:risk(c),
    attack:pool(c.attack),reactive:pool(c.reactive),saves:c.save?.map(x=>({attribute:x.attribute,saves:x.saves,failureProbability:x.failureProbability}))||[]}
}
function cleanSettings(raw={}){
  check(raw&&typeof raw==='object'&&!Array.isArray(raw),'Check matchup conditions.')
  const settings={...DEFAULT_MATCHUP_SETTINGS}
  for(const k of Object.keys(settings))if(Object.hasOwn(raw,k))settings[k]=raw[k]
  check(ranges.includes(settings.range)&&['shooting','cc','hacking'].includes(settings.kind)&&['neutralize','damage','kill','state'].includes(settings.goal),'Select valid combat, range and goal.')
  check([0,1].includes(settings.direction),'Invalid turn direction.')
  for(const n of [1,2]){
    for(const k of ['cover','linked'])check(typeof settings[k+n]==='boolean','Invalid cover or Fireteam setting.')
    check(MATCHUP_STATES.includes(settings['state'+n]),'Invalid starting state.')
    check([0,3,6].includes(settings['firewall'+n]),'Invalid Firewall.')
    const w=settings['wounds'+n]
    check(w===null||Number.isInteger(w)&&w>0&&w<=20,'Invalid remaining wounds.')
  }
  for(const k of ['weapon','aro'])check(typeof settings[k]==='string'&&settings[k].length<=220,'Invalid weapon or ARO.')
  return settings
}
function benchmarkRows(source){
  return DEFENDER_SPECS.filter(s=>exact(source,s.sourceId)).map(s=>({...s,profile:exact(source,s.sourceId)}))
}
const SAMPLE=['fusilier-linked','swiss-guard-ml','reaktion-zond-hmg','iguana-ap-hmg','cameronian','transductor-zond']
function scenarioPlan(source,chosen=[]){
  const rows=benchmarkRows(source)
  const selected=chosen.length?chosen.map(id=>rows.find(x=>x.id===id)):SAMPLE.map(id=>rows.find(x=>x.id===id))
  check(selected.every(Boolean)&&selected.length>0,'One or more benchmark opponents are unavailable.')
  return selected
}

async function matchup(input,source,names){
  const modelOne=asText(input.modelOne,80),modelTwo=asText(input.modelTwo,80)
  check(exact(source,modelOne)&&exact(source,modelTwo),'Choose both exact Army profiles.')
  const settings=cleanSettings(input.settings||{})
  for(const n of [1,2]){
    const profile=exact(source,n===1?modelOne:modelTwo)
    check(settings['wounds'+n]===null||settings['wounds'+n]<=(profile.vitality??profile.structure??1),'Remaining W/STR exceeds the selected profile.')
    for(const state of ['nwi','dogged'])if(settings['state'+n]===state)check(profile.skills.some(x=>state==='nwi'?/No Wound Incapacitation/i.test(x):/Dogged/i.test(x)),`${profile.name} cannot start in ${state}.`)
  }
  const result=await calculateWorkbench({modelOne,modelTwo,settings,source})
  const band=result.bands.find(b=>b.range===settings.range)||result.bands[0]
  const weapons=[...new Set(band.candidates.map(c=>c.id))]
  const aros=[...new Set(band.candidates.filter(c=>settings.weapon==='auto'||c.id===settings.weapon).map(c=>c.aro))]
  const warnings=[]
  if(!result.selected)warnings.push('No supported legal exchange; select different choices.')
  for(const [n,p] of [[1,result.first],[2,result.second]])if(settings['linked'+n]&&!p.fireteamSpecialDice)warnings.push(`Model ${n} cannot receive the selected Fireteam bonus.`)
  if(settings.kind==='hacking')warnings.push('Assumes legal hacking area and valid model-form targets.')
  if(settings.kind==='cc')warnings.push('Assumes the models are Engaged; no incoming-charge or allied CC scenario.')
  return {modelOne:pickProfile(result.first,names),modelTwo:pickProfile(result.second,names),settings:{...settings,...(settings.aro!=='auto'&&result.selected?{aro:result.selected.aro}:{})},selected:packCandidate(result.selected),weapons,aros,
    bands:result.bands.map(b=>({range:b.range,result:packCandidate(b.selected)})),alternatives:band.candidates.filter(c=>result.selected&&c.id===result.selected.id).map(packCandidate),
    repeatedOrders:repeatedOrderOdds(result.selected,result.defender),calculator:result.calculator,warnings,datasetId:source.datasetId,rulesVersion:source.rulesVersion}
}

// A list stress test uses the existing gunfighter/ARO ratings, not win odds.
// The code stays in memory; no external decoder, storage, or logging.
export async function stressArmy(input,source,names=new Map()){
  const code=asText(input.code,4096)
  check(code,'Paste an Infinity Army code.')
  let army
  try{army=decodeArmyCode(normalizeArmyCodeInput(code))}catch{throw new CombatLabInputError('Invalid Army code; copy a complete export from Infinity Army.')}
  check(army.combatGroups.length>0&&army.combatGroups.length<=3,'Use a standard list with one to three groups.')
  const slots=[],warnings=[]
  for(const group of army.combatGroups){
    if(group.reinforcement){warnings.push('Reinforcement group omitted from the stress pass.');continue}
    for(const m of group.members){
      check(slots.length<24,'Use a roster with at most 24 listed models.')
      const matches=source.profiles.filter(p=>p.sectorialId===army.sectorialId&&p.unitId===m.unitId&&p.groupId===m.groupId&&p.optionId===m.optionId)
      const profile=matches.find(p=>p.profileId===1)||(matches.length===1?matches[0]:null)
      if(m.modifiers?.length){warnings.push(`Custom option ${m.unitId}/${m.optionId} omitted; base profile would misrepresent its upgrades.`);continue}
      if(!profile){warnings.push(`Unavailable profile ${m.unitId}/${m.groupId}/${m.optionId} omitted.`);continue}
      if(matches.length>1)warnings.push(`${profile.name}: only the primary physical form is tested.`)
      slots.push({slot:slots.length+1,group:group.combatGroup,profile})
    }
  }
  check(slots.length>0,'No exact unmodified roster profiles could be evaluated.')
  const requested=input.opponents??[]
  check(Array.isArray(requested)&&requested.length<=6&&requested.every(x=>typeof x==='string')&&new Set(requested).size===requested.length,'Choose at most six distinct benchmark opponents.')
  const scenarios=scenarioPlan(source,requested)
  const defenders=scenarios.map(s=>({...s.profile,id:s.id,name:s.profile.name,fireteamSpecialDice:s.linked&&s.profile.fireteamCapable?1:0}))
  const attackers=scenarios.map((s,i)=>({profile:defenders[i],specialDice:defenders[i].fireteamSpecialDice}))
  const cache=new Map()
  const ratings=slots.map(({slot,group,profile})=>{
    if(!cache.has(profile.id)){
      const normal={...profile,fireteamCapable:false}
      const active=evaluateGunfighterProfile(normal,defenders).states[0],aro=evaluateAroProfile(normal,attackers).states[0]
      // Per-lane coverage permits a different legal weapon at each range;
      // the best gunfighter's overall rating uses the established standard.
      const cells=active.matchups.map(m=>{
        const best=m.candidates.filter(c=>c.status==='evaluated').sort((a,b)=>b.score-a.score)[0]
        const reactive=aro.matchups.find(x=>x.attackerId===m.defenderId&&x.range===m.range)?.selected
        return {opponent:m.defenderId,range:m.range,active:percentage(best?.score),aro:percentage(reactive?.optimalResponse?.defenderScore),weapon:best?.weapon||null}
      })
      cache.set(profile.id,{active:active.rating,aro:aro.rating,cells})
    }
    return {slot,group,profile:pickProfile(profile,names),...cache.get(profile.id)}
  })
  const best=[...ratings].sort((a,b)=>b.active-a.active||a.slot-b.slot)[0]
  const coverage=roster=>ranges.map(range=>{
    const cells=scenarios.map(s=>{
      const options=roster.flatMap(r=>r.cells.filter(c=>c.opponent===s.id&&c.range===range).map(c=>({...c,slot:r.slot})))
      return {active:Math.max(0,...options.map(c=>c.active)),aro:Math.max(0,...options.map(c=>c.aro))}
    })
    return {range,active:round(cells.reduce((sum,c)=>sum+c.active,0)/cells.length),aro:round(cells.reduce((sum,c)=>sum+c.aro,0)/cells.length)}
  })
  const before=coverage(ratings),after=coverage(ratings.filter(r=>r.slot!==best.slot))
  return {army:names.get(army.sectorialId)||String(army.sectorialId),tested:ratings.length,best:{slot:best.slot,profile:best.profile,active:best.active},coverage:before.map((r,i)=>({...r,afterActive:after[i].active,afterAro:after[i].aro})),
    scenarios:scenarios.map(s=>({id:s.id,profile:pickProfile(s.profile,names),linked:s.linked,archetype:s.archetype})),
    models:ratings.map(({cells,...r})=>r),worst:before.filter(r=>r.active<10||r.aro<10).map(r=>r.range),warnings:[...new Set(warnings), 'Unlinked roster baseline; no hypothetical Fireteam bonus assumed. Linked benchmark opponents are identified. Partial/alternate forms, omitted custom profiles, movement, hidden information and order economy are not modeled. Scores out of 100 are benchmark utility, not win percentages. This is not a legality checker.'],datasetId:source.datasetId}
}

let metaPending,metaCache,metaRetryAt=0
export async function loadFactionUsage({fetcher=fetch,key=process.env.INFINITYTHEMETA_API_KEY,now=Date.now()}={}){
  if(!key)return {available:false,reason:'InfinityTheMeta is not configured.'}
  if(metaCache&&now-metaCache.at<3600000)return metaCache.value
  if(metaPending)return metaPending
  if(now<metaRetryAt)return {available:false,reason:'InfinityTheMeta aggregate usage is temporarily unavailable.'}
  metaPending=(async()=>{
    try{
      const response=await fetcher('https://api.infinitythemeta.com/v1/factions/stats?season=18&tier=300&limit=1000',{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(4000)})
      if(!response.ok){const retry=Number(response.headers?.get?.('retry-after'));metaRetryAt=now+(Number.isFinite(retry)?Math.max(60,retry)*1000:60000);throw Error('Unavailable')}
      const value=await response.json()
      if(!Array.isArray(value.data))throw Error('Invalid faction usage')
      // Only aggregate faction appearances, not accounts or list records.
      const data=value.data.filter(r=>String(r.season)==='18'&&typeof r.faction==='string'&&Number.isFinite(r.games)&&r.games>0).map(r=>({faction:r.faction,games:r.games})).sort((a,b)=>b.games-a.games)
      if(!data.length)throw Error('No usage rows')
      const result={available:true,source:'InfinityTheMeta',season:18,tier:300,asOf:new Date(now).toISOString(),data}
      metaCache={at:now,value:result}
      return result
    }catch{metaRetryAt=Math.max(metaRetryAt,now+60000);return {available:false,reason:'InfinityTheMeta aggregate usage is temporarily unavailable.'}}
  })().finally(()=>{metaPending=null})
  return metaPending
}
function representativeScoutingProfiles(source,names){
  const exactGroups=new Map()
  for(const profile of source.profiles){
    if(!exactGroups.has(profile.sectorialId))exactGroups.set(profile.sectorialId,[])
    exactGroups.get(profile.sectorialId).push(profile)
  }
  const out=[],benchmarks=benchmarkRows(source)
  for(const [id,profiles] of exactGroups){
    const armed=profiles.filter(p=>p.profileId===1&&p.weapons.some(w=>w.modes.some(m=>!m.deployable&&!m.smoke&&!m.eclipse)))
    const known=benchmarks.filter(s=>s.profile.sectorialId===id)
    for(const s of known)out.push({profile:pickProfile(s.profile,names),archetype:s.archetype,benchmarkId:s.id,linked:s.linked,basis:'Existing LLH benchmark'})
    const choose=(basis,archetype,score)=>{
      const candidates=armed.filter(p=>score(p)>0).sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id))
      const selected=candidates.find(p=>!out.some(o=>o.profile.id===p.id))
      if(selected)out.push({profile:pickProfile(selected,names),archetype,linked:false,basis})
    }
    choose('Representative ranged ARO profile','dedicated-aro',p=>p.weapons.some(w=>/sniper|missile launcher|heavy rocket launcher|feuerbach|autocannon/i.test(w.name))?20+(p.bs||0)+(p.arm||0):p.skills.some(x=>/Total Reaction|Neurocinetics/i.test(x))?50+(p.bs||0):0)
    choose('Representative durable profile','durable-targets',p=>(p.vitality??p.structure??0)>1&&(p.arm||0)>=4?10*(p.vitality??p.structure)+p.arm:0)
    choose('Representative visibility modifier','visual-modifiers',p=>p.skills.some(s=>/Mimetism.*-6/i.test(s))?30+(p.bs||0):p.skills.some(s=>/Mimetism.*-3/i.test(s))?10+(p.bs||0):0)
    if(!out.some(o=>o.profile.armyId===id)&&armed[0])out.push({profile:pickProfile(armed[0],names),archetype:'baseline',linked:false,basis:'Representative armed profile'})
  }
  return out
}
export async function combatLabAction(input,{source,names,usageLoader=loadFactionUsage}={}){
  source ||= await loadMatchupSource();names ||= await armyNames()
  switch(input.action){
    case 'combat-catalog':return {profiles:source.profiles.map(p=>pickProfile(p,names)),opponents:benchmarkRows(source).map(s=>({id:s.id,profile:pickProfile(s.profile,names),archetype:s.archetype,linked:s.linked})),ranges,states:MATCHUP_STATES,datasetId:source.datasetId,rulesVersion:source.rulesVersion}
    case 'combat-import':try{return importedMatchup(asText(input.link,4096),source)}catch(e){throw new CombatLabInputError(e.message)}
    case 'combat-matchup':return matchup(input,source,names)
    case 'combat-stress':return stressArmy(input,source,names)
    case 'combat-scout':return {usage:await usageLoader(),recommendations:representativeScoutingProfiles(source,names)}
    default:throw new CombatLabInputError('Unknown Combat Lab action.')
  }
}
