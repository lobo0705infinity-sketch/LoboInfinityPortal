import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'
import {normalizeExport,syncReviewedExport,IGL_EVENT} from '../bot/igl-sync.mjs'
import {project,action} from '../bot/igl.mjs'
import {projectResponse} from '../api/igl.mjs'
import {isIglEmbargoedSource} from '../shared/igl-privacy.mjs'
const now=Date.parse('2027-01-12T12:00:00Z')
const rows=['Example A','Example B','Example C','Example D'].map((player,i)=>({playerId:'p'+i,player,rank:i+1,games:0,tp:0,op:0,vp:0,list:'PRIVATE_FIXTURE'}))
const reg=rows.slice(0,3).map((r,i)=>({playerId:r.playerId,player:r.player,discord:'1234567890123456'+i,verified:true,list:'PRIVATE_FIXTURE'}))
const source={event:IGL_EVENT,updated:'2027-01-12T11:59:00Z',observedAt:'2027-01-12T12:00:00Z',status:'running',currentRound:1,standings:rows,matches:[
{id:'a',round:1,open:true,bye:false,deadline:'2027-01-21T00:00:00Z',playerIds:['p0','p1'],list:'PRIVATE_FIXTURE'},
{id:'b',round:1,open:true,bye:false,deadline:'2027-01-21T00:00:00Z',playerIds:['p2','p3']}
]}
const {data,counts}=normalizeExport(source,reg,now)
assert.deepEqual(counts,{players:4,eligibleMatches:1,missingMappings:1,byes:0})
assert.equal(data.matches.length,1)
assert.doesNotMatch(JSON.stringify(data),/PRIVATE_FIXTURE|list|playerId|verified/)
assert.doesNotMatch(JSON.stringify(project(data)),/discord|123456789|PRIVATE_FIXTURE/)
assert.equal(data.standings.every(x=>x.rank===null),true)
assert.throws(()=>normalizeExport({...source,event:'wrong'},reg,now))
assert.throws(()=>normalizeExport({...source,observedAt:'2027-01-12T11:00:00Z'},reg,now))
assert.throws(()=>normalizeExport({...source,matches:[...source.matches,{...source.matches[0],id:'duplicate'}]},reg,now))
assert.throws(()=>normalizeExport({...source,status:'finished'},reg,now))
assert.throws(()=>normalizeExport(source,[...reg,{...reg[0],playerId:'other'}],now))
assert.throws(()=>normalizeExport({...source,standings:rows.map((r,i)=>i===0?{...r,tp:1}:r)},reg,now))
assert.equal(normalizeExport({...source,matches:[{...source.matches[0],bye:true,playerIds:['p0']}]},reg,now).counts.byes,1)
assert.equal(normalizeExport({...source,status:'finished',matches:[]},reg,now).data.matches.length,0)
assert.equal((await action('/never-read',{...data,syncedAt:'2027-01-12T11:00:00Z'},reg[0].discord,{action:'report'},assert.fail,now)).error,'IGL pairings are not verified as current. Check CorvuSphere.')
assert.equal((await action('/never-read',{...data,status:'finished'},reg[0].discord,{action:'report'},assert.fail,now)).error,'IGL pairings are not verified as current. Check CorvuSphere.')
const files=new Map()
const target='/private/igl-2027.json'
let failRename=false
const io={readFile:async path=>{if(!files.has(path))throw Object.assign(Error(),{code:'ENOENT'});return files.get(path)},writeFile:async(path,value,options)=>{assert.equal(options.mode,0o600);assert.equal(options.flag,'wx');files.set(path,value)},rename:async(from,to)=>{if(failRename)throw Error();files.set(to,files.get(from));files.delete(from)},unlink:async path=>files.delete(path)}
const result=await syncReviewedExport('/private',source,reg,{now,io})
assert.equal(result.changed,true)
const old=files.get(target)
assert.equal((await syncReviewedExport('/private',source,reg,{now,io})).changed,false)
await assert.rejects(syncReviewedExport('/private',{...source,updated:'2027-01-12T11:58:00Z'},reg,{now,io}))
await assert.rejects(syncReviewedExport('/private',{...source,matches:[]},reg,{now,io}))
assert.equal(files.get(target),old)
failRename=true
await assert.rejects(syncReviewedExport('/private',{...source,updated:'2027-01-12T11:59:30Z'},reg,{now,io}))
assert.equal(files.get(target),old)
assert.equal(files.size,1)
assert.equal(isIglEmbargoedSource({eventId:IGL_EVENT}),true)
assert.equal(isIglEmbargoedSource({event:IGL_EVENT.toUpperCase()}),true)
assert.equal(isIglEmbargoedSource({eventName:'Infinity Global League Satellite',status:'finished'}),true)
assert.equal(isIglEmbargoedSource({visibility:' PRIVATE '}),true)
assert.equal(isIglEmbargoedSource({sourceType:'league',event:'Lobo League Season 2'}),false)
assert.doesNotMatch(JSON.stringify(projectResponse({updated:data.updated,standings:data.standings.map(r=>({...r,list:'PRIVATE_FIXTURE',discord:'123456789'})),private:'PRIVATE_FIXTURE'},'standings')),/PRIVATE_FIXTURE|discord|list/)
assert.doesNotMatch(JSON.stringify(projectResponse({id:'a',round:1,opponent:'Example B',confirmed:false,canAccept:false,reported:true,private:'PRIVATE_FIXTURE',scores:'PRIVATE_FIXTURE',warning:'PRIVATE_FIXTURE'},'report')),/PRIVATE_FIXTURE|scores|private/)
assert.deepEqual(projectResponse({error:'PRIVATE_FIXTURE'},'match'),{error:'IGL is temporarily unavailable.'})
assert.throws(()=>projectResponse({standings:[]},'match'))

const context=vm.createContext({})
vm.runInContext(await readFile(new URL('../backend/CanonicalSourceDiscovery.gs',import.meta.url),'utf8'),context)
const discovery=context.CanonicalSourceDiscovery
assert.equal(discovery.discover({games:[{eventId:IGL_EVENT}],resolveArmyCode:assert.fail}).length,0)
assert.equal(discovery.discover({sources:[{sourceType:'IGL',armyCode:'PRIVATE_FIXTURE'}],normalizeString:assert.fail}).length,0)
assert(!discovery.isIglEmbargoed({event:'Lobo League Season 2'}))
console.log('PASS IGL source validation, embargoed data projection, freshness, closed events, duplicate matches, byes, unmapped identities, stale/conflicting snapshots and atomic last-good retention')
