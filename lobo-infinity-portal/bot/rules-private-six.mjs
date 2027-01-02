import { randomBytes,publicEncrypt,createCipheriv,randomUUID } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { createRulesInteractionHandler } from './rules-command.mjs'
import { loadProductionRulesCorpus } from './infinity-rules-service.mjs'
import { resolveRulesModelMentions } from './rules-model-context.mjs'
import { openAIRules } from './deepseek-rules.mjs'
import { readdir,readFile } from 'node:fs/promises'

function emit(i,value){
  const key=randomBytes(32),iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  const data=cipher.update(gzipSync(JSON.stringify(value)))
  const packed=Buffer.concat([publicEncrypt({key:`-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAxegF1KIiy09Db9StNTrv
s7u80YVH4asuCHd/Q1FqEUyIQrwwh2CWSHz23S9hziXXTHhWQN4y6XGscfGU1txb
mXp0yCYURY7Fut218eWLEN90SFABvQcKfIh1pU5Um8bYD1a8agrdJrzYRd68y/r1
6z6bUh3pqO3t2wQ8ghFqhn3MMQjhL8Om9pMpYqSrPsa2XGEjSGgRsI916fK1ja9+
Zg4bvP0YU1dL7YWuWWWGK19d32wRPN1rFiuLpYo1VCFrVMwOn6/yHAeR7kokfD5V
D78ubUHqNxRvWoVjLvxfubIWKm5DPWeShcPnZOpp1iNIQb68DRd+mmOxkCjm4B98
3/LCeK6pSkoLeyE7BJslAQMFdAZoChgIWZzAoRzXh20bGGaLKDftswsW5OVEb5OQ
px9AULr+ku+c5blDy2btEhon7xefLKhj+O/qt0t/X+YWHU5zrQmwzWc66qaWtyaV
KvZL2b0EVSSthkj0LgSA+NT4DK92FsQCuSWYgWaCn+bNAgMBAAE=
-----END PUBLIC KEY-----
`,oaepHash:'sha256'},key),iv,data,cipher.final(),cipher.getAuthTag()])
  const parts=packed.toString('base64').match(/.{1,1700}/g)
  parts.forEach((part,j)=>console.log('LLH_SIX_R1 '+i+' '+j+' '+parts.length+' '+part))
}

export async function run(dir){
  const history=JSON.parse(await readFile(join(dir,'review-history','commissioner-20270102.json'),'utf8'))
  const questions=history.slice(0,6).map(item=>item.result.question)
  if(new Set(questions).size!==6||questions.some(q=>!q))throw Error('questions')
  const snapshot=async()=>{
    const folder=join(dir,'reports')
    const names=(await readdir(folder)).filter(n=>n.endsWith('.json')).sort()
    const items=await Promise.all(names.map(async n=>JSON.parse(await readFile(join(folder,n),'utf8'))))
    return {names,open:items.filter(item=>!item.closed).length}
  }
  const corpus=await loadProductionRulesCorpus()
  const marker=await open(join(dir,'.private-six-20270102-r1'),'wx')
  await marker.close()
  const before=await snapshot()
  const guildId='private-check-'+randomUUID()
  let completed=0
  for(const [index,question] of questions.entries()){
    let flags,answer,embed
    try{
      const handle=createRulesInteractionHandler({retrieve:async request=>{
        if(flags!==64||!request.its||request.question!==question)throw Error('scope')
        const modelResolution=await resolveRulesModelMentions(question)
        // Send only question and normal evidence. Never invoke benchmark, cache or pending callback.
        answer=await openAIRules({question,corpus,modelResolution})
        return answer
      }})
      await handle({guildId,development:true,commandName:'rules',isChatInputCommand:()=>true,
        options:{getBoolean:k=>k==='private'||k==='its',getString:k=>k==='question'?question:'en'},
        deferReply:async p=>{flags=p.flags},editReply:async p=>{embed=p.embeds?.[0]}})
      if(flags===64&&embed)completed++
      emit(index+1,{question,flags,source:answer?.answerSource,status:answer?.status,reason:answer?.validationReason,
        full:answer?.deepSeek?.answer,display:embed?.description,sections:answer?.deepSeek?.sources?.map(s=>s.section)})
    }catch(e){emit(index+1,{question,error:e.name})}
  }
  const after=await snapshot()
  console.log('LLH_SIX_DONE '+JSON.stringify({completed,before:before.open,after:after.open,sameRecords:JSON.stringify(before.names)===JSON.stringify(after.names)}))
}
