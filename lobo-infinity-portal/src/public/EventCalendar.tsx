import { Link, useLocation } from 'react-router-dom'
import './EventCalendar.css'

type Event = { id: string; name: string; start: string; end: string; confirmed?: boolean; to?: string; image: string }
const events: Event[] = [
 {id:'league2',image:'card-League-S2.webp',name:'Lobo League Season 2',start:'2027-01-01',end:'2027-03-31',confirmed:true,to:'/event/event-league-season-2'},
 {id:'igl1',image:'card-IGL-January.webp',name:'IGL — January',start:'2027-01-01',end:'2027-01-31',to:'/igl'},
 {id:'aurora',image:'card-Aurora-VII.webp',name:'Aurora narrative campaign',start:'2027-02-01',end:'2027-02-28'},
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
const exportEvents=events.flatMap(e=>e.id==='roulette'?[1,2,3].map(round=>({
 ...e,id:e.id+round,name:e.name+' — Round '+round,
 start:'2027-10-'+String(1+(round-1)*10).padStart(2,'0'),end:'2027-10-'+String(round*10)
})):[e])
const eventPath=(e:Event)=>e.to ?? ('/calendar?event='+e.id)
function EventCard({event}:{event:Event}){
 const now=today()
 const remaining=Math.ceil((day(event.start).getTime()-day(now).getTime())/86400000)
 return <Link className="annual-event annual-event-link" to={eventPath(event)}>
 <img src={art(event)} alt="" loading="lazy"/>
 <div><h3>{event.name}</h3><p>{format(event.start)} – {format(event.end)}</p>
 <p>{event.confirmed?'Confirmed dates':'Provisional dates'} · {now>event.end?'Completed window':remaining>0?(event.confirmed?'Starts in ':'Planned in ')+remaining+' days':event.confirmed?'In progress':'Planned window'}</p>
 <span>{event.to?'Visit event page':'Event details'} →</span></div></Link>
}
export function UpcomingEvents(){
 const upcoming=events.filter(e=>e.end>=today()).slice(0,3)
 return <section className="annual-calendar annual-upcoming"><header><h2>Upcoming events</h2><div><Link to="/events">Current & past events</Link> · <Link to="/calendar">Full 2027 calendar →</Link></div></header><div className="annual-grid">{upcoming.map(event=><EventCard key={event.id} event={event}/>)}</div></section>
}
function exportCalendar(){
 const stamp=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z'
 const compact=(s:string)=>s.replace(/-/g,'')
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Lobo Infinity//2027 Events//EN','CALSCALE:GREGORIAN',...exportEvents.flatMap(e=>['BEGIN:VEVENT','UID:2027-'+e.id+'@lobo-infinity-portal.vercel.app','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+compact(e.start),'DTEND;VALUE=DATE:'+compact(new Date(day(e.end).getTime()+86400000).toISOString().slice(0,10)),'SUMMARY:'+e.name,'STATUS:'+(e.confirmed?'CONFIRMED':'TENTATIVE'),'END:VEVENT']),'END:VCALENDAR','']
 const url=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download='Lobo-Infinity-2027.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export default function EventCalendar(){
 const id=new URLSearchParams(useLocation().search).get('event')
 const selected=events.find(e=>e.id===id?.replace(/^roulette[123]$/, 'roulette'))
 if(selected)return <main className="lp-start annual-calendar"><Link to="/calendar">← All events</Link><h1>{selected.name}</h1><img className="annual-hero" src={art(selected)} alt=""/><p>{format(selected.start)} – {format(selected.end)}, 2027</p><p>{selected.confirmed?'Confirmed dates':'Provisional planning window'}</p><p>{selected.id==='olympics'?'National teams competing in Infinity.':selected.id.startsWith('roulette')?'Round 1 · Oct 1–10. Round 2 · Oct 11–20. Round 3 · Oct 21–30.':'Event information and registration updates.'}</p>{selected.to?<Link to={selected.to}>Visit event page →</Link>:<p>Registration and rules to be announced.</p>}</main>

 return <main className="lp-start annual-calendar"><p>Lobo Infinity Portal</p><header><h1>2027 Event Calendar</h1><button type="button" onClick={exportCalendar}>Export calendar (.ics)</button></header><p>Plan your year. Provisional dates are planning windows and may change.</p>
 <div className="annual-timeline" aria-label="Annual event timeline">{events.map(e=><div key={e.id} className="annual-track"><Link to={eventPath(e)}>{e.name}</Link><div className="annual-months">{Array.from({length:12},(_,i)=>{const month=String(i+1).padStart(2,'0');const active=e.start.slice(5,7)<=month&&e.end.slice(5,7)>=month;return <span key={month} className={active?'annual-active':''} title={new Date(2027,i,1).toLocaleDateString('en-US',{month:'long'})}>{new Date(2027,i,1).toLocaleDateString('en-US',{month:'short'})}</span>})}</div></div>)}</div>
 <div className="annual-grid">{events.map(event=><EventCard key={event.id} event={event}/>)}</div></main>
}
