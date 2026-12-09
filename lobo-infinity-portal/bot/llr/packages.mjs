import {workerData} from 'node:worker_threads'
import fs from 'node:fs'
import {prepare,screen,fixedScore} from './engine.mjs'
import {surviving,enumerate} from './teams.mjs'
import {assessInfListClassifieds as cards} from './cards.mjs'
const db=JSON.parse(fs.readFileSync(new URL(workerData?.details?.frozen?'./frozen/includes.json':'./includes.json',import.meta.url)))
const source=JSON.parse(fs.readFileSync(new URL('./data/Army-profiles.json',import.meta.url)))
const key=m=>m.combinedId?.split(':').slice(0,4).join(':')
export function included(m){
 if(m.transformed||m.parent)return []
 let parts=db[key(m)]||[]
 const unit=m.combinedId?.split(':')[1]
 if(['1852','1904'].includes(unit)){
 const pair=Object.values(source).find(a=>a[0].name.includes(unit==='1852'?'Zeybek':'Tarkshya'))
 const opt=pair[1].options.find(o=>+o.points===m.points)
 if(opt){
 const ref=parts[0]||Object.entries(db).find(([k])=>k.split(':')[1]===unit)[1][0]
 parts=[{...ref,points:m.points,skills:pair[1].tags.filter(s=>!s.includes('Visor')).map(s=>s.replace(/[()]/g,'').replace(/\s+/g,' ').trim()),weapons:opt.details.flatMap(d=>d.split(', ')).map(name=>({name})),updated:true}]
 }}
 return parts
}
export function transform(m,wounds){
 const op=included(m).find(x=>x.kind==='Operator'),threshold=Number(m.skills.join('|').match(/Escape System\s*[-−]?(\d+)/i)?.[1])
 if(!op||!threshold||!Number.isInteger(wounds)||wounds<0)throw Error('Missing operator or trigger')
 if(wounds<threshold)return {...m,w:m.w-wounds}
 const remaining=op.w-wounds
 if(remaining<0||remaining===0&&!op.skills.includes('No Wound Incapacitation'))return null
 return {...op,points:m.points,swc:m.swc,id:m.id,group:m.group,transformed:true,w:remaining,wounds,threshold,nwi:remaining===0,slug:op.slug+'-operator'}
}
export function expand(a,active=[],escaped={},disabled=[]){
 const raw=[],detached=[]
 for(const m of a.models){
 if(Object.hasOwn(escaped,m.id)){
 const op=transform(m,escaped[m.id]);if(op)raw.push(op)
 if(op?.transformed||!op)detached.push(m.id)
 continue
 }
 const parts=included(m),children=[]
 for(const [j,b] of parts.entries()){
 if(b.kind==='Operator')continue
 const ancillary=b.kind==='Peripheral Ancillary'
 if(ancillary&&!active.includes(m.id))continue
 const id=m.id+'.'+(j+1)
 if(disabled.includes(id))continue
 children.push({...b,id,parent:m.id,group:m.group,orders:[],ancillary,swc:0,unitName:b.unitName})
 }
 if(children.length)detached.push(m.id)
 raw.push({...m,packagePoints:m.points,points:m.points-children.reduce((s,c)=>s+c.points,0),controller:children.length>0},...children)
 }
 for(const m of raw.filter(m=>!m.parent&&m.skills.some(s=>/^Peripheral/.test(s)))){
 const possibles=raw.filter(p=>p.group===m.group&&p.skills.some(s=>/Peripheral Servant/.test(m.skills.join())?/^(Doctor|Engineer)/.test(s):/PUPPET MASTERS/.test(p.unitName)))
 if(possibles.length===1){const index=raw.indexOf(m);raw[index]={...m,parent:possibles[0].id};detached.push(possibles[0].id)}
 }
 return {raw,detached}
}
export function states(a,escaped={}){
 const hosts=a.models.filter(m=>included(m).some(x=>x.kind==='Peripheral Ancillary')).map(m=>m.id)
 const base=expand(a),initial=a.teams||screen({models:base.raw,chart:a.chart}).teams
 return Array.from({length:2**hosts.length},(_,i)=>{
 const active=hosts.filter((_,j)=>i&(1<<j)),{raw,detached}=expand(a,active,escaped)
 const ms=prepare(raw),teams=initial.map(t=>surviving(t,detached)).filter(Boolean)
 const start=fixedScore(ms,a.chart||{},teams)
 return {active,ms,teams,start}
 })
}
export function bestState(a){return states(a).sort((x,y)=>y.start.total-x.start.total||x.active.length-y.active.length)[0]}
export function transition(a,host,status){
 const prior=states(a).find(v=>v.active.length===1&&v.active[0]===host)
 if(!prior||!['active','dead','null','disconnected'].includes(status))throw Error('Unknown ancillary transition')
 const ms=status==='active'?prior.ms:prior.ms.filter(m=>!(m.ancillary&&m.parent===host)).map(m=>m.id===host?{...m,controller:prior.ms.some(x=>x.parent===host&&!x.ancillary)}:m)
 return {continuing:prior.teams,eligible:enumerate(ms,a.chart).filter(t=>t.ids.includes(host)),score:fixedScore(ms,a.chart,prior.teams).total}
}
export function cardMap(ms){return Object.fromEntries(cards(ms).cards.map(c=>[c.name,c.eligibleModels.map(x=>x.id)]))}
