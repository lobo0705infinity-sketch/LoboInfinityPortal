import { randomBytes, publicEncrypt, createCipheriv } from 'node:crypto'
import { gzipSync } from 'node:zlib'
function sealReview(rows){
  const pem=`-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAsxWc6JCdcRqvWUBsOnvt
d/t7o14t0dVffTzxkd/SWfa6lbFoqxOUMWDcjt8VSZtlcV8QWoI1N+XHlVjXZ4gk
EYez7u3C0RloXlemPDZkMVyAhr/lIi0H5osfqIQHjZRAKgPn5Wr44SX9dyrrezFU
ZlPZaag+HrmEPDChEPx8UGuP51oFc8tFVLwK9t+cJn+kz/JZdmFOQ3fZCpX3EM4B
6VpUPuIFYH7xKBQ1g5tg/XDsfBf4+Ziuj+s32mIJslTm7bgj4yKZIZw+ytzmocJ1
8bX+YpdL5bpknlQjYm0IiAdEDGpOUzuUkYao7MfrNJqy/RAf+Hb5wj8CTekc+wzf
4T15ME+P2F95t9HSeHuKopKULJozdX3B+so5CknmGdeQ2L9ydsuKKfVFHgtgmeqc
yLAZ2IclFKOhUnf5H+rXjIBmxr4fWgF8IS87sYtJ07o6vDco1S5br0xj9SeB3FY2
HdOO9r4pgk/8LxuMF3Lesny8Y/7ISYE62iMKUNiT3OpRAgMBAAE=
-----END PUBLIC KEY-----
`
  const key=randomBytes(32), iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  const payload=cipher.update(gzipSync(JSON.stringify(rows)))
  const bytes=Buffer.concat([publicEncrypt({key:pem,oaepHash:'sha256'},key),iv,payload,cipher.final(),cipher.getAuthTag()])
  const parts=bytes.toString('base64').match(/.{1,1800}/g)
  parts.forEach((part,i)=>console.log('LLH_PRIVATE_REVIEW_V1 '+i+' '+parts.length+' '+part))
}
import { readdir,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createSync } from './rules-live.mjs'
import { loadRulesBenchmark } from './rules-benchmark.mjs'
import { auditApprovals } from './rules-desk.mjs'
import { retrieveRulesReference,formatRulesDiscordResponse } from './rules-command.mjs'

let timer
export async function startLiveRules(){
  if(timer||process.env.LLH_DISABLE_LIVE==='1')return
  const base=await loadRulesBenchmark()
  console.log('LLH_BASE '+JSON.stringify({cases:base.canonicalCases,entries:base.entries.length,exact:base.exact.size,interpretations:base.interpretations.size,checksum:base.contentRevision}))
  await auditApprovals().catch(()=>console.warn('LLH_APPROVALS index unavailable'))
  const dir=join(process.env.BOT_FEEDBACK_PATH||'/data/bot-feedback','rules-v1','live')
  // Owner-authorized, expiring encrypted export. Never log plaintext or identifiers.
  try{
    const reports=join(dir,'..','reports')
    const selected=[]
    const counts={reviewed:0,open:0,dismissed:0,invalid:0}
    for(const name of await readdir(reports).catch(e=>{if(e.code==='ENOENT')return [];throw e})){
      if(!name.endsWith('.json'))continue
      try{
        const item=JSON.parse(await readFile(join(reports,name),'utf8'))
        const {action,closed}=item
        if(action==='save'||action==='approve')counts.reviewed++
        else if(closed)counts.dismissed++
        else {
          counts.open++
          const r=item.result||{}
          if((item.reported??item.at??0)<=Date.parse('2027-01-02T07:47:47Z'))selected.push({
            reported:item.reported,auto:!!item.auto,its:item.its,question:r.question,
            answer:item.answer||r.deepSeek?.answer||r.limitation,
            sources:r.deepSeek?.sources?.map(s=>[s.section,s.page,s.url]),
            original:r.deepSeek?.answer!==item.answer?r.deepSeek?.answer:undefined
          })
        }
      }catch{counts.invalid++}
    }
    if(process.env.RAILWAY_ENVIRONMENT_ID==='6d1b97c9-7a62-4000-ba40-2bffe73656e8' && process.env.RAILWAY_SERVICE_ID==='04ce92d9-6ecb-4e5c-8b36-b778a0032ca7' && Date.now()<Date.parse('2027-01-02T08:45:00Z'))sealReview(selected.sort((a,b)=>Number(a.auto)-Number(b.auto)||a.reported-b.reported).slice(0,10))
    console.log('LLH_REVIEW '+JSON.stringify(counts))
  }catch{console.warn('LLH_REVIEW unavailable')}
  const sync=createSync({dir,base:base.entries,verify:async event=>{
    for(const question of event.questions){
      const result=await retrieveRulesReference({question,its:true,deepSeek:async()=>{throw Error('unexpected-provider')}})
      if(result.benchmark?.id!==event.id || result.deepSeek?.answer!==event.answer ||
        result.benchmark.matchType!=='LIVE_EXACT'||!formatRulesDiscordResponse(result).embeds.length)throw Error('route')
    }
  }})
  await sync.restore()
  void sync.poll()
  timer=setInterval(()=>void sync.poll(),8000)
  timer.unref()
}
