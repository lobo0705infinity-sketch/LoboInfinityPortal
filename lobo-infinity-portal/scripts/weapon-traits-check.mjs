import assert from 'node:assert/strict'
import {profiles,chart,withWeaponEvidence} from '../bot/weapon-traits.mjs'
const base={manifest:{sources:[{id:'infinity-rules-n5.3'}]},chunks:[{}]}
for(const row of chart){
  assert.ok(profiles(row[0]).includes(row),row[0])
  const chunks=withWeaponEvidence(base,row[0]).chunks.slice(1)
  assert.ok(chunks[0].text.includes(row[0]))
  assert.ok(!JSON.stringify(chunks).includes('undefined'),row[0])
}
assert.equal(base.chunks.length,1)
const names=q=>profiles(q).map(r=>r[0])
assert.deepEqual(names('PT:Mirrorball vs Jammer'),['PT: Mirrorball','Jammer'])
assert.deepEqual(names('Smoke grenade launcher'),['Smoke Grenade Launcher'])
assert.deepEqual(names('Drop Bear'),['Drop Bears (BS Mode)','Drop Bears (Deployable Mode)'])
assert.deepEqual(names('AP HMG'),['AP Heavy Machine Gun'])
assert.deepEqual(names('jump with a Fireteam'),[])
assert.doesNotMatch(profiles('Jammer')[0][2],/Targetless/)
assert.match(profiles('Mirrorball')[0][2],/No LoF, Targetless/)
assert.doesNotMatch(profiles('Drop Bears')[1][2],/Targetless/)
console.log(chart.length,'profiles checked')

// Exercise both evidence budgets independently of the approved answer.
import {buildRulesEvidencePrompt} from '../bot/deepseek-rules.mjs'
import {findApprovedRulesAnswer} from '../bot/rules-benchmark.mjs'
const question="Can a trooper use PT:Mirrorball in ARO to respond to a trooper it does not have line of sight to?"
const corpus={...base,ruleCatalog:[],chunks:Array.from({length:24},(_,i)=>({
  sourceId:'infinity-rules-n5.3',pdfPage:i+1,section:'ARO',headings:['ARO'],text:'ARO '+i+' '+('reactive turn '.repeat(160))
}))}
for(const options of [{},{limit:6,maxEvidenceCharacters:12000}]){
  const {text}=buildRulesEvidencePrompt(corpus,question,options)
  const {entries}=JSON.parse(text.split('\n').at(-1))
  assert.match(entries[0].text,/PT: Mirrorball.*No LoF, Targetless/)
  assert.match(entries[1].text,/Targetless.*active trooper/)
  assert.match(entries[2].text,/No LoF.*target/)
  assert.ok(!text.includes('weapon-traits-mirrorball-aro-lof'))
}
const match=await findApprovedRulesAnswer(question)
assert.equal(match?.id,'weapon-traits-mirrorball-aro-lof')
assert.equal(match?.conclusion,'NO')
for (const variation of [question.replace('does not','does'),question.replace('Mirrorball','Eraser'),question.replace('in ARO','in the Active Turn')])
  assert.notEqual((await findApprovedRulesAnswer(variation))?.id,match.id)
console.log('Full and compact evidence, benchmark and routing controls passed')

import {reactiveTargetlessUse} from '../bot/weapon-traits.mjs'
for(const item of ['Pitcher','Smoke Grenade','Eclipse Grenade Launcher','Mine Dispenser','PT:Mirrorball'])
  assert.equal(reactiveTargetlessUse(question.replace('PT:Mirrorball',item)),true)
for(const item of ['Jammer','Eraser','Drop Bears','Endgame','Mirrorball or Jammer'])
  assert.equal(reactiveTargetlessUse(question.replace('PT:Mirrorball',item)),false)
assert.equal(reactiveTargetlessUse('Can the trooper use Mirrorball in ARO without LoF to the target point?'),false)
assert.equal(reactiveTargetlessUse(question.replace('does not','does')),false)
