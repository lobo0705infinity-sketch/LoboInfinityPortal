function installJanuary2027Signup() {
  const form = FormApp.openById("1sOQuI1IG6Aik8_8XeIpfn1xsQHR28FbJo1hig45siqc");
  const question = form.getItems(FormApp.ItemType.TEXT)[0].asTextItem();
  question.setTitle("Player name / handle").setHelpText("Already in the Portal? Use your existing handle. New player? Choose the public name you want to use for games.").setRequired(true);
  question.setValidation(FormApp.createTextValidation().requireTextMatchesPattern("^[^=+@\\s\\-][^\\r\\n]{0,79}$").setHelpText("Enter a player handle of up to 80 characters, starting with a letter, number or nickname character.").build());
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === "onJanuary2027Signup" && t.getTriggerSourceId() === form.getId())) {
    ScriptApp.newTrigger("onJanuary2027Signup").forForm(form).onFormSubmit().create();
  }
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === "reconcileJanuary2027Signups")) {
    ScriptApp.newTrigger("reconcileJanuary2027Signups").timeBased().everyHours(1).create();
  }
  reconcileJanuary2027Signups();
}

// Explicit, event-scoped correction for the verified duplicate January signup.
// Do not use fuzzy display-name matching or link accounts/codes.
// A contradictory registry entry must be reviewed instead of silently merged.
function january2027SignupKey_(value) {
  return String(value == null ? "" : value).trim().toLowerCase();
}

function january2027ReadSignupRegistry_() {
  const sheet = lifGetTargetSpreadsheet_().getSheetByName(CONFIG.SHEETS.PLAYERS);
  if (!sheet) throw new Error("Players sheet not found.");
  const rows = sheet.getDataRange().getDisplayValues();
  return {rows: rows, cols: getPlayerRegistryColumns(rows[0] || [])};
}

function resolveJanuary2027SignupPlayer_(handle, registry) {
  const rows = registry.rows, cols = registry.cols;
  const key = january2027SignupKey_(handle);
  const find = function(target) {
    return rows.slice(1).filter(function(row) {
      return january2027SignupKey_(row[cols.player]) === target;
    });
  };
  const exact = find(key);
  if (exact.length > 1) throw new Error("January signup player name is ambiguous; review the registry.");
  if (key !== "blitchga (bradford)") {
    const existing = exact[0] || null;
    return {player: existing ? existing[cols.player] : handle, existing: existing, alias: false};
  }
  const target = find("blitchga");
  const emailColumn = (rows[0] || []).indexOf("Google Email");
  // The observed accidental duplicate has neither a division nor a linked
  // account. If that changes, stop rather than attaching to the original.
  const collision = exact.some(function(row) {
    return cols.division < 0 || emailColumn < 0 ||
      String(row[cols.division] || "").trim() ||
      String(row[emailColumn] || "").trim() ||
      (cols.displayName >= 0 && january2027SignupKey_(row[cols.displayName]) !== key);
  });
  if (target.length !== 1 || cols.active < 0 ||
      january2027SignupKey_(target[0][cols.active]) !== "true" || collision) {
    throw new Error("Confirmed January signup alias conflicts with the current registry; review required.");
  }
  return {player: target[0][cols.player], existing: target[0], alias: true};
}

function assertJanuary2027AliasParticipation_(resolved) {
  if (!resolved.alias) return;
  const matches = getEventRegistrationRows("event-league-season-2").filter(function(row) {
    return january2027SignupKey_(row.player) === "blitchga (bradford)";
  });
  if (matches.length > 1 || matches.some(function(row) {
    return String(row.email || "").trim() || String(row.discord || "").trim() ||
      String(row.itsName || "").trim() ||
      !["Registered", "Withdrawn"].includes(String(row.status || ""));
  })) throw new Error("Confirmed January signup alias has conflicting participation; review required.");
}

function reconcileJanuary2027Signups() {
  const form = FormApp.openById("1sOQuI1IG6Aik8_8XeIpfn1xsQHR28FbJo1hig45siqc");
  const known = new Set(getEventRegistrationRows("event-league-season-2").map(row => january2027SignupKey_(row.player)));
  const failures = [];
  for (const response of form.getResponses()) {
    const answer = response.getItemResponses()[0];
    const handle = answer && String(answer.getResponse()).trim();
    if (!handle) continue;
    try {
      // Resolve the approved alias before consulting the known registrations.
      // Import re-resolves under the script lock before making any change.
      let key = january2027SignupKey_(handle);
      if (key === "blitchga (bradford)") {
        const resolved = resolveJanuary2027SignupPlayer_(handle, january2027ReadSignupRegistry_());
        assertJanuary2027AliasParticipation_(resolved);
        key = january2027SignupKey_(resolved.player);
      }
      if (known.has(key)) continue;
      importJanuary2027Signup_(response);
      known.add(key);
    } catch (err) {
      failures.push(String(err));
    }
  }
  publishJanuary2027Roster();
  if (failures.length) throw new Error("January signup reconciliation: " + failures.join(", "));
}

