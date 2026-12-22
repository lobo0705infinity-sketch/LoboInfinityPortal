import assert from 'node:assert/strict'
import {stat,mkdtemp,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {action,project} from '../bot/igl.mjs'
const dir=await mkdtemp(join(tmpdir(),'igl-check-'))
const ids=['12345678901234567','12345678901234568']
const sides=ids.map((discord,i)=>({discord,player:'Example'+i}))
const base={id:'match1',round:1}
const data={status:'running',syncedAt:'2027-01-12T00:00:00Z',event:'61fd4ac6-654d-45d5-b66d-2a1d6655df21',updated:'2027-01-11',matches:[{...base,sides,open:true,deadline:'2027-01-20'}],standings:sides.map(s=>({...s,rank:null,games:0,tp:0,op:0,vp:0,list:'secret'}))}
const dm=[]
const run=(n,actionName,body={})=>action(dir, data,ids[n],{...base,opponent:sides[1-n]?.player,action:actionName,...body},async(...msg)=>dm.push(msg),Date.parse('2027-01-12'))
try{
  assert.throws(()=>project({...data,matches:data.matches.concat(data.matches)}))
  assert.doesNotMatch(JSON.stringify(await run(2,'standings')),/secret|discord|123456789/)
  assert((await run(2,'match')).error)
  assert((await run(0,'schedule',{id:'other',when:'2027-01-14'})).error)
  assert((await run(0,'schedule',{opponent:'Old pairing',when:'2027-01-14'})).error)
  const proposal={...base,opponent:sides[1].player,action:'schedule',when:'2027-01-14'}
  const fail=async()=>{throw Error('offline')}
  assert((await action(dir,data,ids[0],proposal,fail,Date.parse('2027-01-20'))).error)
  data.matches[0].open=false
  assert((await action(dir,data,ids[0],proposal,fail,Date.parse('2027-01-12'))).error)
  data.matches[0].open=true
  assert((await action(dir,data,ids[0],proposal,fail,Date.parse('2027-01-12'))).warning)
  assert((await run(1,'match')).canAccept)
  const {when}=await run(0,'schedule',{when:'2027-01-14'})
  assert((await run(0,'accept',{when})).error)
  assert((await run(1,'accept',{when})).confirmed)
  const scores=sides.map((_,i)=>({list:'secret-list-'+i,faction:'Example',tp:i,op:2,vp:50}))
  assert((await run(0,'report',{scores:[scores[0]]})).error)
  assert((await run(1,'report',{scores})).reported)
  assert((await run(0,'report',{scores})).error)
  assert.deepEqual(JSON.parse(await readFile(join(dir,'sealed','round-1-match1.json'),'utf8')).scores,scores.reverse())
  assert.equal(dm.length,3)
  assert.equal((await stat(join(dir,'sealed','round-1-match1.json'))).mode&0o777,0o600)
  assert.doesNotMatch(await readFile(join(dir,'round-1-match1.json'),'utf8'),/secret|faction|scores/)
  data.matches[0].open=false
  for(const status of ['round complete','match complete','finished']){
    data.status=status
    for(const name of ['match','standings','export','profile','report','army-intelligence','statistics','release']){
      const reply=await action(dir,data,ids[0],{action:name},assert.fail,Date.parse('2028-01-01'))
      assert.doesNotMatch(JSON.stringify(reply),/secret|faction|scores|list/i)
    }
  }
  assert.doesNotMatch(JSON.stringify([dm,await run(0,'match'),await run(1,'match'),await run(2,'standings')]),/secret|faction|scores/)
  console.log('PASS IGL pairing, scheduling, confirmation, single report, private lists and notifications')
}finally{await rm(dir,{recursive:true,force:true})}
