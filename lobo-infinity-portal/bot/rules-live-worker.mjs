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
