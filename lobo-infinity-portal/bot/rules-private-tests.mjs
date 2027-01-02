// Requests are accepted only from the same trusted branch as live rulings.
// The worker key is ephemeral. No private questions, keys or answers in Git or logs.
import {generateKeyPairSync,privateDecrypt,createDecipheriv,createCipheriv,randomBytes} from 'node:crypto'
import {readdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {blindRules} from './rules-command.mjs'
import {runPrivateTest} from './rules-desk.mjs'

async function snapshot(dir){
  const path=join(dir,'..','reports')
  const names=(await readdir(path).catch(e=>{if(e.code==='ENOENT')return [];throw e})).filter(n=>n.endsWith('.json')).sort()
  let open=0
  for(const name of names)if(!JSON.parse(await readFile(join(path,name),'utf8')).closed)open++
  return {names,open}
}
function send(key,id,index,row){
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(Buffer.from(id+':'+index))
  const bytes=Buffer.concat([iv,cipher.update(JSON.stringify(row)),cipher.final(),cipher.getAuthTag()])
  const parts=bytes.toString('base64').match(/.{1,1600}/g)
  parts.forEach((p,j)=>console.log('LLH_BLIND_ROW '+id+' '+index+' '+j+' '+parts.length+' '+p))
}
export function batchReader(dir){
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:3072})
  const pub=publicKey.export({format:'der',type:'spki'}).toString('base64')
  const announce=()=>console.log('LLH_BLIND_KEY '+pub)
  announce()
  setInterval(announce,1800000).unref()
  const seen=new Set()
  let chain=Promise.resolve()
  return async sha=>{
    if(!/^[a-f0-9]{40}$/.test(sha))return
    const url='https://raw.githubusercontent.com/lobo0705infinity-sketch/LoboInfinityPortal/'+sha+'/lobo-infinity-portal/data/infinity-rules/live-tests.json'
    const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(6000)})
    if(response.status===404)return
    if(!response.ok)throw Error('test download')
    const doc=await response.json()
    if(doc.target!==pub||!/^\w{16,40}$/.test(doc.id)||seen.has(doc.id)||doc.body.length>60000)return
    const secret=privateDecrypt({key:privateKey,oaepHash:'sha256'},Buffer.from(doc.key,'base64'))
    const body=Buffer.from(doc.body,'base64')
    const dec=createDecipheriv('aes-256-gcm',secret,body.subarray(0,12))
    dec.setAuthTag(body.subarray(-16))
    dec.setAAD(Buffer.from(doc.id))
    const {at,questions,its=true,lang='en'}=JSON.parse(Buffer.concat([dec.update(body.subarray(12,-16)),dec.final()]).toString())
    if(!Number.isFinite(at)||Math.abs(Date.now()-at)>600000||!Array.isArray(questions)||questions.length<1||questions.length>10||
       !questions.every(q=>typeof q==='string'&&q.trim()&&q.length<=1000)||typeof its!=='boolean'||!['en','es'].includes(lang))return
    seen.add(doc.id)
    chain=chain.then(async()=>{
      const before=await snapshot(dir)
      let completed=0,answered=0
      for(const [idx,question] of questions.entries()){
        try{
          let flags,display
          const result=await runPrivateTest({deferReply:async p=>{flags=p.flags},editReply:async p=>{display=p.embeds[0].description}},blindRules,{question,its,lang})
          if(flags!==64||!display)throw Error('private response')
          send(secret,doc.id,idx,{question,flags,display,answer:result.deepSeek?.answer,source:result.answerSource,reason:result.validationReason||result.limitation})
          completed++
          if(result.answerSource==='PENDING_OPENAI')answered++
        }catch{send(secret,doc.id,idx,{error:'provider or handler failure'})}
      }
      const after=await snapshot(dir)
      console.log('LLH_BLIND_DONE '+JSON.stringify({id:doc.id,completed,answered,before:before.open,after:after.open,sameRecords:JSON.stringify(before.names)===JSON.stringify(after.names)}))
    }).catch(()=>console.warn('LLH_BLIND batch failed'))
    await chain
  }
}
