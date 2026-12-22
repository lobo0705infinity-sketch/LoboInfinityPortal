// Interoperate with the public share URL format, not upstream implementation code.
// Exact IDs and Army-chart modes are used; every lossy conversion is surfaced.
import { STANDARD_RANGE_BANDS } from './gunfighter-rating.mjs'

const HOME = 'https://infinitythecalculator.com/'
const PROGRAMS = {carbonite:'Carbonite',oblivion:'Oblivion',spotlight:'Spotlight',totalControl:'Total Control',trinity:'Trinity'}
const PSEUDO = {dodge:'dodge',reset:'reset',zeroPain:'Zero Pain',none:'none'}
const label = (w,m) => `${w.name} (${m.name || m.ammo || 'default'})`
const modeLabel = r => [r.mode,r.ammo].filter(Boolean).join(' — ') || 'Default'
const ccLabel = r => [r.name,r.mode].filter(Boolean).join(' — ')
const norm = x => String(x ?? '').normalize('NFKC').trim().toLowerCase()
const unique = rows => [...new Map(rows.map(r=>[JSON.stringify(r),r])).values()]

function selectWeapon(profile,key,source,active) {
  if(!key)return null
  if(Object.hasOwn(PSEUDO,key))return active?null:{kind:null,id:PSEUDO[key]}
  if(key.startsWith('hack:') && Object.hasOwn(PROGRAMS,key.slice(5))) return {kind:'hacking',id:PROGRAMS[key.slice(5)]}
  const m=/^(\d+):(.*)$/.exec(key)
  if(!m)return null
  const rows=source.weaponChart.filter(r=>r.id===Number(m[1])&&norm(r.mode)===norm(m[2]))
  const options=[]
  for(const r of rows) {
    for(const w of profile.weapons||[]) if(w.id===r.id&&w.name===r.name) {
      for(const mode of w.modes) if(mode.name===modeLabel(r)&&(!active||(!mode.smoke&&!mode.eclipse))&&!mode.deployable)
        options.push({kind:'shooting',id:active?label(w,mode):`${w.name}:${mode.name||mode.ammo||'default'}`})
    }
    for(const w of profile.ccWeapons||[]) if(w.name===ccLabel(r)&&(r.traits?.some(t=>/^CC$/i.test(t))||/CC Mode/i.test(r.mode||'')))
      options.push({kind:'cc',id:w.name})
  }
  const matches=unique(options)
  return matches.length===1?matches[0]:null
}
function exportWeapon(profile,id,kind,source,active){
  if(!id||id==='auto')return null
  for(const [key,name] of Object.entries(PSEUDO)) if(!active&&norm(id)===norm(name.replace('No ARO','no-aro')))return key
  if(!active&&['no aro','no-aro'].includes(norm(id)))return 'none'
  if(kind==='hacking'){
    const key=Object.keys(PROGRAMS).find(k=>norm(PROGRAMS[k])===norm(id))
    return key?'hack:'+key:null
  }
  const hits=[]
  for(const r of source.weaponChart) {
    const key=`${r.id}:${r.mode||''}`
    const mapped=selectWeapon(profile,key,source,active)
    if(mapped?.kind===kind&&mapped.id===id)hits.push(key)
  }
  const keys=[...new Set(hits)]
  return keys.length===1?keys[0]:null
}

