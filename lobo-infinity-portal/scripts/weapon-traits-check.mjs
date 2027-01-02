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
