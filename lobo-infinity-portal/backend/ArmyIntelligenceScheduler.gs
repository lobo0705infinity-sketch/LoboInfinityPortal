/*******************************************************
 * ArmyIntelligenceScheduler.gs
 *
 * Owner-authorized clock only. Decoding and persistence
 * remain owned by the existing Vercel worker/API path.
 *******************************************************/

const ARMY_INTELLIGENCE_SCHEDULER_HANDLER =
  "runScheduledArmyIntelligenceRefresh";
const ARMY_INTELLIGENCE_SCHEDULER_TOKEN_PROPERTY =
  "ARMY_INTELLIGENCE_WORKER_TOKEN";
const ARMY_INTELLIGENCE_SCHEDULER_URL =
  "https://lobo-infinity-portal.vercel.app/api/army-intelligence-refresh-worker";
const AUTOMATION_QUEUE_WORKER_URL =
  "https://lobo-infinity-portal.vercel.app/api/automation-queue-worker";
const AUTOMATION_GAME_STORY_WORKER_URL =
  "https://lobo-infinity-portal.vercel.app/api/game-story-for-discord";

function installArmyIntelligenceRefreshScheduler(e) {

  const parameters = e ? getApiParameters(e) : {};
  const suppliedToken = e
    ? getApiParameter(parameters, "workerToken")
    : "";

  if (suppliedToken)
    PropertiesService.getScriptProperties().setProperty(
      ARMY_INTELLIGENCE_SCHEDULER_TOKEN_PROPERTY,
      suppliedToken
    );

  const token = getArmyIntelligenceSchedulerToken_();

  if (!token)
    throw new Error(
      "Set the ARMY_INTELLIGENCE_WORKER_TOKEN Script Property before installing the scheduler."
    );

  const initialResult = runScheduledArmyIntelligenceRefresh();

  ScriptApp.getProjectTriggers().forEach(function(trigger) {
    if (trigger.getHandlerFunction() === ARMY_INTELLIGENCE_SCHEDULER_HANDLER)
      ScriptApp.deleteTrigger(trigger);
  });

  const trigger =
    ScriptApp
      .newTrigger(ARMY_INTELLIGENCE_SCHEDULER_HANDLER)
      .timeBased()
      .everyMinutes(30)
      .create();

  return {
    cadenceMinutes: 30,
    handler: ARMY_INTELLIGENCE_SCHEDULER_HANDLER,
    initialResult: initialResult,
    success: true,
    triggerId: trigger.getUniqueId()
  };

}

function runScheduledArmyIntelligenceRefresh() {

  const lock = LockService.getScriptLock();

  if (!lock.tryLock(1000)) {
    const skipped = {
      status: "Skipped",
      success: true,
      timestamp: new Date().toISOString()
    };
    Logger.log("ARMY_INTELLIGENCE_SCHEDULER " + JSON.stringify(skipped));
    return skipped;
  }

  let token = "";
  try {
    if (typeof getCanonicalRebuildObligation_ === "function") planArmyMaintenance_();
    token = getArmyIntelligenceSchedulerToken_();

    if (!token)
      throw new Error("Army Intelligence scheduler credential is not configured.");
  }
  finally {
    lock.releaseLock();
  }

  const intelligence = dispatchArmyIfDue_(token);
  const automation = runScheduledMaintenanceWorker_(
    AUTOMATION_QUEUE_WORKER_URL,
    token
  );
  const payload = intelligence.payload;
  const result = {
    automation: automation,
    decoded: Number(payload.decoded) || 0,
    error: intelligence.success
      ? ""
      : String(payload.error || intelligence.error || "Army Intelligence worker failed."),
    failed: Number(payload.failed) || 0,
    hasMore: payload.hasMore === true,
    remaining: intelligence.success ? Number(payload.remaining) || 0 : null,
    status: intelligence.success && automation.success
      ? "Succeeded"
      : "Failed",
    success: intelligence.success && automation.success,
    timestamp: new Date().toISOString(),
    updated: Number(payload.updated) || 0,
    workerHttpStatus: intelligence.workerHttpStatus
  };

  Logger.log("ARMY_INTELLIGENCE_SCHEDULER " + JSON.stringify(result));

  if (!result.success)
    throw new Error(
      result.error || String(automation.payload.error || automation.error || "Scheduled maintenance worker failed.")
    );

  return result;

}

function runArmyIntelligenceRefreshSmallBatch() {

  const token = getArmyIntelligenceSchedulerToken_();

  if (!token)
    throw new Error("Army Intelligence scheduler credential is not configured.");

  const result = runScheduledMaintenanceWorker_(
    ARMY_INTELLIGENCE_SCHEDULER_URL,
    token,
    { batchLimit: 5 }
  );

  Logger.log("ARMY_INTELLIGENCE_SMALL_BATCH " + JSON.stringify(result));

  if (!result.success)
    throw new Error(
      String(result.payload.error || result.error || "Army Intelligence worker failed.")
    );

  return result.payload;

}

