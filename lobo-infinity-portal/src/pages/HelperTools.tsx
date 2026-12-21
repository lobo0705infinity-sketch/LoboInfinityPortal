import {useState,useEffect} from 'react'
import './HelperTools.css'

type List={code:string,url:string,title:string,rating?:number,plan?:string,rows:[number,string,number][],teams:string[]}
type Result={title?:string,answer?:string,sources?:string[],needsAI?:boolean,summary?:string,sections?:[string,string][],lists?:List[]}
type Options={factions:{id:string,name:string}[],missions:string[]}
const tabs=['Rules','Analyze List','Build List']
async function post(action:string,fields:object={}){
  const login=action==='login'
  const r=await fetch(login?'/api/aurora-signup?action=login':'/api/llh',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(login?{returnPath:'/little-helper'}:{action,...fields}),signal:AbortSignal.timeout(225000)})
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
  {/^https:\/\/(?:army|infinityuniverse)\.corvusbelli\.com\//.test(list.url)&&<a href={list.url} target="_blank" rel="noreferrer">Open in Army ↗</a>}
  <details><summary>Army code</summary>{list.code}</details></article>
}
export default function HelperTools(){
  const [tab,T]=useState(0),[verified,V]=useState(false),[signed,S]=useState(false)
  const [busy,B]=useState(''),[error,E]=useState(''),[out,R]=useState<Result>({})
  const [q,Q]=useState(''),[its,I]=useState(true),[code,C]=useState('')
  const [options,O]=useState<Options>(),[faction,F]=useState(''),[mission,M]=useState('All Comers')
  const [points,P]=useState(300),[must,U]=useState(''),[partial,A]=useState('')
  useEffect(()=>{let active=true
    post('status').then(d=>{if(active){V(d.verified);S(d.signedIn)}}).catch(()=>{if(active)E('Could not check your sign-in. Reload this page to retry.')})
    return ()=>{active=false}
  },[])
  async function run(action:string){
    if(busy)return
    B(action);E('');R({})
    try{
      const d=await post(action,action==='rules'||action==='ai'?{question:q.trim(),its}:action==='analyze'?{code:code.trim()}:action==='build'?{faction,mission,points,mustInclude:must.trim(),partialList:partial.trim()}:{})
      if(action==='login'){
        if(!String(d.authorizeUrl).startsWith('https://discord.com/oauth2/authorize?'))throw Error('Discord sign-in unavailable.')
        window.location.assign(d.authorizeUrl)
      }else if(action==='choices'){O(d);F(d.factions[0]?.id||'')}
      else R(d)
    }catch(e){E(e instanceof Error?e.message:'Please retry.');if(action!=='login')post('status').then(d=>{V(d.verified);S(d.signedIn)}).catch(()=>{})}
    finally{B('')}
  }
  return <section className="lh-tools" aria-label="Little Helper tools">
    <nav>{tabs.map((name,i)=><button key={name} aria-pressed={tab===i} disabled={!!busy} onClick={()=>{T(i);R({});E('');if(i===2&&verified&&!options)void run('choices')}}>{name}</button>)}</nav>
    <fieldset disabled={!!busy} onChange={()=>{R({});E('')}}>
    {tab===0?<><label>Ask a rules question<textarea value={q} maxLength={700} onChange={e=>Q(e.target.value)} placeholder="Can an engaged trooper use Alert! as an ARO?"/></label>
      <label><input type="checkbox" checked={its} onChange={e=>I(e.target.checked)}/> Include ITS missions</label>
      <small>Unresolved questions are shared privately with Lobo for review. Leave out personal details.</small>
      <button className="lh-go" disabled={q.trim().length<4} onClick={()=>run('rules')}>Check rules</button></>:
    !verified?<p>Sign in with the Discord account linked to your Portal profile to {tab===1?'analyze an army code':'build a list'}.</p>:
    tab===1?<><label>Infinity Army code<textarea value={code} maxLength={3000} onChange={e=>C(e.target.value)} placeholder="Paste the code for a complete 290–300 point list"/></label>
    <button className="lh-go" disabled={!code.trim()} onClick={()=>run('analyze')}>Analyze list</button></>:
    !options?<button onClick={()=>run('choices')}>Load factions</button>:<>
    <label>Faction or sectorial<select value={faction} onChange={e=>F(e.target.value)}>{options.factions.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
    <label>Mission<select value={mission} onChange={e=>M(e.target.value)}>{options.missions.map(m=><option key={m}>{m}</option>)}</select></label>
    <label>Points<select value={points} onChange={e=>P(Number(e.target.value))}>{[100,150,200,250,300,350,400].map(p=><option key={p}>{p}</option>)}</select></label>
    <label>Required models (optional)<input type="text" value={must} maxLength={180} placeholder="Separate names with commas" onChange={e=>U(e.target.value)}/></label>
    <label>Partial Army code (optional)<input type="text" value={partial} maxLength={3000} onChange={e=>A(e.target.value)}/></label>
    <button className="lh-go" disabled={!faction} onClick={()=>run('build')}>Build list</button></>}
    </fieldset>
    <div aria-live="polite">
    {busy&&<p>{busy==='build'?'Building and scoring your roster. This can take a few minutes…':'Working…'}</p>}
    {error&&<p role="alert">{error}</p>}
    {out.needsAI&&<article>No local ruling matched. {verified?<button onClick={()=>run('ai')}>Ask AI</button>:'Verified players can ask AI after signing in.'}</article>}
    {out.answer&&<article><h3>{out.title}</h3>{lines(out.answer)}{!!out.sources?.length&&<details><summary>Sources</summary>{lines(out.sources.join('\n'))}</details>}</article>}
    {out.summary&&<article>{lines(out.summary)}{out.sections?.map(([label,body],i)=><details key={i}><summary>{label}</summary>{lines(body)}</details>)}</article>}
    {out.lists?.map(l=><Roster key={l.code} list={l}/>)}
    </div>
    {verified?<small>Verified Portal player</small>:<footer>{signed?'Discord connected. Ask Lobo to confirm your Portal profile link.':'Local rules are open to everyone. AI and lists require a verified Portal profile.'} <button disabled={!!busy} onClick={()=>run('login')}>{signed?'Switch Discord account':'Sign in with Discord'}</button></footer>}
  </section>
}
