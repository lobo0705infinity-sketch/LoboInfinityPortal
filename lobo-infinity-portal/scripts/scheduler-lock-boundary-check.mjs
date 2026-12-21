import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync('backend/ArmyIntelligenceScheduler.gs', 'utf8')
let held = false
let lockAttempts = 0
const events = []
let responseCode = 200

let remaining=0
let generation=1, now=1800000000000
const properties=new Map()
const context = {
  getCanonicalRebuildObligation_:()=>({generation}),
  Date:class extends Date {static now(){return now}},
  JSON,
  Number,
  String,
  Logger: { log() {} },
  LockService: {
    getScriptLock: () => ({
      tryLock() {
        lockAttempts += 1
        if (held) return false
        held = true
        events.push('lock')
        return true
      },
      releaseLock() {
        held = false
        events.push('release')
      },
    }),
  },
  PropertiesService: {
    getScriptProperties: () => ({ getProperty:k=>k==='ARMY_INTELLIGENCE_WORKER_TOKEN'?'worker-token':properties.get(k),setProperty:(k,v)=>properties.set(k,v) }),
  },
  UrlFetchApp: {
    fetch(url) {
      assert.equal(held, false, `Script Lock must be released before remote dispatch: ${url}`)
      events.push(`fetch:${url}`)
      return {
        getResponseCode: () => responseCode,
        getContentText: () => JSON.stringify({ decoded: 0, failed: 0, remaining, success: responseCode === 200, updated: 0 }),
      }
    },
  },
}
vm.createContext(context)
vm.runInContext(source, context)

const first = context.runScheduledArmyIntelligenceRefresh()
assert.equal(first.success, true)
assert.equal(events[0], 'lock')
assert.equal(events[1], 'release')
assert.match(events[4], /army-intelligence-refresh-worker/)
assert.match(events[7], /automation-queue-worker/)
assert.equal(held, false)

// A later scheduler invocation can coordinate normally; durable workers remain idempotent.
context.runScheduledArmyIntelligenceRefresh()
assert.equal(lockAttempts, 5)
const count=()=>events.filter(x=>x.includes('army-intelligence-refresh-worker')).length
assert.equal(count(),1)
generation++
context.runScheduledArmyIntelligenceRefresh()
assert.equal(count(),2)
now+=3600000
context.runScheduledArmyIntelligenceRefresh()
assert.equal(count(),3)
assert.equal(events.filter(x=>x.includes('automation-queue-worker')).length,4)
generation++
assert.equal(held, false)

remaining=1
context.runScheduledArmyIntelligenceRefresh()
remaining=0
context.runScheduledArmyIntelligenceRefresh()
context.runScheduledArmyIntelligenceRefresh()
assert.equal(count(),5)
generation++
// HTTP failures happen after release and cannot leak the scheduler lock.
responseCode = 502
assert.throws(() => context.runScheduledArmyIntelligenceRefresh(), /Army Intelligence worker failed/)
assert.equal(held, false)

// A thrown remote call is converted to failure only after the lock was released.
now+=610000
context.UrlFetchApp.fetch = () => {
  assert.equal(held, false)
  throw new Error('remote unavailable')
}
assert.throws(() => context.runScheduledArmyIntelligenceRefresh(), /remote unavailable/)
assert.equal(held, false)

assert.doesNotMatch(source.split('function dispatchArmyIfDue_')[0], /try\s*\{[\s\S]*runScheduledMaintenanceWorker_[\s\S]*finally\s*\{\s*lock\.releaseLock/)
console.log('Scheduler lock-boundary regression passed.')
