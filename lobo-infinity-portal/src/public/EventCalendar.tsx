import { Link, useLocation } from 'react-router-dom'
import './EventCalendar.css'

type Event = { id: string; name: string; start: string; end: string; confirmed?: boolean; to?: string; image?: string }
const events: Event[] = [
 {id:'league2',name:'Lobo League Season 2',start:'2027-01-01',end:'2027-03-31',confirmed:true,to:'/event/event-league-season-2',image:'events-joan-v2.webp'},
 {id:'igl1',name:'IGL — January',start:'2027-01-01',end:'2027-01-31',to:'/igl'},
 {id:'aurora',name:'Aurora narrative campaign',start:'2027-02-01',end:'2027-02-28',image:'home-aurora.webp'},
 {id:'olympics',name:'Infinity Olympics',start:'2027-04-01',end:'2027-06-30'},
 {id:'league3',name:'Lobo League Season 3',start:'2027-05-01',end:'2027-07-31',image:'events-joan-v2.webp'},
 {id:'igl2',name:'IGL — July',start:'2027-07-01',end:'2027-07-31'},
 {id:'league4',name:'Lobo League Season 4',start:'2027-09-01',end:'2027-11-30',image:'events-joan-v2.webp'},
 ...[1,2,3].map((round):Event=>({id:'roulette'+round,name:'Army Roulette — Round '+round,start:'2027-10-'+String(1+(round-1)*10).padStart(2,'0'),end:'2027-10-'+String(round*10)})),
 {id:'top40',name:'Lobo Top 40',start:'2027-11-01',end:'2027-12-31',image:'battle-reports-approved-v1.webp'}
]
const day = (s:string)=>new Date(s+'T00:00:00Z')
const format = (s:string)=>day(s).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})
const today = ()=>{const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(type=>parts.find(p=>p.type===type)?.value).join('-')}
const art = (e:Event)=>e.image?'/assets/portal-artwork/'+e.image:e.id.startsWith('igl')?'/api/igl-logo':e.id==='olympics'?'/assets/portal-artwork/events-joan-v2.webp':'/assets/portal-artwork/army-lists-approved-v1.webp'
const eventPath=(e:Event)=>'/calendar?event='+e.id
function EventCard({event}:{event:Event}){
 const now=today()
 const remaining=Math.ceil((day(event.start).getTime()-day(now).getTime())/86400000)
 return <Link className="annual-event annual-event-link" to={eventPath(event)}>
 {event.id.startsWith('igl')?<div className="annual-igl-art"><img src="/api/igl-logo" alt="" loading="lazy"/><div><strong>IGL</strong><small>INFINITY GLOBAL LEAGUE</small></div></div>:<img src={art(event)} alt="" loading="lazy"/>}
 <div><h3>{event.name}</h3><p>{format(event.start)} – {format(event.end)}</p>
 <p>{event.confirmed?'Confirmed dates':'Provisional dates'} · {now>event.end?'Completed window':remaining>0?(event.confirmed?'Starts in ':'Planned in ')+remaining+' days':event.confirmed?'In progress':'Planned window'}</p>
 <span>Event details →</span></div></Link>
}
export function UpcomingEvents(){
 const upcoming=events.filter(e=>e.end>=today()).slice(0,3)
 return <section className="annual-calendar annual-upcoming"><header><h2>Upcoming events</h2><div><Link to="/events">Current & past events</Link> · <Link to="/calendar">Full 2027 calendar →</Link></div></header><div className="annual-grid">{upcoming.map(event=><EventCard key={event.id} event={event}/>)}</div></section>
}
function exportCalendar(){
 const stamp=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z'
 const compact=(s:string)=>s.replace(/-/g,'')
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Lobo Infinity//2027 Events//EN','CALSCALE:GREGORIAN',...events.flatMap(e=>['BEGIN:VEVENT','UID:2027-'+e.id+'@lobo-infinity-portal.vercel.app','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+compact(e.start),'DTEND;VALUE=DATE:'+compact(new Date(day(e.end).getTime()+86400000).toISOString().slice(0,10)),'SUMMARY:'+e.name,'STATUS:'+(e.confirmed?'CONFIRMED':'TENTATIVE'),'END:VEVENT']),'END:VCALENDAR','']
 const url=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download='Lobo-Infinity-2027.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export default function EventCalendar(){
 const selected=events.find(e=>e.id===new URLSearchParams(useLocation().search).get('event'))
 if(selected)return <main className="lp-start annual-calendar"><Link to="/calendar">← All events</Link><h1>{selected.name}</h1>{selected.id.startsWith('igl')?<div className="annual-igl-art annual-igl-hero"><img src="/api/igl-logo" alt=""/><div><strong>IGL</strong><small>INFINITY GLOBAL LEAGUE</small></div></div>:<img className="annual-hero" src={art(selected)} alt=""/>}<p>{format(selected.start)} – {format(selected.end)}, 2027</p><p>{selected.confirmed?'Confirmed dates':'Provisional planning window'}</p><p>{selected.id==='olympics'?'National teams competing in Infinity.':selected.id.startsWith('roulette')?'One of three ten-day rounds.':'Event information and registration updates.'}</p>{selected.to?<Link to={selected.to}>Visit event page →</Link>:<p>Registration and rules to be announced.</p>}</main>

 return <main className="lp-start annual-calendar"><p>Lobo Infinity Portal</p><header><h1>2027 Event Calendar</h1><button type="button" onClick={exportCalendar}>Export calendar (.ics)</button></header><p>Plan your year. Provisional dates are planning windows and may change.</p>
 <div className="annual-timeline" aria-label="Annual event timeline">{events.map(e=><div key={e.id} className="annual-track"><Link to={eventPath(e)}>{e.name}</Link><div className="annual-months">{Array.from({length:12},(_,i)=>{const month=String(i+1).padStart(2,'0');const active=e.start.slice(5,7)<=month&&e.end.slice(5,7)>=month;return <span key={month} className={active?'annual-active':''} title={new Date(2027,i,1).toLocaleDateString('en-US',{month:'long'})}>{new Date(2027,i,1).toLocaleDateString('en-US',{month:'short'})}</span>})}</div></div>)}</div>
 <div className="annual-grid">{events.map(event=><EventCard key={event.id} event={event}/>)}</div></main>
}
