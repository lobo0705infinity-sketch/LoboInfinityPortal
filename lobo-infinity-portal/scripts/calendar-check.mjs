import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {tick,due,handle,validate} from '../bot/calendar.mjs'
import api from '../api/event-calendar.mjs'
const root=await mkdtemp(join(tmpdir(),'calendar-'))
process.env.RAILWAY_VOLUME_MOUNT_PATH=root
process.env.ARMY_INTELLIGENCE_WORKER_TOKEN='test'
const events='league2 igl1 aurora olympics league3 igl2 league4 roulette top40'.split(' ').map(id=>({id,start:'2027-01-20',end:'2027-02-21',status:'Confirmed',opens:'2027-01-01',closes:'2027-01-18',reminders:id==='league2',image:'card.webp',announce:'',message:''}))
const first=events[0]
first.announce='2027-01-02'
first.message='Scheduled'
const req=async(method,body={},auth=true)=>{
 const r=Readable.from([JSON.stringify(body)])
 r.method=method;r.headers={authorization:auth?'Bearer test':''}
 const out={}
 await handle(r,{writeHead:n=>out.status=n,end:v=>out.value=JSON.parse(v)})
 return out
}
try{
 assert.throws(()=>validate([...events.slice(1),first,first]))
 assert.throws(()=>validate([{...first,start:'2027-02-30'},...events.slice(1)]))
 assert.equal((await req('POST',{},false)).status,403)
 const input={events,revision:0}
 assert.equal((await req('POST',input)).status,200)
 assert.equal((await req('POST',input)).status,409)
 assert(!JSON.stringify((await req('GET')).value).includes('Scheduled'))
 for(const d of ['01','02','11','17','20'])assert.equal(due(events,'2027-01-'+d).length,1)
 for(const status of ['Provisional','Postponed','Cancelled'])assert.equal(due([{...first,status}],'2027-01-20').length,0)
 let sends=0
 const guild={id:'test',roles:{everyone:{}},channels:{fetch:async()=>({name:'event-calendar',guildId:'test',permissionsFor:()=>({has:()=>false}),send:async msg=>{assert.deepEqual(msg.allowedMentions.parse,[]);return {id:String(++sends)}}})}}
 const day=new Date('2027-01-01T14:01:00Z')
 process.env.EVENT_CALENDAR_CHANNEL_ID='fake'
 process.env.EVENT_CALENDAR_SEND='false'
 await tick(guild,day);assert.equal(sends,0)
 process.env.EVENT_CALENDAR_SEND='true'
 await Promise.all([tick(guild,day),tick(guild,day)]);assert.equal(sends,1)
 process.env.VITE_API_URL='https://example.invalid'
 globalThis.fetch=async()=>({ok:true,json:async()=>({authenticated:true,user:{role:'Player'}})})
 await api({method:'POST',headers:{authorization:'Bearer player','content-type':'application/json'}},{setHeader(){},status(n){assert.equal(n,403);return this},json(){}})
 console.log('PASS calendar validation, authorization, revision guard, private announcements, due dates, cancellation, delivery lock and dedupe')
}finally{await rm(root,{recursive:true,force:true})}
