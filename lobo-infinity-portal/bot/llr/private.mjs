import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {calculate} from './run.mjs'
const raw=readFileSync(new URL('./frozen.json',import.meta.url))
const model=JSON.parse(raw),hash=createHash('sha256').update(raw).digest('hex')
const key=x=>String(x??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
const expected=gap=>1/(1+10**(-gap/400))
export async function predict(players,context,at,score=calculate){
 if(!context||!Number.isFinite(context.time)||at-context.time>180000||context.time>at)return {issue:'rating snapshot unavailable'}
 const names=players.map(p=>key(p.name))
 if(new Set(names).size!==2||names.some(n=>!context.people.has(n)))return {issue:'unmatched player'}
 const elo=names.map(n=>context.people.get(n))
 if(!elo.every(Number.isFinite))return {issue:'missing Elo'}
 const lists=await score(players.map(p=>p.armyCode))
 if(lists.some(l=>l.issue))return {issue:lists.map(l=>l.issue||'ok').join(' / ')}
 const weights=Object.values(model.elo_per_point)
 if(lists.some(l=>l.scores.length!==weights.length||!l.scores.every(Number.isFinite)))return {issue:'invalid scores'}
 const gap=elo[0]-elo[1],adjustment=weights.reduce((v,w,i)=>v+w*(lists[0].scores[i]-lists[1].scores[i]),0)
 return {model:model.version,hash,elo,lists,baseline:expected(gap),candidate:expected(gap+adjustment),snapshot:context.snapshot,sourceCutoff:context.cutoff,asOf:context.time}
}
function stats(rows){
 const decisive=rows.filter(r=>r.y!==.5)
 const hit=k=>decisive.reduce((n,r)=>n+(r[k]===.5?.5:Number((r[k]>.5)===Boolean(r.y))),0)
 const mse=k=>rows.reduce((n,r)=>n+(r[k]-r.y)**2,0)/rows.length
 const acc=k=>decisive.length?(100*hit(k)/decisive.length).toFixed(1)+'%':'—'
 return [rows.length,decisive.length,acc('baseline'),acc('candidate'),...['baseline','candidate'].map(k=>rows.length?mse(k).toFixed(4):'—')]
}
function groups(rows){
 const out=[['Overall','All',...stats(rows)]]
 for(const field of ['mission','event','skill','factions']){
 const values=new Set(rows.flatMap(r=>r[field]))
 for(const value of values)out.push([field,value,...stats(rows.filter(r=>[r[field]].flat().includes(value)))])
 }
 return out
}
export function settle(state,context,now){
 if(!context)return false
 let changed=false
 const seen=new Set(state.games.flatMap(g=>g.validation?.outcome?[g.report.id]:[]))
 state.reviews??=[]
 for(const game of state.games){
  const v=game.validation
  if(!v||v.issue||v.outcome||game.status!=='released')continue
  const id=game.report.id,record=context.results.get(id)
  if(!record)continue
  const names=game.players.map(p=>key(p.name)),winner=key(record.winner)
  if(seen.has(id)||!(game.report.submittedAt>v.lockedAt)||![record.player1,record.player2].map(key).sort().every((n,i)=>n===[...names].sort()[i])||!['draw',...names].includes(winner)){
   v.issue='duplicate, late lock or mismatched result';changed=true;continue
  }
  const gap=Math.abs(v.elo[0]-v.elo[1])
  v.outcome={at:now,y:winner==='draw'?.5:Number(winner===names[0]),mission:record.mission||'Unknown',event:record.eventId||record.division||record.gameType||'Unknown',skill:gap<50?'Gap under 50':gap<150?'Gap 50–149':'Gap 150+',factions:v.lists.map(l=>l.faction)}
  seen.add(id);changed=true
  const rows=completed(state,v.hash)
  if(rows.length%50===0)state.reviews.push({at:now,hash:v.hash,n:rows.length,table:groups(rows)})
 }
 return changed
}
function completed(state,version=hash){
 return state.games.flatMap(({validation:v})=>v?.hash===version&&v.outcome?[{baseline:v.baseline,candidate:v.candidate,...v.outcome}]:[])
}
export function dashboard(state){
 const rows=completed(state),issues=new Map()
 for(const g of state.games){
 const flag=g.validation?.issue||(g.status==='open'&&g.players.some(p=>!p.armyCode)?'waiting for lists':'')
 if(flag)issues.set(flag,(issues.get(flag)||0)+1)
 }
 const escape=x=>String(x).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
 const table=lines=>'<table>'+[['Group','Value','Games','Decisive','Elo','Model D','Elo MSE','Model MSE'],...lines].map(r=>'<tr>'+r.map(x=>'<td>'+escape(x)+'</td>').join('')+'</tr>').join('')+'</table>'
 const pending=state.games.filter(g=>g.validation&&!g.validation.issue&&!g.validation.outcome).length
 const title='LLR '+model.version+' · '+rows.length+' confirmed · '+pending+' pending'
 const html='<!doctype html><meta charset=utf-8><title>Private validation</title><style>body{font:16px system-ui;margin:5%;color:#183349}td{padding:8px}tr:nth-child(odd){background:#eff5f7}tr:first-child{background:#145554;color:white}</style><h1>'+title+'</h1><p>Private research. Each game contributes once per participating faction. Skill groups use pregame Elo gap. Lower MSE is better. Draws count toward error only. Equal predictions earn half credit.</p>'+table(groups(rows))+'<h2>Exclusions and open exchanges</h2>'+[...issues].map(([k,v])=>'<p>'+escape(k)+' · '+v+'</p>').join('')+(state.reviews||[]).filter(r=>r.hash===hash).map(r=>'<h2>Checkpoint · '+r.n+' games</h2>'+table(r.table)).join('')
 return {content:title,allowedMentions:{parse:[]},files:[{attachment:Buffer.from(html),name:'private-validation.html'}]}
}
