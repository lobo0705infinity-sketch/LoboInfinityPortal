import { useEffect, useMemo, useState } from 'react'
import { Link,useSearchParams } from 'react-router-dom'
import { useRatings } from '../public/PlayerRatings'
import { useSnapshotData } from '../public/useSnapshotData'
import type { PublicPlayer } from '../public/snapshotTypes'
import { CANONICAL_ARMY_REGISTRY } from '../config/armies'
import './CombatLab.css'

type Profile={id:string;name:string;armyId:number;army:string;loadout:string;bs:number;cc:number;wip:number;arm:number;bts:number;wounds:number;fireteamCapable:boolean}
type Settings={range:string;kind:string;goal:string;direction:number;cover1:boolean;cover2:boolean;linked1:boolean;linked2:boolean;wounds1:number|null;wounds2:number|null;state1:string;state2:string;firewall1:number;firewall2:number;weapon:string;aro:string}
type Pool={burst:number;specialDice:number;target:number;source:string;modifiers:string[]}
type Exchange={weapon:string;aro:string;aroType:string;activeWin:number;reactiveWin:number;noEffect:number;simultaneous:boolean;wounds:number[];expectedWounds:number;neutralize:number;unconscious:number;dead:number;continuation:number;stateProbability:number;states:string[];retaliation:number;attack:Pool|null;reactive:Pool|null;saves:{attribute:string;saves:number;failureProbability:number}[]}
type Benchmark={id:string;profile:Profile;archetype:string;linked:boolean}
type Catalog={profiles:Profile[];opponents:Benchmark[];ranges:string[];states:string[];datasetId:string;rulesVersion:string}
type Imported={modelOne:string;modelTwo:string;settings:Settings;warnings:string[]}
type Result={modelOne:Profile;modelTwo:Profile;settings:Settings;selected:Exchange|null;weapons:string[];aros:string[];bands:{range:string;result:Exchange|null}[];alternatives:Exchange[];repeatedOrders:number[]|null;calculator:{url:string;warnings:string[]};warnings:string[];datasetId:string;rulesVersion:string}
type Stress={army:string;tested:number;best:{slot:number;profile:Profile;active:number};coverage:{range:string;active:number;aro:number;afterActive:number;afterAro:number}[];models:{slot:number;group:number;profile:Profile;active:number;aro:number}[];scenarios:Benchmark[];worst:string[];warnings:string[];datasetId:string}
type Usage={available:boolean;reason?:string;season?:number;tier?:number;asOf?:string;data?:{faction:string;games:number}[]}
type Recommendation={profile:Profile;archetype:string;benchmarkId?:string;linked:boolean;basis:string}
type Scout={usage:Usage;recommendations:Recommendation[]}
type Counter={target:string;army:string;range:string;results:{name:string;state:string;weapon:string;bands:{range:string;targetWeapon:string;aroWeapon:string;reactiveWin:number;meaningfulEffect:number;survival:number}[]}[]}
const defaults:Settings={range:'16-24',kind:'shooting',goal:'neutralize',direction:0,cover1:true,cover2:true,linked1:false,linked2:false,wounds1:null,wounds2:null,state1:'normal',state2:'normal',firewall1:0,firewall2:0,weapon:'auto',aro:'auto'}
const pct=(n:number)=>Math.max(0,Math.min(100,100*n)).toFixed(1)+'%'
const score=(n:number)=>n.toFixed(1)
const cleanName=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'')
async function post<T>(action:string,fields:object={}):Promise<T>{
  const response=await fetch('/api/llh',{method:'POST',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({action,...fields}),signal:AbortSignal.timeout(215000)})
  const data=await response.json().catch(()=>null)
  if(!response.ok||!data)throw Error(data?.error||'Combat Lab is temporarily unavailable.')
  return data as T
}
function ProfilePicker({label,profiles,value,onChange}:{label:string;profiles:Profile[];value:string;onChange:(id:string)=>void}){
  const [filter,setFilter]=useState('')
  const found=useMemo(()=>{
    const q=cleanName(filter)
    const items=profiles.filter(p=>!q||cleanName(p.name+' '+p.army+' '+p.loadout+' '+p.id).includes(q)).slice(0,65)
    const selected=profiles.find(p=>p.id===value)
    if(selected&&!items.some(p=>p.id===value))items.unshift(selected)
    return items
  },[profiles,value,filter])
  const selected=profiles.find(p=>p.id===value)
  return <div className="combat-picker">
    <label>{label} search<input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Name, faction or equipment"/></label>
    <label>{label} exact profile<select value={value} onChange={e=>onChange(e.target.value)}>
      <option value="">Choose a profile</option>
      {found.map(p=><option key={p.id} value={p.id}>{p.army} · {p.name} · {p.loadout||'No ranged weapon'} · {p.id}</option>)}
    </select></label>
    {selected&&<p className="combat-muted">{selected.loadout||'No ranged weapon'} · BS {selected.bs??'—'} · CC {selected.cc??'—'} · WIP {selected.wip??'—'} · ARM {selected.arm??'—'} · W/STR {selected.wounds}</p>}
    {!found.length&&<small>No matching profile.</small>}
  </div>
}
function Warnings({items}:{items:string[]}){
  return items.length>0?<aside className="combat-warnings" aria-label="Calculation caveats"><strong>Review these conditions</strong><ul>{items.map((w,i)=><li key={i}>{w}</li>)}</ul></aside>:null
}
function Conditions({n,settings,profile,update}:{n:1|2;settings:Settings;profile?:Profile;update:(s:Partial<Settings>)=>void}){
  const cover=n===1?'cover1':'cover2',link=n===1?'linked1':'linked2',state=n===1?'state1':'state2',wounds=n===1?'wounds1':'wounds2',firewall=n===1?'firewall1':'firewall2'
  return <fieldset className="combat-conditions"><legend>Model {n}: {profile?.name.split(' — ')[0]||'conditions'}</legend>
    <label className="combat-check"><input type="checkbox" checked={settings[cover]} onChange={e=>update({[cover]:e.target.checked})}/> Cover</label>
    <label className="combat-check"><input type="checkbox" checked={settings[link]} disabled={!profile?.fireteamCapable} onChange={e=>update({[link]:e.target.checked})}/> Fireteam +1SD only</label>
    <label>Starting state<select value={settings[state]} onChange={e=>update({[state]:e.target.value})}>{['normal','targeted','nwi','dogged','isolated','imm-a','imm-b'].map(s=><option key={s}>{s}</option>)}</select></label>
    <label>Remaining W/STR<select value={settings[wounds]??''} onChange={e=>update({[wounds]:e.target.value?Number(e.target.value):null})}><option value="">Full printed value</option>{Array.from({length:Math.max(1,profile?.wounds||1)},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>
    <label>External Firewall<select value={settings[firewall]} onChange={e=>update({[firewall]:Number(e.target.value)})}>{[0,3,6].map(n=><option key={n}>{n}</option>)}</select></label>
  </fieldset>
}
function Dice({label,pool}:{label:string;pool:Pool|null}){return <div><strong>{label}</strong><p>{pool?`B${pool.burst}${pool.specialDice?' +'+pool.specialDice+'SD':''} · target ${pool.target}`:'No roll'}</p>{pool?.modifiers.length?<small>{pool.modifiers.join(' · ')}</small>:null}</div>}
function MatchResult({result,onChoose}:{result:Result;onChoose:(range:string)=>void}){
  const s=result.selected
  return <section className="combat-result" aria-label="Calculated results">
    <h2>Exact exchange</h2><p className="combat-muted">{result.rulesVersion} · Army capture {result.datasetId}</p>
    <Warnings items={result.warnings}/>
    {s?<><h3>{s.weapon} → {s.aro}</h3><div className="combat-metric-grid">
      {[['Neutralize defender',pct(s.neutralize)],['Attacker neutralized',pct(s.retaliation)],['1+ wounds',pct(s.wounds[0])],['2+ wounds',pct(s.wounds[1])],['3+ wounds',pct(s.wounds[2])],['Expected wounds',s.expectedWounds.toFixed(2)],['Unconscious',pct(s.unconscious)],['Dead',pct(s.dead)],['State applied',pct(s.stateProbability)]].map(([label,value])=><div key={label}><strong>{value}</strong><span>{label}</span></div>)}
      </div>
      <div className="combat-pools"><Dice label="Active dice" pool={s.attack}/><Dice label="Reactive dice" pool={s.reactive}/></div>
      <p>{s.simultaneous?'Independent rolls; both can take damage':'Active roll win'}: {s.activeWin.toFixed(1)}% · {s.states.length?'Possible states: '+s.states.join(', '):'No disabling state listed'}</p>
      {!!s.continuation&&<p>Enter NWI/Dogged: {pct(s.continuation)}</p>}
      {s.saves.length>0&&<p>Saving rolls: {s.saves.map(x=>`${x.attribute} ${x.saves}/hit, ${pct(x.failureProbability)} failure/save`).join(' · ')}</p>}
      {result.repeatedOrders&&<details><summary>Conditional repeated orders</summary><p>{result.repeatedOrders.map((n,i)=>`By order ${i+1}: ${pct(n)}`).join(' · ')}</p><p>Fixed position and dice pools; wounds accumulate and a neutralized attacker stops. Does not model movement, state cancellation or changing forms.</p></details>}
      <details><summary>Alternative defender responses</summary><ul>{result.alternatives.map((c,i)=><li key={i}>{c.aro}: defender neutralized {pct(c.neutralize)}, attacker neutralized {pct(c.retaliation)}</li>)}</ul></details>
    </>:<p>No supported legal exchange for these selections.</p>}
    <h3>Compare ranges</h3>
    <div className="combat-range-grid">{result.bands.map(b=><button type="button" key={b.range} onClick={()=>onChoose(b.range)} disabled={result.settings.kind!=='shooting'}><span>{b.range}{result.settings.kind==='shooting'?'″':''}</span><strong>{b.result?pct(b.result.neutralize):'—'}</strong><small>{b.result?.weapon||'No attack'}</small></button>)}</div>
    <a className="combat-primary" href={result.calculator.url} target="_blank" rel="noreferrer">Open selected exchange in Infinity the Calculator ↗</a>
    <Warnings items={result.calculator.warnings}/>
  </section>
}
function StressResult({data}:{data:Stress}){
  return <section className="combat-result"><h2>{data.army} · {data.tested} tested roster entries</h2><p>Best gunfighter: <strong>{data.best.profile.name}</strong> (entry {data.best.slot}, rating {score(data.best.active)} / 100).</p>
    <p>Scores show benchmark utility, not win odds. Compare coverage before and after removing that one roster entry. Values below 10 are flagged as weak.</p>
    <div className="combat-scroll"><table><caption>Average best available model against selected opponents</caption><thead><tr><th>Range</th><th>Active</th><th>ARO</th><th>Active after loss</th><th>ARO after loss</th></tr></thead><tbody>{data.coverage.map(r=><tr key={r.range}><th>{r.range}″</th>{[r.active,r.aro,r.afterActive,r.afterAro].map((v,i)=><td key={i} className={v<10?'combat-weak':''}>{score(v)}</td>)}</tr>)}</tbody></table></div>
    <p>{data.worst.length?'Weak lanes (active or ARO): '+data.worst.join(', ')+'″':'No benchmark lane below 10.'}</p>
    <details><summary>Benchmark opponents</summary><ul>{data.scenarios.map(s=><li key={s.id}>{s.profile.army} · {s.profile.name} · {s.linked?'Linked +1SD':'Unlinked'} · {s.archetype}</li>)}</ul></details>
    <details><summary>Roster ratings</summary><div className="combat-scroll"><table><thead><tr><th>Group / entry</th><th>Model</th><th>Active</th><th>ARO</th></tr></thead><tbody>{data.models.map(m=><tr key={m.slot}><td>{m.group} / {m.slot}</td><td>{m.profile.name}</td><td>{score(m.active)}</td><td>{score(m.aro)}</td></tr>)}</tbody></table></div></details>
    <Warnings items={data.warnings}/>
  </section>
}
function canonicalArmy(name:string){
  const key=cleanName(name)
  return CANONICAL_ARMY_REGISTRY.find(a=>[a.name,a.id,...(a.aliases||[])].some(x=>cleanName(x)===key))
}
function recommendationsFor(name:string,rows:Recommendation[]){
  const canonical=canonicalArmy(name)
  const key=cleanName(canonical?.name||name)
  const exact=rows.filter(r=>cleanName(canonicalArmy(r.profile.army)?.name||r.profile.army)===key)
  if(exact.length)return exact
  // A parent faction fallback is labelled as such by its actual Army name.
  return canonical?.type==='Vanilla'?rows.filter(r=>canonicalArmy(r.profile.army)?.parentFaction===canonical.parentFaction):[]
}
function ScoutPanel({data,onOpponent}:{data:Scout|null;onOpponent:(r:Recommendation)=>void}){
  const ratings=useRatings(),players=useSnapshotData<PublicPlayer[]>('players'),[selected,select]=useState('')
  const player=players.data?.find(p=>p.player===selected)
  const rating=ratings.value?.leaderboard.find(p=>p.player===selected)
  const meta=ratings.value?.metaRatings?.find(p=>p.player===selected)
  const observed=player?.armyUsage?.filter(a=>a.games>0).slice().sort((a,b)=>b.games-a.games||a.army.localeCompare(b.army)).slice(0,3)||[]
  const top=data?.usage.data?.slice(0,6)||[]
  const strongerPressure=!!rating&&!rating.provisional&&rating.rank>0&&rating.rank<=Math.ceil((ratings.value?.leaderboard.length||0)/4)
  const relevant=observed.length?observed.map(a=>({faction:a.army,games:a.games,source:'Public Portal games',metaGames:data?.usage.data?.find(m=>cleanName(canonicalArmy(m.faction)?.name||m.faction)===cleanName(canonicalArmy(a.army)?.name||a.army))?.games})):top.map(a=>({...a,source:'InfinityTheMeta aggregate appearances',metaGames:undefined}))
  return <><section className="combat-panel"><h2>Scouting and matchup practice</h2><p>Choose a public Portal player to prioritize armies seen in their published game history, or use aggregate tournament faction usage. No opponent army lists are fetched or inferred.</p>
    <label>Public Portal player<select value={selected} onChange={e=>select(e.target.value)}><option value="">Tournament field (no player selected)</option>{players.data?.map(p=><option value={p.player} key={p.player}>{p.displayName||p.player}</option>)}</select></label>
    {players.error&&<p>{players.error} <button type="button" onClick={players.retry}>Retry</button></p>}
    {ratings.error&&<p>{ratings.error} <button type="button" onClick={ratings.retry}>Retry</button></p>}
    {selected&&<p>Portal Elo: {rating?`${rating.elo.toFixed(0)}${rating.provisional?' (provisional)':''} · ${rating.games} games`:'Unavailable'} · InfinityTheMeta rating: {meta?`${meta.rating}${meta.provisional?' (provisional)':''}`:'Unavailable'}. Ratings describe the player, not any dice exchange.</p>}
    {strongerPressure&&<p>Established top-quartile Portal Elo: prioritizing difficult ARO and durable-target training scenarios, not inferring the player’s roster.</p>}
    {selected&&!observed.length&&<p>No published army-use history for this player. Showing tournament field only.</p>}
    {data&&!data.usage.available&&<p role="status">{data.usage.reason} Public Portal history remains usable.</p>}
    {data?.usage.available&&<p className="combat-muted">InfinityTheMeta ITS season {data.usage.season} · {data.usage.tier} points · aggregate faction appearances · retrieved {data.usage.asOf?.slice(0,10)}.</p>}
    {relevant.map(a=>{
      const recs=data?recommendationsFor(a.faction,data.recommendations):[]
      const preferred=strongerPressure?['dedicated-aro','durable-targets','visual-modifiers']:['ordinary-linked','baseline','visual-modifiers','dedicated-aro','durable-targets']
      const order=(a:string)=>preferred.includes(a)?preferred.indexOf(a):preferred.length
      const byType=new Map<string,Recommendation>()
      for(const r of recs)if(!byType.has(r.archetype))byType.set(r.archetype,r)
      const chosen=[...byType.values()].sort((a,b)=>order(a.archetype)-order(b.archetype)).slice(0,3)
      return <article className="combat-scout-card" key={a.faction}><h3>{a.faction} · {a.games} {a.source==='Public Portal games'?'games':'appearances'}</h3><small>{a.source}{a.metaGames?' · '+a.metaGames+' ITS18 faction appearances (InfinityTheMeta)':''}</small>
      {chosen.length?chosen.map(r=><div key={r.profile.id+String(r.linked)}><p>{r.profile.army} · {r.profile.name}<br/><small>{r.basis} · {r.archetype} {r.linked?'· linked +1SD':''}</small></p><button type="button" onClick={()=>onOpponent(r)}>Test matchup</button></div>):<p>No defensible representative profile available for this army in the capture.</p>}</article>
    })}
    {!relevant.length&&<p>No verified usage source is currently available. Select a Portal player with published army history.</p>}
    <small>Recommended profiles are examples from the archived Army roster or LLH benchmark, never a claim that the player uses that model. Exact profile frequency is unavailable in this aggregate feed.</small>
  </section></>
}

export default function CombatLab({initialTab='matchup',armyMode=false}:{initialTab?:'matchup'|'scout'|'stress';armyMode?:boolean}={}){
  const [params]=useSearchParams()
  const [tab,setTab]=useState<'matchup'|'stress'|'scout'|'counters'>(params.get('tab')==='stress'?'stress':initialTab),[catalog,setCatalog]=useState<Catalog|null>(null),[loading,L]=useState(true),[busy,B]=useState(''),[error,E]=useState(''),[one,O]=useState(''),[two,T]=useState(''),[settings,S]=useState<Settings>(defaults)
  const [link,LinkValue]=useState(''),[importWarnings,I]=useState<string[]>([]),[result,R]=useState<Result|null>(null),[code,C]=useState(''),[stress,ST]=useState<Stress|null>(null),[opponents,OP]=useState<string[]>([]),[scout,SC]=useState<Scout|null>(null)
  const [counterTarget,CT]=useState(''),[counterArmy,CA]=useState(''),[counterRange,CR]=useState('all'),[counterResult,CRes]=useState<Counter|null>(null)
  const [verified,V]=useState<boolean|null>(null)
  async function load(){L(true);E('');try{setCatalog(await post<Catalog>('combat-catalog'))}catch(e){E(e instanceof Error?e.message:'Could not load Army profiles.')}finally{L(false)}}
  useEffect(()=>{void load();post<{verified:boolean,enrolled?:boolean}>('status').then(d=>V(Boolean(d.verified||d.enrolled))).catch(()=>V(false));if(initialTab==='scout')post<Scout>('combat-scout').then(SC).catch(e=>E(e.message))},[initialTab])
  function changeModel(n:1|2,id:string){n===1?O(id):T(id);S(s=>({...s,weapon:'auto',aro:'auto',[n===1?'linked1':'linked2']:false,[n===1?'wounds1':'wounds2']:null,[n===1?'state1':'state2']:'normal'}));R(null);I([])}
  function update(s:Partial<Settings>){S(prev=>({...prev,...s}));R(null)}
  async function run(action:'matchup'|'import'|'stress'|'scout',changes:Partial<Settings>={}){
    if(busy)return
    B(action);E('')
    try{
      if(action==='matchup'){R(null);const next={...settings,...changes};S(next);const d=await post<Result>('combat-matchup',{modelOne:one,modelTwo:two,settings:next});S(d.settings);R(d)}
      if(action==='import'){R(null);const d=await post<Imported>('combat-import',{link:link.trim()});O(d.modelOne);T(d.modelTwo);S(d.settings);I(d.warnings)}
      if(action==='stress'){ST(null);ST(await post<Stress>('combat-stress',{code:code.trim(),opponents}))}
      if(action==='scout')SC(await post<Scout>('combat-scout'))
    }catch(e){E(e instanceof Error?e.message:'Please retry.')}finally{B('')}
  }
  async function counters(){B('counters');E('');CRes(null);try{CRes(await post<Counter>('workspace-counters',{target:counterTarget,army:counterArmy,range:counterRange}))}catch(e){E(e instanceof Error?e.message:'Counter ranking unavailable.')}finally{B('')}}
  function chooseTab(next:typeof tab){setTab(next);E('');if(next==='scout'&&!scout)void run('scout')}
  function chooseScout(r:Recommendation){T(r.profile.id);S(s=>({...s,direction:0,kind:'shooting',weapon:'auto',aro:'auto',linked2:r.linked&&r.profile.fireteamCapable,state2:'normal',wounds2:null,firewall2:0}));R(null);I([]);setTab('matchup')}
  const profiles=catalog?.profiles||[]
  const current1=profiles.find(p=>p.id===one),current2=profiles.find(p=>p.id===two)
  const availableTabs:readonly (readonly [typeof tab,string])[]=initialTab==='scout'
    ? [['scout','Scouting'],['matchup','Matchup practice']]
    : tab==='stress' ? [['matchup','Matchup'],['counters','ARO counters'],['stress','List stress test']]
    : [['matchup','Matchup'],['counters','ARO counters']]
  return <main className="portal-shell combat-lab">
    <header><p className="combat-muted">LOBO’S LITTLE HELPER / DETERMINISTIC ANALYSIS</p><h1>{armyMode?'Army Lab · Stress test':initialTab==='scout'?'Scouting':'Combat Lab'}</h1><p>Two exact profiles, all range bands, list coverage and public-data scouting. No AI credits required for these calculations.</p></header>
    {armyMode?<p><Link to="/army-lab">← Army Lab controls</Link></p>:<nav aria-label="Combat Lab tools" className="combat-tabs">{availableTabs.map(([id,label])=><button type="button" key={id} aria-pressed={tab===id} disabled={!!busy} onClick={()=>chooseTab(id)}>{label}</button>)}</nav>}
    {loading&&<p role="status">Loading exact Army profiles…</p>}
    {error&&<p role="alert" className="combat-warnings">{error} {!catalog&&<button type="button" onClick={()=>void load()}>Retry</button>}</p>}
    {busy&&<p role="status">Working on {busy}…</p>}
    {tab==='matchup'&&catalog&&<><section className="combat-panel" aria-label="Matchup controls"><h2>Set up the exchange</h2><fieldset disabled={!!busy}>
      <label>Import a Calculator share link<input type="url" value={link} onChange={e=>LinkValue(e.target.value)} maxLength={4096} placeholder="https://infinitythecalculator.com/?mode=matchup…"/></label><button type="button" disabled={!link.trim()} onClick={()=>void run('import')}>Import conditions</button>
      <Warnings items={importWarnings}/>
      <div className="combat-two"><ProfilePicker label="Model 1" profiles={profiles} value={one} onChange={id=>changeModel(1,id)}/><ProfilePicker label="Model 2" profiles={profiles} value={two} onChange={id=>changeModel(2,id)}/></div>
      <div className="combat-three"><label>Active model<select value={settings.direction} onChange={e=>update({direction:Number(e.target.value),weapon:'auto',aro:'auto'})}><option value={0}>Model 1</option><option value={1}>Model 2</option></select></label>
      <label>Combat type<select value={settings.kind} onChange={e=>update({kind:e.target.value,weapon:'auto',aro:'auto'})}><option value="shooting">Shooting</option><option value="cc">Engaged CC</option><option value="hacking">Hacking</option></select></label>
      <label>Goal<select value={settings.goal} onChange={e=>update({goal:e.target.value})}><option value="neutralize">Neutralize</option><option value="damage">Damage</option><option value="kill">Kill</option><option value="state">Apply state</option></select></label></div>
      <label>Range band<select value={settings.range} disabled={settings.kind!=='shooting'} onChange={e=>update({range:e.target.value,weapon:'auto',aro:'auto'})}>{catalog.ranges.map(r=><option key={r} value={r}>{r}″</option>)}</select></label>
      <div className="combat-two"><Conditions n={1} settings={settings} profile={current1} update={update}/><Conditions n={2} settings={settings} profile={current2} update={update}/></div>
      {result&&<div className="combat-two"><label>Legal weapon / ammo<select value={settings.weapon} onChange={e=>void run('matchup',{weapon:e.target.value,aro:'auto'})}><option value="auto">Auto: best for goal</option>{result.weapons.map(w=><option key={w}>{w}</option>)}</select></label><label>Legal ARO<select value={settings.aro} onChange={e=>void run('matchup',{aro:e.target.value})}><option value="auto">Auto: minimize goal</option>{result.aros.map(a=><option key={a}>{a}</option>)}</select></label></div>}
      <button className="combat-primary" type="button" disabled={!one||!two} onClick={()=>void run('matchup')}>Calculate exact odds</button></fieldset></section>
      {result&&<MatchResult result={result} onChoose={range=>void run('matchup',{range,weapon:'auto',aro:'auto'})}/>}
    </>}
    {tab==='counters'&&catalog&&<><section className="combat-panel"><h2>Find ARO counters</h2><p>Ranks legal reactive responses using LLH’s benchmark engine. Direct templates are excluded; +1SD requires a legal Fireteam.</p><fieldset disabled={!!busy}>
    <ProfilePicker label="Enemy target" profiles={profiles} value={counterTarget} onChange={id=>{CT(id);CRes(null)}}/>
    <label>Counter army<select value={counterArmy} onChange={e=>CA(e.target.value)}><option value="">All armies</option>{Array.from(new Map(profiles.map(p=>[p.armyId,p.army])).entries()).sort((a,b)=>a[1].localeCompare(b[1])).map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></label>
    <label>Range<select value={counterRange} onChange={e=>CR(e.target.value)}>{['all','16-32','16-24','24-32','32-40'].map(r=><option key={r}>{r}</option>)}</select></label>
    <button className="combat-primary" type="button" disabled={!counterTarget} onClick={()=>void counters()}>Find counters</button></fieldset></section>
    {counterResult&&<section className="combat-result"><h2>{counterResult.target} · {counterResult.army}</h2>{counterResult.results.map((r,i)=><details key={i} open={i===0}><summary>{i+1}. {r.name} · {r.state} · {r.weapon}</summary><div className="combat-scroll"><table><thead><tr><th>Range</th><th>ARO weapon</th><th>F2F win</th><th>Effect</th><th>Survival</th></tr></thead><tbody>{r.bands.map(b=><tr key={b.range}><td>{b.range}″</td><td>{b.aroWeapon}</td><td>{b.reactiveWin.toFixed(1)}%</td><td>{b.meaningfulEffect.toFixed(1)}%</td><td>{b.survival.toFixed(1)}%</td></tr>)}</tbody></table></div></details>)}</section>}</>}
    {tab==='stress'&&catalog&&<><section className="combat-panel"><h2>Stress-test your own list</h2><p>Compare best ranged attacks, ARO coverage and the result of losing the best gunfighter. Your code is not saved, logged, shared or sent to an external decoder.</p>
      {verified===false?<p>Sign in through <Link to="/army-lab">Army Lab</Link> using a registered Portal account to analyze your list.</p>:<fieldset disabled={!!busy||!verified}><label>Infinity Army code<textarea value={code} onChange={e=>C(e.target.value)} maxLength={4096} rows={4} autoComplete="off" placeholder="Paste only your own exported Army code"/></label>
      <label>Benchmark opponents (optional, up to six)<select multiple size={6} value={opponents} onChange={e=>{const selected=Array.from(e.target.selectedOptions).map(o=>o.value);if(selected.length<=6)OP(selected)}}>{catalog.opponents.map(o=><option key={o.id} value={o.id}>{o.profile.name} · {o.archetype}{o.linked?' · linked':''}</option>)}</select></label>
      <small>Leave empty for the six representative benchmark opponents. On mobile, use the native multi-select.</small><button className="combat-primary" disabled={!code.trim()} type="button" onClick={()=>void run('stress')}>Stress-test list</button></fieldset>}</section>
      {stress&&<StressResult data={stress}/>}
    </>}
    {tab==='scout'&&<><ScoutPanel data={scout} onOpponent={chooseScout}/>{!scout&&!busy&&<button type="button" onClick={()=>void run('scout')}>Load scouting data</button>}</>}
  </main>
}
