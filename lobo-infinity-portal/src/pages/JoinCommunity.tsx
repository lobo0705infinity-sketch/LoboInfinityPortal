import {useCallback,useEffect,useState} from 'react'
import {Link,useSearchParams} from 'react-router-dom'
import './HelperTools.css'
import './PortalWorkspace.css'

type JoinStatus='signed-out'|'ready'|'linked'|'syncing'|'enrolled'|'review'|'unavailable'
type JoinResult={status:JoinStatus,displayName?:string}
async function request(action:string,fields:object={}):Promise<JoinResult>{
 const r=await fetch('/api/llh',{method:'POST',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({action,...fields}),signal:AbortSignal.timeout(60000)})
 const d=await r.json().catch(()=>null)
 if(!r.ok||!d||!['signed-out','ready','linked','syncing','enrolled','review','unavailable'].includes(d.status))throw Error(d?.error||'Registration is temporarily unavailable. Try again shortly.')
 return d
}
export default function JoinCommunity(){
 const [params]=useSearchParams(),[identity,I]=useState<JoinResult|null>(null),[player,P]=useState(''),[code,C]=useState(''),[error,E]=useState(''),[busy,B]=useState(false),[retryLink,RL]=useState(false)
 const refresh=useCallback(async()=>{try{I(await request('community-status'));E('')}catch(e){E(e instanceof Error?e.message:'Could not check registration.')}},[])
 useEffect(()=>{void refresh()},[refresh])
 useEffect(()=>{if(identity?.status!=='syncing')return;const timer=setInterval(()=>void refresh(),20000);return()=>clearInterval(timer)},[identity?.status,refresh])
 async function signIn(){
  B(true);E('')
  try{
   const r=await fetch('/api/aurora-signup?action=login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({returnPath:'/join'})})
   const d=await r.json()
   if(!r.ok||typeof d.authorizeUrl!=='string'||!d.authorizeUrl.startsWith('https://discord.com/oauth2/authorize?'))throw Error('Discord sign-in is unavailable. Try again.')
   window.location.assign(d.authorizeUrl)
  }catch(e){E(e instanceof Error?e.message:'Discord sign-in is unavailable.');B(false)}
 }
 async function submit(){
  B(true);E('')
  try{const d=await request('community-register',{player,code});I(prev=>({...d,displayName:prev?.displayName}));C('');RL(false)}
  catch(e){E(e instanceof Error?e.message:'Registration was not completed.');C('')}
  finally{B(false)}
 }
 return <main className="portal-shell workspace">
  <h1>Join the Lobo Infinity Community</h1>
  <p>Register your Discord account to use Portal tools. New profiles link automatically; existing records stay protected. No Lobo Discord membership or Commissioner approval is needed to enroll.</p>
  <section className="lh-tools">
   {error&&<p role="alert">{error}</p>}
   {params.get('signup')==='cancelled'&&<p>Discord sign-in was cancelled.</p>}
   {params.get('signup')==='verification-failed'&&<p role="alert">Discord sign-in failed. Please try again.</p>}
   {!identity?<><p>Checking registration…</p>{error&&<button onClick={()=>void refresh()}>Retry</button>}</>:
    identity.status==='signed-out'?<><h2>1. Sign in with Discord</h2><p>We verify your account automatically. No need to type your Discord name or ID.</p><button type="button" className="lh-go" disabled={busy} onClick={()=>void signIn()}>Sign in with Discord</button></>:
    <><p><strong>Discord connected:</strong> {identity.displayName||'Verified Discord account'}</p>
     {(identity.status==='ready'||identity.status==='enrolled'&&retryLink)?<form onSubmit={e=>{e.preventDefault();void submit()}}>
      <h2>2. Enter your Infinity details</h2>
      <label>ITS / CorvuSphere player name<input value={player} onChange={e=>P(e.target.value)} autoComplete="off" maxLength={80} required placeholder="Your public ITS name"/></label>
      <label>Corvus Belli player code<input type="password" value={code} onChange={e=>C(e.target.value)} autoComplete="off" maxLength={24} required placeholder="Your personal player code"/></label>
      <p><small>Your Discord identity is captured automatically. New profile codes are private. An ITS name or code alone cannot transfer ownership of an existing profile. Do not enter an Army list code.</small></p>
      <button type="submit" className="lh-go" disabled={busy||!player.trim()||!code.trim()}>{busy?'Registering…':'Register account'}</button>{retryLink&&<button type="button" onClick={()=>RL(false)}>Cancel</button>}
     </form>:identity.status==='linked'?<><h2>You're connected!</h2><p>Your Discord account is already verified against a Portal profile.</p><div className="workspace-links"><Link to="/elo">View your profile and manage your player code</Link><Link to="/igl">IGL event</Link><Link to="/army-lab">Army Lab</Link></div></>:
     identity.status==='syncing'?<><h2>Registration saved</h2><p>Your player profile and Discord account are linked. The public player directory is synchronizing automatically; no Commissioner approval is required.</p><button onClick={()=>void refresh()}>Check status</button></>:
     identity.status==='enrolled'?<><h2>You're registered!</h2><p>Your Discord account is enrolled. No Commissioner approval is needed. You can use Army Lab and the Little Helper now.</p><p>An existing or conflicting player record was not linked, so historical profile access and player-specific pairing mentions remain unavailable. If you entered the wrong details, you can try again; otherwise use the Discord account previously linked to your profile if you have one.</p><div className="workspace-links"><Link to="/army-lab">Army Lab</Link><Link to="/little-helper">Little Helper</Link><Link to="/igl">IGL event</Link></div><button onClick={()=>RL(true)}>Try different details</button><button onClick={()=>void refresh()}>Check status</button></>:
     identity.status==='review'?<><h2>Check registration status</h2><p>Your Discord account is connected. Check again shortly while automatic enrollment becomes available.</p><button onClick={()=>void refresh()}>Check status</button></>:
     <><p>Registration is temporarily unavailable. No account changes have been confirmed.</p><button onClick={()=>void refresh()}>Retry</button></>}
    </>}
  </section>
  <section className="workspace-links"><Link to="/igl">IGL January 2027</Link><Link to="/">Return to Portal</Link></section>
 </main>
}
