import assert from 'node:assert/strict'
import {engagedAlertBenchmark as match} from '../bot/rules-benchmark.mjs'
const interpretations=new Map(['automatic','nwi','declaration','facing'].map(id=>['engaged-alert-'+id,{id}]))
for(const [q,id] of [
 ['Can you use NWI when engaged?', 'nwi'],
 ['Can an engaged trooper use their automatic skills?', 'automatic'],
 ['Can you use automatic skills while engaged?', 'automatic'],
 ['Can a model in the engaged state use the Alert aro?', 'declaration'],
 ['Can I change my facing with Alert when engaged?', 'facing'],
 ['Can I shoot when engaged?', undefined]
])assert.equal(match(q,{interpretations})?.id,id,q)
console.log('PASS Engaged wording')
