import {timingSafeEqual} from 'node:crypto'
import {access,mkdir,readFile,rename,writeFile,chmod} from 'node:fs/promises'
import {join} from 'node:path'
import {MAX_SNAPSHOT_AGE_MS} from './igl-sync.mjs'

const event='61fd4ac6-654d-45d5-b66d-2a1d6655df21'
const valid=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max
const check=b=>{if(!b)throw Error('Invalid IGL data')}
const unique=values=>new Set(values).size===values.length
// A reviewed, server-only export. Never forward raw source fields or Discord IDs.
export function project(data){
  check(data.event===event&&Number.isFinite(Date.parse(data.updated))&&Array.isArray(data.standings)&&data.standings.length)
  const standings=data.standings.map(({player,rank,games,tp,op,vp})=>{
    check(typeof player==='string'&&player.trim()&&player.length<=80&&(rank===null||valid(rank,9999)&&rank>0)&&valid(games,7)&&[tp,op,vp].every(n=>valid(n,99999)))
    return {player,rank,games,tp,op,vp}
  })
  check(unique(standings.map(r=>r.player.toLowerCase())))
  const ids=[],players=[]
  for(const match of data.matches){
    check(/^[a-zA-Z0-9_-]{1,64}$/.test(match.id)&&typeof match.id==='string'&&valid(match.round,7)&&match.round>0&&match.sides.length===2)
    ids.push(match.id)
    for(const side of match.sides){
      check(typeof side.discord==='string'&&/^\d{17,20}$/.test(side.discord)&&standings.some(r=>r.player===side.player))
      players.push(side.player)
    }
  }
  check(unique(ids)&&unique(players)&&unique(data.matches.flatMap(m=>m.sides.map(s=>s.discord))))
  if(standings.every(r=>!r.games)){for(const r of standings)r.rank=null;standings.sort((a,b)=>a.player.localeCompare(b.player,'en'))}
  return {updated:new Date(data.updated).toISOString(),standings}
}
async function load(file){
  try{return JSON.parse(await readFile(file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e;return {}}
}
let queue=Promise.resolve()
export async function action(dir,data,user,input,notify,now=Date.now()){
  const publicData=project(data)
  if(input.action==='standings')return publicData
  // Fail closed on old, unversioned, frozen or completed snapshots. A source
  // outage cannot leave stale match reports enabled until their round deadline.
  const syncedAt=Date.parse(data.syncedAt)
  if(data.status!=='running'||!Number.isFinite(syncedAt)||syncedAt>now+300000||now-syncedAt>MAX_SNAPSHOT_AGE_MS)return {error:'IGL pairings are not verified as current. Check CorvuSphere.'}
  const match=user&&data.matches.find(m=>m.sides.some(s=>s.discord===user))
  if(!match)return {error:'No verified pairing available.'}
  const {id,round,sides}=match
  const other=sides.find(s=>s.discord!==user)
  const file=join(dir,'round-'+round+'-'+id+'.json')
  const record=await load(file)
  // The scheduling process never reads list payloads from the vault.
  const vault=join(dir,'sealed')
  const sealed=join(vault,'round-'+round+'-'+id+'.json')
  const identity=JSON.stringify(sides.map(s=>[s.discord,s.player]))
  if(record.identity&&record.identity!==identity)return {error:'Pairing changed. Contact the organizer.'}
  // Legacy inline reports stay embargoed as well.
  let reported=!!record.report
  try{await access(sealed);reported=true}catch(e){if(e.code!=='ENOENT')throw e}
  const view=()=>({id,round,opponent:other.player,when:record.when,canAccept:!!record.when&&record.by!==user&&!record.confirmed,confirmed:!!record.confirmed,reported})
  if(input.action==='match')return view()
  if(input.opponent!==other.player||match.open!==true||!(Date.parse(match.deadline)>now)||input.id!==id||input.round!==round||reported)return {error:'Reporting closed or pairing changed. Refresh your match.'}
  if(input.action==='schedule'){
    const time=Date.parse(input.when)
    if(!(time>now&&time<=Date.parse(match.deadline))||record.confirmed)return {error:'Choose a future time within the round.'}
    record.when=new Date(time).toISOString()
    record.by=user
  }else if(input.action==='accept'){
    if(!view().canAccept||record.when!==input.when||Date.parse(record.when)<=now)return {error:'Check the latest proposal.'}
    record.confirmed=true
  }else if(input.action==='report'){
    if(!Array.isArray(input.scores)||input.scores.length!==2)return {error:'Enter both results.'}
    const scores=[]
    for(const side of input.scores){
      const {list,faction,tp,op,vp}=side||{}
      if(typeof list!=='string'||!/^[A-Za-z0-9+/_=%-]{12,4000}$/.test(list)||typeof faction!=='string'||!faction.trim()||faction.length>80||!valid(tp,99)||!valid(op,99)||!valid(vp,9999))return {error:'Check both lists, factions and whole-number scores.'}
      scores.push({list,faction,tp,op,vp})
    }
    await mkdir(vault,{recursive:true,mode:0o700})
    await chmod(vault,0o700)
    // Commit pairing identity before the exclusive report write.
    record.identity=identity
    await writeFile(file+'.tmp',JSON.stringify(record),{mode:0o600})
    await rename(file+'.tmp',file)
    const report={event,identity,by:user,at:now,scores:sides[0].discord===user?scores:scores.reverse()}
    await writeFile(sealed,JSON.stringify(report),{mode:0o600,flag:'wx'})
    reported=true
  }else return {error:'Unknown action.'}
  if(!reported){
  record.identity=identity
  await mkdir(dir,{recursive:true,mode:0o700})
  await writeFile(file+'.tmp',JSON.stringify(record),{mode:0o600})
  await rename(file+'.tmp',file)
  }
  try{await notify(other.discord,reported?'Result submitted':record.confirmed?'Time confirmed':'Time proposed',reported?null:record.when)}
  catch{return {...view(),warning:'Saved. Discord delivery failed. Please contact your opponent.'}}
  return view()
}
export async function serveIgl(req,res,session,client){
  res.setHeader('Cache-Control','private, no-store')
  const send=(code,data)=>{res.writeHead(code);res.end(JSON.stringify(data))}
  const token=process.env.ARMY_INTELLIGENCE_WORKER_TOKEN?.trim()
  const a=Buffer.from(req.headers.authorization||''),b=Buffer.from('Bearer '+token)
  if(req.method!=='POST'||!token||a.length!==b.length||!timingSafeEqual(a,b))return send(403,{error:'Unavailable'})
  const root=process.env.RAILWAY_VOLUME_MOUNT_PATH
  if(!root||process.env.IGL_ENABLED!=='true')return send(200,{closed:true})
  let raw=''
  req.setEncoding('utf8')
  for await(const chunk of req){raw+=chunk;if(raw.length>16384)return send(413,{error:'Request too large'})}
  const input=JSON.parse(raw)
  const user=session(req)?.id
  if(input.action!=='standings'&&(!user||!await client.playerRatings.isVerifiedPlayer(user)))return send(403,{error:'Sign in with a verified player account.'})
  const notify=async(id,label,when)=>{
    if(process.env.IGL_NOTIFY!=='true')throw Error()
    await client.users.send(id,{content:'IGL · '+label+(when?' <t:'+Math.floor(Date.parse(when)/1000)+':F>':'')+' https://lobo-infinity-portal.vercel.app/igl',allowedMentions:{parse:[]}})
  }
  const run=async()=>action(join(root,'igl-2027-private'),await load(join(root,'igl-2027.json')),user,input,notify)
  if(input.action==='standings')return send(200,await run())
  const task=queue.then(run)
  queue=task.catch(()=>{})
  return send(200,await task)
}