function onJanuary2027Signup(event) {
  importJanuary2027Signup_(event.response);
  publishJanuary2027Roster();
}

function importJanuary2027Signup_(response) {
  const answer = response.getItemResponses()[0];
  if (!answer) return;
  const handle = String(answer.getResponse()).trim();
  if (!handle || /^[=+@-]/.test(handle) || handle.length > 80) throw new Error("Signup requires a valid player handle.");
  const eventId = "event-league-season-2";
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const registry = january2027ReadSignupRegistry_();
    const resolved = resolveJanuary2027SignupPlayer_(handle, registry);
    assertJanuary2027AliasParticipation_(resolved);
    const cols = registry.cols;
    const existing = resolved.existing;
    const player = resolved.player;
    if (!existing) createCanonicalPlayer(player);
    if (!getEventRegistrationForPlayer(eventId, player)) {
      upsertEventRegistrationRow(eventId, {leaguePlayer: player, playerDisplayName: existing && existing[cols.displayName] || player}, {}, "Registered");
      invalidateEventRegistrationCaches();
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function publishJanuary2027Roster() {
  const lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    const id = "event-league-season-2";
    const event = getEventByIdSnapshot(id);
    const players = getEventRegistrationRows(id).filter(row => row.status === "Registered").map(row => row.player);
    const preferences = january2027FormPreferences_();
    const token = PropertiesService.getScriptProperties().getProperty(PUBLIC_SNAPSHOT_PUBLISH_TOKEN_PROPERTY);
    const response = UrlFetchApp.fetch(PUBLIC_SNAPSHOT_TOP40_PUBLISH_URL + "?event=january-2027", {
      method: "post", contentType: "application/json", headers: {Authorization: "Bearer " + token},
      payload: JSON.stringify({status: event.status, players: players, preferences: preferences})
    });
    if (!JSON.parse(response.getContentText()).success) throw new Error("January roster publication failed.");
    console.log("Published January status " + event.status + " and " + players.length + " registrations.");
  } finally {
    lock.releaseLock();
  }
}

function january2027FormPreferences_() {
  const form = FormApp.openById("1sOQuI1IG6Aik8_8XeIpfn1xsQHR28FbJo1hig45siqc");
  const preferences = new Map();
  const priority = new Map();
  let registry = null;
  for (const response of form.getResponses()) {
    const answers = response.getItemResponses();
    if (!answers.length) continue;
    const handle = String(answers[0].getResponse()).trim();
    if (!handle) continue;
    const alias = january2027SignupKey_(handle) === "blitchga (bradford)";
    let player = handle;
    if (alias) {
      try {
        const resolved = resolveJanuary2027SignupPlayer_(handle, registry || (registry = january2027ReadSignupRegistry_()));
        assertJanuary2027AliasParticipation_(resolved);
        player = resolved.player;
      } catch (error) {
        // Keep unrelated roster publication healthy; never merge a disputed
        // alias's preferences. Reconciliation reports the conflict.
        console.warn("January signup alias preferences require manual review.");
        continue;
      }
    }
    const key = january2027SignupKey_(player);
    const entry = preferences.get(key) || { player: player };
    const rank = priority.get(key) || {};
    const weight = alias ? 1 : 2;
    // Preserve the canonical player's explicit choices over the duplicate
    // response; an alias only fills a previously unanswered field.
    for (const item of answers) {
      const id = item.getItem().getId();
      const choice = item.getResponse();
      if (id === 2080802448 && (choice === "Americas" || choice === "Rest of the World") && (rank.region || 0) <= weight) {
        entry.region = choice; rank.region = weight;
      }
      if (id === 1717887981 && (choice === "Yes" || choice === "No") && (rank.combinedLeague || 0) <= weight) {
        entry.combinedLeague = choice === "Yes"; rank.combinedLeague = weight;
      }
    }
    if (entry.region || typeof entry.combinedLeague === "boolean") {
      preferences.set(key, entry); priority.set(key, rank);
    }
  }
  return Array.from(preferences.values());
}
