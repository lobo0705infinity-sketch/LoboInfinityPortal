import assert from 'node:assert/strict'
import {isHackable} from './hackability.mjs'

const veteran = {troopType:3,armyChars:[2,3,5,24]}
const vystrel = {troopType:5,armyChars:[3,5,21]}
assert.deepEqual([veteran,vystrel].filter(isHackable),[vystrel])
assert.equal(isHackable({troopType:3,armyChars:[2,3,5,21]}),true)
assert.equal(isHackable({troopType:3,skills:['Non-Hackable']}),false)
assert.equal(isHackable({troopType:1,equipment:['Hacking Device Plus']}),true)
assert.equal(isHackable({troopType:1,skills:['ECM: Hacker (-3)']}),false)
