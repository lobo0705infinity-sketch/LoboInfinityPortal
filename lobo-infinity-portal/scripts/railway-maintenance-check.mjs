import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import {calculate,project} from '../bot/portal-compute.mjs'
import {processJob,serveMaintenance,withLockRetry} from '../bot/portal-maintenance.mjs'
const read=name=>readFileSync('backend/'+name+'.gs','utf8')
const data=new Map()
const prop={getProperty:k=>data.get(k),setProperty:(k,v)=>data.set(k,v),deleteProperty:k=>data.delete(k),setProperties:o=>Object.entries(o).forEach(([k,v])=>data.set(k,v))}
const noop=()=>{}
const players=Array.from({length:85},(_,i)=>'P'+String(i).padStart(3,'0'))
const evaluated=[]
let current=1, required=true, fail=true, writes=0, publishes=0
const fixture=[new Date(),1,new Date(),'M','P1','P2',3,0,9,1,250,8,'P1','pano','Yu Jing','moment','','league','','AA','BB','','','','',1]
const rows=[fixture,[],...['Draw','Player 2 Victory','Player 1 Victory'].map((s,i)=>{const row=[...fixture];row[18]=s;row[25]=i+2;return row})]
const ctx=vm.createContext({
  EVENT_ENGINE_DEFAULT_EVENT_ID:'league',PropertiesService:{getScriptProperties:()=>prop},Utilities:{getUuid:()=> 'job'},
  getArmyIntelligenceSchedulerToken_:()=> 'test',runScheduledMaintenanceWorker_:(url,t,b)=>({success:true,payload:{success:true,accepted:true,id:b.id,...(b.rows?calculate(JSON.parse(JSON.stringify(b.rows)),b.event):{})}}),
  isAuthorizedArmyIntelligenceWorkerRequest:()=>true,withCanonicalRebuildObligationLock_:f=>f(),
  getCanonicalRebuildObligation_:()=>({generation:current,required}),recordCanonicalRebuildAttempt_:noop,
  completeCanonicalRebuildObligation_:g=>({cleared:g===current&&!(required=false)}),failCanonicalRebuildObligation_:noop,
  clearLeagueData:noop,clearPortalCache:noop,markCanonicalRebuildRecoveryProjectionsDirty_:noop,SpreadsheetApp:{flush:noop},
  rebuildArmyListsReadModel:noop,rebuildArmyIntelligenceReadModel:noop,syncLegacyArmyIntelligenceSnapshotsForCurrentSources:noop,
  rebuildStandings:()=>{if(fail)throw Error('temporary')},rebuildPlayerAnalytics:noop,rebuildFactionAnalytics:noop,
  rebuildMissionAnalytics:noop,getAchievementLeaguePlayers:()=>players,evaluateAchievementsForPlayer:name=>evaluated.push(name),buildArmyIntelligenceForGameEngineRows:()=>[],
  validatePersistedGameEngineState_:noop,jsonOutput:r=>r,
  persistGameEngineState:(engine,analytics)=>{
    writes++
    assert.equal(JSON.stringify(engine),JSON.stringify(ctx.buildGameEngineRows(rows)))
    assert.equal(JSON.stringify(analytics),JSON.stringify(ctx.buildGameAnalyticsRows(rows)))
  }
})
for(const f of ['GameEngine','ArmyRegistry','GamePipelineReliability','PublicAnalyticsProjection','RailwayMaintenance'])vm.runInContext(read(f),ctx)
ctx.getFormResponses=()=>rows
for(const name of ['PublicAnalyticsProjections','PublicTeamTournamentProjection','Top40PublicProjection','PublicPlayersProjection','PublicLeagueWorkspaceProjection','PublicArmyWorkspaceProjection','PublicDetailProjection'])ctx['publishDirty'+name+'BestEffort_']=()=>({success:true,refreshed:++publishes===4})
const raw={eventId:'1',eventType:'league',gameType:'all',players:[{standings:[{player:'P1',games:2,private:'hidden'}]}],records:{},missions:[],factions:[]}
const expected={...raw,players:ctx.buildPublicAnalyticsPlayers_(raw.players),records:ctx.buildPublicAnalyticsRecordBook_({})}
assert.deepEqual(JSON.parse(JSON.stringify(project([raw])[0])),JSON.parse(JSON.stringify(expected)))
const dispatch=()=>ctx.railDispatch_({parameter:{}})
const callback=(railStep,generation)=>ctx.railDispatch_({parameter:{railStep,generation,railJob:'job'}})
const start=()=>{data.set('LOBO_QUEUE_MAINTENANCE_PHASE_V1','1');assert.equal(dispatch().queued,true)}
start()
await assert.rejects(processJob({phase:'rebuild'},callback),/standings/)
assert.equal(writes,1)
assert.equal(required,true)
callback('release')
fail=false
start()
await assert.rejects(processJob({phase:'rebuild'},(step,gen)=>{
  if(step==='achievements' && evaluated.length)throw Error('interrupted')
  return callback(step,gen)
}),/interrupted/)
assert.equal(evaluated.length,40)
assert.equal(required,true)
callback('release')
start()
assert.equal(await processJob({phase:'rebuild'},callback),'rebuilt')
assert.deepEqual(evaluated,players)
assert.equal(writes,1)
callback('release')
assert.equal(dispatch().queued,true)
assert.equal(await processJob({phase:'publication'},callback),'published')
assert.equal(publishes,4)
callback('release')
assert.throws(()=>callback('engine',1),/Expired/)
required=true
start()
current++
assert.equal(callback('engine',1).success,false)
assert.equal(writes,1)
let status
await serveMaintenance({method:'POST',headers:{}},{writeHead:n=>status=n,end:noop})
assert.equal(status,403)
console.log('PASS engine parity, analytics redaction, checkpoint resume, publication rotation, lease expiry, stale generation, unauthenticated requests')

let attempts=0
const lockFailure={success:false,error:'Lock timeout'}
assert.equal((await withLockRetry(async()=>++attempts<3?lockFailure:{success:true},noop)).success,true)
assert.equal(attempts,3)
attempts=0
await withLockRetry(async()=>{attempts++;return lockFailure},noop)
assert.equal(attempts,4)
await withLockRetry(async()=>({...lockFailure,railJob:'job'}),assert.fail)
await assert.rejects(withLockRetry(async()=>{throw Error('transport')},assert.fail),/transport/)
