import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openAIRules,buildRulesEvidencePrompt,scenarioScope,scopedQuestion} from '../bot/deepseek-rules.mjs'
import {loadProductionRulesCorpus} from '../bot/infinity-rules-service.mjs'

const corpus=await loadProductionRulesCorpus()
const question='Does Dodge break Stealth?'
const evidence=buildRulesEvidencePrompt(corpus,question)
assert.match(evidence.text,/proposed event/)
const citationIds=[...evidence.evidenceIds].slice(0,1)
// Synthetic provider responses exercise validation and spending controls only.
const good={questionMeaning:question,questionType:'EXPLANATORY',materialAmbiguities:[
  {missingFact:'Turn',alternatives:[{state:'Active',outcome:'Can allow AROs'},{state:'Reactive',outcome:'Stealth is inactive'}]}],
  assumptions:[],requirementChecks:[{requirement:'Active Turn',satisfied:null,explanation:'Turn missing',citationIds}],
  practicalResult:'Turn matters',answer:'It depends. Check the Turn.',conclusion:'DEPENDS',requestedOutcomeApplies:null,
  certainty:'EXPLICIT RULES ANSWER',citationIds}
const bad={...good,questionType:'BINARY',answer:'Yes.',conclusion:'YES',requestedOutcomeApplies:true}
const dir=await mkdtemp(join(tmpdir(),'llh-scenario-'))
try{
  Object.assign(process.env,{BOT_FEEDBACK_PATH:dir,OPENAI_API_KEY:'test-only',OPENAI_HOURLY_LIMIT_USD:'1',OPENAI_MONTHLY_LIMIT_USD:'10'})
  async function check(answers){
    let count=0
    const result=await openAIRules({question,corpus},async(_,opts)=>{
      const body=JSON.parse(opts.body)
      assert.equal(body.messages[1].content,question)
      assert.equal(body.messages[0].content.includes('previous response failed validation'),count===1)
      const content=JSON.stringify(answers[count++])
      return {ok:true,json:async()=>({usage:{prompt_tokens:21000,completion_tokens:400},choices:[{finish_reason:'stop',message:{content}}]})}
    })
    assert.equal(count,answers.length)
    return result
  }
  assert.equal((await check([good])).deepSeek.conclusion,'DEPENDS')
  assert.equal((await check([bad,good])).deepSeek.conclusion,'DEPENDS')
  assert.match((await check([bad,bad])).validationReason,/ambiguous/)
  assert.match((await check([{...good,citationIds:['C9999']}])).validationReason,/citation/)
  process.env.OPENAI_HOURLY_LIMIT_USD='0.001'
  assert.equal((await check([])).deepSeek,undefined)
}finally{await rm(dir,{recursive:true,force:true})}
console.log('Scenario validation and retry checks passed')
assert.match(scenarioScope('If the action failed, can I react because it was going to affect me?'),/ORIGINAL prospective event/)
assert.match(scenarioScope('Can the reactive model respond at its final position?'),/different trooper/)
assert.doesNotMatch(scenarioScope('Can I react at the final location after failure?'),/ORIGINAL prospective event/)
assert.equal(scenarioScope('Does Dodge break Stealth?'),'')
assert.match(scopedQuestion('If it failed, can I Dodge if the blast was going to cover me?'),/SOLELY/)
assert.match(scopedQuestion('My model is inside the template. Can I Dodge?'),/opposing defender/)
for(const q of ['What if my own template hits me?', 'Does Dodge break Stealth?', 'If it failed but the template still hits me, can I Dodge?'])
  assert.equal(scopedQuestion(q),q)
