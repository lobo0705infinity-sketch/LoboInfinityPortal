import {useState,useEffect} from 'react'
import {Link} from 'react-router-dom'
import './HelperTools.css'

type List={code:string,url:string,title:string,rating?:number,plan?:string,rows:[number,string,number][],teams:string[]}
type Result={files?:{name:string,data:string}[],title?:string,answer?:string,sources?:string[],needsAI?:boolean,summary?:string,sections?:[string,string][],lists?:List[]}
type Options={factions:{id:string,name:string}[],missions:string[]}
const tabs=['Rules','Analyze List','Build List','Random List','ID Sheet','TTS Export']
async function post(action:string,fields:object={}){
  const login=action==='login'
  const r=await fetch(login?'/api/aurora-signup?action=login':'/api/llh',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(login?{returnPath:window.location.pathname}:{action,...fields}),signal:AbortSignal.timeout(225000)})
  const data=await r.json().catch(()=>null)
  if(!r.ok||!data)throw Error(data?.error||'The service is unavailable. Try again shortly.')
  return data
}
function lines(s:string){return <p className="lh-lines">{s.split(/(\*\*[^*]+\*\*|https:\/\/[^\s)]+)/g).map((v,i)=>v.startsWith('**')?<strong key={i}>{v.slice(2,-2)}</strong>:v.startsWith('https://')?<a key={i} href={v} target="_blank" rel="noreferrer">{v}</a>:v)}</p>}
function Roster({list}:{list:List}){
  const [copy,setCopy]=useState('Copy Army code')
  return <article><h3>{list.title}</h3>
  {typeof list.rating==='number'&&<p>Mission rating {list.rating.toFixed(1)}/100</p>}
  {list.plan&&lines(list.plan)}
  {list.rows.map(([group,name,pts],i)=><div key={i}>{list.rows[i-1]?.[0]!==group&&<h4>Group {group}</h4>}{name} {pts!=null&&<small>· {pts} pts</small>}</div>)}
  {list.teams.length>0&&<h4>Fireteams</h4>}{list.teams.map((t,i)=><p key={i}>{t}</p>)}
  <button onClick={async()=>{try{await navigator.clipboard.writeText(list.code);setCopy('Copied')}catch{setCopy('Select the code below')}}}>{copy}</button>{' '}
  {/^https:\/\/(?:army|infinityuniverse)\.corvusbelli\.com\/|^https:\/\/infinitytheuniverse\.com\/army\/list\//.test(list.url)&&<a href={list.url} target="_blank" rel="noreferrer">Open in Army ↗</a>}
  <details><summary>Army code</summary>{list.code}</details></article>
}
export default function HelperTools({mode='all'}:{mode?:'all'|'army'|'rules'}){
  const [tab,T]=useState(mode==='army'?1:0),[verified,V]=useState(false),[signed,S]=useState(false)
  const [busy,B]=useState(''),[error,E]=useState(''),[out,R]=useState<Result>({})
  const [q,Q]=useState(''),[its,I]=useState(true),[code,C]=useState('')
  const [options,O]=useState<Options>(),[faction,F]=useState(''),[mission,M]=useState('All Comers')
  const [swc,SWC]=useState(6),[consent,Consent]=useState(false)
  const [points,P]=useState(300),[must,U]=useState(''),[partial,A]=useState('')
  useEffect(()=>{let active=true
    post('status').then(d=>{if(active){V(Boolean(d.verified||d.enrolled));S(d.signedIn)}}).catch(()=>{if(active)E('Could not check your sign-in. Reload this page to retry.')})
    return ()=>{active=false}
  },[])
  async function run(action:string){
    if(busy)return
    B(action);E('');R({})
    try{
      const d=await post(action,action==='rules'||action==='ai'?{question:q.trim(),its}:action==='analyze'?{code:code.trim()}:action==='build'?{faction,mission,points,mustInclude:must.trim(),partialList:partial.trim()}:action==='workspace-random'?{faction,points,swc}:action==='workspace-identify'||action==='workspace-tts'?{code:code.trim(),externalConsent:consent}:{})
      if(action==='login'){
        if(!String(d.authorizeUrl).startsWith('https://discord.com/oauth2/authorize?'))throw Error('Discord sign-in unavailable.')
        window.location.assign(d.authorizeUrl)
      }else if(action==='choices'){O(d);F(d.factions[0]?.id||'')}
      else R(d)
    }catch(e){E(e instanceof Error?e.message:'Please retry.');if(action!=='login')post('status').then(d=>{V(Boolean(d.verified||d.enrolled));S(d.signedIn)}).catch(()=>{})}
    finally{B('')}
  }
  return <section className="lh-tools" aria-label="Little Helper tools">
    <nav>{tabs.map((name,i)=>(mode==='all'||mode==='army'&&i>0||mode==='rules'&&i===0)&&<button key={name} aria-pressed={tab===i} disabled={!!busy} onClick={()=>{T(i);R({});E('');Consent(false);if((i===2||i===3)&&verified&&!options)void run('choices')}}>{name}</button>)}</nav>
    <fieldset disabled={!!busy} onChange={()=>{R({});E('')}}>
    {tab===0?<><label>Ask a rules question<textarea value={q} maxLength={700} onChange={e=>Q(e.target.value)} placeholder="Can an engaged trooper use Alert! as an ARO?"/></label>
      <label><input type="checkbox" checked={its} onChange={e=>I(e.target.checked)}/> Include ITS missions</label>
      <small>Unresolved questions are shared privately with Lobo for review. Leave out personal details.</small>
      <button className="lh-go" disabled={q.trim().length<4} onClick={()=>run('rules')}>Check rules</button></>:
    !verified?<p>Sign in and register your Discord account to use these list tools.</p>:
    (tab===1||tab===4||tab===5)?<><label>Infinity Army code<textarea value={code} maxLength={3000} onChange={e=>{C(e.target.value);Consent(false)}} placeholder="Paste the code for a complete 290–300 point list"/></label>
    {tab===4&&<label><input type="checkbox" checked={consent} onChange={e=>Consent(e.target.checked)}/> I own this list and consent to sending its Army code to the external Infinity Data service to retrieve miniature images and render the identification sheet. Do not use an unreleased league list.</label>}
    {tab===5&&<small>Locally decodes your code and fetches only public Army profile information, not your list.</small>}
    <button className="lh-go" disabled={!code.trim()||tab===4&&!consent} onClick={()=>run(tab===1?'analyze':tab===4?'workspace-identify':'workspace-tts')}>{tab===1?'Analyze list':tab===4?'Generate identification sheet':'Download TTS JSON'}</button></>:
    !options?<button className="lh-go" onClick={()=>run('choices')}>Load factions</button>:<>
    <label>Faction or sectorial<select value={faction} onChange={e=>F(e.target.value)}>{options.factions.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
    {tab===2&&<label>Mission<select value={mission} onChange={e=>M(e.target.value)}>{options.missions.map(m=><option key={m}>{m}</option>)}</select></label>}
    <label>Points<select value={points} onChange={e=>{const value=Number(e.target.value);P(value);SWC(Math.min(swc,value/50))}}>{[100,150,200,250,300,350,400].map(p=><option key={p}>{p}</option>)}</select></label>
    {tab===3?<label>SWC limit<input type="number" min={0} max={points/50} step={0.5} value={swc} onChange={e=>SWC(Number(e.target.value))}/></label>:<><label>Required models (optional)<input type="text" value={must} maxLength={180} placeholder="Separate names with commas" onChange={e=>U(e.target.value)}/></label>
    <label>Partial Army code (optional)<input type="text" value={partial} maxLength={3000} onChange={e=>A(e.target.value)}/></label></>}
    <button className="lh-go" disabled={!faction} onClick={()=>run(tab===2?'build':'workspace-random')}>{tab===2?'Build list':'Generate random legal list'}</button></>}
    </fieldset>
    <div aria-live="polite">
    {busy&&<p>{busy==='build'?'Building and scoring your roster. This can take a few minutes…':'Working…'}</p>}
    {error&&<p role="alert">{error}</p>}
    {out.needsAI&&<article>No local ruling matched. {verified?<button onClick={()=>run('ai')}>Ask AI</button>:'Registered players can ask AI after signing in.'}</article>}
    {out.answer&&<article><h3>{out.title}</h3>{lines(out.answer)}{!!out.sources?.length&&<details><summary>Sources</summary>{lines(out.sources.join('\n'))}</details>}</article>}
    {out.summary&&<article>{lines(out.summary)}{out.sections?.map(([label,body],i)=><details key={i}><summary>{label}</summary>{lines(body)}</details>)}</article>}
    {out.lists?.map(l=><Roster key={l.code} list={l}/>)}
    {out.files?.map(f=><button type="button" key={f.name} onClick={()=>{const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(f.data),c=>c.charCodeAt(0))]));const a=document.createElement('a');a.href=url;a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}}>Download {f.name}</button>)}
    {mode==='army'&&<p><Link to="/army-lab?tab=stress">Open Stress Test →</Link></p>}
    </div>
    {verified?<small>Registered Portal account</small>:<footer>{signed?'Discord connected. Join or link your Portal profile below.':'Local rules are open to everyone. AI and lists require Portal registration.'} <button className={mode==='army'?'lh-go':undefined} disabled={!!busy} onClick={()=>run('login')}>{signed?'Switch Discord account':'Sign in with Discord'}</button> <a href="/join">Join or link your Portal profile</a></footer>}
  </section>
}
