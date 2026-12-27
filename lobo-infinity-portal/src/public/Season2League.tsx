import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { GOOGLE_FORM_URLS } from '../config/googleForms'
import { LOBO_DISCORD_INVITE_URL } from '../config/communityLinks'
import { isPastEvent } from '../config/eventLifecycle'
import { getEventNavigationConfig } from '../config/eventNavigation'
import type { PublicEvent } from './snapshotTypes'
import { season2Parents, season2OptionUrl, validateSeason2Projection } from './season2LeagueTypes'
import type { Season2Draw, Season2Fixture, Season2Option, Season2ParentId, Season2Round, Season2Standing, Season2Subdivision } from './season2LeagueTypes'
import './Season2League.css'

const BASE='/event/event-league-season-2'
type Section='pairings'|'missions'|'standings'|'roster'|'results'
const SECTION_NAMES:Record<Section,string>={pairings:'Pairings',missions:'Missions & Maps',standings:'Standings',roster:'Roster',results:'Results'}
const sectionFor=(value:string):Section=>value==='missions'||value==='rounds'||value==='schedule'?'missions':value==='standings'?'standings':value==='players'||value==='roster'?'roster':value==='results'?'results':'pairings'
const label=(id:Season2ParentId)=>season2Parents.find(p=>p.id===id)?.label??id
const date=(value:string)=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'))
const days=(round:Season2Round)=>date(round.start)+' – '+date(round.end)
const eastDate=()=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/New_York'}).format(new Date())
function currentRound(draw:Season2Draw) {
 const today=eastDate()
 return draw.rounds.find(r=>today>=r.start&&today<=r.end)?.number??(today<draw.rounds[0].start?1:5)
}
type Identity={signedIn:boolean;verified:boolean;player?:string}
function useSeason2Identity() {
 const [identity,setIdentity]=useState<Identity|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 useEffect(()=>{
  const controller=new AbortController()
  fetch('/api/llh',{method:'POST',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({action:'season2-my-identity'}),signal:controller.signal})
   .then(async response=>{const result=await response.json();if(!response.ok||typeof result.signedIn!=='boolean'||typeof result.verified!=='boolean')throw Error('Match sign-in is temporarily unavailable.');setIdentity({signedIn:result.signedIn,verified:result.verified,player:result.verified&&typeof result.player==='string'?result.player:undefined})})
   .catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Match sign-in is unavailable.')})
  return()=>controller.abort()
 },[])
 async function signIn() {
  setBusy(true);setError('')
  try{
   const response=await fetch('/api/aurora-signup?action=login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({returnPath:BASE})})
   const data=await response.json()
   if(!response.ok||typeof data.authorizeUrl!=='string'||!data.authorizeUrl.startsWith('https://discord.com/oauth2/authorize?'))throw Error('Discord sign-in unavailable.')
   window.location.assign(data.authorizeUrl)
  }catch(e){setError(e instanceof Error?e.message:'Sign-in unavailable.');setBusy(false)}
 }
 return {identity,error,busy,signIn}
}
function OptionCard({option,kind}:{option:Season2Option;kind:'Mission'|'Map'}) {
 const url=season2OptionUrl(option,kind)
 return <article className="s2-option"><span className="s2-kicker">{kind}</span><h3>{option.name}</h3>{url&&kind==='Mission'?<a href={url} target="_blank" rel="noopener noreferrer">Mission reference ↗</a>:url?<Link to={new URL(url).pathname}>Map reference →</Link>:<p>Reference unavailable</p>}</article>
}

export default function Season2League({event,routeSection}:{event:PublicEvent & {season2Draw:Season2Draw;season2Standings?:Season2Standing[]};routeSection:string}) {
 const draw=event.season2Draw,rows=event.season2Standings
 if(!validateSeason2Projection(draw,rows))return <main className="portal-shell"><section className="panel" role="status"><h1>Lobo League Season 2</h1><p>The published league data is temporarily unavailable. Please refresh shortly. Match actions are disabled until the complete draw and standings are available.</p><Link to="/rules?eventId=event-league-season-2">Rules</Link></section></main>
 return <Season2Hub event={event} draw={draw} rows={rows!} routeSection={routeSection}/>
}

function Season2Hub({event,draw,rows,routeSection}:{event:PublicEvent;draw:Season2Draw;rows:Season2Standing[];routeSection:string}) {
 const [params,setParams]=useSearchParams()
 const section=sectionFor(routeSection)
 const selectedDivision=params.get('division')
 const division:Season2ParentId=season2Parents.some(p=>p.id===selectedDivision)?selectedDivision as Season2ParentId:'main'
 const selectedGroup=params.get('subdivision')
 const subdivision:'all'|Season2Subdivision=selectedGroup==='A'||selectedGroup==='B'?selectedGroup:'all'
 const selectedRound=Number(params.get('round'))
 const round=draw.rounds.find(r=>r.number===selectedRound)??draw.rounds.find(r=>r.number===currentRound(draw))!
 const {identity,error,busy,signIn}=useSeason2Identity()
 const players=useMemo(()=>new Map(draw.players.map(p=>[p.id,p])),[draw])
 const myPlayer=identity?.verified&&identity.player?draw.players.find(p=>p.name===identity.player):undefined
 const myMatch=myPlayer&&draw.fixtures.find(f=>f.roundId===round.id&&[f.playerA,f.playerB].includes(myPlayer.id))
 const [matchDetails,setMatchDetails]=useState('')
 const [copied,setCopied]=useState(false)
 const filteredPlayers=draw.players.filter(p=>p.parent===division&&(subdivision==='all'||p.subdivision===subdivision))
 const fixtures=draw.fixtures.filter(f=>f.parent===division&&f.roundId===round.id&&(subdivision==='all'||f.subdivision===subdivision))
 const member=(id:string|null)=>id?players.get(id)?.name??'Unknown player':''
 const inactive=isPastEvent(event)
 const registrationOpen=!inactive&&/registration open/i.test([event.status,event.lifecycleStage].join(' '))
 const registrationUrl=getEventNavigationConfig(event.id)?.registrationUrl
 const today=eastDate()
 const reportWindow=today>=round.start&&today<='2027-03-31'
 const canReport=Boolean(myMatch&&myMatch.kind==='match'&&myMatch.status==='scheduled'&&!inactive&&reportWindow)
 function select(key:string,value:string){
  const next=new URLSearchParams(params);next.set(key,value)
  if(key==='division')next.delete('subdivision')
  setParams(next);setMatchDetails('');setCopied(false)
 }
 function viewMyGroup(){
  if(!myPlayer)return
  const next=new URLSearchParams(params);next.set('division',myPlayer.parent);next.set('subdivision',myPlayer.subdivision);setParams(next)
 }
 function path(s:Section) {
  const next=new URLSearchParams()
  if(params.has('division'))next.set('division',division)
  if(params.has('subdivision'))next.set('subdivision',subdivision)
  if(params.has('round'))next.set('round',String(round.number))
  return BASE+'/'+(s==='roster'?'players':s)+(next.size?'?'+next:'')
 }
 function getMatchText(f:Season2Fixture) {
  return 'Lobo League Season 2 · '+label(f.parent)+' · Subdivision '+f.subdivision+' · Round '+round.number+' ('+days(round)+') · '+member(f.playerA)+' vs '+member(f.playerB)+' · Fixture '+f.id
 }
 async function copyMatch(f:Season2Fixture){
  const text=getMatchText(f);setMatchDetails(text)
  try{await navigator.clipboard.writeText(text);setCopied(true)}catch{setCopied(false)}
 }
 function resultLink(f:Season2Fixture) {
  return f.status==='completed'&&typeof f.resultId==='string'&&/^\d+$/.test(f.resultId)?<Link to={'/games/'+f.resultId}>Result →</Link>:null
 }
 const ranking=rows.filter(r=>r.parent===division&&(subdivision==='all'||r.subdivision===subdivision)).sort((a,b)=>{
  const rank=(r:Season2Standing)=>subdivision==='all'?r.rank:r.subdivisionRank
  return (rank(a)??Number.MAX_SAFE_INTEGER)-(rank(b)??Number.MAX_SAFE_INTEGER)||a.name.localeCompare(b.name)
 })
 const completed=draw.fixtures.filter(f=>f.kind==='match'&&f.status==='completed').length

 return <main className="portal-shell s2-league">
  <header className="s2-hero"><div><p className="s2-kicker">January – March 2027</p><h1>Lobo League Season 2</h1><p>40 players · 4 divisions · 4 games per player · one bye over five rounds</p></div><div className="s2-context"><Link to="/rules?eventId=event-league-season-2">Rules</Link><Link to={path('roster')} aria-current={section==='roster'?'page':undefined}>Roster</Link>{registrationOpen&&registrationUrl&&<a href={registrationUrl} target="_blank" rel="noopener noreferrer">Register ↗</a>}</div></header>
  <nav className="s2-view-nav" aria-label="Season 2 sections">{(['pairings','missions','standings','results'] as const).map(s=><Link key={s} to={path(s)} aria-current={section===s?'page':undefined}>{SECTION_NAMES[s]}</Link>)}</nav>
  <div className="s2-progress"><span><strong>{completed}</strong> / 80 matches complete</span><span>40 placed · {event.registeredCount??40} registered</span><span>Jan 1 – Mar 11 · Makeups Mar 12 – 31</span></div>
  {registrationOpen&&<p className="s2-note">The published draw is frozen. New registrants are not automatically added to fixtures and require Commissioner review.</p>}
  <div className="s2-section-nav"><div className="s2-controls">
   {section!=='missions'&&<><label>Division<select aria-label="Division" value={division} onChange={e=>select('division',e.target.value)}>{season2Parents.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label><label>Subdivision<select aria-label="Subdivision" value={subdivision} onChange={e=>select('subdivision',e.target.value)}><option value="all">Both A &amp; B</option><option value="A">Subdivision A</option><option value="B">Subdivision B</option></select></label></>}
   {(section==='pairings'||section==='missions')&&<label>Round<select aria-label="Round" value={round.number} onChange={e=>select('round',e.target.value)}>{draw.rounds.map(r=><option key={r.id} value={r.number}>Round {r.number} · {days(r)}</option>)}</select></label>}
  </div></div>

  {section==='pairings'&&<>
   <section className="s2-my-match" aria-label="My Match"><span className="s2-kicker">My Match</span>
    {error?<p role="status">{error} Public pairings remain available.</p>:!identity?<p role="status">Checking your linked Portal account…</p>:!identity.verified?<><p>{identity.signedIn?'Your Discord account is not linked to a confirmed Portal player.':'Sign in with Discord to see your match and reporting options.'}</p><div className="s2-actions"><button type="button" className="s2-primary" disabled={busy} onClick={()=>void signIn()}>{identity.signedIn?'Switch Discord account':'Sign in with Discord'}</button><Link to="/join">Link your Portal profile</Link></div></>:!myPlayer?<p>Your verified Portal player is not in the published Season 2 draw.</p>:myMatch?<><h2>{myPlayer.name}{myMatch.kind==='bye'?' — Bye':' vs '+member(myMatch.playerA===myPlayer.id?myMatch.playerB:myMatch.playerA)}</h2><p>{label(myMatch.parent)} · Subdivision {myMatch.subdivision} · Round {round.number} · {days(round)}</p>
     {myMatch.kind==='bye'?<p>No match to arrange or report this round.</p>:myMatch.status==='completed'?<p>This match is complete. {resultLink(myMatch)}</p>:<>
      <div className="s2-actions">
       {!inactive&&<a className="s2-action" href={LOBO_DISCORD_INVITE_URL} target="_blank" rel="noopener noreferrer">Arrange on Discord ↗</a>}
       {canReport&&<a className="s2-action s2-primary" href={GOOGLE_FORM_URLS.league} target="_blank" rel="noopener noreferrer">Report League game ↗</a>}
       <button type="button" onClick={()=>void copyMatch(myMatch)}>Copy fixture details</button>
       <button type="button" onClick={viewMyGroup}>View my subdivision</button>
      </div>
      {!canReport&&!inactive&&<p>Reporting opens when this round starts and remains available through March 31.</p>}
      {canReport&&<p>Use the official League form for this fixture. The result may be held for Commissioner review. Only an accepted result counts in standings. Report the actual play date and approved mission/map choice. The LLH game code remains optional.</p>}
      {matchDetails&&<p role="status">{copied?'Fixture details copied.':'Copy these fixture details manually:'} <span>{matchDetails}</span></p>}
     </>}
    </>:<p>Your match could not be located in the current published draw.</p>}
   </section>
   <div className="s2-heading"><div><p className="s2-kicker">{label(division)}</p><h2>Round {round.number} pairings</h2><p>{days(round)} · {fixtures.filter(f=>f.kind==='match').length} matches · {fixtures.filter(f=>f.kind==='bye').length} byes</p></div><Link className="s2-action" to={path('missions')}>Round missions & maps →</Link></div>
   {(['A','B'] as const).filter(s=>subdivision==='all'||subdivision===s).map(s=><section key={s} className="s2-panel"><h3>Subdivision {s}</h3><ul className="s2-match-list">{fixtures.filter(f=>f.subdivision===s).sort((a,b)=>Number(a.kind==='bye')-Number(b.kind==='bye')).map(f=><li key={f.id} className={[f.kind==='bye'?'s2-bye':'',myPlayer&&[f.playerA,f.playerB].includes(myPlayer.id)?'s2-owned':''].join(' ')}><div><strong>{member(f.playerA)}</strong>{f.kind==='match'&&<><span className="s2-vs">vs</span><strong>{member(f.playerB)}</strong></>}</div><span className="s2-badge">{f.kind==='bye'?'Bye · no match':f.status==='completed'?'Completed':'Scheduled'} {resultLink(f)}</span></li>)}</ul></section>)}
   <p className="s2-note">Makeup window: March 12 – 31. Rescheduled matches remain attached to their original round.</p>
  </>}
  {section==='missions'&&<><div className="s2-heading"><div><p className="s2-kicker">Shared by all four divisions</p><h2>Round {round.number} missions &amp; maps</h2><p>{days(round)} · two distinct map choices per mission, the same for every subdivision.</p><p>Roll a die each: the higher roll chooses the mission; the lower roll chooses one of its two compatible maps.</p></div></div><section className="s2-pair-grid" aria-label="Round missions and maps">{round.missions.map((mission,i)=><div className="s2-option-pair" key={mission.id}><h3>Option {i+1}</h3><OptionCard kind="Mission" option={mission}/>{round.maps.filter(map=>map.assignedMissionId===mission.id).map(map=><OptionCard key={map.id} kind="Map" option={map}/>)}</div>)}</section></>}
  {section==='standings'&&<><div className="s2-heading"><div><p className="s2-kicker">{label(division)} · {subdivision==='all'?'Combined parent division':'Subdivision '+subdivision}</p><h2>Standings</h2><p>Accepted completed matches only. Byes do not count as games or points.</p></div></div><section className="s2-panel s2-table-panel"><div tabIndex={0} className="s2-table-scroll" aria-label="Scrollable standings table"><table><caption className="s2-visually-hidden">{label(division)} standings</caption><thead><tr>{['Rank','Player','Group','Games','W','D','L','TP','OP','VP'].map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead><tbody>{ranking.map(r=><tr key={r.id}><td>{r.games===0?'—':(subdivision==='all'?r.rank:r.subdivisionRank)??'—'}</td><th scope="row">{r.name}</th><td>{r.subdivision}</td>{[r.games,r.wins,r.draws,r.losses,r.tp,r.op,r.vp].map((n,i)=><td key={i}>{n}</td>)}</tr>)}</tbody></table></div></section></>}
  {section==='roster'&&<><div className="s2-heading"><div><p className="s2-kicker">{label(division)}</p><h2>Subdivision members</h2><p>Each player belongs to one subdivision.</p></div></div>{(['A','B'] as const).filter(s=>subdivision==='all'||subdivision===s).map(s=><section className="s2-panel" key={s}><h3>Subdivision {s}</h3><ul className="s2-roster">{filteredPlayers.filter(p=>p.subdivision===s).map(p=><li key={p.id}>{p.name}</li>)}</ul></section>)}</>}
  {section==='results'&&<><div className="s2-heading"><div><p className="s2-kicker">{label(division)}</p><h2>Accepted results</h2></div></div><section className="s2-panel"><ul className="s2-match-list">{draw.fixtures.filter(f=>f.parent===division&&(subdivision==='all'||f.subdivision===subdivision)&&f.kind==='match'&&f.status==='completed').map(f=><li key={f.id}><div><strong>{member(f.playerA)}</strong><span className="s2-vs">vs</span><strong>{member(f.playerB)}</strong></div>{resultLink(f)??<span>Completed</span>}</li>)}</ul>{!draw.fixtures.some(f=>f.parent===division&&(subdivision==='all'||f.subdivision===subdivision)&&f.status==='completed')&&<p>No accepted results for this selection yet.</p>}</section></>}
 </main>
}
