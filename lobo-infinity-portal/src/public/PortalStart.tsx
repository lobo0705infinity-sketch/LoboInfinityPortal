import { UpcomingEvents } from './EventCalendar'
import { getDiscordCommunityLink } from '../config/communityLinks'
import { Link, useLocation } from 'react-router-dom'
import { useSettings } from '../contexts/SettingsContext'
import { useState } from 'react'
import PortalIcon, { type PortalIconName } from '../components/PortalIcon'
import './PortalStart.css'
import './NavigationReview.css'

type Destination = { title:string; description:string; to:string; icon:PortalIconName }
type Section = { id:string; title:string; description:string; icon:PortalIconName; primary:Destination; links:Destination[]; matches:string[] }
const destination = (title:string,description:string,to:string,icon:PortalIconName):Destination => ({title,description,to,icon})
export const portalSections:Section[] = [
 { id:'events',title:'Events',description:'Enter an event, check its schedule, and follow the standings.',icon:'timeline',
   primary:destination('2027 event calendar','See dates and registration windows for the whole year.','/calendar','timeline'),
   links:[
     destination('Lobo League · Season 2','Registration, divisions, rounds and standings.','/event/event-league-season-2','standings'),
     destination('IGL · January','Official registration and reporting in CorvuSphere; Portal pairings and rankings.','/igl','standings'),
     destination('Aurora VII','Campaign registration, map, results and player guide.','/campaign/aurora-vii','maps'),
     destination('Top 40','Bracket, rules, games and published results.','/event/lobos-top-40','standings'),
     destination('All events and archives','Current and previous events, including team tournaments.','/events','timeline'),
   ],matches:['/calendar','/events','/event','/campaign','/igl','/standings','/schedule','/league-operations','/team-tournament'] },
 { id:'play',title:'Play',description:'Arrange matches, exchange lists privately and report results.',icon:'players',
   primary:destination('Find or arrange a game','Set availability, find an opponent or privately lock army lists.','/game-workspace','players'),
   links:[
     destination('League rounds & opponents','See the January League round schedule, including makeups.','/event/event-league-season-2/rounds','timeline'),
     destination('Report a League or casual game','Submit scores and army lists to the Lobo Portal.','/submit-game','submit'),
     destination('Report an IGL game','Follow the link to CorvuSphere. IGL scores are not submitted here.','/igl','submit'),
     destination('Report an Aurora game','Campaign-specific reporting and status.','/campaign/aurora-vii/submit','submit'),
     destination('Top 40 bracket','Check your opponent and tournament status.','/event/lobos-top-40/bracket','standings'),
   ],matches:['/game-workspace','/submit-game','/casual-result','/match-finder'] },
 { id:'army-tools',title:'Army Tools',description:'Build better lists, compare profiles and prepare your army for TTS.',icon:'army',
   primary:destination('Army Lab','Build, analyze, randomize, stress-test and export army lists.','/army-lab','army'),
   links:[
     destination('Combat Lab','Compare exact profiles, matchups and ARO counters.','/combat-lab','compare'),
     destination('Army Intelligence','Explore factions, profiles, ratings and usage.','/army-intelligence','analytics'),
     destination('Published army lists','Browse lists shared after games and events.','/army-lists','army'),
   ],matches:['/army-lab','/combat-lab','/army-intelligence','/intelligence','/army-lists'] },
 { id:'player-intelligence',title:'Player Intelligence',description:'Look up players, rankings, public results and history.',icon:'analytics',
   primary:destination('Player rankings','Compare Portal Elo and InfinityTheMeta ratings.','/elo','hall'),
   links:[
     destination('Scouting','Explore published faction history and matchup practice.','/scouting','search'),
     destination('Player directory','Find profiles and public game history.','/players','players'),
     destination('Compare players','Look at head-to-head and rivalry results.','/compare','compare'),
     destination('Battle reports','Read published games and scores.','/games','rules'),
     destination('Faction results','Browse results and statistics by faction.','/factions','factions'),
     destination('Mission results','Browse results and performance by mission.','/missions','missions'),
     destination('Analytics','See broader Portal statistics and trends.','/analytics','analytics'),
   ],matches:['/elo','/scouting','/players','/player','/games','/game','/compare','/rivalries','/factions','/faction','/missions','/mission','/mission-results','/analytics','/hall-of-fame'] },
 { id:'resources',title:'Resources',description:'Find the rules, mission guides, maps and help you need.',icon:'rules',
   primary:destination('Rules & Missions','Ask rules questions and find mission references.','/rules-missions','rules'),
   links:[
     destination('TTS map library','Find Workshop maps by mission.','/maps','maps'),
     destination('League rulebook','Read the Portal league rules.','/rules','rules'),
     destination('Portal guide','Learn to use the Portal and its workflows.','/portal-guide','rules'),
     destination('LLH guide','Explore Lobo’s Little Helper and Discord commands.','/little-helper','discord'),
     destination('Community','Find community resources and news.','/community','players'),
     destination('Streams','Browse published streams and recordings.','/streams','streams'),
   ],matches:['/rules-missions','/maps','/rules','/portal-guide','/little-helper','/community','/streams','/dashboard','/explore','/menu'] },
]
export const hubPath=(id:string)=>'/portal/'+id
export function portalSection(path:string){return portalSections.find(s=>path===hubPath(s.id)||s.matches.some(p=>path===p||path.startsWith(p+'/')))}
function Brand(){return <Link className="review-brand" to="/" aria-label="Lobo Infinity Portal home"><svg aria-hidden="true" width="37" height="40" viewBox="0 0 40 44"><path d="M20 1 39 12V32L20 43 1 32V12Z" stroke="#6cc3e9" fill="#11263a"/><path d="M6 9 16 15 20 13 24 15 34 9 30 25 20 36 10 25Z" fill="#d8e6f0"/><path d="M10 17 18 22 20 30 22 22 30 17 25 27 20 33 15 27" fill="#14253b"/><path d="M11 18 18 22 14 23M29 18 22 22 26 23" fill="#ef544d"/></svg><span>LOBO<small>INFINITY PORTAL</small></span></Link>}
export function PortalBar({path}:{path:string}){
 const location=useLocation()
 const [open,setOpen]=useState(false)
 const active=portalSection(path)
 return <header className="review-header">
   <div className="review-notice"><strong>TEST PORTAL</strong><span>Navigation preview · use sample data only · no live submissions</span></div>
   <div className="review-bar">
     <Brand/>
     <button type="button" className="review-menu-toggle" aria-label={open?'Close menu':'Open menu'} aria-expanded={open} aria-controls="review-primary-nav" onClick={()=>setOpen(v=>!v)}>{open?'Close ×':'Menu ☰'}</button>
     <nav id="review-primary-nav" className={'review-primary-nav'+(open?' is-open':'')} aria-label="Main navigation" onClick={()=>setOpen(false)}>
       {portalSections.map(s=><Link to={hubPath(s.id)} key={s.id} aria-current={active?.id===s.id?(location.pathname===hubPath(s.id)?'page':'location'):undefined}>{s.title}</Link>)}
       <Link className="review-mobile-join" to="/join">Join Portal</Link>
     </nav>
     <Link className="review-join" to="/join">Join Portal</Link>
   </div>
   {active&&location.pathname!==hubPath(active.id)&&<div className="review-context"><Link to={hubPath(active.id)}>← {active.title}</Link></div>}
 </header>
}
function DestinationRow({item,featured=false}:{item:Destination;featured?:boolean}){return <Link className={'review-row'+(featured?' featured':'')} to={item.to}><span className="review-row-icon"><PortalIcon name={item.icon}/></span><span><strong>{item.title}</strong><small>{item.description}</small></span><span className="review-arrow" aria-hidden="true">→</span></Link>}
function ReviewFooter(){return <div className="review-foot"><Link to="/portal-guide">Portal guide</Link><Link to="/community">Community</Link><a href="https://ko-fi.com/lobo0705" target="_blank" rel="noreferrer">Support</a><Link to="/commissioner">Commissioner sign-in</Link></div>}
export function PortalStart(){
 return <main className="lp-start review-home">
   <div className="review-intro"><div><p className="review-eyebrow">LOBO INFINITY PORTAL</p><h1>Your next game starts here.</h1><p>Play Infinity, join events and improve your game. Everything you need is in five sections.</p></div></div>
   <UpcomingEvents />
   <section aria-labelledby="review-home-heading"><h2 id="review-home-heading">What would you like to do?</h2><div className="review-home-grid">
     {portalSections.filter(s=>s.id!=='events').map(s=><Link className="review-home-card" key={s.id} to={hubPath(s.id)}><span className="review-row-icon"><PortalIcon name={s.icon}/></span><span><strong>{s.title}</strong><small>{s.description}</small></span><span className="review-arrow" aria-hidden="true">→</span></Link>)}
   </div></section>
   <ReviewFooter/>
 </main>
}
export function PortalHub({section}:{section:Section}){
 const {settings}=useSettings(), discord=getDiscordCommunityLink(settings)
 return <main className="lp-start review-hub"><p className="review-eyebrow">LOBO INFINITY PORTAL</p><h1>{section.title}</h1><p className="review-lede">{section.description}</p>
   <div className="review-list"><DestinationRow item={section.primary} featured/>{section.links.map(item=><DestinationRow key={item.to} item={item}/>)}</div>
   {section.id==='resources'&&<div className="review-external"><a href="https://steamcommunity.com/sharedfiles/filedetails/?id=3719263238" target="_blank" rel="noreferrer">Steam Workshop ↗</a>{discord&&<a href={discord.url} target="_blank" rel="noreferrer">Community Discord ↗</a>}</div>}
 </main>
}
