import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const source=readFileSync('backend/AutomationApi.gs','utf8')
const code=source.slice(source.indexOf('function processAutomationQueueBatch'),source.indexOf('function markCanonicalRebuildRecovery'))
const store=new Map(), seen=[]
const context={
  ensureCanonicalGameIdentities_(){},lifGetTargetSpreadsheet_:()=>({getSheetByName(){}}),CONFIG:{SHEETS:{}},
  getApiParameters:()=>({}),getApiParameter:()=>1,AUTOMATION_QUEUE_BATCH_LIMIT:4,
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>store.get(k),setProperty:(k,v)=>store.set(k,v)})},
  recoverPendingCanonicalRebuildBestEffort_(){throw Error('lock timeout')},
  recoverCanonicalGameOutbox_(){},recoverLegacyStoryRuntimeFailures_(){},jsonOutput:x=>x,
  selectPendingAutomationQueueItems_:()=>[{}],processAutomationQueueItem:()=>({success:true}),
}
for(const [,name] of code.matchAll(/typeof (publishDirty\w+)/g)){
  context[name]=()=>{seen.push(name);return {success:true,refreshed:true}}
}
vm.runInNewContext(code,context)
for(let i=0;i<7;i++){
  assert.equal(context.processAutomationQueueBatch({}).attempted,1)
  assert.throws(()=>context.processAutomationQueueBatch({}),/lock timeout/)
  assert.equal(context.processAutomationQueueBatch({}).stage,'publication')
}
assert.equal(new Set(seen).size,7)
assert.equal(seen.length,7)
console.log('Delivery and all seven publication tasks rotate despite repeated rebuild lock failures.')
