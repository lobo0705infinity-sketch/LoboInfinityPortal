import { UpcomingEvents } from './EventCalendar'
import { getDiscordCommunityLink } from '../config/communityLinks'
import { Link } from 'react-router-dom'
import { useSettings } from '../contexts/SettingsContext'
import './PortalStart.css'

const destinations = [
 ['aurora','Aurora VII','Narrative campaign','Race for the Gate','/campaign/aurora-vii','home-aurora.webp'],
 ['top','Lobo’s Top 40','Double elimination','Tournament','/event/lobos-top-40','battle-reports-approved-v1.webp'],
 ['league','Lobo League','Season 2 · Jan–Mar 2027','League','/event/event-league-season-2','events-joan-v2.webp'],
 ['stats','Statistics','Rankings and results','Player data','/elo','elo-main-man-v1.webp'],
 ['army','Army Intelligence','Factions, lists and tools','Army tools','/army-intelligence','army-lists-approved-v1.webp'],
 ['maps','Missions & Maps','Mission guides and TTS maps','ITS18','/maps','home-maps.webp'],
 ['llh','Lobo’s Little Helper','Rules, analysis and list building','LLH','/little-helper','little-helper-lobo-robot-v1.webp']
] as const

const groups = [
 [['Rankings','/elo'],['Players','/players'],['Faction results','/factions'],['Mission results','/mission-results'],['Battle reports','/games']],
 [['Faction analysis','/army-intelligence'],['Army lists','/army-lists'],['Lobo’s Little Helper','/little-helper']],
 [['Missions','/missions'],['Map library','/maps']],
 [['Top 40','/event/lobos-top-40'],['Bracket','/event/lobos-top-40/bracket'],['Results','/event/lobos-top-40/results'],['Rules','/event/lobos-top-40/rules'],['Submit game','/submit-game']],
 [['League','/event/event-league-season-2'],['Schedule','/event/event-league-season-2/rounds'],['Standings','/standings?eventId=event-league-season-2'],['Submit game','/submit-game']]
] as const
export function portalSection(path:string) {
 return groups.find(group=>group.some(([,url])=>url!=='/submit-game' && (path===url || path.startsWith(url+'/'))))
}
export function PortalBar({path}:{path:string}) {
 const { settings } = useSettings()
 const discord = getDiscordCommunityLink(settings)
 const links=portalSection(path)
 return <div className="lp-bar">
 <nav aria-label="Portal">
 <Link className="lp-brand" to="/"><svg aria-hidden="true" width="37" height="40" viewBox="0 0 40 44"><path d="M20 1 39 12V32L20 43 1 32V12Z" stroke="#6cc3e9" fill="#11263a"/><path d="M6 9 16 15 20 13 24 15 34 9 30 25 20 36 10 25Z" fill="#d8e6f0"/><path d="M10 17 18 22 20 30 22 22 30 17 25 27 20 33 15 27" fill="#14253b"/><path d="M11 18 18 22 14 23M29 18 22 22 26 23" fill="#ef544d"/></svg>LOBO <small>INFINITY PORTAL</small></Link>
 <Link to="/">Home</Link><Link to="/calendar">Calendar</Link><Link to="/events">Find a Game</Link>{discord && <a href={discord.url} target="_blank" rel="noopener noreferrer">Discord</a>}<Link to="/dashboard">More</Link>
 </nav>
 {links && <nav className="lp-tabs" aria-label="Section">{links.map(([label,url])=><Link key={url} aria-current={path===url?'page':undefined} to={url}>{label}</Link>)}
 {links===groups[2] && <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=3719263238" target="_blank" rel="noopener noreferrer">Steam Workshop ↗</a>}</nav>}
 </div>
}
export function PortalStart(){
 const { settings } = useSettings()
 const signup = settings?.joinCommunityFormUrl?.trim()
 const joinUrl = signup && /^https:\/\/(docs\.google\.com\/forms\/|forms\.gle\/)/i.test(signup) ? signup : 'https://docs.google.com/forms/d/e/1FAIpQLSdDWHT-dgfWtoQ1cyGrckbV_Q3dtBpgp_ocXvf7mdt8ULFXVQ/viewform'
 return <main className="lp-start">
 <p>Lobo Infinity Portal</p><div className="lp-heading"><h1>Choose your destination</h1>
 <div className="lp-actions">
 <a href={joinUrl} target="_blank" rel="noopener noreferrer">Join the Portal ↗</a>
 <a href="https://ko-fi.com/lobo0705" target="_blank" rel="noopener noreferrer">Support on Ko-fi ↗</a>
 </div></div>
 <UpcomingEvents />
 <div className="lp-grid">{destinations.map(([key,title,description,tag,to,image])=>
 <Link key={key} to={to} className={'lp-card lp-'+key} aria-label={title}>
 <img loading={['aurora','top','league','stats'].includes(key)?'eager':'lazy'} src={'/assets/portal-artwork/'+image} alt="" />
 <span className="lp-tag">{tag}</span>
 <div><h2>{title}</h2><p>{description}</p></div><span aria-hidden="true" className="lp-go">→</span>
 </Link>)}
 <Link className="lp-card lp-igl" to="/igl" aria-label="IGL Satellite 2027">
 <span className="lp-tag">Satellite 2027</span>
 <span className="igl-mark" aria-hidden="true">IGL<img loading="lazy" alt="" src="/api/igl-logo" onError={e=>{e.currentTarget.hidden=true}}/></span>
 <div><h2>IGL</h2><p>Infinity Global League</p></div>
 <span aria-hidden="true" className="lp-go">→</span></Link></div>
 </main>
}
