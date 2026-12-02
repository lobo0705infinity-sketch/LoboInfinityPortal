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

function reconcileJanuary2027Signups() {
  const form = FormApp.openById("1sOQuI1IG6Aik8_8XeIpfn1xsQHR28FbJo1hig45siqc");
  const known = new Set(getEventRegistrationRows("event-league-season-2").map(row => String(row.player).trim().toLowerCase()));
  const failures = [];
  for (const response of form.getResponses()) {
    const answer = response.getItemResponses()[0];
    const handle = answer && String(answer.getResponse()).trim().toLowerCase();
    if (!handle || known.has(handle)) continue;
    try {
      importJanuary2027Signup_(response);
      known.add(handle);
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
    const sheet = lifGetTargetSpreadsheet_().getSheetByName(CONFIG.SHEETS.PLAYERS);
    const rows = sheet.getDataRange().getDisplayValues();
    const cols = getPlayerRegistryColumns(rows[0]);
    const existing = rows.slice(1).find(row => String(row[cols.player]).trim().toLowerCase() === handle.toLowerCase());
    const player = existing ? existing[cols.player] : handle;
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
  for (const response of form.getResponses()) {
    const answers = response.getItemResponses();
    if (!answers.length) continue;
    const handle = String(answers[0].getResponse()).trim();
    if (!handle) continue;
    const key = handle.toLowerCase();
    const entry = preferences.get(key) || { player: handle };
    for (const item of answers) {
      const id = item.getItem().getId();
      const choice = item.getResponse();
      if (id === 2080802448 && (choice === "Americas" || choice === "Rest of the World")) entry.region = choice;
      if (id === 1717887981 && (choice === "Yes" || choice === "No")) entry.combinedLeague = choice === "Yes";
    }
    if (entry.region || typeof entry.combinedLeague === "boolean") preferences.set(key, entry);
  }
  return Array.from(preferences.values());
}
