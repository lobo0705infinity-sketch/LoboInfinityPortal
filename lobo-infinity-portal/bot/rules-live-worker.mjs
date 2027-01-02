import { readdir,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createSync } from './rules-live.mjs'
import { loadRulesBenchmark } from './rules-benchmark.mjs'
import { auditApprovals, connectReviewLookup, applyReviewedBatch } from './rules-desk.mjs'
import { retrieveRulesReference,formatRulesDiscordResponse } from './rules-command.mjs'

let timer
export async function startLiveRules(){
  if(timer||process.env.LLH_DISABLE_LIVE==='1')return
  const base=await loadRulesBenchmark()
  console.log('LLH_BASE '+JSON.stringify({cases:base.canonicalCases,entries:base.entries.length,exact:base.exact.size,interpretations:base.interpretations.size,checksum:base.contentRevision}))
  await auditApprovals().catch(()=>console.warn('LLH_APPROVALS index unavailable'))
  const dir=join(process.env.BOT_FEEDBACK_PATH||'/data/bot-feedback','rules-v1','live')
  connectReviewLookup(retrieveRulesReference)
  if(process.env.RAILWAY_SERVICE_ID==='04ce92d9-6ecb-4e5c-8b36-b778a0032ca7' && process.env.RAILWAY_ENVIRONMENT_ID==='6d1b97c9-7a62-4000-ba40-2bffe73656e8'){
    try{await applyReviewedBatch()}catch(e){console.warn('LLH_DECISIONS stopped',/^[a-z0-9-]{1,26}$/.test(e.message)?e.message:e.name)}
  }
  // Inspect only review metadata. Never log player text or identifiers.
  try{
    const reports=join(dir,'..','reports')
    const counts={reviewed:0,open:0,dismissed:0,invalid:0}
    for(const name of await readdir(reports).catch(e=>{if(e.code==='ENOENT')return [];throw e})){
      if(!name.endsWith('.json'))continue
      try{
        const {action,closed}=JSON.parse(await readFile(join(reports,name),'utf8'))
        if(action==='save'||action==='approve')counts.reviewed++
        else if(closed)counts.dismissed++
        else counts.open++
      }catch{counts.invalid++}
    }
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
  if(process.env.RAILWAY_SERVICE_ID==='04ce92d9-6ecb-4e5c-8b36-b778a0032ca7' && process.env.RAILWAY_ENVIRONMENT_ID==='6d1b97c9-7a62-4000-ba40-2bffe73656e8' && Date.now()<Date.parse('2027-01-02T09:30:00Z')){
    setTimeout(()=>import('./rules-private-six.mjs').then(m=>m.run(join(dir,'..'))).catch(e=>console.warn('LLH_SIX_STOP',e.code||e.name)),12000).unref()
  }
}

