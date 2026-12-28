import {useEffect,useState} from 'react'
import {Link,useSearchParams} from 'react-router-dom'
import CombatLab from './CombatLab'
import HelperTools from './HelperTools'
import './HelperTools.css'
import './PortalWorkspace.css'

type FileResult={name:string,data:string}
type ResponseItem={content:string,files?:FileResult[]}
type WorkspaceResult={results?:ResponseItem[],summary?:string,files?:FileResult[],ratings?:object,cache?:object,bot?:string,guild?:string,requests?:{account:string,player:string,requestedAt:string}[]}
export async function workspacePost<T=WorkspaceResult>(action:string,fields:object={}):Promise<T>{
 const r=await fetch('/api/llh',{method:'POST',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({action,...fields}),signal:AbortSignal.timeout(215000)})
 const data=await r.json().catch(()=>null)
 if(!r.ok||!data)throw Error(data?.error||'The Portal tool is unavailable.')
 return data as T
}
export function ResultFiles({files=[]}:{files?:FileResult[]}){
 return <>{files.map(file=><button type="button" key={file.name} onClick={()=>{
  const bytes=Uint8Array.from(atob(file.data),c=>c.charCodeAt(0))
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}))
  const a=document.createElement('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
 }}>Download {file.name}</button>)}</>
}
function useIdentity(){
 const [identity,SI]=useState<{verified:boolean,signedIn:boolean}|null>(null),[error,E]=useState('')
 useEffect(()=>{workspacePost<{verified:boolean,signedIn:boolean}>('status').then(SI).catch(e=>E(e.message))},[])
 async function signIn(){
  E('')
  try{const r=await fetch('/api/aurora-signup?action=login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({returnPath:window.location.pathname})})
   const d=await r.json()
   if(!r.ok||typeof d.authorizeUrl!=='string'||!d.authorizeUrl.startsWith('https://discord.com/oauth2/authorize?'))throw Error('Discord sign-in unavailable.')
   window.location.assign(d.authorizeUrl)
  }catch(e){E(e instanceof Error?e.message:'Sign-in unavailable.')}
 }
 return {identity,error,signIn}
}
function SignIn({identity,error,signIn}:ReturnType<typeof useIdentity>){
 return <>{error&&<p role="alert">{error}</p>}{!identity?<p>Checking sign-in…</p>:!identity.verified?<p>{identity.signedIn?'This Discord account is not linked to a Portal profile yet.':'Sign in with the Discord account linked to your Portal profile.'} <button type="button" className="lh-go" onClick={()=>void signIn()}>{identity.signedIn?'Switch Discord account':'Sign in with Discord'}</button> <Link to="/join">Join or link your Portal profile</Link></p>:<small>Verified Portal player</small>}</>
}
function Output({data}:{data:WorkspaceResult|null}){
 return data?<div aria-live="polite">{data.summary&&<p className="workspace-output">{data.summary}</p>}<ResultFiles files={data.files}/>
 {data.results?.map((r,i)=><article key={i}><p className="workspace-output">{r.content}</p><ResultFiles files={r.files}/></article>)}
 {data.bot&&<p>LLH: {data.bot} · {data.guild}</p>}
 {data.ratings&&<details open><summary>Rating sync</summary><pre>{JSON.stringify(data.ratings,null,2)}</pre></details>}
 {data.cache&&<details open><summary>Rules cache metrics</summary><pre>{JSON.stringify(data.cache,null,2)}</pre></details>}
 </div>:null
}
export function ArmyLab(){
 const [params]=useSearchParams()
 if(params.get('tab')==='stress')return <CombatLab initialTab="stress" armyMode/>
 return <main className="portal-shell workspace"><h1>Army Lab</h1><p>Build, analyze and export your own lists. All results stay in your session unless you choose to share them.</p><HelperTools mode="army"/>
 <section className="workspace-links" aria-label="Army reference"><Link to="/army-lab?tab=stress">Stress-test your own list →</Link></section></main>
}
type MissionResult={kind:string;mission?:{name:string,source:string,current:boolean,url:string}|null;matches:{name:string,source:string,current:boolean,url:string}[]}
export function RulesMissions(){
 const [query,Q]=useState(''),[data,D]=useState<MissionResult|null>(null),[error,E]=useState(''),[busy,B]=useState(false)
 async function search(){B(true);E('');D(null);try{D(await workspacePost<MissionResult>('workspace-mission',{query}))}catch(e){E(String(e instanceof Error?e.message:e))}finally{B(false)}}
 return <main className="portal-shell workspace"><h1>Rules &amp; Missions</h1><p>Ask the rules desk or look up a mission in MissionGeist. Rule answers cite their sources; event rulebooks remain separate.</p><HelperTools mode="rules"/>
 <section className="lh-tools"><h2>Mission reference</h2><label>Scenario name<input type="text" value={query} onChange={e=>Q(e.target.value)} maxLength={120} placeholder="Supplies"/></label><button type="button" disabled={busy||!query.trim()} onClick={()=>void search()}>Find mission</button>
 {error&&<p role="alert">{error}</p>}{data&&<> {data.mission?<p><a href={data.mission.url} rel="noreferrer" target="_blank">{data.mission.name} · {data.mission.source}{data.mission.current?' (current)':''} ↗</a></p>:<p>{data.kind==='ambiguous'?'Choose a matching scenario.':'No exact mission found.'}</p>}{data.matches.filter(m=>m.url!==data.mission?.url).map(m=><p key={m.url}><a href={m.url} target="_blank" rel="noreferrer">{m.name} · {m.source} ↗</a></p>)}</>}</section>
 <section className="workspace-links"><Link to="/maps">TTS map library →</Link><Link to="/rules">League rulebook →</Link></section></main>
}
const weekdayOptions=['monday','tuesday','wednesday','thursday','friday','saturday','sunday','weekdays','weekends','all']
export function GameWorkspace(){
 const auth=useIdentity(),[params,setParams]=useSearchParams()
 const selectedTab=params.get('tab')
 const tab: 'availability'|'find-game'|'exchange'=selectedTab==='find-game'||selectedTab==='exchange'?selectedTab:'availability'
 const defaultMode=(value:typeof tab)=>value==='availability'?'show':value==='find-game'?'now':'status'
 const [mode,M]=useState(()=>defaultMode(tab)),[day,Day]=useState('monday'),[start,S]=useState('19:00'),[end,End]=useState('22:00'),[tz,Tz]=useState(Intl.DateTimeFormat().resolvedOptions().timeZone||'America/New_York'),[date,DateValue]=useState(''),[format,F]=useState('tts'),[points,P]=useState(300),[need,N]=useState('open'),[note,Note]=useState(''),[mention,Mention]=useState(false)
 const [game,G]=useState(''),[opponent,O]=useState(''),[code,C]=useState(''),[title,Title]=useState(''),[confirm,Confirm]=useState(false),[busy,B]=useState(false),[error,E]=useState(''),[data,D]=useState<WorkspaceResult|null>(null)
 useEffect(()=>{M(defaultMode(tab));D(null);C('');E('');Confirm(false)},[tab])
 function change(t:typeof tab){setParams({tab:t})}
 async function run(){B(true);D(null);E('');try{D(await workspacePost('workspace-'+tab,tab==='exchange'?{mode,game,opponent,code,title,confirm}: {mode,weekday:day,start,end,timezone:tz,date,format,points,need,note,mention,confirm}));C('');Confirm(false)}catch(e){E(e instanceof Error?e.message:'Could not complete the action.')}finally{B(false)}}
 const write=tab==='exchange'?mode!=='status':tab==='find-game'&&mode==='now'
 return <main className="portal-shell workspace"><h1>Game workspace</h1><p>Set your schedule, find a game, or lock lists. These actions use the same LLH Discord records as the slash commands.</p>
 <section className="lh-tools"><SignIn {...auth}/><nav aria-label="Game tools">{([['availability','Availability'],['find-game','Find game'],['exchange','Private list exchange']] as const).map(([t,label])=><button type="button" key={t} aria-pressed={tab===t} disabled={busy} onClick={()=>change(t)}>{label}</button>)}</nav>
 <fieldset disabled={busy||!auth.identity?.verified}><label>Action<select value={mode} onChange={e=>{M(e.target.value);D(null);Confirm(false)}}>{(tab==='availability'?['show','set','clear']:tab==='find-game'?['now','close']:['status','create','join','resend','cancel']).map(m=><option key={m}>{m}</option>)}</select></label>
 {tab==='exchange'?<><p>Your Army code is visible only to LLH; your opponent receives it only after the accepted game report. Create sends them an invitation, joining locks both lists.</p>{mode!=='create'&&<label>LLH game code (optional for status)<input type="text" autoComplete="off" value={game} maxLength={20} onChange={e=>G(e.target.value)}/></label>}{mode==='create'&&<><label>Opponent Discord user ID<input type="text" inputMode="numeric" value={opponent} maxLength={20} onChange={e=>O(e.target.value)}/></label><small>Enable Discord Developer Mode, right-click your opponent and choose Copy User ID.</small><label>Game name<input type="text" value={title} maxLength={100} onChange={e=>Title(e.target.value)}/></label></>}{['create','join'].includes(mode)&&<label>Your own Infinity Army code<textarea autoComplete="off" value={code} maxLength={4000} onChange={e=>C(e.target.value)}/></label>}</>:<>
 {tab==='availability'&&mode!=='show'&&<label>Weekday<select value={day} onChange={e=>Day(e.target.value)}>{weekdayOptions.filter(d=>d!=='all'||mode==='clear').map(d=><option key={d}>{d}</option>)}</select></label>}
 {(mode==='set'||mode==='now')&&<>{tab==='find-game'&&<label>Local date<input type="date" value={date} onChange={e=>DateValue(e.target.value)}/></label>}<div className="workspace-two"><label>Start time<input type="time" value={start} onChange={e=>S(e.target.value)}/></label><label>End time<input type="time" value={end} onChange={e=>End(e.target.value)}/></label></div>
 <label>Time zone<input type="text" value={tz} onChange={e=>Tz(e.target.value)}/></label><label>Format<select value={format} onChange={e=>F(e.target.value)}>{['tts','in-person','either'].map(f=><option key={f}>{f}</option>)}</select></label><label>Points<input type="number" min={1} max={500} value={points} onChange={e=>P(Number(e.target.value))}/></label><label>Game type<select value={need} onChange={e=>N(e.target.value)}>{['open','casual','learn','teach','league','tournament','competitive'].map(n=><option key={n}>{n}</option>)}</select></label><label>Optional note (shared with game feed)<input type="text" value={note} maxLength={300} onChange={e=>Note(e.target.value)}/></label>{mode==='set'&&<label><input type="checkbox" checked={mention} onChange={e=>Mention(e.target.checked)}/> Mention me when available</label>}</>}
 </>}
 {write&&<label><input type="checkbox" checked={confirm} onChange={e=>Confirm(e.target.checked)}/> {tab==='exchange'?'Confirm this private list exchange action':'Post this request to the Discord scheduling feed'}</label>}
 <button type="button" className="lh-go" disabled={write&&!confirm} onClick={()=>void run()}>{busy?'Working…':mode==='status'?'Check status':mode==='show'?'Show availability':mode==='now'?'Post game request':mode==='create'?'Create private game':mode==='join'?'Join and lock lists':mode==='set'?'Save availability':mode}</button></fieldset>
 {error&&<p role="alert">{error}</p>}<Output data={data}/></section>
 <section className="workspace-links" aria-label="League workflows"><Link to="/event/event-league-season-2/rounds">League schedule →</Link><Link to="/submit-game">Report League or casual result →</Link></section></main>
}
export function CommissionerWorkspace(){
 const auth=useIdentity(),[data,D]=useState<WorkspaceResult|null>(null),[error,E]=useState(''),[busy,B]=useState(false),[player,P]=useState(''),[account,A]=useState(''),[meta,M]=useState(''),[confirm,C]=useState(false),[auditRoster,AR]=useState(''),[repairMention,RM]=useState(false)
 async function run(action:string,fields:object={}){B(true);E('');D(null);try{D(await workspacePost('workspace-admin-'+action,fields))}catch(e){E(e instanceof Error?e.message:'Could not complete the action.')}finally{B(false);C(false);RM(false)}}
 return <main className="portal-shell workspace"><h1>LLH Commissioner tools</h1><p>Private controls require Commissioner authorization AND the confirmed Commissioner Discord identity. Reports may contain private player data; download only to your own device.</p><section className="lh-tools"><SignIn {...auth}/>
 <fieldset disabled={busy||!auth.identity?.verified}><button type="button" onClick={()=>void run('health')}>Bot health and cache metrics</button><button type="button" onClick={()=>void run('inventory',{refresh:false})}>Bot inventory report</button><button type="button" onClick={()=>void run('inventory',{refresh:true})}>Refresh inventory</button><button type="button" onClick={()=>void run('reports')}>Incorrect-answer reports</button><button type="button" onClick={()=>void run('ratings',{mode:'status'})}>Rating reconciliation report</button><button type="button" onClick={()=>void run('ratings',{mode:'sync'})}>Refresh verified ratings</button>
 <h2>Player profile link audit</h2><p>Paste one independently verified player name and Discord account ID per line, separated by a vertical bar. This checks exact account ownership against existing links; it does not change access or store the roster.</p><label>Expected roster<textarea rows={6} value={auditRoster} onChange={e=>AR(e.target.value)} maxLength={6000} placeholder="Player name | Discord account ID"/></label><button type="button" disabled={!auditRoster.trim()} onClick={()=>{const players=auditRoster.trim().split(/\r?\n/).filter(Boolean).map(line=>{const [player='',account='',...rest]=line.split('|');return {player:player.trim(),account:rest.length?'':account.trim()}});void run('profile-audit',{players})}}>Audit profile links (read only)</button>
 <h2>Optional historical profile linking</h2><p>Portal enrollment is automatic and does not need approval. Use this tool only for a separately established historical identity. Lobo Discord membership is not required.</p><label>Exact Portal player name<input type="text" value={player} onChange={e=>P(e.target.value)} maxLength={100}/></label><label>Verified Discord account ID<input type="text" inputMode="numeric" value={account} onChange={e=>A(e.target.value)} maxLength={20}/></label><label>Optional InfinityTheMeta person ID<input type="text" value={meta} onChange={e=>M(e.target.value)} maxLength={100}/></label><label><input type="checkbox" checked={repairMention} onChange={e=>RM(e.target.checked)}/> Repair only an audited Aurora registration containing this exact account’s raw Discord mention; preserve faction and history.</label><label><input type="checkbox" checked={confirm} onChange={e=>C(e.target.checked)}/> I verified this exact account belongs to this Portal player and approve linking their private profile.</label><button type="button" disabled={!confirm||!player.trim()||!account.trim()} onClick={()=>void run('ratings',{mode:'link',player,account,meta_id:meta,confirm,repair_aurora_mention:repairMention})}>Confirm link</button>
 </fieldset>{error&&<p role="alert">{error}</p>}<Output data={data}/></section></main>
}
