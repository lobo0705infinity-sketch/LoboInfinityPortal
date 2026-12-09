import {portalRatingDate} from '../../shared/portal-elo.mjs'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {calculate} from './run.mjs'
const raw=readFileSync(new URL('./frozen.json',import.meta.url))
const model=JSON.parse(raw),hash=createHash('sha256').update(raw).digest('hex')
const key=x=>String(x??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
const expected=gap=>1/(1+10**(-gap/400))
export async function predict(players,context,at,score=codes=>calculate(codes,{frozen:true})){
 if(!context||!Number.isFinite(context.time)||at-context.time>180000||context.time>at)return {issue:'rating snapshot unavailable'}
 const cutoff=Date.parse(context.cutoff)
 if(!Number.isFinite(cutoff)||cutoff>context.time||at-cutoff>86400000)return {issue:'stale or missing Portal cutoff'}
 const names=players.map(p=>key(p.name))
 if(new Set(names).size!==2||names.some(n=>!context.people.has(n)))return {issue:'unmatched player'}
 const elo=names.map(n=>context.people.get(n))
 if(!elo.every(Number.isFinite))return {issue:'missing Elo'}
 const lists=await score(players.map(p=>p.armyCode))
 if(lists.some(l=>l.issue))return {issue:lists.map(l=>l.issue||'ok').join(' / ')}
 const weights=Object.values(model.elo_per_point)
 if(lists.some(l=>l.scores.length!==weights.length||!l.scores.every(Number.isFinite)))return {issue:'invalid scores'}
 const gap=elo[0]-elo[1],adjustment=weights.reduce((v,w,i)=>v+w*(lists[0].scores[i]-lists[1].scores[i]),0)
 const existing=[...context.results].filter(([,r])=>[r.player1,r.player2].every(n=>names.includes(key(n)))).map(([id])=>id)
 return {existing,model:model.version,hash,elo,lists,baseline:expected(gap),candidate:expected(gap+adjustment),snapshot:context.snapshot,sourceCutoff:context.originalCutoff??context.cutoff,verifiedThrough:context.cutoff,asOf:context.time}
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
 if(!context||!Number.isFinite(context.time)||context.time>now||now-context.time>180000)return false
 const cutoff=Date.parse(context.cutoff)
 if(!Number.isFinite(cutoff)||cutoff>context.time||cutoff<(state.validationCutoff??0))return false
 let changed=false
 const seen=new Set(),dirty=new Set()
 for(const game of state.games){
  const v=game.validation
  if(!v?.hash||game.status!=='released'||!game.report)continue
  const {id,submittedAt}=game.report,record=context.results.get(id)
  const campaign=id.startsWith('aurora:')
  if(!campaign&&cutoff<submittedAt)continue
  const previous=v.outcome
  let issue,next
  if(!record){
   if(!previous&&!v.resultIssue)continue
   issue='result absent from source'
  }else{
   const names=game.players.map(p=>key(p.name)),winner=key(record.winner)
   let day
   try{day=portalRatingDate(String(record.date??'').slice(0,10))}catch{}
   if(!(submittedAt>v.lockedAt&&submittedAt<=now&&v.asOf<=v.lockedAt)||v.existing?.includes(id))issue='late lock or pre-existing result'
   else if(!day||day<portalRatingDate(v.lockedAt)||day>portalRatingDate(submittedAt))issue='missing or inconsistent game date'
   else if(record.startedAt!=null&&!(+new Date(record.startedAt)>=v.lockedAt&&+new Date(record.startedAt)<=submittedAt))issue='inconsistent game start'
   else if(![record.player1,record.player2].map(key).sort().every((n,i)=>n===[...names].sort()[i])||!['draw',...names].includes(winner))issue='mismatched result'
   else if(seen.has(id))issue='duplicate result'
   else{
    seen.add(id)
    const gap=Math.abs(v.elo[0]-v.elo[1])
    next={at:previous?.at??now,day,y:winner==='draw'?.5:Number(winner===names[0]),mission:record.mission||'Unknown',event:record.eventId||record.division||record.gameType||'Unknown',skill:gap<50?'Gap under 50':gap<150?'Gap 50–149':'Gap 150+',factions:v.lists.map(l=>l.faction)}
   }
  }
  if(JSON.stringify(previous)===JSON.stringify(next)&&v.resultIssue===issue)continue
  if(previous)(v.revisions??=[]).push({at:now,snapshot:context.snapshot,previous})
  if(next)v.outcome=next
  else delete v.outcome
  if(issue)v.resultIssue=issue
  else delete v.resultIssue
  changed=true;dirty.add(v.hash)
 }
 if(state.validationCutoff!==cutoff){state.validationCutoff=cutoff;changed=true}
 for(const version of dirty){
  const rows=completed(state,version).sort((a,b)=>a.at-b.at)
  state.reviews=(state.reviews||[]).filter(r=>r.hash!==version)
  for(let n=50;n<=rows.length;n+=50)state.reviews.push({at:rows[n-1].at,hash:version,n,table:groups(rows.slice(0,n))})
 }
 return changed
}
function completed(state,version=hash){
 return state.games.flatMap(({validation:v})=>v?.hash===version&&v.outcome?[{baseline:v.baseline,candidate:v.candidate,...v.outcome}]:[])
}
export function dashboard(state){
 const rows=completed(state),issues=new Map()
 for(const g of state.games){
 const flag=g.validation?.issue||g.validation?.resultIssue||(g.status==='open'&&g.players.some(p=>!p.armyCode)?'waiting for lists':'')
 if(flag)issues.set(flag,(issues.get(flag)||0)+1)
 }
 const escape=x=>String(x).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
 const table=lines=>'<table>'+[['Group','Value','Games','Decisive','Elo','Model D','Elo MSE','Model MSE'],...lines].map(r=>'<tr>'+r.map(x=>'<td>'+escape(x)+'</td>').join('')+'</tr>').join('')+'</table>'
 const pending=state.games.filter(g=>g.validation?.hash===hash&&!g.validation.resultIssue&&!g.validation.outcome).length
 const locked=state.games.filter(g=>g.lockedAt!=null)
 const scored=locked.filter(g=>g.validation?.hash===hash).length
 const coverage=scored+' of '+locked.length+' locked exchanges scored ('+(locked.length?(100*scored/locked.length).toFixed(1)+'%':'—')+'). Portal cutoff '+(state.validationCutoff?new Date(state.validationCutoff).toISOString():'unknown')+'. Date-only reports cannot establish the exact start time.'
 const title='LLR '+model.version+' · '+rows.length+' confirmed · '+pending+' pending'
 const html='<!doctype html><meta charset=utf-8><title>Private validation</title><style>body{font:16px system-ui;margin:5%;color:#183349}td{padding:8px}tr:nth-child(odd){background:#eff5f7}tr:first-child{background:#145554;color:white}</style><h1>'+title+'</h1><p>'+coverage+'</p><p>Private research. Each game contributes once per participating faction. Skill groups use pregame Elo gap. Lower MSE is better. Draws count toward error only. Equal predictions earn half credit.</p>'+table(groups(rows))+'<h2>Exclusions and open exchanges</h2>'+[...issues].map(([k,v])=>'<p>'+escape(k)+' · '+v+'</p>').join('')+(state.reviews||[]).filter(r=>r.hash===hash).map(r=>'<h2>Checkpoint · '+r.n+' games</h2>'+table(r.table)).join('')
 return {content:title,allowedMentions:{parse:[]},files:[{attachment:Buffer.from(html),name:'private-validation.html'}]}
}
