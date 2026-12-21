import { IGL_DISCORD_INVITE_URL as discord } from '../config/communityLinks'
import { useEffect, useState } from 'react'
import './Igl.css'

const sphere='https://sphere.corvusbelli.com/tournament/61fd4ac6-654d-45d5-b66d-2a1d6655df21'
const handbook='https://drive.google.com/file/d/1QLe6zw3VmXrxkG6tHZJMU-xiCF-LQFOE/view'
const rounds=[
  ['Battleground','Jan 11','20270111'],['Double Bind','Jan 21','20270121'],
  ['The Dig','Jan 31','20270131'],['Superiority','Feb 10','20270210'],
  ['Corporate Appropriation','Feb 20','20270220'],['Data Harvest','Mar 2','20270302'],
]
const sections=['My match','Rounds','Standings','Event info']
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
      <a className="igl-primary" href={sphere} target="_blank" rel="noreferrer">Open CorvuSphere ↗</a>
    </header>
    <nav aria-label="Tournament">{sections.map((s,i)=><button key={s} aria-pressed={i===tab} onClick={()=>setTab(i)}>{s}</button>)}</nav>
    {tab===0&&<section>
      <MyMatch/>
      <div className="igl-actions"><a className="igl-primary" href={discord} target="_blank" rel="noreferrer">Open IGL Discord ↗</a>
      <button onClick={()=>setTab(1)}>View rounds</button></div>
    </section>}
    {tab===1&&<section><small>2027 · Planned opening dates</small><h2>Rounds</h2>
      <ol>{[...rounds,['Final','TBA']].map(([name,date],i)=><li key={name}><b>{i===6?'F':i+1}</b><strong>{name}</strong><span>{date}</span></li>)}</ol>
      <p>Check CorvuSphere for changes and exact deadlines.</p>
      <button onClick={addDates}>Add round starts to calendar ↓</button></section>}
    {tab===2&&<Standings/>}
    {tab===3&&<section><small>Organized by BlessedBe</small><h2>Announcements</h2>
      <p>The 2027 Satellite opens with Battleground on January 11. The two finalists play a seventh game.</p>
      <a href={discord} target="_blank" rel="noreferrer">Follow live announcements on IGL Discord ↗</a>
      <h3>Handbook</h3><p>The previous event’s handbook is available for reference. Check with the organizer for the 2027 rules and map pack.</p>
      <a href={handbook} target="_blank" rel="noreferrer">Previous tournament handbook ↗</a></section>}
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
  'lusavi','BlessedBe','vermisse','Arg','PAtreide','Serpentis','O.L.E.G','Kenobi-Chan',
  'Defuser','Archy_Foxtrot','Chainsaw','vsvoboden','Doozer','Ozymandias','mr_spock','Sparrow2137'
].sort((a,b)=>a.localeCompare(b,'en')).map(player=>({player,rank:null,games:0,tp:0,op:0,vp:0}))

function Standings(){
  const [query,setQuery]=useState('')
  const [snapshot,setSnapshot]=useState<{updated:string,standings:Standing[]}>()
  useEffect(()=>{
    let active=true
    requestIgl({action:'standings'}).then(r=>{if(active&&r.standings)setSnapshot(r)}).catch(()=>{})
    return ()=>{active=false}
  },[])
  const board=snapshot?.standings??standings
  const rows=board.filter(r=>r.player.toLowerCase().includes(query.trim().toLowerCase()))
  return <section className="igl-board">
    <small>CorvuSphere snapshot · {snapshot?new Date(snapshot.updated).toLocaleString():"Dec 21, 2026"}</small>
    <h2>Standings</h2>
    {!snapshot&&<p role="status">Showing the saved registration list. Check CorvuSphere for current standings.</p>}
    <p>{board.length} players{board.every(r=>!r.games)?' · No matches recorded.':''}</p>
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

type Match={id:string,round:number,opponent:string,when?:string,confirmed:boolean,canAccept:boolean,reported:boolean}
async function requestIgl(body:Record<string,unknown>){
  const response=await fetch('/api/igl',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const result=await response.json()
  if(!response.ok||result.error)throw new Error(result.error||'Please try again.')
  return result
}
function MyMatch(){
  const [match,setMatch]=useState<Match>()
  const [message,setMessage]=useState('Checking your pairing…')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    let active=true
    requestIgl({action:'match'}).then(r=>{
      if(!active)return
      if(r.closed)setMessage('Portal reporting is closed. Check CorvuSphere for pairings and follow the organizer’s instructions on Discord.')
      else {setMatch(r);setMessage('')}
    }).catch(e=>{if(active)setMessage(e.message)})
    return ()=>{active=false}
  },[])
  async function submit(action:string,fields:Record<string,unknown>){
    if(!match||busy)return
    setBusy(true)
    try{
      const result=await requestIgl({action,opponent:match.opponent,id:match.id,round:match.round,...fields})
      if(result.closed){setMatch(undefined);setMessage('Portal reporting is closed.');return}
      setMatch(result)
      setMessage(result.warning||'')
    }catch(e){setMessage(e instanceof Error?e.message:'Check your connection.')}
    finally{setBusy(false)}
  }
  return <>
    <small>{match?'Round '+match.round:'IGL Satellite 2027'}</small>
    <h2>{match?'You vs '+match.opponent:'My match'}</h2>
    <p role="status">{message}</p>
    {match&&(match.reported?<p>Report saved privately on the Portal. Check CorvuSphere for the official result.</p>:<>
      <h3>{rounds[match.round-1]?.[0]||'Final'}</h3>
      {match.when&&<p>{match.confirmed?'Confirmed':'Proposed'} · {new Date(match.when).toLocaleString(undefined,{timeZoneName:'short'})}</p>}
      {match.canAccept&&<button disabled={busy} onClick={()=>submit('accept',{when:match.when})}>Confirm time</button>}
      {!match.confirmed&&<form onSubmit={e=>{
        e.preventDefault()
        const when=new Date(String(new FormData(e.currentTarget).get('when')))
        if(Number.isFinite(+when))void submit('schedule',{when:when.toISOString()})
      }}><label>Game time in your time zone<input required type="datetime-local" name="when"/></label>
      <button disabled={busy}>Propose time</button></form>}
      <details><summary>Submit results</summary>
        <p>One player submits both lists. Lists stay private through the entire tournament. This report does not update CorvuSphere.</p>
        <form autoComplete="off" onSubmit={e=>{
          e.preventDefault()
          const form=new FormData(e.currentTarget)
          const scores=[0,1].map(i=>({faction:form.get(i+'faction'),list:String(form.get(i+'list')).trim(),tp:Number(form.get(i+'tp')),op:Number(form.get(i+'op')),vp:Number(form.get(i+'vp'))}))
          void submit('report',{scores})
        }}><div className="igl-pair">{['You',match.opponent].map((name,i)=><fieldset key={i}><legend>{name}</legend>
          <label>Faction<input required name={i+'faction'} maxLength={80}/></label>
          <label>Army list code<input required name={i+'list'} minLength={12} maxLength={4000} spellCheck={false}/></label>
          {['tp','op','vp'].map(k=><label key={k}>{k.toUpperCase()}<input required type="number" min={0} max={k==='vp'?9999:99} name={i+k}/></label>)}
        </fieldset>)}</div><button disabled={busy}>Submit both results</button></form>
      </details>
    </>)}
  </>
}
