import { useEffect } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import planningCalendar from './2027-planning.ics?raw'
import { iglStarts } from './iglSchedule'
import './EventCalendar.css'

type Event = { id: string; name: string; start: string; end: string; confirmed?: boolean; to?: string; image: string }
const events: Event[] = [
 {id:'league2',image:'card-League-S2.webp',name:'Lobo League Season 2',start:'2027-01-01',end:'2027-03-31',confirmed:true,to:'/event/event-league-season-2'},
 {id:'igl1',image:'card-IGL-January.webp',name:'IGL — January',start:iglStarts[0].date,end:iglStarts[iglStarts.length-1].date,to:'/igl'},
 {id:'aurora',image:'card-Aurora-VII.webp',name:'Aurora VII',to:'/campaign/aurora-vii',start:'2027-02-01',end:'2027-02-28'},
 {id:'olympics',image:'card-Olympics.webp',name:'Infinity Olympics',start:'2027-04-01',end:'2027-06-30'},
 {id:'league3',image:'card-League-S3.webp',name:'Lobo League Season 3',start:'2027-05-01',end:'2027-07-31'},
 {id:'igl2',image:'card-IGL-July.webp',name:'IGL — July',start:'2027-07-01',end:'2027-07-31'},
 {id:'league4',image:'card-League-S4.webp',name:'Lobo League Season 4',start:'2027-09-01',end:'2027-11-30'},
 {id:'roulette',image:'card-Army-Roulette.webp',name:'Army Roulette',start:'2027-10-01',end:'2027-10-30'},
 {id:'top40',image:'card-Top-40.webp',name:'Lobo Top 40',start:'2027-11-01',end:'2027-12-31'}
]
const day = (s:string)=>new Date(s+'T00:00:00Z')
const format = (s:string)=>day(s).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})
const today = ()=>{const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(type=>parts.find(p=>p.type===type)?.value).join('-')}
const art = (e:Event)=>'/assets/portal-artwork/calendar-2027/'+e.image
const eventPath=(e:Event)=>e.to ?? ('#calendar-'+e.id)
const notes:Record<string,string>={
 league2:'Makeups Mar 12–31.',
 aurora:'February launch window · 12 weeks from the opening briefing. Start date TBA.',
 olympics:'Interest check Mar 31 · Qualifying in April · Rosters by Apr 30 · Rounds May 1, 15 & 29 · Medal games Jun 12–25 · Buffer Jun 26–30.',
 league3:'Makeups Jul 10–31.',
 igl2:'July launch window · August play · September reserved for finals or delays. Dates TBA.',
 league4:'Makeups Nov 10–30.',
 roulette:'Round 1 · Oct 1–10 · Round 2 · Oct 11–20 · Round 3 · Oct 21–30',
 top40:'Seeding in October · November launch · Closing rounds and final in December. Dates TBA.'
}
function dateLabel(e:Event){
 if(e.id==='aurora')return 'February launch'
 if(e.id==='igl2')return 'July launch'
 if(e.id==='top40')return 'November – December'
 if(e.id==='olympics')return 'April – June'
 return (e.id==='igl1'?'Round starts · ':'')+format(e.start)+' – '+format(e.end)
}
function EventCard({event,compact=false}:{event:Event;compact?:boolean}){
 const now=today()
 const remaining=Math.ceil((day(event.start).getTime()-day(now).getTime())/86400000)
 const body=<><img src={art(event)} alt="" loading="lazy"/>
 <div><h3>{event.name}</h3>
 <p>{dateLabel(event)}</p>
 <p>{event.confirmed?'Confirmed dates':'Provisional dates'}{['aurora','igl2','top40','olympics'].includes(event.id)?null:<> · {now>event.end?(event.id==='igl1'?'All rounds scheduled':'Window ended'):remaining>0?(event.confirmed?'Starts in ':'Planned in ')+remaining+' days':event.confirmed?'In progress':'Planned window'}</>}</p>
 {event.id==='igl1'&&<p>Six rounds · Final TBA</p>}
 {event.to&&notes[event.id]&&<p>{notes[event.id]}</p>}
 {event.to?<span>Visit event page →</span>:compact?<span>View on calendar →</span>:<p>{notes[event.id]}</p>}</div></>
 return event.to||compact?<Link className="annual-event annual-event-link" to={event.to??('/calendar'+eventPath(event))}>{body}</Link>:
 <article className="annual-event" tabIndex={-1} id={'calendar-'+event.id}>{body}</article>
}
export function UpcomingEvents(){
 const upcoming=events.filter(e=>e.end>=today()).slice(0,3)
 return <section className="annual-calendar annual-upcoming"><header><h2>Upcoming events</h2><div><Link to="/events">Current & past events</Link> · <Link to="/calendar">Full 2027 calendar →</Link></div></header><div className="annual-grid">{upcoming.map(event=><EventCard compact key={event.id} event={event}/>)}</div></section>
}
function exportCalendar(){
 const url=URL.createObjectURL(new Blob([planningCalendar.replace(/\r?\n/g,'\r\n')],{type:'text/calendar;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download='Lobo-Infinity-2027.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export default function EventCalendar(){
 const location=useLocation()
 useEffect(()=>{
  if(location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView()
 },[location.hash])
 const id=new URLSearchParams(location.search).get('event')
 const selected=events.find(e=>e.id===id?.replace(/^roulette[123]$/, 'roulette'))
 if(selected)return <Navigate replace to={selected.to ?? ('/calendar#calendar-'+selected.id)}/>

 return <main className="lp-start annual-calendar"><p>Lobo Infinity Portal</p><header><h1>2027 Event Calendar</h1><button type="button" onClick={exportCalendar}>Export calendar (.ics)</button></header><p>Plan your year. Provisional dates are planning windows and may change.</p>
 <div className="annual-timeline" aria-label="Annual event timeline">{events.map(e=><div key={e.id} className="annual-track">{e.to?<Link to={e.to}>{e.name}</Link>:<a href={eventPath(e)}>{e.name}</a>}<small>{dateLabel(e)}</small><div className="annual-months">{Array.from({length:12},(_,i)=>{const month=String(i+1).padStart(2,'0');const active=e.start.slice(5,7)<=month&&e.end.slice(5,7)>=month;return <span key={month} className={active?'annual-active':''} title={new Date(2027,i,1).toLocaleDateString('en-US',{month:'long'})}>{new Date(2027,i,1).toLocaleDateString('en-US',{month:'short'})}</span>})}</div></div>)}</div>
 <div className="annual-grid">{events.map(event=><EventCard key={event.id} event={event}/>)}</div></main>
}
