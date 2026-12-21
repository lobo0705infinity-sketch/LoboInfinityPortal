// Only the authenticated queue route calls this adapter. The Script Properties
// obligation is the durable source of truth, including across Railway restarts.
function railPost_(body) {
  const reply = runScheduledMaintenanceWorker_("https://loboinfinityportal-production.up.railway.app/internal/maintenance-v1",getArmyIntelligenceSchedulerToken_(),body);
  if (!reply.success || reply.payload.success !== true) throw Error("Maintenance unavailable " + reply.workerHttpStatus);
  return reply.payload;
}
function railDispatch_(e) {
  const p = PropertiesService.getScriptProperties(), a = e.parameter || {};
  if (a.railStep) {
    if (!isAuthorizedArmyIntelligenceWorkerRequest(e)) throw Error("Worker only");
    return railStep_(p,a);
  }
  if (p.getProperty("LOBO_RAIL_DISABLED")==="1") return null;
  if (!isAuthorizedArmyIntelligenceWorkerRequest(e)) return null;
  const key="LOBO_QUEUE_MAINTENANCE_PHASE_V1";
  const phase=Number(p.getProperty(key)||0)%3;
  if (!phase) return null;
  const stage=phase===1?"rebuild":"publication";
  const id=Utilities.getUuid();
  const lease=withCanonicalRebuildObligationLock_(function(){
    if (Number(p.getProperty(key)||0)%3!==phase) return false;
    p.setProperty(key,String((phase+1)%3));
    if (Number(p.getProperty("LOBO_RAIL_UNTIL")||0)>Date.now()) return false;
    p.setProperties({LOBO_RAIL_ID:id,LOBO_RAIL_UNTIL:String(Date.now()+480000)});
    return true;
  });
  if (!lease) return jsonOutput({stage:stage,attempted:0,success:true,results:[{deferred:true}]});
  const receipt=railPost_({id:id,phase:stage});
  if (receipt.id!==id || !receipt.accepted) throw Error("No Railway acknowledgement");
  return jsonOutput({stage:stage,attempted:0,success:true,queued:true,railJob:id,priorRail:JSON.parse(p.getProperty("LOBO_RAIL_RECEIPT")||"null"),results:[{deferred:true}]});
}
function railStep_(p,a) {
  const id=a.railJob, s=a.railStep;
  const started=Date.now();
  function reply(data) {
    if (s!=="release") p.setProperty("LOBO_RAIL_RECEIPT",JSON.stringify({id:id,step:s,ms:Date.now()-started,success:data.success!==false,cleared:data.cleared===true,attempted:data.attempted===true,required:data.required}));
    return jsonOutput(Object.assign({railJob:id,step:s,success:true},data));
  }
  try { withCanonicalRebuildObligationLock_(function(){
    if (!id || p.getProperty("LOBO_RAIL_ID")!==id || Number(p.getProperty("LOBO_RAIL_UNTIL"))<=Date.now()) throw Error("Expired maintenance lease");
    if (s==="release") {
      p.deleteProperty("LOBO_RAIL_ID"); p.deleteProperty("LOBO_RAIL_UNTIL");
    } else p.setProperty("LOBO_RAIL_UNTIL",String(Date.now()+480000));
  });
  } catch (err) {
    if (/lock timeout|timed out waiting for.*lock/i.test(String(err))) return jsonOutput({success:false,error:"Lock timeout"});
    throw err;
  }
  if (s==="release") return reply({});
  const ob=getCanonicalRebuildObligation_(), gen=Number(ob.generation)||0;
  const checkpoint="LOBO_RAIL_CHECKPOINT";
  const progress=JSON.parse(p.getProperty(checkpoint)||"{}");
  const next=progress.gen===gen?progress.next:"engine";
  if (s==="publish") {
    if (ob.required) return reply({success:false,required:true});
    const f=[publishDirtyPublicAnalyticsProjectionsBestEffort_,publishDirtyPublicTeamTournamentProjectionBestEffort_,publishDirtyTop40PublicProjectionBestEffort_,publishDirtyPublicPlayersProjectionBestEffort_,publishDirtyPublicLeagueWorkspaceProjectionBestEffort_,publishDirtyPublicArmyWorkspaceProjectionBestEffort_,publishDirtyPublicDetailProjectionBestEffort_];
    const key="LOBO_QUEUE_PUBLISH_CURSOR_V1", n=Number(p.getProperty(key)||0)%f.length;
    p.setProperty(key,String((n+1)%f.length));
    const r=n===0?railAnalytics_(f[n]):f[n]();
    console.log(JSON.stringify({railJob:id,publisher:n,success:!!r&&r.success!==false,attempted:!!(r&&(r.refreshed||r.attempted))}));
    return reply({success:!!r&&r.success!==false,attempted:!!(r&&(r.refreshed||r.attempted))});
  }
  if (s==="start") {
    if (ob.required) recordCanonicalRebuildAttempt_(gen);
    return reply({required:!!ob.required,generation:gen,next:next});
  }
  if (!ob.required || gen!==Number(a.generation) || next!==s) return reply({success:false});
  try {
    if (s==="finish") {
      clearPortalCache();
      markCanonicalRebuildRecoveryProjectionsDirty_();
      const done=completeCanonicalRebuildObligation_(gen);
      if (done.cleared) p.deleteProperty(checkpoint);
      return reply({success:!!done.cleared,cleared:!!done.cleared});
    }
    const steps={
      engine:function(){railEngine_(gen);}, lists:rebuildArmyListsReadModel, intel:rebuildArmyIntelligenceReadModel,
      legacy:function(){return {updated:0};}, standings:rebuildStandings,
      players:rebuildPlayerAnalytics, factions:rebuildFactionAnalytics, missions:rebuildMissionAnalytics,
      achievements:function(){
        const players=getAchievementLeaguePlayers().filter(function(name){return !progress.after || name>progress.after;});
        for(let i=0;i<players.length;i++){
          evaluateAchievementsForPlayer(players[i]);
          if(i+1<players.length && (i>=39 || Date.now()-started>=90000)){
            SpreadsheetApp.flush();
            p.setProperty(checkpoint,JSON.stringify({gen:gen,next:s,after:players[i]}));
            return {more:true,processed:i+1};
          }
        }
        return {more:false,processed:players.length};
      }
    };
    const names=Object.keys(steps);
    if (names.indexOf(s)<0) throw Error("Invalid stage");
    clearLeagueData();
    const result=steps[s]();
    if (result&&result.success===false) throw Error("Rebuild step failed");
    if (result && result.more) return reply(result);
    SpreadsheetApp.flush();
    p.setProperty(checkpoint,JSON.stringify({gen:gen,next:names[names.indexOf(s)+1]||"finish"}));
    return reply(s==="achievements"?result:{});
  }catch(error){
    failCanonicalRebuildObligation_(gen,s,error);
    console.error("Railway step failed "+id+" "+s+" "+error.name);
    return reply({success:false});
  }
}
function railEngine_(generation){
  clearPortalCache();
  const rows=getFormResponses();
  const valid=rows.filter(validateGame);
  const data=railPost_({phase:"engine",event:EVENT_ENGINE_DEFAULT_EVENT_ID,rows:rows.map(function(row){
    const a=row.slice(0,26); a[0]=""; a[15]=""; a[19]=""; a[20]=""; return a;
  })});
  const engine=data.engine, analytics=data.analytics;
  if (engine.length!==valid.length*2+1 || analytics.length!==valid.length+1 ||
      JSON.stringify(engine[0])!==JSON.stringify(getGameEngineHeaders()[0]) ||
      JSON.stringify(analytics[0])!==JSON.stringify(getGameAnalyticsHeaders()[0])) throw Error("Invalid engine response");
  valid.forEach(function(row,i){
    const record=analytics[i+1], x=engine[2*i+1], y=engine[2*i+2], id=canonicalGameId_(row,0);
    if (!id || x[15]!==id || y[15]!==id || record[22]!==id || x[3]!==row[4] || y[3]!==row[5]) throw Error("Game mismatch");
    x[1]=y[1]=record[0]=row[2];
    const original=buildAnalyticsRow(row,determineWinner(row));
    [13,20,21].forEach(function(k){record[k]=original[k];});
    if (JSON.stringify(record)!==JSON.stringify(original)) throw Error("Analytics mismatch");
  });
  const army=buildArmyIntelligenceForGameEngineRows(engine);
  const current=getCanonicalRebuildObligation_();
  if (!current.required || Number(current.generation)!==generation) throw Error("Superseded game engine");
  persistGameEngineState(engine,analytics,army);
  validatePersistedGameEngineState_(engine,analytics);
}
function railAnalytics_(publish){
  const original=buildPublicAnalyticsEventProjection_;
  try{
    buildPublicAnalyticsEventProjection_=function(eventId,gameType){
      const c=buildEventAnalyticsContext({parameter:{eventId:eventId,gameType:gameType}});
      const raw={eventId:c.eventId,eventType:c.eventType,gameType:c.gameType,players:getEventAnalyticsPlayers(c),factions:getEventAnalyticsFactions(c),missions:getEventAnalyticsMissions(c),records:buildPublicAnalyticsRecords_(c)};
      return railPost_({phase:"analytics",views:[raw]}).views[0];
    };
    return publish();
  }finally{buildPublicAnalyticsEventProjection_=original;}
}