function runPublishOnlyPublicSnapshotRefresh() {

  const token = getArmyIntelligenceSchedulerToken_();

  if (!token)
    throw new Error("Army Intelligence scheduler credential is not configured.");

  const result = runScheduledMaintenanceWorker_(
    ARMY_INTELLIGENCE_SCHEDULER_URL,
    token,
    {
      publishPublicSnapshot: true,
      snapshotKeys: ["__publish_only__"]
    }
  );

  Logger.log("PUBLIC_SNAPSHOT_PUBLISH_ONLY " + JSON.stringify(result));

  if (!result.success)
    throw new Error("Publish-only public snapshot refresh failed.");

  return result;

}

function runScheduledMaintenanceWorker_(url, token, requestPayload) {

  try {
    const response = UrlFetchApp.fetch(url, {
      contentType: "application/json",
      headers: {
        Authorization: "Bearer " + token
      },
      method: "post",
      muteHttpExceptions: true,
      payload: JSON.stringify(requestPayload || {})
    });
    const statusCode = response.getResponseCode();
    const payload = parseArmyIntelligenceSchedulerResponse_(response.getContentText());
    return {
      payload: payload,
      success: statusCode >= 200 && statusCode < 300 && payload.success !== false,
      workerHttpStatus: statusCode
    };
  }
  catch (error) {
    return {
      error: String(error && error.message ? error.message : error),
      payload: {},
      success: false,
      workerHttpStatus: 0
    };
  }

}

function getArmyIntelligenceSchedulerToken_() {

  return String(
    PropertiesService
      .getScriptProperties()
      .getProperty(ARMY_INTELLIGENCE_SCHEDULER_TOKEN_PROPERTY) || ""
  ).trim();

}

function parseArmyIntelligenceSchedulerResponse_(value) {

  try {
    return JSON.parse(String(value || "{}"));
  }
  catch (error) {
    return {
      success: false
    };
  }

}

function planArmyMaintenance_() {
  const p = PropertiesService.getScriptProperties();
  if (Number(p.getProperty("LOBO_RAIL_UNTIL")) > Date.now()) return;
  const phase = "LOBO_QUEUE_MAINTENANCE_PHASE_V1";
  if (Number(p.getProperty(phase)) !== 2) return;
  if (getCanonicalRebuildObligation_().required) {
    p.setProperty(phase, "1");
    return;
  }
  const cursor = "LOBO_QUEUE_PUBLISH_CURSOR_V1";
  const resume = "LOBO_ARMY_RESUME_CURSOR";
  const saved = p.getProperty(resume);
  if (saved != null) {
    p.setProperty(cursor, saved);
    p.deleteProperty(resume);
  } else if (getNextPublicProjectionObligation_(PUBLIC_ARMY_WORKSPACE_DIRTY_PROPERTY)) {
    p.setProperties({LOBO_ARMY_RESUME_CURSOR:p.getProperty(cursor) || "0", LOBO_QUEUE_PUBLISH_CURSOR_V1:"5"});
  }
}

// A canonical submission increments generation even if its rebuild has
// already finished. Keep automation on its own existing maintenance tick.
function dispatchArmyIfDue_(token) {
  const props = PropertiesService.getScriptProperties();
  const key = "LOBO_AI_DISPATCH_V1";
  const lock = LockService.getScriptLock();
  const idle = {success:true, payload:{}, workerHttpStatus:0};
  if (!lock.tryLock(1000)) return idle;
  const now = Date.now();
  const hour = Math.floor(now / 3600000);
  let state, generation;
  try {
    generation = Number(getCanonicalRebuildObligation_().generation || 0);
    try { state = JSON.parse(props.getProperty(key) || "{}") || {}; }
    catch (e) { state = {}; }
    if (state.until > now || (state.generation === generation &&
        state.hour === hour && !state.more)) return idle;
    state.until = now + 330000;
    props.setProperty(key, JSON.stringify(state));
  } finally { lock.releaseLock(); }

  const result = runScheduledMaintenanceWorker_(
    ARMY_INTELLIGENCE_SCHEDULER_URL,
    token,
    { batchLimit: 1 }
  );
  const body = result.payload || {};
  if (lock.tryLock(1000)) {
    try {
      const lease = JSON.parse(props.getProperty(key) || "{}");
      if (lease.until === state.until) {
        const ok = result.success && body.success === true &&
          typeof body.remaining === "number" && !body.failed;
        props.setProperty(key, JSON.stringify(ok
          ? {generation:generation, hour:hour, more:body.hasMore === true || body.remaining > 0}
          : {generation:generation, hour:hour, more:true, until:Date.now()+600000}));
      }
    } finally { lock.releaseLock(); }
  }
  return result;
}
