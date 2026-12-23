// Discord-first community signup. Only the existing trusted LLH worker may
// invoke this POST endpoint; public callers never supply an authoritative ID.
const PORTAL_COMMUNITY_RECEIPT_PREFIX = "PORTAL_COMMUNITY_SIGNUP_V1_";

function portalCommunityKey_(value) {
  return String(value || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function portalCommunityRegistration_(e) {
  const review = function() { return jsonOutput({success: true, status: "review"}); };
  const unavailable = function() { return jsonOutput({success: false, status: "unavailable"}); };
  if (!isAuthorizedArmyIntelligenceWorkerRequest(e)) return jsonOutput({success: false, error: "Unauthorized"});
  const p = getApiParameters(e);
  if (getApiParameter(p, "mode") === "ready") return jsonOutput({success: true, ready: true, protocol: 1});
  const account = String(getApiParameter(p, "discordId") || "");
  const name = String(getApiParameter(p, "player") || "").normalize("NFKC").trim().replace(/\s+/g, " ");
  const code = String(getApiParameter(p, "code") || "").trim().toUpperCase();
  const key = portalCommunityKey_(name);
  if (!/^\d{17,20}$/.test(account) || !name || name.length > 80 ||
      /^[=+@-]/.test(name) || /[\u0000-\u001f\u007f]/.test(name) ||
      ["__proto__", "prototype", "constructor"].indexOf(key) >= 0 ||
      (!/^[A-Z0-9-]{3,24}$/.test(code) || !/[0-9]/.test(code))) return jsonOutput({success: false, status: "invalid"});
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return unavailable();
  try {
    const properties = PropertiesService.getScriptProperties();
    const receiptKey = PORTAL_COMMUNITY_RECEIPT_PREFIX + account;
    const workerToken = String(getApiParameter(p, "workerToken") || "");
    const digest = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(code, workerToken));
    const sheet = lifGetTargetSpreadsheet_().getSheetByName(CONFIG.SHEETS.PLAYERS);
    if (!sheet) return unavailable();
    const rows = sheet.getDataRange().getValues();
    const columns = getPlayerRegistryColumns(rows[0] || []);
    const matches = rows.slice(1).filter(function(row) {
      return portalCommunityKey_(row[columns.player]) === key || portalCommunityKey_(row[columns.displayName]) === key;
    });
    const priorText = properties.getProperty(receiptKey);
    if (priorText) {
      const prior = JSON.parse(priorText);
      // A receipt is only trusted if the same account, name and code were
      // successfully created. Interrupted reservations never claim a player.
      if (prior.status !== "created" || prior.key !== key || prior.digest !== digest ||
          matches.length !== 1 || portalCommunityKey_(matches[0][columns.player]) !== key) return review();
      try { schedulePortalCommunitySnapshot_(); } catch (_) {}
      return jsonOutput({success: true, status: "registered", player: String(matches[0][columns.player])});
    }
    if (matches.length || getApiParameter(p, "existingSnapshot") === "true") return review();
    const all = properties.getProperties();
    if (Object.keys(all).some(function(k) {
      if (!k.startsWith(PORTAL_COMMUNITY_RECEIPT_PREFIX)) return false;
      const previous = JSON.parse(all[k]);
      return previous.key === key || previous.digest === digest;
    })) return review();
    // The old community form is still available to previous users. Its private
    // CB codes must never be silently reassigned by a new signup.
    const formId = properties.getProperty(LIF_FORMS.PROPERTIES.JOIN_FORM_ID);
    if (!formId) return unavailable();
    const legacy = FormApp.openById(formId).getResponses();
    if (legacy.some(function(response) {
      return response.getItemResponses().some(function(item) {
        return item.getItem().getTitle() === LIF_FORMS.FIELDS.CB_CODE &&
          String(item.getResponse() || "").trim().toUpperCase() === code;
      });
    })) return review();
    const receipt = {key: key, digest: digest, status: "reserved"};
    properties.setProperty(receiptKey, JSON.stringify(receipt));
    const result = createCanonicalPlayer(name);
    if (!result.success || result.duplicate) return review();
    receipt.status = "created";
    properties.setProperty(receiptKey, JSON.stringify(receipt));
    // Keep the casual results form synchronized; publication uses the existing
    // snapshot schedule. A form refresh failure does not undo enrollment.
    try { if (typeof refreshCasualSubmissionForm === "function") refreshCasualSubmissionForm(); }
    catch (_) { Logger.log("Discord community signup: casual form refresh needs retry."); }
    try { schedulePortalCommunitySnapshot_(); }
    catch (_) { Logger.log("Discord community signup: snapshot refresh scheduling needs retry."); }
    return jsonOutput({success: true, status: "registered", player: result.player});
  } catch (_) {
    // Do not expose private player codes, identifiers, or internal errors.
    return unavailable();
  } finally {
    lock.releaseLock();
  }
}


// At most one queued one-shot refresh. Existing twice-daily publication and
// all generation/pointer checks are retained. The trigger removes itself
// before running, so a concurrent later signup can request another refresh.
function schedulePortalCommunitySnapshot_() {
  const handler = "runPortalCommunitySnapshotRefresh";
  if (!ScriptApp.getProjectTriggers().some(function(t) { return t.getHandlerFunction() === handler; }))
    ScriptApp.newTrigger(handler).timeBased().after(60000).create();
}

function runPortalCommunitySnapshotRefresh(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ScriptApp.getProjectTriggers().forEach(function(t) {
      if (t.getHandlerFunction() === "runPortalCommunitySnapshotRefresh" &&
          (!e || !e.triggerUid || t.getUniqueId() === e.triggerUid)) ScriptApp.deleteTrigger(t);
    });
  } finally { lock.releaseLock(); }
  const result = runFullPublicSnapshotRefresh();
  if (!result || result.success !== true) throw new Error("Community signup snapshot refresh failed; scheduled publication remains active.");
  return result;
}