// Read-only editor smoke test. Never submits a rebuild or publishes results.
function verifyRailwayAdapter() {
  const health=railPost_({phase:"check"});
  if (health.version!==2 || health.deployment!=="AKfycbx38UitMXyXYG6av0dq9YlTiIY2wcoaHyr_Xh5bYKPdZH2fojk8g8pZZpHmzoyRj7SMzw") throw Error("Worker version mismatch");
  const rows=[["","A","2026-12-01","M","Example A","Example B",3,0,8,1,220,11,"Example A","pano","Yu Jing","","","league","","","","","","","",1]];
  const computed=railPost_({phase:"engine",event:EVENT_ENGINE_DEFAULT_EVENT_ID,rows:rows});
  if (JSON.stringify(computed.engine)!==JSON.stringify(buildGameEngineRows(rows)) || JSON.stringify(computed.analytics)!==JSON.stringify(buildGameAnalyticsRows(rows))) throw Error("Different results");
  const sample={eventId:"test",eventType:"league",gameType:"all",players:[],missions:[],factions:[],records:{}};
  const v=railPost_({phase:"analytics",views:[sample]}).views[0];
  if (v.eventId!=="test" || JSON.stringify(v.records)!==JSON.stringify(buildPublicAnalyticsRecordBook_({}))) throw Error("Different projection");
  console.log("RAILWAY_ADAPTER_OK");
}
