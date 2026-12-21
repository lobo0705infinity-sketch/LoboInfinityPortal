import assert from 'node:assert/strict'
import {encodeArmyCode} from './infinity-army-encode.mjs'
import {repairAppendedScoreSuffix as repair} from './infinity-army-decode.mjs'
const codes=['a','aa','aaa'].map(listName=>encodeArmyCode({listName,sectorialId:101,sectorialSlug:'panoceania',combatGroups:[{members:[{unitId:1,groupId:1,optionId:1}]}]}))
const code=codes.find(c=>!decodeURIComponent(c).endsWith('='))
assert(code)
assert.equal(repair(code+'list')?.armyCode,code)
for(const raw of [code,code+'textlist','chat '+code+'list','list',code+code+'list'])assert.equal(repair(raw),null)
console.log('PASS Army label recovery')
