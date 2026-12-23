import { rounds } from './iglSchedule'
import { IGL_DISCORD_INVITE_URL as discord } from '../config/communityLinks'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import './Igl.css'

const sphere='https://sphere.corvusbelli.com/tournament/61fd4ac6-654d-45d5-b66d-2a1d6655df21'
const handbook='https://docs.google.com/document/d/1f08_tphXZKz1T-rTL8LvGorHlYCBbRX_oE-S7Xj0xvQ/edit?tab=t.0'

const sections=['Pairings','Rounds','Standings','Event info']
function addDates(){
  const stamp=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z'
  const calendar=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Lobo Infinity//IGL Satellite 2027//EN',
    ...rounds.flatMap(([name,,date],i)=>['BEGIN:VEVENT','UID:igl2027-'+i+'@lobo-infinity-portal.vercel.app',
      'DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+date,'SUMMARY:IGL round '+(i+1)+' opens - '+name,'TRANSP:TRANSPARENT','END:VEVENT']),
    'END:VCALENDAR',''].join('\r\n')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([calendar],{type:'text/calendar;charset=utf-8'}))
  a.download='IGL-Satellite-2027.ics'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export default function Igl(){
  const [tab,setTab]=useState(0)
  useEffect(()=>{const title=document.title
    document.title='IGL Satellite 2027 | Lobo Infinity Portal'
    return ()=>{document.title=title}
  },[])
  return <main className="igl-event">
    <header>
      <img src="/api/igl-logo" alt="Infinity Global League" onError={e=>{e.currentTarget.hidden=true}}/>
      <div><small>Infinity Global League</small><h1>Satellite 2027</h1>
        <p>Six rounds · One final · Team Ops allowed</p></div>
      <a className="igl-primary" href={sphere} target="_blank" rel="noreferrer">Register / report on CorvuSphere ↗</a>
    </header>
    <nav aria-label="Tournament">{sections.map((s,i)=><button key={s} aria-pressed={i===tab} onClick={()=>setTab(i)}>{s}</button>)}</nav>
    {tab===0&&<section>
      <small>Read-only event mirror · Round 1 opens Jan 11, 2027</small>
      <h2>Pairings · Battleground</h2>
      <p>CorvuSphere creates all pairings and is the official source for your opponent. No pairings have been imported into the Portal yet.</p>
      <div className="igl-actions"><a className="igl-primary" href={sphere} target="_blank" rel="noreferrer">View official pairings ↗</a>
      <button onClick={()=>setTab(1)}>View rounds</button></div>
      <h3>Discord pairing notifications</h3><p>Connect your verified Discord account to your ITS name so LLH can mention you when pairings go live.</p><Link className="igl-primary" to="/join">Link Discord account →</Link>
      <h3>Report your match in CorvuSphere</h3>
      <p>All IGL registration and match results are handled in CorvuSphere. Do not submit IGL scores or army lists through the Lobo Portal.</p>
      <a className="igl-primary" href={sphere} target="_blank" rel="noreferrer">Report in CorvuSphere ↗</a>
      <h3>Army lists</h3>
      <p>Army lists will not be displayed on the Portal during the tournament. After the tournament is officially complete, Lobo will import and display the lists from CorvuSphere once the official data is available.</p>
    </section>}
    {tab===1&&<section><small>2027 · Confirmed round starts</small><h2>Rounds</h2>
      <ol>{[...rounds,['Final','TBA']].map(([name,date],i)=><li key={name}><b>{i===6?'F':i+1}</b><strong>{name}</strong><span>{date}</span></li>)}</ol>
      <p>CorvuSphere manages rounds and exact reporting deadlines. The final date is not yet confirmed.</p>
      <button onClick={addDates}>Add round starts to calendar ↓</button></section>}
    {tab===2&&<Standings/>}
    {tab===3&&<section><small>Organized by BlessedBe</small><h2>Announcements</h2>
      <p>The 2027 Satellite opens with Battleground on January 11. The two finalists play a seventh game.</p>
      <p>Register, view official pairings, and report results in CorvuSphere. The Lobo Portal is a read-only tournament companion for public pairings, standings and round dates. Army lists will be imported from CorvuSphere after the tournament is officially complete and available for release.</p>
      <a href={sphere} target="_blank" rel="noreferrer">Official CorvuSphere tournament ↗</a>
      <a href={discord} target="_blank" rel="noreferrer">Follow live announcements on IGL Discord ↗</a>
      <h3>Handbook</h3><p>Read the official January 2027 Satellite handbook for registration, rules, schedule and map guidance.</p>
      <a href={handbook} target="_blank" rel="noreferrer">January 2027 handbook ↗</a></section>}
    {tab!==3&&<button className="igl-info" onClick={()=>setTab(3)}>Announcements &amp; handbook →</button>}
  </main>
}

// Public ranking snapshot only. Preserve official order once results exist.
type Standing={player:string,rank:number|null,games:number,tp:number,op:number,vp:number}
const standings:Standing[]=[
  'Xenghow','Sirlolol','Yipikayey','norfolkot','Gheist','DerPfadlose','retrofuturist','Foxbringer',
  'Gulf16','Pripekarius','kotenok','xtapro','Apestrong','kagemaru','KakTusGalaxus','Sitsu',
  'tau24','Yaeshna','Heletilla','Genghis Cohen','El_titan','pronouncedDead','Magekiller','Zhukov2',
  'Lobo0705','FriendlyFatOctopus','mahtamori','Tsutsula','GloriousEND','Eiha','Theronth','Loulle',
  'lusavi','BlessedBe','vermisse','Arg','PAtreide','Serpentis','Kenobi-Chan',
  'Defuser','Archy_Foxtrot','Chainsaw','vsvoboden','Doozer','Ozymandias','mr_spock','Sparrow2137',
  'Sam','Sarga01','Ktulhuist09'
].sort((a,b)=>a.localeCompare(b,'en')).map(player=>({player,rank:null,games:0,tp:0,op:0,vp:0}))

function Standings(){
  const [query,setQuery]=useState('')
  const rows=standings.filter(r=>r.player.toLowerCase().includes(query.trim().toLowerCase()))
  return <section className="igl-board">
    <small>Read-only CorvuSphere snapshot · Dec 23, 2026</small>
    <h2>Standings</h2>
    <p>{standings.length} players in the December 23 snapshot. No matches were recorded as of that snapshot; players are listed alphabetically. This table is not automatically synchronized yet. Check CorvuSphere for current registration, rankings and results.</p>
    <input type="search" aria-label="Find a player" placeholder="Find a player" value={query} onChange={e=>setQuery(e.target.value)}/>
    <table aria-label="IGL Satellite 2027 standings">
      <thead><tr><th aria-label="Rank">#</th><th>Player</th><th aria-label="Games played">GP</th><th>TP</th><th>OP</th><th>VP</th></tr></thead>
      <tbody>{rows.map(r=><tr key={r.player}><td>{r.rank??'—'}</td><th scope="row">{r.player}</th><td>{r.games}</td><td>{r.tp}</td><td>{r.op}</td><td>{r.vp}</td></tr>)}</tbody>
    </table>
    {!rows.length&&<p role="status">No players match your search.</p>}
    <p>GP = games played · TP = tournament points · OP = objective points · VP = victory points</p>
    <a href={sphere} target="_blank" rel="noreferrer">Check latest results on CorvuSphere ↗</a>
  </section>
}