export function importCalculatorLink(link,source,defaults){
  const url=new URL(link)
  if(url.protocol!=='https:'||url.hostname!=='infinitythecalculator.com'||url.port||url.username||url.password||url.pathname!=='/')
    throw Error('Use an HTTPS matchup link from infinitythecalculator.com.')
  const p=url.searchParams, warnings=[]
  const find=side=>{
    for(const k of ['faction','unit','group','profile','option']){
      const raw=p.get(k+side)
      if(!raw||!/^\d+$/.test(raw)||p.getAll(k+side).length!==1)throw Error('Share a matchup with both exact profiles selected.')
    }
    return source.profiles.find(x=>x.sectorialId===Number(p.get('faction'+side))&&x.unitId===Number(p.get('unit'+side))&&x.groupId===Number(p.get('group'+side))&&x.profileId===Number(p.get('profile'+side))&&x.optionId===Number(p.get('option'+side)))
  }
  const a=find('A'),b=find('B')
  if(!a||!b)throw Error('A linked profile is not present in the current Army capture. Select its current profile instead.')
  if(p.get('mode')&&p.get('mode')!=='matchup')throw Error('Use the Calculator Matchup mode share link.')
  const settings={...defaults}
  const cm=Number(p.get('range')),range=STANDARD_RANGE_BANDS.find(r=>cm/2.5>r.min&&cm/2.5<=r.max)
  if(range)settings.range=range.id
  else warnings.push('Range is missing or unsupported; review the LLH range.')
  // Both tools derive range bands from Army data (10cm corresponds to 4 inches).
  const keys=[p.get('weaponA'),p.get('weaponB')]
  const choices=[selectWeapon(a,keys[0],source,true),selectWeapon(b,keys[1],source,false)]
  const kinds=choices.map(c=>c?.kind).filter(Boolean)
  if(new Set(kinds).size>1)warnings.push('Mixed combat types are not supported in LLH; reselect both attacks.')
  else if(kinds.length)settings.kind=kinds[0]
  for(const [i,side] of ['A','B'].entries()){
    const n=i+1,profile=[a,b][i],choice=choices[i]
    settings['cover'+n]=p.get('cover'+side)==='1'
    const ft=Number(p.get('ft'+side)||1)
    if(Number.isInteger(ft)&&ft>=2&&ft<=5){
      if(profile.fireteamCapable)settings['linked'+n]=true
      else warnings.push(`Side ${side} is not eligible for LLH’s Fireteam bonus.`)
      if(ft>=2&&choice?.id==='dodge')warnings.push(`Side ${side}: LLH does not apply Fireteam Special Dice to Dodge.`)
      if(ft>2)warnings.push(`Side ${side}: Fireteam ${ft} imports only the +1SD bonus; larger-team MODs are not modeled.`)
    }else if(ft!==1)warnings.push(`Side ${side}: invalid Fireteam size ignored.`)
    const raw=p.get('firewall'+side)
    if(raw!==null){
      if(['0','-3','-6'].includes(raw)){
        settings['firewall'+n]=Math.abs(Number(raw))
        if(raw==='0'&&[...(profile.skills||[]),...(profile.equipment||[])].some(s=>/firewall.*\d/i.test(s)))warnings.push(`Side ${side}: LLH cannot switch off intrinsic Firewall.`)
      }else warnings.push(`Side ${side}: invalid Firewall ignored.`)
    }
    const targeted=p.get('targeted'+side)==='1',imma=p.get('imma'+side)==='1'
    if(targeted&&imma)warnings.push(`Side ${side}: combined states are unsupported; Targeted imported.`)
    settings['state'+n]=targeted?'targeted':imma?'imm-a':'normal'
    if(!keys[i])warnings.push(`Side ${side}: no explicit weapon in link; LLH uses automatic selection.`)
    else if(!choice||new Set(kinds).size>1)warnings.push(`Side ${side}: weapon selection not mapped; reselect in LLH.`)
    else if(choice.id==='reset'&&settings.kind!=='hacking')warnings.push(`Side ${side}: Reset outside hacking is not a selectable LLH exchange.`)
    else settings[i===0?'weapon':'aro']=choice.id
    for(const k of ['upgrade','ball','sapper','hacked','nolof','sf','bangbomb','surprise','berserk','sw','allies']){
      const val=p.get(k+side)
      if(val&&val!=='0')warnings.push(`Side ${side}: ${k} condition is not modeled by this link import.`)
    }
  }
  for(const k of ['rangeB','smoke','wn']) if(p.get(k)&&p.get(k)!=='0')warnings.push(`${k} is not modeled; a single range and ordinary visibility are used.`)
  const known=new Set(['mode','range','rangeB','smoke','wn',...['A','B'].flatMap(s=>['faction','unit','group','profile','option','weapon','ft','cover','firewall','targeted','imma','upgrade','ball','sapper','hacked','nolof','sf','bangbomb','surprise','berserk','sw','allies'].map(k=>k+s))])
  if([...p.keys()].some(k=>!known.has(k)))warnings.push('The link includes other unrecognized options; review the imported setup.')
  return {modelOne:a.id,modelTwo:b.id,settings,warnings,note:['Imported exact profiles and supported conditions.',...warnings].join(' ')}
}
export function exportCalculatorLink(result,source){
  const {settings,first,second,selected}=result, warnings=[]
  const p=new URLSearchParams({mode:'matchup'})
  const active=settings.direction?second:first,reactive=settings.direction?first:second
  for(const [i,profile] of [active,reactive].entries()){
    const side=i?'B':'A',n=settings.direction?2-i:i+1
    for(const [name,field] of Object.entries({unit:'unitId',faction:'sectorialId',group:'groupId',profile:'profileId',option:'optionId'}))p.set(name+side,String(profile[field]))
    if(settings['cover'+n])p.set('cover'+side,'1')
    if(settings['linked'+n]&&profile.fireteamSpecialDice){p.set('ft'+side,'2');if(i&&selected?.aroType==='dodge')warnings.push('Reactive Dodge Special Dice may differ: LLH does not apply Fireteam +1SD to Dodge.')}
    if(settings['firewall'+n])p.set('firewall'+side,String(-settings['firewall'+n]))
    const state=settings['state'+n]
    if(state==='targeted')p.set('targeted'+side,'1')
    else if(state==='imm-a')p.set('imma'+side,'1')
    else if(state!=='normal')warnings.push(`Side ${side}: ${state} is not representable in a Calculator link.`)
    if(settings['wounds'+n]!=null)warnings.push(`Side ${side}: remaining W/STR is not represented in the Calculator link.`)
    const id=i?selected?.aro:selected?.id
    const weapon=exportWeapon(profile,id,settings.kind,source,i===0)
    if(weapon)p.set('weapon'+side,weapon)
    else warnings.push(`Side ${side}: chosen attack unavailable in the share format; verify Calculator weapon.`)
  }
  if(!selected)warnings.push('No legal LLH exchange was selected.')
  const band=STANDARD_RANGE_BANDS.find(r=>r.id===settings.range)
  if(band)p.set('range',String(band.max*2.5))
  return {url:HOME+'?'+p,warnings}
}
