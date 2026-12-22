import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {loadMatchupSource,calculateWorkbench,importedMatchup} from '../bot/matchup-workbench.mjs'
import {combatLabAction,loadFactionUsage,CombatLabInputError} from '../bot/portal-combat-lab.mjs'
import {serveLLH} from '../bot/portal-llh.mjs'

const source=await loadMatchupSource()
const code='Zw9taWxpdGFyeS1vcmRlcnMJIDIgc2VyYXBogSwBAQEACgAoAQMAAACF0QEDAAAAHgECAAAAIgEBAAAAIgEBAAAAg6cBAgAAAIY0AQEAAAATAQEAAAAmAQEAAAAmAQIAAA=='
const share='https://infinitythecalculator.com/?mode=matchup&unitA=25&factionA=102&groupA=1&profileA=1&optionA=7&coverA=1&unitB=383&factionB=403&groupB=1&profileB=1&optionB=1&coverB=1&range=100'
const close=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`)
const catalog=await combatLabAction({action:'combat-catalog'},{source})
assert.ok(catalog.profiles.length>7000)
assert.equal(new Set(catalog.profiles.map(p=>p.id)).size,catalog.profiles.length)
assert.ok(JSON.stringify(catalog).length<4_000_000)
assert.ok(catalog.opponents.length>=6)

const setup=importedMatchup(share,source)
assert.equal(setup.settings.range,'32-40')
assert.equal(importedMatchup(share.replace('range=100','range=40'),source).settings.range,'8-16')
assert.throws(()=>importedMatchup(share.replace('infinitythecalculator.com','infinitythecalculator.com.evil'),source))
assert.throws(()=>importedMatchup('https://infinitythecalculator.com/?mode=matchup',source))
const initial=await calculateWorkbench({...setup,source})
const baseline=initial.bands.find(b=>b.range==='32-40').candidates.find(c=>c.ammo.includes('DA')&&c.aroType==='shoot')
// Oracle fixture already documented by LLH: Bagh-Mari DA vs Iguana AP HMG.
close(baseline.roll.activeWin,81.24,0.01)
close(baseline.effect.onePlus,0.516901943625)
close(baseline.effect.twoPlus,0.181146819375)
const forced=await calculateWorkbench({...setup,source,settings:{...setup.settings,weapon:baseline.id,aro:baseline.aro}})
assert.equal(forced.calculator.warnings.length,0)
const imported=importedMatchup(forced.calculator.url,source)
assert.equal(imported.settings.weapon,baseline.id)
assert.equal(imported.settings.aro,baseline.aro)
const replay=await calculateWorkbench({...imported,source})
close(replay.selected.effect.onePlus,baseline.effect.onePlus)
const dodge=await calculateWorkbench({...setup,source,settings:{...setup.settings,aro:'dodge'}})
assert.equal(importedMatchup(dodge.calculator.url,source).settings.aro,'dodge')
const noAro=await calculateWorkbench({...setup,source,settings:{...setup.settings,aro:'no-aro'}})
assert.equal(importedMatchup(noAro.calculator.url,source).settings.aro,'none')
const reversed=await calculateWorkbench({...setup,source,settings:{...setup.settings,direction:1}})
const reverseImport=importedMatchup(reversed.calculator.url,source)
assert.equal(reverseImport.modelOne,setup.modelTwo)
assert.equal(reverseImport.modelTwo,setup.modelOne)
const conditionLink=new URL(forced.calculator.url)
conditionLink.searchParams.set('targetedB','1')
conditionLink.searchParams.set('firewallA','-6')
conditionLink.searchParams.set('ftA','5')
conditionLink.searchParams.set('smoke','1')
conditionLink.searchParams.set('sfB','1')
conditionLink.searchParams.set('rangeB','20')
const conditional=importedMatchup(conditionLink.href,source)
assert.equal(conditional.settings.state2,'targeted')
assert.equal(conditional.settings.firewall1,6)
assert.ok(conditional.warnings.some(w=>w.includes('Fireteam')))
for(const key of ['smoke','sf','rangeB'])assert.ok(conditional.warnings.some(w=>w.includes(key)))
const khd=source.profiles.find(p=>p.equipment.includes('Killer Hacking Device')),hd=source.profiles.find(p=>p.equipment.includes('Hacking Device'))
const hacking=await calculateWorkbench({modelOne:khd.id,modelTwo:hd.id,settings:{kind:'hacking',weapon:'Trinity',aro:'Reset',firewall2:6},source})
const hackImport=importedMatchup(hacking.calculator.url,source)
assert.equal(hackImport.settings.kind,'hacking');assert.equal(hackImport.settings.weapon,'Trinity');assert.equal(hackImport.settings.aro,'reset');assert.equal(hackImport.settings.firewall2,6)
const hackReplay=await calculateWorkbench({...hackImport,source})
close(hackReplay.selected.effect.onePlus,hacking.selected.effect.onePlus)

const match=await combatLabAction({action:'combat-matchup',...imported},{source})
close(match.selected.wounds[0],baseline.effect.onePlus)
assert.ok(match.weapons.includes(baseline.id)&&match.aros.includes(baseline.aro))
assert.equal(match.bands.length,7)
assert.ok(JSON.stringify(match).length<500_000)
await assert.rejects(()=>combatLabAction({action:'combat-matchup',...setup,settings:{wounds1:999}},{source}),CombatLabInputError)
const result=await combatLabAction({action:'combat-stress',code},{source})
assert.equal(result.tested,10);assert.equal(result.scenarios.length,6);assert.equal(result.coverage.length,7)
for(const r of result.coverage){assert.ok(r.afterActive<=r.active&&r.afterAro<=r.aro);assert.ok(r.active>=0&&r.active<=100&&r.aro>=0&&r.aro<=100)}
assert.equal(result.models.filter(m=>m.slot===result.best.slot).length,1)
assert.doesNotMatch(JSON.stringify(result),new RegExp(code.slice(0,30)))
await assert.rejects(()=>combatLabAction({action:'combat-stress',code:'QUJDRA=='},{source}),CombatLabInputError)

let externalCalls=0
const usage=await loadFactionUsage({key:'fake-test-key',now:Date.UTC(2026,11,22),fetcher:async(url,opts)=>{
  externalCalls++;assert.match(url,/\/v1\/factions\/stats/);assert.equal(opts.headers.Authorization,'Bearer fake-test-key')
  return {ok:true,json:async()=>({data:[{season:'18',faction:'Military Orders',games:42,privateArmyCode:'NOT_ALLOWED',player:'NOT_ALLOWED'},{season:'17',faction:'Next Wave',games:900}]})}
}})
assert.equal(externalCalls,1);assert.deepEqual(usage.data,[{faction:'Military Orders',games:42}])
const scout=await combatLabAction({action:'combat-scout'},{source,usageLoader:async()=>usage})
assert.ok(scout.recommendations.some(r=>r.profile.army==='Military Orders'))
assert.doesNotMatch(JSON.stringify(scout),/NOT_ALLOWED|fake-test-key/)
assert.equal((await loadFactionUsage({key:''})).available,false)
const offline=await combatLabAction({action:'combat-scout'},{source,usageLoader:async()=>({available:false,reason:'Offline'})})
assert.equal(offline.usage.available,false);assert.ok(offline.recommendations.length>0)

// Real existing request handler, auth and private list gate; no live secrets.
process.env.ARMY_INTELLIGENCE_WORKER_TOKEN='combat-check-test-token'
async function request(action,fields={},verified=false,token='combat-check-test-token'){
  const req=Readable.from([JSON.stringify({action,...fields})]);req.method='POST';req.headers={authorization:'Bearer '+token,'x-helper-client':'combat-check-'+verified}
  const res={writeHead(code){this.code=code},end(raw){this.data=JSON.parse(raw)}}
  await serveLLH(req,res,()=>verified?{id:'test'}:null,{playerRatings:{isVerifiedPlayer:async()=>verified}},{id:'test-guild'})
  return res
}
assert.equal((await request('combat-catalog',{},false,'wrong')).code,403)
assert.equal((await request('combat-stress',{code})).code,403)
assert.equal((await request('combat-matchup',setup)).code,200)
assert.equal((await request('combat-stress',{code},true)).data.tested,10)
console.log('PASS - Calculator explicit weapon/ARO and reversed round trips, lossy caveats, exact external fixture, legal options, stress and single loss, aggregate privacy, authenticated worker route.')
