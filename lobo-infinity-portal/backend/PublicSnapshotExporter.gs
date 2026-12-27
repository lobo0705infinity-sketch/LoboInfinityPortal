/*******************************************************
 * Public Snapshot Exporter V1.
 *
 * Owner-run, unpublished, isolated static export. This
 * file intentionally has no dependency on prepared
 * projections, automation queues, or generation prototypes.
 *******************************************************/

const PUBLIC_SNAPSHOT_V1_SCHEMA_VERSION = 1;
const PUBLIC_SNAPSHOT_V1_ROOT_PROPERTY = "PUBLIC_SNAPSHOT_V1_ROOT_FOLDER_ID";
const PUBLIC_SNAPSHOT_V1_ROOT_NAME = "Lobo Public Snapshots V1";
const PUBLIC_SNAPSHOT_V1_LAST_VALIDATED_PROPERTY = "PUBLIC_SNAPSHOT_V1_LAST_VALIDATED_ID";
const PUBLIC_SNAPSHOT_PUBLISH_TOKEN_PROPERTY = "LOBO_SNAPSHOT_PUBLISH_TOKEN";
const PUBLIC_SNAPSHOT_PUBLISH_URL = "https://lobo-infinity-portal.vercel.app/api/public-snapshot-publish";
const PUBLIC_SNAPSHOT_TOP40_PUBLISH_URL = "https://lobo-infinity-portal.vercel.app/api/top-40-registration-publish";
const PUBLIC_SNAPSHOT_TOP40_REGISTRATION_SHEET = "Form Responses 2";
const PUBLIC_SNAPSHOT_TOP40_PORTAL_NAME_HEADERS = [
  "What is your Lobo Portal User Name?",
  "Lobo Portal User Name",
  "Lobo Portal Name"
];
const PUBLIC_SNAPSHOT_PUBLIC_FILES = [
  "snapshot.json", "players.json", "games.json", "events.json",
  "missions.json", "mission-catalog.json", "factions.json", "standings.json", "army-lists.json",
  "army-intelligence-summary.json", "army-intelligence-detail.json",
  "schedule.json", "statistics.json", "community.json", "top-40-registrations.json"
];

function runBuildPublicSnapshotV1() {
  const result = buildPublicSnapshotV1_();
  Logger.log("PUBLIC_SNAPSHOT_V1 " + JSON.stringify(result));
  return result;
}

function runPublishPublicSnapshotV1Proof() {
  return publishLatestPublicSnapshotV1_(true);
}

function runPublishPublicSnapshot20260903T042240ZProof() {
  return publishLatestPublicSnapshotV1_(true, "20260903T042240Z");
}

function runPublishPublicSnapshot20260903T130548ZProof() {
  return publishLatestPublicSnapshotV1_(true, "20260903T130548Z");
}

function runPublishPublicSnapshot20260903T194207ZProof() {
  return publishLatestPublicSnapshotV1_(true, "20260903T194207Z");
}

function runInspectLatestValidatedPublicSnapshotV1() {
  const properties = PropertiesService.getScriptProperties();
  const snapshotId = getLatestValidatedPublicSnapshotId_(properties);
  const rootId = String(properties.getProperty(PUBLIC_SNAPSHOT_V1_ROOT_PROPERTY) || "").trim();
  if (!rootId) throw new Error("Public Snapshot V1 root folder is not configured.");

  const matches = DriveApp.getFolderById(rootId).getFoldersByName(snapshotId);
  if (!matches.hasNext()) throw new Error("Validated proof snapshot not found: " + snapshotId);
  const folder = matches.next();
  if (matches.hasNext()) throw new Error("Duplicate proof snapshot folders found.");

  let fileCount = 0;
  const folderFiles = folder.getFiles();
  while (folderFiles.hasNext()) {
    folderFiles.next();
    fileCount += 1;
  }

  const files = {};
  let allRequiredFilesExact = true;
  PUBLIC_SNAPSHOT_PUBLIC_FILES.forEach(function(filename) {
    const fileMatches = folder.getFilesByName(filename);
    if (!fileMatches.hasNext()) {
      allRequiredFilesExact = false;
      return;
    }
    const file = fileMatches.next();
    if (fileMatches.hasNext()) allRequiredFilesExact = false;
    files[filename] = file;
  });
  if (!allRequiredFilesExact)
    throw new Error("Latest validated snapshot does not contain exactly one of every required file.");

  const metadata = JSON.parse(files["snapshot.json"].getBlob().getDataAsString("UTF-8"));
  validatePublicSnapshotFile_(
    files["snapshot.json"].getId(), snapshotId, metadata.sourceCutoff, true, "snapshot.json"
  );
  if (metadata.snapshotId !== snapshotId || metadata.status !== "validated")
    throw new Error("Latest snapshot metadata is not validated.");

  const gamesEnvelope = JSON.parse(files["games.json"].getBlob().getDataAsString("UTF-8"));
  if (gamesEnvelope.snapshotId !== snapshotId || gamesEnvelope.sourceCutoff !== metadata.sourceCutoff ||
      !Array.isArray(gamesEnvelope.data))
    throw new Error("Latest snapshot Games metadata is invalid.");
  assertPublicSnapshotSafe_(gamesEnvelope, "snapshot", "games.json");

  const games = gamesEnvelope.data;
  const deadMansSwitchCorrect = games.some(function(game) {
    return game.winner === "Lobo" && game.loser === "Nighthawkmk2" &&
      game.mission === "Dead Man's Switch" && game.op === "8–2";
  });
  const theDigPresent = games.some(function(game) {
    return game.winner === "Lobo" && game.loser === "ADangerousFrog" && game.mission === "The Dig";
  });
  const doubleBindPresent = games.some(function(game) {
    return game.winner === "Lobo" && game.loser === "ADangerousFrog" && game.mission === "Double Bind";
  });
  const result = {
    snapshotId: snapshotId,
    sourceCutoff: metadata.sourceCutoff || "",
    generatedAt: metadata.generatedAt || metadata.createdAt || "",
    status: metadata.status || "",
    published: metadata.published === true,
    livePointer: metadata.livePointer === true,
    fileCount: fileCount,
    allRequiredFilesExact: allRequiredFilesExact,
    gameCount: games.length,
    deadMansSwitchCorrect: deadMansSwitchCorrect,
    theDigPresent: theDigPresent,
    doubleBindPresent: doubleBindPresent
  };
  Logger.log("PUBLIC_SNAPSHOT_V1_INSPECTION " + JSON.stringify(result));
  return result;
}

function runScheduledPublicSnapshot() {
  const result = runFullPublicSnapshotRefresh();
  PropertiesService.getScriptProperties().setProperty("PUBLIC_SNAPSHOT_LAST_PUBLICATION_STATUS", JSON.stringify({
    checkedAt: new Date().toISOString(), result: result
  }));
  // A failed trigger must be marked failed, so Apps Script's existing trigger
  // failure reporting can surface it instead of recording a successful run.
  if (!result || result.success !== true)
    throw new Error("Scheduled snapshot publication failed: " + String(result && result.error || "Unknown error"));
  return result;
}

function runTop40RegistrationSnapshotRefresh() {
  const token = String(
    PropertiesService.getScriptProperties().getProperty(PUBLIC_SNAPSHOT_PUBLISH_TOKEN_PROPERTY) || ""
  ).trim();
  if (!token) throw new Error("Missing LOBO_SNAPSHOT_PUBLISH_TOKEN Script Property.");
  const source = readPublicSnapshotTop40RegistrationNames_();
  const registration = buildPublicSnapshotTop40Registrations_(source, new Date().toISOString());
  const response = UrlFetchApp.fetch(PUBLIC_SNAPSHOT_TOP40_PUBLISH_URL, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + token },
    muteHttpExceptions: true,
    payload: JSON.stringify({ data: registration })
  });
  const statusCode = response.getResponseCode();
  const result = JSON.parse(response.getContentText() || "{}");
  if (statusCode < 200 || statusCode >= 300 || result.success !== true)
    throw new Error("Top 40 snapshot publication failed (HTTP " + statusCode + "): " + String(result.error || "Unknown error"));
  const output = {
    success: true,
    snapshotId: result.snapshotId,
    sourceCutoff: result.sourceCutoff,
    registeredPlayers: registration.players.length,
    pointerUpdated: result.activated === true,
    unchanged: result.unchanged === true
  };
  Logger.log("TOP40_REGISTRATION_SNAPSHOT " + JSON.stringify(output));
  return output;
}

function runFullPublicSnapshotRefresh() {
  const started = Date.now();
  const build = buildPublicSnapshotV1_();
  if (!build || build.success !== true || build.status !== "validated") {
    const failed = {
      success: false, stage: "build", snapshotId: build && build.snapshotId,
      error: build && build.error ? build.error : "Public snapshot build failed.",
      pointerUpdated: false, elapsedMs: Date.now() - started
    };
    Logger.log("PUBLIC_SNAPSHOT_SCHEDULED " + JSON.stringify(failed));
    return failed;
  }
  try {
    const publication = publishLatestPublicSnapshotV1_(true, build.snapshotId);
    const result = {
      success: true, stage: "complete", snapshotId: build.snapshotId,
      sourceCutoff: build.sourceCutoff, status: "published",
      filesUploaded: publication.filesUploaded,
      publishedToBlob: publication.unchanged !== true,
      unchanged: publication.unchanged === true,
      pointerUpdated: publication.unchanged !== true, current: publication.current,
      elapsedMs: Date.now() - started
    };
    Logger.log("PUBLIC_SNAPSHOT_SCHEDULED " + JSON.stringify(result));
    return result;
  } catch (error) {
    const failed = {
      success: false, stage: "publication", snapshotId: build.snapshotId,
      sourceCutoff: build.sourceCutoff,
      error: String(error && error.message ? error.message : error).slice(0, 500),
      pointerUpdated: false, elapsedMs: Date.now() - started
    };
    Logger.log("PUBLIC_SNAPSHOT_SCHEDULED " + JSON.stringify(failed));
    return failed;
  }
}

function installTwiceDailyPublicSnapshotTriggers() {
  const handler = "runScheduledPublicSnapshot";
  const obsoleteHandler = "runHourlyPublicSnapshot";
  ScriptApp.getProjectTriggers().forEach(function(trigger) {
    const triggerHandler = trigger.getHandlerFunction();
    if (triggerHandler === handler || triggerHandler === obsoleteHandler)
      ScriptApp.deleteTrigger(trigger);
  });
  [0, 12].forEach(function(hour) {
    ScriptApp.newTrigger(handler).timeBased().atHour(hour).nearMinute(0)
      .everyDays(1).inTimezone("America/New_York").create();
  });
  const count = ScriptApp.getProjectTriggers().filter(function(trigger) {
    return trigger.getHandlerFunction() === handler;
  }).length;
  const obsoleteCount = ScriptApp.getProjectTriggers().filter(function(trigger) {
    return trigger.getHandlerFunction() === obsoleteHandler;
  }).length;
  if (count !== 2 || obsoleteCount !== 0)
    throw new Error("Expected exactly two twice-daily Public Snapshot triggers and no hourly trigger.");
  const result = {
    success: true, functionName: handler, frequency: "twice daily",
    hours: [0, 12], timezone: "America/New_York", triggerCount: count
  };
  Logger.log("PUBLIC_SNAPSHOT_TRIGGER " + JSON.stringify(result));
  return result;
}

function reconcileTwiceDailyPublicSnapshotTriggers() {
  const scheduledHandlers = ScriptApp.getProjectTriggers().map(function(trigger) {
    return trigger.getHandlerFunction();
  }).filter(function(handler) {
    return handler === "runScheduledPublicSnapshot" || handler === "runHourlyPublicSnapshot";
  });
  if (scheduledHandlers.length === 2 &&
      scheduledHandlers.every(function(handler) { return handler === "runScheduledPublicSnapshot"; })) {
    return {
      success: true, functionName: "runScheduledPublicSnapshot", frequency: "twice daily",
      hours: [0, 12], timezone: "America/New_York", triggerCount: 2, changed: false
    };
  }
  const result = installTwiceDailyPublicSnapshotTriggers();
  result.changed = true;
  return result;
}

function publishLatestPublicSnapshotV1_(activate, expectedSnapshotId) {
  const properties = PropertiesService.getScriptProperties();
  const token = String(properties.getProperty(PUBLIC_SNAPSHOT_PUBLISH_TOKEN_PROPERTY) || "").trim();
  if (!token) throw new Error("Missing LOBO_SNAPSHOT_PUBLISH_TOKEN Script Property.");

  const rootId = String(properties.getProperty(PUBLIC_SNAPSHOT_V1_ROOT_PROPERTY) || "").trim();
  if (!rootId) throw new Error("Public Snapshot V1 root folder is not configured.");
  const proofId = getLatestValidatedPublicSnapshotId_(properties);
  if (expectedSnapshotId && proofId !== expectedSnapshotId)
    throw new Error("Latest validated snapshot changed before publication.");
  const matches = DriveApp.getFolderById(rootId).getFoldersByName(proofId);
  if (!matches.hasNext()) throw new Error("Validated proof snapshot not found: " + proofId);
  const folder = matches.next();
  if (matches.hasNext()) throw new Error("Duplicate proof snapshot folders found.");

  const files = {};
  PUBLIC_SNAPSHOT_PUBLIC_FILES.forEach(function(filename) {
    const fileMatches = folder.getFilesByName(filename);
    if (!fileMatches.hasNext()) throw new Error("Proof snapshot file not found: " + filename);
    files[filename] = snapshotReadText_(fileMatches.next());
    if (fileMatches.hasNext()) throw new Error("Duplicate proof snapshot file: " + filename);
  });
  const metadata = JSON.parse(files["snapshot.json"]);
  if (metadata.snapshotId !== proofId || metadata.status !== "validated" ||
      metadata.published !== false || metadata.livePointer !== false)
    throw new Error("Proof snapshot metadata is not a validated unpublished snapshot.");

  // Bound the encoded HTTP request, rather than the growing snapshot archive.
  const chunkBytes = 512000;
  const manifest = PUBLIC_SNAPSHOT_PUBLIC_FILES.map(function(filename) {
    const bytes = Utilities.newBlob(files[filename], "application/json").getBytes();
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes);
    const artifact = {
      filename: filename, byteCount: bytes.length,
      contentHash: digest.map(function(value) {
        return ("0" + ((value + 256) % 256).toString(16)).slice(-2);
      }).join(""),
      chunks: Math.ceil(bytes.length / chunkBytes)
    };
    for (let index = 0; index < artifact.chunks; index++) {
      requestPublicSnapshotPublication_(token, {
        action: "chunk", snapshotId: metadata.snapshotId, sourceCutoff: metadata.sourceCutoff,
        artifact: artifact, index: index,
        content: Utilities.base64Encode(bytes.slice(index * chunkBytes, (index + 1) * chunkBytes))
      });
    }
    return artifact;
  });
  const result = requestPublicSnapshotPublication_(token, {
    action: "finalize", snapshotId: metadata.snapshotId, sourceCutoff: metadata.sourceCutoff,
    activate: activate === true, manifest: manifest
  });
  if (activate === true && result.unchanged !== true &&
      (result.activated !== true || !result.current || result.current.snapshotId !== proofId))
    throw new Error("Public snapshot activation did not return the expected current pointer.");
  const proof = {
    success: true,
    snapshotId: result.snapshotId,
    sourceCutoff: result.sourceCutoff,
    filesUploaded: result.uploaded,
    files: result.files,
    publishedToBlob: result.unchanged !== true,
    unchanged: result.unchanged === true,
    livePointer: result.activated === true,
    current: result.current || null
  };
  Logger.log("PUBLIC_SNAPSHOT_V1_PUBLICATION " + JSON.stringify(proof));
  return proof;
}

function requestPublicSnapshotPublication_(token, body) {
  const payload = JSON.stringify(body);
  if (Utilities.newBlob(payload).getBytes().length > 1000000)
    throw new Error("Snapshot upload request exceeds the 1 MB transport budget.");
  const response = UrlFetchApp.fetch(PUBLIC_SNAPSHOT_PUBLISH_URL, {
    method: "post", contentType: "application/json",
    headers: { Authorization: "Bearer " + token }, muteHttpExceptions: true, payload: payload
  });
  const statusCode = response.getResponseCode();
  const text = response.getContentText() || "";
  let result;
  try { result = JSON.parse(text); } catch (error) {
    throw new Error("Public snapshot publication returned non-JSON (HTTP " + statusCode + "): " + text.slice(0, 200));
  }
  if (statusCode < 200 || statusCode >= 300 || result.success !== true)
    throw new Error("Public snapshot publication failed (HTTP " + statusCode + "): " + String(result.error || "Unknown error"));
  return result;
}

function getLatestValidatedPublicSnapshotId_(properties) {
  const snapshotId = String(
    properties.getProperty(PUBLIC_SNAPSHOT_V1_LAST_VALIDATED_PROPERTY) || ""
  ).trim();
  if (!/^\d{8}T\d{6}Z$/.test(snapshotId))
    throw new Error("Latest validated Public Snapshot V1 identity is unavailable.");
  return snapshotId;
}

function buildPublicSnapshotV1_() {
  const started = Date.now();
  const snapshotId = formatPublicSnapshotId_(new Date(started));
  let folder = null;
  try {
    folder = createPublicSnapshotFolder_(snapshotId);
    const frozen = capturePublicSnapshotSource_(snapshotId);
    const playerIndex = buildPublicSnapshotPlayerIndex_(frozen.playersTable);
    const games = buildPublicSnapshotGameContext_(frozen.gamesTable, playerIndex);
    const eventState = buildPublicSnapshotEventState_(frozen);
    const missionCatalog = frozen.missionCatalog;
    enrichPublicSnapshotMissionGeistEventState_(eventState, missionCatalog);
    const events = buildPublicSnapshotEvents_(
      frozen.eventsTable,
      games,
      eventState,
      frozen.teamTournamentProjection
    );
    if (frozen.season2Projection) {
      const league = events.find(event=>event.id==="event-league-season-2");
      season2Assert_(league,"Season 2 event missing from snapshot.");
      league.season2Draw = frozen.season2Projection.draw;
      league.season2Standings = frozen.season2Projection.standings;
    }
    const projectedEventState = {};
    events.forEach(function(event) { projectedEventState[event.id] = event; });
    enrichPublicSnapshotMissionGeistEventState_(projectedEventState, missionCatalog);
    const players = buildPublicSnapshotPlayers_(frozen.playersTable, games, eventState);
    const publicGames = buildPublicSnapshotGames_(games, events);
    const missions = buildPublicSnapshotMissions_(games);
    const factions = buildPublicSnapshotFactions_(games, players);
    const standings = buildPublicSnapshotStandings_(frozen.playersTable, games);
    const armyLists = buildPublicSnapshotArmyLists_(frozen.armyLists);
    const armyIntelligence = buildPublicSnapshotArmyIntelligence_(frozen.armyIntelligence);
    const schedule = buildPublicSnapshotSchedule_(
      frozen,
      standings,
      events,
      games,
      missionCatalog
    );
    const statistics = buildPublicSnapshotStatistics_(players, publicGames, frozen.hallOfFame);
    const community = buildPublicSnapshotCommunity_(frozen);
    const top40Registrations = buildPublicSnapshotTop40Registrations_(
      frozen.top40RegistrationNames,
      frozen.sourceCutoff
    );
    const datasets = {
      players: players, games: publicGames, events: events,
      missions: missions, "mission-catalog": missionCatalog, factions: factions, standings: standings,
      "army-lists": armyLists,
      "army-intelligence-summary": armyIntelligence.summary,
      "army-intelligence-detail": armyIntelligence.detail,
      schedule: schedule, statistics: statistics, community: community,
      "top-40-registrations": top40Registrations
    };
    const files = {}; let totalBytes = 0;
    Object.keys(datasets).forEach(function(name) {
      files[name] = writePublicSnapshotFile_(folder, name + ".json", {
        schemaVersion: PUBLIC_SNAPSHOT_V1_SCHEMA_VERSION,
        snapshotId: snapshotId,
        sourceCutoff: frozen.sourceCutoff,
        data: datasets[name]
      });
      totalBytes += files[name].byteCount;
    });
    validatePublicSnapshotV1_(snapshotId, frozen.sourceCutoff, datasets, files, games);
    const metadata = {
      schemaVersion: PUBLIC_SNAPSHOT_V1_SCHEMA_VERSION,
      snapshotId: snapshotId,
      sourceCutoff: frozen.sourceCutoff,
      createdAt: new Date().toISOString(),
      status: "validated",
      published: false,
      livePointer: false,
      files: {
        players: "players.json", games: "games.json", events: "events.json",
        missions: "missions.json", missionCatalog: "mission-catalog.json", factions: "factions.json", standings: "standings.json",
        armyLists: "army-lists.json",
        armyIntelligenceSummary: "army-intelligence-summary.json",
        armyIntelligenceDetail: "army-intelligence-detail.json",
        schedule: "schedule.json", statistics: "statistics.json", community: "community.json",
        top40Registrations: "top-40-registrations.json"
      }
    };
    files.snapshot = writePublicSnapshotFile_(folder, "snapshot.json", metadata);
    totalBytes += files.snapshot.byteCount;
    validatePublicSnapshotFile_(files.snapshot.fileId, snapshotId, frozen.sourceCutoff, true, "snapshot.json");
    PropertiesService.getScriptProperties().setProperty(PUBLIC_SNAPSHOT_V1_LAST_VALIDATED_PROPERTY, snapshotId);
    return {
      success: true, snapshotId: snapshotId, sourceCutoff: frozen.sourceCutoff,
      status: "validated", published: false, livePointer: false,
      elapsedMs: Date.now() - started, canonicalReads: frozen.readCount, driveWrites: 15,
      totalBytes: totalBytes, maxLockHoldMs: 0,
      records: {
        players: players.length, games: publicGames.length, events: events.length,
        missions: missions.length, missionCatalog: missionCatalog.missions.length,
        factions: factions.length, standings: standings.length,
        armyLists: armyLists.length,
        armyIntelligenceDetails: armyIntelligence.detail.length,
        schedule: schedule[0].requests.length, statistics: statistics[0].playerCareers.length,
        community: community[0].streams.length + community[0].news.length + community[0].timeline.length,
        top40Registrations: top40Registrations.players.length
      }, files: files
    };
  }
  catch (error) {
    const result = {
      success: false, snapshotId: snapshotId, status: "failed",
      published: false, livePointer: false,
      error: String(error && error.message ? error.message : error).slice(0, 500),
      elapsedMs: Date.now() - started
    };
    Logger.log("PUBLIC_SNAPSHOT_V1_FAILED " + JSON.stringify(result));
    return result;
  }
}

function formatPublicSnapshotId_(date) {
  return Utilities.formatDate(date, "UTC", "yyyyMMdd'T'HHmmss'Z'");
}

function createPublicSnapshotFolder_(snapshotId) {
  const properties = PropertiesService.getScriptProperties();
  let root = null;
  const rootId = properties.getProperty(PUBLIC_SNAPSHOT_V1_ROOT_PROPERTY);
  if (rootId) {
    try { root = DriveApp.getFolderById(rootId); } catch (ignored) { root = null; }
  }
  if (!root) {
    root = DriveApp.createFolder(PUBLIC_SNAPSHOT_V1_ROOT_NAME);
    properties.setProperty(PUBLIC_SNAPSHOT_V1_ROOT_PROPERTY, root.getId());
  }
  if (root.getFoldersByName(snapshotId).hasNext())
    throw new Error("Public snapshot already exists: " + snapshotId);
  return root.createFolder(snapshotId);
}

function readPublicSnapshotSheet_(spreadsheet, sheetName) {
  const sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) return { headers: [], rows: [] };
  const values = sheet.getDataRange().getValues();
  return { headers: values.shift() || [], rows: values };
}

function readPublicSnapshotTop40RegistrationNames_() {
  const spreadsheet = lifGetTargetSpreadsheet_();
  const sheet = spreadsheet.getSheetByName(PUBLIC_SNAPSHOT_TOP40_REGISTRATION_SHEET);
  if (!sheet)
    throw new Error("Top 40 form-response worksheet not found: " + PUBLIC_SNAPSHOT_TOP40_REGISTRATION_SHEET + ".");
  const lastColumn = sheet.getLastColumn();
  const headers = lastColumn
    ? sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0].map(function(value) {
      return String(value || "").trim();
    })
    : [];
  const normalizedHeaders = headers.map(normalizePublicSnapshotTop40Header_);
  const portalNameAliases = PUBLIC_SNAPSHOT_TOP40_PORTAL_NAME_HEADERS.map(
    normalizePublicSnapshotTop40Header_
  );
  const portalNameIndex = normalizedHeaders.map(function(header) {
    return portalNameAliases.indexOf(header) >= 0;
  }).indexOf(true);
  if (portalNameIndex < 0)
    throw new Error(
      "Top 40 form-response worksheet is missing the portal-name field. Detected headers: " +
      headers.map(function(header) { return String(header || "").slice(0, 120); }).join(" | ") + "."
    );
  const source = {
    portalNameColumn: portalNameIndex + 1,
    portalNameHeader: headers[portalNameIndex],
    sheet: sheet
  };
  const lastRow = source.sheet.getLastRow();
  const values = lastRow > 1
    ? source.sheet.getRange(2, source.portalNameColumn, lastRow - 1, 1).getDisplayValues()
    : [];
  return {
    names: values.map(function(row) { return String(row[0] || ""); }),
    portalNameHeader: source.portalNameHeader,
    responseWorksheet: source.sheet.getName()
  };
}

function normalizePublicSnapshotTop40Header_(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "")
    .replace(/^whatisyour/, "");
}

function buildPublicSnapshotTop40Registrations_(source, generatedAt) {
  const seen = {};
  const players = [];
  (source && source.names ? source.names : []).forEach(function(rawValue) {
    const raw = String(rawValue || "");
    if (/[\u0000-\u001f\u007f]/.test(raw)) return;
    const name = raw.trim().replace(/\s+/g, " ");
    if (!name || name.length > 80) return;
    const normalized = name.toLowerCase();
    if (seen[normalized]) return;
    seen[normalized] = true;
    players.push({ name: name, position: players.length + 1 });
  });
  return {
    generatedAt: generatedAt,
    players: players
  };
}

function capturePublicSnapshotSource_(snapshotId) {
  const spreadsheet = lifGetTargetSpreadsheet_();
  const gamesTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.FORM);
  const season2Draw = typeof season2ReadApprovedDraw_ === "function" ? season2ReadApprovedDraw_(spreadsheet,false) : null;
  const season2Projection = season2Draw ? season2ProjectDraw_(season2Draw,gamesTable.rows) : null;
  const playersTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.PLAYERS);
  const eventsTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.EVENTS);
  const armyLists = readPublicSnapshotPersistedArmyLists_();
  const armyIntelligence = readPublicSnapshotPersistedArmyIntelligence_();
  const leagueOperationsTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.LEAGUE_OPERATIONS);
  const schedulingTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.SCHEDULING_REQUESTS);
  const settingsTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.SETTINGS);
  const streamsTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.STREAMS);
  const newsTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.COMMISSIONER_NEWS);
  const timelineTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.COMMUNITY_TIMELINE);
  const participantsTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.EVENT_PARTICIPANTS);
  const roundsTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.EVENT_ROUNDS);
  const bracketTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.EVENT_BRACKET_MATCHES);
  const bracketMissionsTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.EVENT_BRACKET_MISSIONS);
  const teamsTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.TEAM_TOURNAMENT_TEAMS);
  const pairingsTable = readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.TEAM_TOURNAMENT_PAIRINGS);
  const missionCatalog = getMissionGeistCatalogForPublicSnapshot_();
  const hallOfFame = buildPublicSnapshotHallOfFameStrict_(armyLists);
  const teamTournamentProjection = readPublicSnapshotTeamTournamentProjection_();
  const top40RegistrationSource = readPublicSnapshotTop40RegistrationNames_();
  return {
    snapshotId: snapshotId,
    season2Projection: season2Projection,
    sourceCutoff: new Date().toISOString(),
    gamesTable: freezePublicSnapshotTable_(gamesTable),
    playersTable: freezePublicSnapshotTable_(playersTable),
    eventsTable: freezePublicSnapshotTable_(eventsTable),
    armyLists: JSON.parse(JSON.stringify(armyLists)),
    armyIntelligence: JSON.parse(JSON.stringify(armyIntelligence)),
    leagueOperationsTable: freezePublicSnapshotTable_(leagueOperationsTable),
    schedulingTable: freezePublicSnapshotTable_(schedulingTable),
    settingsTable: freezePublicSnapshotTable_(settingsTable),
    streamsTable: freezePublicSnapshotTable_(streamsTable),
    newsTable: freezePublicSnapshotTable_(newsTable),
    timelineTable: freezePublicSnapshotTable_(timelineTable),
    participantsTable: freezePublicSnapshotTable_(participantsTable),
    roundsTable: freezePublicSnapshotTable_(roundsTable),
    bracketTable: freezePublicSnapshotTable_(bracketTable),
    bracketMissionsTable: freezePublicSnapshotTable_(bracketMissionsTable),
    teamsTable: freezePublicSnapshotTable_(teamsTable),
    pairingsTable: freezePublicSnapshotTable_(pairingsTable),
    missionCatalog: JSON.parse(JSON.stringify(missionCatalog)),
    teamTournamentProjection: JSON.parse(JSON.stringify(teamTournamentProjection)),
    top40RegistrationNames: {
      names: top40RegistrationSource.names.slice(),
      portalNameHeader: top40RegistrationSource.portalNameHeader,
      responseWorksheet: top40RegistrationSource.responseWorksheet
    },
    hallOfFame: JSON.parse(JSON.stringify(hallOfFame)),
    readCount: 20
  };
}

function readPublicSnapshotTeamTournamentProjection_() {
  const eventId = "event-august-2026-team-tournament";
  const fileId = typeof getPublicTeamTournamentProjectionFileId_ === "function"
    ? getPublicTeamTournamentProjectionFileId_()
    : PropertiesService.getScriptProperties().getProperty(
        "PUBLIC_TEAM_TOURNAMENT_PROJECTION_FILE_ID"
      );
  if (!fileId)
    throw new Error("Public Team Tournament projection is not configured.");

  let projection;
  try {
    projection = JSON.parse(
      DriveApp.getFileById(fileId).getBlob().getDataAsString("UTF-8")
    );
  }
  catch (error) {
    throw new Error(
      "Public Team Tournament projection could not be read: " +
      String(error && error.message ? error.message : error)
    );
  }

  if (
    !projection ||
    projection.eventId !== eventId ||
    !projection.tournament ||
    !projection.tournament.event ||
    projection.tournament.event.id !== eventId ||
    !Array.isArray(projection.tournament.standings)
  )
    throw new Error("Public Team Tournament projection failed event isolation.");

  return projection;
}

function readPublicSnapshotPersistedArmyLists_() {
  const model = readArmyListsReadModelPayload();
  if (!model || !Array.isArray(model.lists))
    throw new Error("Public snapshot Army Lists persisted model unavailable.");
  return model;
}

function readPublicSnapshotPersistedArmyIntelligence_() {
  const model = readArmyIntelligenceReadModelPayload();
  if (!model || !Array.isArray(model.lists))
    throw new Error("Public snapshot Army Intelligence persisted model unavailable.");
  return model;
}

function freezePublicSnapshotTable_(table) {
  return {
    headers: (table.headers || []).map(normalizePublicSnapshotValue_),
    rows: (table.rows || []).map(function(row) { return row.map(normalizePublicSnapshotValue_); })
  };
}

function normalizePublicSnapshotValue_(value) {
  if (value instanceof Date) return value.toISOString();
  if (value === null || value === undefined) return "";
  return value;
}

function normalizePublicSnapshotIdentity_(value) {
  return String(value || "").trim().toLowerCase();
}

function buildPublicSnapshotPlayerIndex_(table) {
  const columns = getPlayerRegistryColumns(table.headers || []); const index = {};
  (table.rows || []).forEach(function(row) {
    const player = String(row[columns.player] || "").trim();
    if (!player) return;
    const key = normalizePublicSnapshotIdentity_(player);
    if (index[key] && index[key].player !== player)
      throw new Error("Player Registry identity collision: " + player);
    index[key] = {
      player: player,
      displayName: String(columns.displayName >= 0 ? row[columns.displayName] || player : player).trim(),
      division: String(row[columns.division] || "").trim(),
      active: String(row[columns.active] || "").toLowerCase() === "true"
    };
  });
  return index;
}

function findPublicSnapshotRegistryIdentity_(index, raw) {
  const key = normalizePublicSnapshotIdentity_(raw);
  if (!key) return null;
  if (index[key]) return index[key];
  return Object.keys(index).map(function(indexKey) { return index[indexKey]; }).filter(function(player) {
    return normalizePublicSnapshotIdentity_(player.displayName) === key;
  })[0] || null;
}

function resolvePublicSnapshotParticipant_(index, raw) {
  const historical = String(raw || "").trim();
  return findPublicSnapshotRegistryIdentity_(index, historical) || {
    player: historical, displayName: historical, division: "", active: false, historical: true
  };
}

function buildPublicSnapshotGameContext_(table, playerIndex) {
  return (table.rows || []).map(function(row, index) {
    const sourceRow = index + 2;
    const winnerSide = determineWinner(row);
    const rawPlayer1 = String(row[FORM.PLAYER1] || "");
    const rawPlayer2 = String(row[FORM.PLAYER2] || "");
    if (!rawPlayer1.trim() || !rawPlayer2.trim()) return null;
    const player1 = resolvePublicSnapshotParticipant_(playerIndex, rawPlayer1);
    const player2 = resolvePublicSnapshotParticipant_(playerIndex, rawPlayer2);
    const player1Faction = winnerSide === 2 ? row[FORM.LOSINGFACTION] : row[FORM.WINNINGFACTION];
    const player2Faction = winnerSide === 2 ? row[FORM.WINNINGFACTION] : row[FORM.LOSINGFACTION];
    const player1ArmyListId = winnerSide === 2 ? row[FORM.LOSER_ARMY_LIST_ID] : row[FORM.WINNER_ARMY_LIST_ID];
    const player2ArmyListId = winnerSide === 2 ? row[FORM.WINNER_ARMY_LIST_ID] : row[FORM.LOSER_ARMY_LIST_ID];
    const player1ArmyCode = getGameEnginePlayerArmyCode(row, 1);
    const player2ArmyCode = getGameEnginePlayerArmyCode(row, 2);
    return {
      gameId: canonicalGameId_(row, sourceRow - 1),
      date: String(row[FORM.DATE] || ""), division: String(row[FORM.DIVISION] || "").trim(),
      mission: String(row[FORM.MISSION] || "").trim(),
      player1: player1.player, player1DisplayName: player1.displayName,
      player2: player2.player, player2DisplayName: player2.displayName,
      player1Faction: String(player1Faction || "").trim(),
      player2Faction: String(player2Faction || "").trim(),
      player1ArmyListId: String(player1ArmyListId || "").trim(),
      player2ArmyListId: String(player2ArmyListId || "").trim(),
      player1RosterFingerprint: player1ArmyCode ? getArmyIntelligenceHash(player1ArmyCode) : "",
      player2RosterFingerprint: player2ArmyCode ? getArmyIntelligenceHash(player2ArmyCode) : "",
      player1Tp: Number(row[FORM.P1TP]) || 0, player2Tp: Number(row[FORM.P2TP]) || 0,
      player1Op: Number(row[FORM.P1OP]) || 0, player2Op: Number(row[FORM.P2OP]) || 0,
      player1Vp: Number(row[FORM.P1VP]) || 0, player2Vp: Number(row[FORM.P2VP]) || 0,
      player1TpValid: publicSnapshotScoreCellIsValid_(row[FORM.P1TP]),
      player2TpValid: publicSnapshotScoreCellIsValid_(row[FORM.P2TP]),
      player1OpValid: publicSnapshotScoreCellIsValid_(row[FORM.P1OP]),
      player2OpValid: publicSnapshotScoreCellIsValid_(row[FORM.P2OP]),
      player1VpValid: publicSnapshotScoreCellIsValid_(row[FORM.P1VP]),
      player2VpValid: publicSnapshotScoreCellIsValid_(row[FORM.P2VP]),
      winner: winnerSide === 1 ? player1.player : winnerSide === 2 ? player2.player : "Draw",
      eventId: String(row[FORM.EVENT_ID] || "").trim() ||
        (normalizeGameType(row[FORM.GAME_TYPE]) === "league" ? EVENT_ENGINE_DEFAULT_EVENT_ID : ""),
      gameType: String(row[FORM.GAME_TYPE] || "League").trim() || "League",
      bestMoment: String(row[FORM.MOMENT] || ""), firstTurn: String(row[FORM.FIRSTTURN] || ""),
      mapSlug: String(row[FORM.WORKSHOP_MAP_SLUG] || "").trim(),
      mapRating: /^[1-5]$/.test(String(row[FORM.MAP_RATING] || "").trim())
        ? Number(row[FORM.MAP_RATING]) : null
    };
  }).filter(Boolean);
}

function publicSnapshotColumns_(headers) {
  const output = {};
  (headers || []).forEach(function(header, index) {
    output[String(header || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "")] = index;
  });
  return output;
}

function publicSnapshotCell_(row, columns, labels) {
  for (let index = 0; index < labels.length; index += 1) {
    const key = String(labels[index]).toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (columns[key] !== undefined) return String(row[columns[key]] || "").trim();
  }
  return "";
}

function buildPublicSnapshotEvents_(table, games, eventState, teamTournamentProjection) {
  const columns = publicSnapshotColumns_(table.headers || []);
  return (table.rows || []).map(function(row) {
    const id = publicSnapshotCell_(row, columns, ["id", "event id"]);
    if (!id) return null;
    const state = eventState && eventState[id] || {};
    const event = {
      id: id, name: publicSnapshotCell_(row, columns, ["name"]),
      description: publicSnapshotCell_(row, columns, ["description"]),
      type: publicSnapshotCell_(row, columns, ["type"]),
      lifecycleStage: publicSnapshotCell_(row, columns, ["lifecycle stage"]),
      status: publicSnapshotCell_(row, columns, ["status"]),
      startDate: publicSnapshotCell_(row, columns, ["start date"]),
      endDate: publicSnapshotCell_(row, columns, ["end date"]),
      rules: publicSnapshotCell_(row, columns, ["rules"]),
      scoringModel: publicSnapshotCell_(row, columns, ["scoring model"]),
      standingsModel: publicSnapshotCell_(row, columns, ["standings model"]),
      completedGames: games.filter(function(game) { return game.eventId === id; }).length,
      registrationStatus: publicSnapshotCell_(row, columns, ["registration"]),
      registrationOpen: /open/i.test(publicSnapshotCell_(row, columns, ["registration"])) && !/closed/i.test(publicSnapshotCell_(row, columns, ["registration"])),
      capacity: Number(publicSnapshotCell_(row, columns, ["maximum players", "capacity"])) || 0,
      registeredCount: (state.participants || []).filter(function(item){ return item.status === "Registered"; }).length,
      participants: state.participants || [], rounds: state.rounds || [],
      bracket: state.bracket || [], bracketMissions: state.bracketMissions || [],
      teams: state.teams || [], pairings: state.pairings || []
    };
    if (teamTournamentProjection && id === teamTournamentProjection.eventId)
      event.standings = JSON.parse(
        JSON.stringify(teamTournamentProjection.tournament.standings)
      );
    return event;
  }).filter(Boolean);
}

function buildPublicSnapshotEventState_(frozen) {
  const output = {};
  const add = function(eventId, key, value) {
    if (!eventId) return;
    if (!output[eventId]) output[eventId] = {};
    if (!output[eventId][key]) output[eventId][key] = [];
    output[eventId][key].push(value);
  };
  buildPublicSnapshotRows_(frozen.participantsTable, {
    eventId: ["event id"], player: ["player"], displayName: ["display name"], role: ["role"],
    status: ["status"], registeredAt: ["registered at"], seed: ["seed"], team: ["team"],
    preferredTeam: ["preferred team"], captain: ["captain"], freeAgent: ["free agent"],
    faction: ["faction"], updatedAt: ["updated at"], itsName: ["its name"]
  }).forEach(function(row) { const id = row.eventId; delete row.eventId; add(id, "participants", row); });
  buildPublicSnapshotRows_(frozen.roundsTable, {
    id: ["id"], eventId: ["event id"], name: ["name"], number: ["number"], type: ["type"],
    startDate: ["start date"], endDate: ["end date"], status: ["status"], games: ["games"],
    mission: ["mission"], missionGeistId: ["mission geist id"]
  }).forEach(function(row) { const id = row.eventId; delete row.eventId; add(id, "rounds", row); });
  buildPublicSnapshotRows_(frozen.bracketTable, {
    eventId: ["event id"], matchId: ["match id"], bracket: ["bracket"], bracketRound: ["bracket round"],
    position: ["position"], playerA: ["player a"], seedA: ["seed a"], playerB: ["player b"],
    seedB: ["seed b"], status: ["status"], winner: ["winner"], loser: ["loser"],
    activatedAt:["activated at"], playerASource:["player a source"], playerBSource:["player b source"],
    nextWinnerMatch:["next winner match"], nextWinnerSlot:["next winner slot"], nextLoserMatch:["next loser match"], nextLoserSlot:["next loser slot"],
    deadline: ["deadline"], gameId: ["game id"], resolution: ["resolution"]
  }).forEach(function(row) { const id = row.eventId; delete row.eventId; add(id, "bracket", row); });
  buildPublicSnapshotRows_(frozen.bracketMissionsTable, {
    eventId: ["event id"], bracket: ["bracket"], bracketRound: ["bracket round"], mission: ["mission"], missionGeistId: ["mission geist id"], map:["map"]
  }).forEach(function(row) { const id = row.eventId; delete row.eventId; add(id, "bracketMissions", row); });
  buildPublicSnapshotRows_(frozen.teamsTable, {
    eventId: ["event id"], teamId: ["team id"], teamName: ["team name"], captain: ["captain"],
    players: ["players"], factionRestrictions: ["faction restrictions"], logoUrl: ["logo url"],
    status: ["status"], createdAt: ["created at"], updatedAt: ["updated at"]
  }).forEach(function(row) { const id = row.eventId; delete row.eventId; add(id, "teams", row); });
  buildPublicSnapshotRows_(frozen.pairingsTable, {
    eventId: ["event id"], roundId: ["round id"], round: ["round"], teamA: ["team a"],
    teamB: ["team b"], playerPairings: ["player pairings"], status: ["status"], results: ["results"],
    createdAt: ["created at"], updatedAt: ["updated at"]
  }).forEach(function(row) { const id = row.eventId; delete row.eventId; add(id, "pairings", row); });
  return output;
}

function enrichPublicSnapshotMissionGeistEventState_(eventState, missionCatalog) {
  const byId = {};
  (missionCatalog && missionCatalog.missions || []).forEach(function(mission) {
    const id = String(mission && mission.id || "").trim();
    if (id) byId[id] = mission;
  });
  Object.keys(eventState || {}).forEach(function(eventId) {
    ["rounds", "bracketMissions"].forEach(function(key) {
      (eventState[eventId][key] || []).forEach(function(assignment) {
        const id = String(assignment.missionGeistId || "").trim();
        if (!id) { delete assignment.missionGeistId; return; }
        const mission = byId[id];
        if (!mission || getCanonicalMissionName(mission.name) !== getCanonicalMissionName(assignment.mission))
          throw new Error("Public snapshot Mission Geist identity does not match its mission assignment.");
        assignment.missionGeistCanonicalUrl = String(mission.canonicalUrl || "").trim();
        if (!assignment.missionGeistCanonicalUrl)
          throw new Error("Public snapshot Mission Geist assignment is missing its canonical URL.");
      });
    });
    (eventState[eventId].bracket || []).forEach(function(match) {
      const assignment = (eventState[eventId].bracketMissions || []).filter(function(item) {
        return String(item.bracket) === String(match.bracket) && Number(item.bracketRound) === Number(match.bracketRound);
      })[0];
      if (assignment && assignment.missionGeistId) {
        match.missionGeistId = assignment.missionGeistId;
        match.missionGeistCanonicalUrl = assignment.missionGeistCanonicalUrl;
      }
    });
  });
  return eventState;
}

function buildPublicSnapshotGames_(games, events) {
  const names = {}; (events || []).forEach(function(event) { names[event.id] = event.name; });
  return games.map(function(source) {
    const draw = source.winner === "Draw";
    const winnerIsPlayer1 = source.winner === source.player1;
    const loser = draw ? "Draw" : winnerIsPlayer1 ? source.player2 : source.player1;
    return {
      id: source.gameId, eventId: source.eventId, eventName: names[source.eventId] || "",
      gameType: source.gameType, date: source.date, division: source.division,
      player1: source.player1,
      player1DisplayName: source.player1DisplayName,
      player1Faction: source.player1Faction,
      player2: source.player2,
      player2DisplayName: source.player2DisplayName,
      player2Faction: source.player2Faction,
      winner: source.winner,
      winnerDisplayName: draw ? "Draw" : winnerIsPlayer1 ? source.player1DisplayName : source.player2DisplayName,
      loser: loser,
      loserDisplayName: draw ? "Draw" : winnerIsPlayer1 ? source.player2DisplayName : source.player1DisplayName,
      winnerFaction: draw ? source.player1Faction : winnerIsPlayer1 ? source.player1Faction : source.player2Faction,
      loserFaction: draw ? source.player2Faction : winnerIsPlayer1 ? source.player2Faction : source.player1Faction,
      mission: source.mission,
      tp: publicSnapshotScore_(source.player1Tp, source.player2Tp, winnerIsPlayer1, draw),
      op: publicSnapshotScore_(source.player1Op, source.player2Op, winnerIsPlayer1, draw),
      vp: publicSnapshotScore_(source.player1Vp, source.player2Vp, winnerIsPlayer1, draw),
      bestMoment: source.bestMoment, firstTurn: source.firstTurn,
      mapSlug: source.mapSlug || "", mapRating: source.mapRating == null ? null : source.mapRating,
      winnerArmyListId: draw ? source.player1ArmyListId : winnerIsPlayer1 ? source.player1ArmyListId : source.player2ArmyListId,
      loserArmyListId: draw ? source.player2ArmyListId : winnerIsPlayer1 ? source.player2ArmyListId : source.player1ArmyListId,
      winnerRosterFingerprint: draw ? source.player1RosterFingerprint : winnerIsPlayer1 ? source.player1RosterFingerprint : source.player2RosterFingerprint,
      loserRosterFingerprint: draw ? source.player2RosterFingerprint : winnerIsPlayer1 ? source.player2RosterFingerprint : source.player1RosterFingerprint
    };
  });
}

function publicSnapshotScore_(player1, player2, winnerIsPlayer1, draw) {
  return (winnerIsPlayer1 || draw ? player1 : player2) + "–" +
    (winnerIsPlayer1 || draw ? player2 : player1);
}

function ensurePublicSnapshotPlayerRecord_(records, source) {
  const player = String(source && source.player || "").trim();
  const key = normalizePublicSnapshotIdentity_(player);
  if (!key) return null;
  if (!records[key]) {
    records[key] = {
      player: player,
      displayName: String(source.displayName || player).trim(),
      division: String(source.division || "Community").trim() || "Community",
      active: source.active === true,
      historical: source.historical === true,
      eventParticipations: [],
      games: 0, wins: 0, losses: 0, draws: 0,
      tp: 0, op: 0, vp: 0, factions: {}, armyUsage: {}, missions: {}, lastActive: ""
    };
  }
  return records[key];
}

function resolvePublicSnapshotDirectoryParticipant_(index, records, participant) {
  const registered = findPublicSnapshotRegistryIdentity_(index, participant.player) ||
    findPublicSnapshotRegistryIdentity_(index, participant.displayName);
  if (registered) return registered;
  const candidates = [participant.player, participant.displayName];
  for (let position = 0; position < candidates.length; position += 1) {
    const existing = records[normalizePublicSnapshotIdentity_(candidates[position])];
    if (existing) return existing;
  }
  const displayName = String(participant.displayName || participant.player || "").trim();
  return displayName ? {
    player: displayName, displayName: displayName, division: "Community", active: false, historical: true
  } : null;
}

function buildPublicSnapshotPlayers_(table, games, eventState) {
  const index = buildPublicSnapshotPlayerIndex_(table); const records = {};
  Object.keys(index).forEach(function(key) {
    const source = index[key];
    ensurePublicSnapshotPlayerRecord_(records, source);
  });
  games.forEach(function(game) {
    [[game.player1, 1], [game.player2, 2]].forEach(function(tuple) {
      const record = ensurePublicSnapshotPlayerRecord_(records, {
        player: tuple[0], displayName: tuple[0] === game.player1 ? game.player1DisplayName : game.player2DisplayName,
        division: "Community", active: false, historical: true
      });
      if (!record) return;
      const side = tuple[1]; const draw = game.winner === "Draw";
      record.games += 1;
      if (draw) record.draws += 1; else if (game.winner === record.player) record.wins += 1; else record.losses += 1;
      record.tp += side === 1 ? game.player1Tp : game.player2Tp;
      record.op += side === 1 ? game.player1Op : game.player2Op;
      record.vp += side === 1 ? game.player1Vp : game.player2Vp;
      const faction = side === 1 ? game.player1Faction : game.player2Faction;
      record.factions[faction] = (record.factions[faction] || 0) + 1;
      recordPublicSnapshotArmyUsage_(record, faction, game);
      record.missions[game.mission] = (record.missions[game.mission] || 0) + 1;
      if (String(game.date) > record.lastActive) record.lastActive = String(game.date);
    });
  });
  Object.keys(eventState || {}).forEach(function(eventId) {
    const participants = eventState[eventId] && eventState[eventId].participants || [];
    participants.forEach(function(participant) {
      const source = resolvePublicSnapshotDirectoryParticipant_(index, records, participant);
      const record = source && ensurePublicSnapshotPlayerRecord_(records, source);
      if (!record) return;
      const participation = {
        eventId: eventId,
        status: String(participant.status || "").trim(),
        role: String(participant.role || "").trim()
      };
      if (!record.eventParticipations.some(function(value) {
        return value.eventId === participation.eventId && value.status === participation.status && value.role === participation.role;
      })) record.eventParticipations.push(participation);
    });
  });
  const divisions = {};
  Object.keys(records).forEach(function(key) {
    const division = records[key].division || "Community";
    if (!divisions[division]) divisions[division] = [];
    divisions[division].push(records[key]);
  });
  Object.keys(divisions).forEach(function(division) {
    divisions[division].sort(publicSnapshotPlayerSort_);
    divisions[division].forEach(function(record, index) { record.rank = index + 1; });
  });
  return Object.keys(records).sort().map(function(key) {
    const record = records[key];
    const favoriteFaction = publicSnapshotMostFrequent_(record.factions);
    const armyUsage = finalizePublicSnapshotArmyUsage_(record.armyUsage);
    const preferredArmy = resolvePublicSnapshotPreferredArmy_(armyUsage);
    const favoriteMission = publicSnapshotMostFrequent_(record.missions);
    return {
      player: record.player, displayName: record.displayName,
      division: record.division, divisionLabel: record.division, rank: record.rank || 0,
      games: record.games, wins: record.wins, losses: record.losses, draws: record.draws,
      tp: record.tp, op: record.op, vp: record.vp,
      faction: favoriteFaction, favoriteFaction: favoriteFaction, favoriteArmy: favoriteFaction,
      preferredArmy: preferredArmy,
      armyUsage: armyUsage,
      lastActive: record.lastActive,
      statusBadges: record.active ? ["League Player"] : record.games ? ["Casual Player"] : ["New Player"],
      historical: record.historical,
      eventParticipations: record.eventParticipations.slice().sort(function(left, right) {
        return left.eventId.localeCompare(right.eventId) || left.status.localeCompare(right.status) || left.role.localeCompare(right.role);
      }),
      favoriteMission: favoriteMission
    };
  });
}

function publicSnapshotPlayerSort_(left, right) {
  return right.tp - left.tp || right.op - left.op || right.vp - left.vp ||
    left.player.localeCompare(right.player);
}

function publicSnapshotMostFrequent_(counts) {
  return Object.keys(counts || {}).filter(Boolean).sort(function(left, right) {
    return counts[right] - counts[left] || left.localeCompare(right);
  })[0] || "";
}

function publicSnapshotAverage_(value, count) {
  return count ? Math.round(value * 10 / count) / 10 : 0;
}

function publicSnapshotMissionAverage_(values) {
  if (!values.length) return 0;
  const total = values.reduce(function(sum, value) { return sum + value; }, 0);
  return Math.round(total * 100 / values.length) / 100;
}

function publicSnapshotScoreCellIsValid_(value) {
  return String(value === null || value === undefined ? "" : value).trim() !== "" &&
    isFinite(Number(value));
}

function publicSnapshotWinnerScore_(game, winnerSide, score) {
  const prefix = winnerSide === 1 ? "player1" : "player2";
  const value = game[prefix + score];
  const validity = game[prefix + score + "Valid"];
  return validity === false || typeof value !== "number" || !isFinite(value) ? null : value;
}

function publicSnapshotPercentage_(value, count) {
  return count ? Math.round(value * 1000 / count) / 10 : 0;
}

function publicSnapshotRecentGames_(games) {
  return games.slice().sort(function(left, right) {
    return String(right.date).localeCompare(String(left.date)) || right.gameId - left.gameId;
  }).slice(0, 10).map(function(game) { return { id: game.gameId }; });
}

function buildPublicSnapshotMissions_(games) {
  const groups = {};
  games.forEach(function(game) {
    if (!game.mission) return;
    if (!groups[game.mission]) groups[game.mission] = [];
    groups[game.mission].push(game);
  });
  return Object.keys(groups).sort().map(function(mission) {
    const rows = groups[mission]; const factions = {}; const wins = {}; const divisions = {};
    const winnerScores = { tp: [], op: [], vp: [] }; let firstTurnWins = 0;
    rows.forEach(function(game) {
      divisions[game.division] = (divisions[game.division] || 0) + 1;
      [game.player1Faction, game.player2Faction].forEach(function(faction) {
        if (faction) factions[faction] = (factions[faction] || 0) + 1;
      });
      const winnerFaction = game.winner === game.player1 ? game.player1Faction :
        game.winner === game.player2 ? game.player2Faction : "";
      if (winnerFaction) wins[winnerFaction] = (wins[winnerFaction] || 0) + 1;
      const winnerSide = game.winner === game.player1 ? 1 : game.winner === game.player2 ? 2 : 0;
      if (winnerSide) {
        [["Tp", winnerScores.tp], ["Op", winnerScores.op], ["Vp", winnerScores.vp]].forEach(function(entry) {
          const score = publicSnapshotWinnerScore_(game, winnerSide, entry[0]);
          if (score !== null) entry[1].push(score);
        });
      }
      const first = game.firstTurn === "Player 1" ? game.player1 :
        game.firstTurn === "Player 2" ? game.player2 : game.firstTurn;
      if (first && first === game.winner) firstTurnWins += 1;
    });
    const successful = Object.keys(factions).sort(function(left, right) {
      return (wins[right] || 0) / factions[right] - (wins[left] || 0) / factions[left] ||
        factions[right] - factions[left] || left.localeCompare(right);
    })[0] || "";
    return {
      mission: mission, games: rows.length,
      averageTP: publicSnapshotMissionAverage_(winnerScores.tp),
      averageOP: publicSnapshotMissionAverage_(winnerScores.op),
      averageVP: publicSnapshotMissionAverage_(winnerScores.vp),
      firstTurnWinRate: publicSnapshotPercentage_(firstTurnWins, rows.length),
      mostSuccessfulFaction: successful, mostPlayedFaction: publicSnapshotMostFrequent_(factions),
      lastPlayed: rows.reduce(function(value, game) { return String(game.date) > value ? String(game.date) : value; }, ""),
      divisionBreakdown: Object.keys(divisions).sort().map(function(division) {
        return { division: division, games: divisions[division] };
      }),
      recentGames: publicSnapshotRecentGames_(rows),
      bestMoments: rows.filter(function(game) { return game.bestMoment; }).map(function(game) {
        return { gameId: game.gameId, date: game.date, mission: game.mission, moment: game.bestMoment };
      })
    };
  });
}

function buildPublicSnapshotFactions_(games, players) {
  const groups = {}; const names = {};
  players.forEach(function(player) { names[normalizePublicSnapshotIdentity_(player.player)] = player.displayName; });
  games.forEach(function(game) {
    [1, 2].forEach(function(side) {
      const faction = side === 1 ? game.player1Faction : game.player2Faction;
      if (!faction) return;
      if (!groups[faction]) groups[faction] = [];
      const player = side === 1 ? game.player1 : game.player2;
      groups[faction].push({
        game: game, player: player,
        opponent: side === 1 ? game.player2Faction : game.player1Faction,
        won: game.winner === player, draw: game.winner === "Draw",
        tp: side === 1 ? game.player1Tp : game.player2Tp,
        op: side === 1 ? game.player1Op : game.player2Op,
        vp: side === 1 ? game.player1Vp : game.player2Vp
      });
    });
  });
  return Object.keys(groups).sort().map(function(name) {
    const rows = groups[name]; const summary = summarizePublicSnapshotFaction_(rows);
    const playersByName = {}; const missions = {}; const divisions = {}; const matchups = {};
    rows.forEach(function(row) {
      if (!playersByName[row.player]) playersByName[row.player] = [];
      playersByName[row.player].push(row);
      missions[row.game.mission] = (missions[row.game.mission] || 0) + 1;
      divisions[row.game.division] = (divisions[row.game.division] || 0) + 1;
      if (!matchups[row.opponent]) matchups[row.opponent] = [];
      matchups[row.opponent].push(row);
    });
    const topPlayer = Object.keys(playersByName).sort(function(left, right) {
      const a = summarizePublicSnapshotFaction_(playersByName[left]);
      const b = summarizePublicSnapshotFaction_(playersByName[right]);
      return b.wins - a.wins || b.games - a.games || left.localeCompare(right);
    })[0] || "";
    const matchupRows = Object.keys(matchups).filter(Boolean).sort().map(function(opponent) {
      const row = summarizePublicSnapshotFaction_(matchups[opponent]); row.opponent = opponent; return row;
    });
    return {
      name: name, games: summary.games, wins: summary.wins, losses: summary.losses,
      draws: summary.draws, winRate: summary.winRate,
      averageTP: summary.averageTP, averageOP: summary.averageOP, averageVP: summary.averageVP,
      topPlayer: topPlayer, topPlayerDisplayName: names[normalizePublicSnapshotIdentity_(topPlayer)] || topPlayer,
      lastPlayed: rows.reduce(function(value, row) { return String(row.game.date) > value ? String(row.game.date) : value; }, ""),
      mostPlayedMission: publicSnapshotMostFrequent_(missions),
      divisionBreakdown: Object.keys(divisions).sort().map(function(division) {
        return { division: division, games: divisions[division] };
      }),
      recentGames: publicSnapshotRecentGames_(rows.map(function(row) { return row.game; })),
      bestMoments: rows.filter(function(row) { return row.game.bestMoment; }).map(function(row) {
        return { gameId: row.game.gameId, date: row.game.date,
          mission: row.game.mission, moment: row.game.bestMoment };
      }),
      matchups: matchupRows
    };
  });
}

function summarizePublicSnapshotFaction_(rows) {
  const wins = rows.filter(function(row) { return row.won; }).length;
  const draws = rows.filter(function(row) { return row.draw; }).length;
  const totals = rows.reduce(function(out, row) {
    out.tp += row.tp; out.op += row.op; out.vp += row.vp; return out;
  }, { tp: 0, op: 0, vp: 0 });
  return {
    games: rows.length, wins: wins, losses: rows.length - wins - draws, draws: draws,
    winRate: publicSnapshotPercentage_(wins, rows.length),
    averageTP: publicSnapshotAverage_(totals.tp, rows.length),
    averageOP: publicSnapshotAverage_(totals.op, rows.length),
    averageVP: publicSnapshotAverage_(totals.vp, rows.length)
  };
}

function isPublicSnapshotCurrentLeagueGame_(game) {
  const type = typeof normalizeGameType === "function" ? normalizeGameType(game.gameType) :
    String(game.gameType || "league").trim().toLowerCase();
  return game.eventId === EVENT_ENGINE_DEFAULT_EVENT_ID && type === "league";
}

function getPublicSnapshotCurrentLeagueDivisions_() {
  return [CONFIG.DIVISIONS.MAIN_MAN, CONFIG.DIVISIONS.PGA, CONFIG.DIVISIONS.PGB];
}

function isPublicSnapshotCompletedGame_(game) {
  return Boolean(game && game.gameId && String(game.date || "").trim() &&
    String(game.player1 || "").trim() && String(game.player2 || "").trim());
}

function buildPublicSnapshotRemainingMatchups_(playersTable, games) {
  const divisionLabels = getPublicSnapshotCurrentLeagueDivisions_();
  const knownDivisions = {};
  divisionLabels.forEach(function(division) { knownDivisions[division] = true; });

  const playerIndex = buildPublicSnapshotPlayerIndex_(playersTable);
  const rosterByKey = {};
  const rosterByDivision = {};
  divisionLabels.forEach(function(division) { rosterByDivision[division] = []; });
  Object.keys(playerIndex).sort().forEach(function(key) {
    const player = playerIndex[key];
    if (!player.active || !knownDivisions[player.division]) return;
    const record = { key: key, player: player.player, displayName: player.displayName, division: player.division };
    rosterByKey[key] = record;
    rosterByDivision[player.division].push(record);
  });

  divisionLabels.forEach(function(division) {
    rosterByDivision[division].sort(function(left, right) {
      return left.displayName.localeCompare(right.displayName) || left.player.localeCompare(right.player);
    });
  });

  const completedByDivision = {};
  const completedByPlayer = {};
  divisionLabels.forEach(function(division) { completedByDivision[division] = {}; });
  Object.keys(rosterByKey).forEach(function(key) { completedByPlayer[key] = {}; });

  (games || []).forEach(function(game) {
    if (!isPublicSnapshotCurrentLeagueGame_(game) || !isPublicSnapshotCompletedGame_(game)) return;
    const player1Key = normalizePublicSnapshotIdentity_(game.player1);
    const player2Key = normalizePublicSnapshotIdentity_(game.player2);
    const player1 = rosterByKey[player1Key];
    const player2 = rosterByKey[player2Key];
    if (!player1 || !player2 || player1Key === player2Key || player1.division !== player2.division) return;
    if (String(game.division || "").trim() !== player1.division) return;
    const ordered = [player1Key, player2Key].sort();
    const pairKey = ordered[0] + "\u0000" + ordered[1];
    if (completedByDivision[player1.division][pairKey]) return;
    completedByDivision[player1.division][pairKey] = true;
    completedByPlayer[player1Key][player2Key] = true;
    completedByPlayer[player2Key][player1Key] = true;
  });

  return divisionLabels.map(function(division) {
    const roster = rosterByDivision[division];
    const completedUniqueMatchups = Object.keys(completedByDivision[division]).length;
    const totalPossibleUniqueMatchups = roster.length > 1 ? roster.length * (roster.length - 1) / 2 : 0;
    return {
      eventId: EVENT_ENGINE_DEFAULT_EVENT_ID,
      division: division,
      divisionLabel: division,
      playerCount: roster.length,
      totalPossibleUniqueMatchups: totalPossibleUniqueMatchups,
      completedUniqueMatchups: completedUniqueMatchups,
      remainingUniqueMatchups: totalPossibleUniqueMatchups - completedUniqueMatchups,
      players: roster.map(function(player) {
        const completedOpponents = roster.filter(function(opponent) {
          return opponent.key !== player.key && completedByPlayer[player.key][opponent.key];
        });
        const remainingOpponents = roster.filter(function(opponent) {
          return opponent.key !== player.key && !completedByPlayer[player.key][opponent.key];
        });
        const projectOpponent = function(opponent) {
          return { player: opponent.player, displayName: opponent.displayName };
        };
        return {
          player: player.player,
          displayName: player.displayName,
          opponentsCompleted: completedOpponents.length,
          opponentsRemaining: remainingOpponents.length,
          completedOpponents: completedOpponents.map(projectOpponent),
          remainingOpponents: remainingOpponents.map(projectOpponent)
        };
      })
    };
  });
}

function validatePublicSnapshotRemainingMatchups_(remainingMatchups) {
  const expectedDivisions = getPublicSnapshotCurrentLeagueDivisions_();
  if (!Array.isArray(remainingMatchups) || remainingMatchups.length !== expectedDivisions.length)
    throw new Error("Public snapshot remaining-matchup divisions are incomplete.");

  expectedDivisions.forEach(function(division) {
    const value = remainingMatchups.filter(function(item) { return item.division === division; })[0];
    if (!value || !Array.isArray(value.players))
      throw new Error("Public snapshot remaining-matchup division is missing: " + division);
    const byPlayer = {};
    value.players.forEach(function(player) {
      const key = normalizePublicSnapshotIdentity_(player.player);
      if (!key || byPlayer[key]) throw new Error("Public snapshot remaining-matchup player is invalid.");
      byPlayer[key] = player;
    });
    if (value.playerCount !== value.players.length)
      throw new Error("Public snapshot remaining-matchup player count is invalid: " + division);

    const completedPairs = {};
    value.players.forEach(function(player) {
      const playerKey = normalizePublicSnapshotIdentity_(player.player);
      const completed = player.completedOpponents || [];
      const remaining = player.remainingOpponents || [];
      const seen = {};
      completed.concat(remaining).forEach(function(opponent) {
        const opponentKey = normalizePublicSnapshotIdentity_(opponent.player);
        if (!opponentKey || opponentKey === playerKey || !byPlayer[opponentKey] || seen[opponentKey])
          throw new Error("Public snapshot remaining-matchup opponent is invalid: " + player.player);
        seen[opponentKey] = true;
      });
      if (Object.keys(seen).length !== value.players.length - 1 ||
          Number(player.opponentsCompleted) !== completed.length ||
          Number(player.opponentsRemaining) !== remaining.length)
        throw new Error("Public snapshot remaining-matchup counts are invalid: " + player.player);
      completed.forEach(function(opponent) {
        const opponentKey = normalizePublicSnapshotIdentity_(opponent.player);
        const reverse = byPlayer[opponentKey].completedOpponents || [];
        if (!reverse.some(function(item) { return normalizePublicSnapshotIdentity_(item.player) === playerKey; }))
          throw new Error("Public snapshot remaining-matchup completion is not symmetric.");
        const pair = [playerKey, opponentKey].sort();
        completedPairs[pair[0] + "\u0000" + pair[1]] = true;
      });
      remaining.forEach(function(opponent) {
        const opponentKey = normalizePublicSnapshotIdentity_(opponent.player);
        const reverse = byPlayer[opponentKey].remainingOpponents || [];
        if (!reverse.some(function(item) { return normalizePublicSnapshotIdentity_(item.player) === playerKey; }))
          throw new Error("Public snapshot remaining-matchup remainder is not symmetric.");
      });
    });
    const total = value.players.length > 1 ? value.players.length * (value.players.length - 1) / 2 : 0;
    if (value.totalPossibleUniqueMatchups !== total ||
        value.completedUniqueMatchups !== Object.keys(completedPairs).length ||
        value.remainingUniqueMatchups !== total - Object.keys(completedPairs).length)
      throw new Error("Public snapshot remaining-matchup division totals are invalid: " + division);
  });
}

function runAuditCurrentLeagueRemainingMatchups() {
  const spreadsheet = lifGetTargetSpreadsheet_();
  const playersTable = freezePublicSnapshotTable_(readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.PLAYERS));
  const gamesTable = freezePublicSnapshotTable_(readPublicSnapshotSheet_(spreadsheet, CONFIG.SHEETS.FORM));
  const games = buildPublicSnapshotGameContext_(gamesTable, buildPublicSnapshotPlayerIndex_(playersTable));
  const remainingMatchups = buildPublicSnapshotRemainingMatchups_(playersTable, games);
  validatePublicSnapshotRemainingMatchups_(remainingMatchups);
  return {
    eventId: EVENT_ENGINE_DEFAULT_EVENT_ID,
    divisions: remainingMatchups.map(function(division) {
      return {
        division: division.division,
        players: division.playerCount,
        totalPossibleUniqueMatchups: division.totalPossibleUniqueMatchups,
        completedUniqueMatchups: division.completedUniqueMatchups,
        remainingUniqueMatchups: division.remainingUniqueMatchups
      };
    })
  };
}

function buildPublicSnapshotStandings_(playersTable, games) {
  const index = buildPublicSnapshotPlayerIndex_(playersTable); const records = {};
  Object.keys(index).forEach(function(key) {
    const player = index[key];
    if (!player.active) return;
    records[key] = {
      player: player.player, displayName: player.displayName, division: player.division,
      games: 0, wins: 0, losses: 0, draws: 0, tp: 0, op: 0, vp: 0, gameIds: {}
    };
  });
  games.filter(isPublicSnapshotCurrentLeagueGame_).forEach(function(game) {
    [[game.player1, 1], [game.player2, 2]].forEach(function(tuple) {
      const record = records[normalizePublicSnapshotIdentity_(tuple[0])];
      if (!record) return;
      const side = tuple[1]; const draw = game.winner === "Draw";
      record.games += 1;
      if (draw) record.draws += 1; else if (game.winner === record.player) record.wins += 1; else record.losses += 1;
      record.tp += side === 1 ? game.player1Tp : game.player2Tp;
      record.op += side === 1 ? game.player1Op : game.player2Op;
      record.vp += side === 1 ? game.player1Vp : game.player2Vp;
      record.gameIds[game.gameId] = true;
    });
  });
  return [CONFIG.DIVISIONS.MAIN_MAN, CONFIG.DIVISIONS.PGA, CONFIG.DIVISIONS.PGB].map(function(division) {
    const rows = Object.keys(records).map(function(key) { return records[key]; })
      .filter(function(record) { return record.division === division; });
    rows.sort(publicSnapshotPlayerSort_); const gameIds = {};
    const standings = rows.map(function(record, index) {
      Object.keys(record.gameIds).forEach(function(id) { gameIds[id] = true; });
      return {
        rank: index + 1, player: record.player, displayName: record.displayName,
        games: record.games, wins: record.wins, losses: record.losses, draws: record.draws,
        tp: record.tp, op: record.op, vp: record.vp
      };
    });
    return {
      eventId: EVENT_ENGINE_DEFAULT_EVENT_ID, division: division, divisionLabel: division,
      players: standings.length, activePlayers: standings.length,
      gamesPlayed: Object.keys(gameIds).length, standings: standings
    };
  });
}

function buildPublicSnapshotArmyLists_(readModel) {
  return (readModel && Array.isArray(readModel.lists) ? readModel.lists : []).map(function(list) {
    return {
      id: String(list.id || ""), gameId: Number(list.gameId) || 0,
      player: String(list.player || "").trim(),
      playerDisplayName: String(list.playerDisplayName || list.player || "").trim(),
      faction: String(list.faction || "").trim(), sectorial: String(list.sectorial || "").trim(),
      mission: String(list.mission || "").trim(), eventId: String(list.eventId || "").trim(),
      eventName: String(list.eventName || list.event || "").trim(),
      gameType: String(list.gameType || list.source || "").trim(),
      date: String(list.date || list.submissionDate || ""),
      submissionDate: String(list.submissionDate || list.date || ""),
      opponent: String(list.opponent || "").trim(),
      opponentDisplayName: String(list.opponentDisplayName || list.opponent || "").trim(),
      result: String(list.result || "").trim(), armyName: String(list.armyName || "").trim(),
      armyLink: buildPublicSnapshotArmyLink_(list.armyLink, list.armyCode), score: Number(list.score) || 0,
      battleReportPath: String(list.battleReportPath || "").trim(), approved: list.approved !== false
    };
  }).filter(function(list) { return list.id && list.player; });
}

function buildPublicSnapshotArmyIntelligence_(readModel) {
  if (!readModel) return {
    summary: [{ available: false, decodedLists: 0, pendingLists: 0, failedLists: 0, options: [] }],
    detail: []
  };
  const publicSummary = buildArmyIntelligencePublicSummaryProjection(readModel);
  const summary = [{
    available: true, decodedLists: Number(publicSummary.decodedLists) || 0,
    pendingLists: Number(publicSummary.pendingLists) || 0,
    failedLists: Number(publicSummary.failedLists) || 0,
    options: (publicSummary.options || []).map(String)
  }];
  const detail = (publicSummary.options || []).map(function(option) {
    const source = buildArmyIntelligencePublicFactionProjection(readModel, option);
    return {
      faction: String(source.faction || option),
      lists: (source.lists || []).map(function(list) {
        const decoded = list.decoded || {};
        return {
          armyListId: String(list.armyListId || ""),
          rosterFingerprint: String(list.armyCodeHash || ""),
          sourceId: String(list.sourceId || ""), sourceType: String(list.sourceType || ""),
          player: String(list.player || ""), date: String(list.date || ""),
          event: String(list.event || ""), gameType: String(list.gameType || ""),
          mission: String(list.mission || ""), opponent: String(list.opponent || ""),
          result: String(list.result || ""), results: (list.results || []).map(String),
          faction: String(decoded.faction || list.faction || ""),
          sectorial: String(decoded.sectorial || list.sectorial || ""),
          status: String(list.status || ""), decodedAt: String(list.decodedAt || ""),
          snapshotKey: String(list.snapshotKey || ""),
          pipelineVersion: String(list.pipelineVersion || decoded.pipelineVersion || ""),
          tacticalSchemaVersion: String(list.tacticalSchemaVersion || decoded.tacticalSchemaVersion || ""),
          decoded: buildPublicSnapshotDecodedArmy_(decoded)
        };
      }),
      armyLists: (source.armyLists || []).map(function(list) {
        return {
          id: String(list.id || ""), player: String(list.player || ""),
          playerDisplayName: String(list.playerDisplayName || list.player || ""),
          faction: String(list.faction || ""), sectorial: String(list.sectorial || ""),
          armyName: String(list.armyName || ""), armyLink: buildPublicSnapshotArmyLink_(list.armyLink, list.armyCode),
          points: Number(list.points) || 0, swc: Number(list.swc) || 0,
          source: String(list.source || ""), submissionDate: String(list.submissionDate || "")
        };
      })
    };
  });
  return { summary: summary, detail: detail };
}

function recordPublicSnapshotArmyUsage_(record, faction, game) {
  const profile = getCanonicalArmyUsageProfile(faction);
  if (!profile) return;
  const key = profile.army;
  const existing = record.armyUsage[key] || {
    army: profile.army,
    parentFaction: profile.parentFaction,
    classification: profile.classification,
    games: 0,
    mostRecentGameDate: "",
    mostRecentGameId: 0
  };
  existing.games += 1;
  if (isPublicSnapshotArmyUsageMoreRecent_(game, existing)) {
    existing.mostRecentGameDate = String(game.date || "");
    existing.mostRecentGameId = Number(game.gameId) || 0;
  }
  record.armyUsage[key] = existing;
}

function isPublicSnapshotArmyUsageMoreRecent_(game, usage) {
  const date = String(game && game.date || "");
  const currentDate = String(usage && usage.mostRecentGameDate || "");
  if (date !== currentDate) return date > currentDate;
  return (Number(game && game.gameId) || 0) > (Number(usage && usage.mostRecentGameId) || 0);
}

function finalizePublicSnapshotArmyUsage_(usageByArmy) {
  const usage = Object.keys(usageByArmy || {}).map(function(key) {
    const value = usageByArmy[key];
    return {
      army: value.army,
      parentFaction: value.parentFaction,
      classification: value.classification,
      games: value.games,
      mostRecentGameDate: value.mostRecentGameDate,
      mostRecentGameId: value.mostRecentGameId,
      tiedForHighestUsage: false
    };
  });
  const highestGames = usage.reduce(function(highest, entry) {
    return Math.max(highest, Number(entry.games) || 0);
  }, 0);
  usage.forEach(function(entry) {
    entry.tiedForHighestUsage = highestGames > 0 && entry.games === highestGames;
  });
  return usage.sort(function(left, right) {
    return right.games - left.games ||
      String(right.mostRecentGameDate).localeCompare(String(left.mostRecentGameDate)) ||
      right.mostRecentGameId - left.mostRecentGameId ||
      left.army.localeCompare(right.army);
  });
}

function resolvePublicSnapshotPreferredArmy_(armyUsage) {
  const usage = (armyUsage || []).filter(function(entry) { return entry.games > 0; });
  if (!usage.length) return "No Army Selected";
  usage.sort(function(left, right) {
    return right.games - left.games ||
      String(right.mostRecentGameDate).localeCompare(String(left.mostRecentGameDate)) ||
      right.mostRecentGameId - left.mostRecentGameId;
  });
  return usage[0].army;
}

// A submitted Infinity Army code is never exposed as a public snapshot field.
// The Corvus Belli list URL is the deliberate public projection used by the
// Explorer; retain a submitted URL when one already exists.
function buildPublicSnapshotArmyLink_(armyLink, armyCode) {
  const existing = String(armyLink || "").trim();
  if (existing) return existing;

  const code = String(armyCode || "").trim();
  if (
    !code ||
    code.indexOf("...") !== -1 ||
    /\s/.test(code) ||
    !/[A-Za-z0-9_%+\/=\-]{24,}/.test(code)
  ) return "";

  try {
    return "https://infinitytheuniverse.com/army/list/" +
      encodeURIComponent(decodeURIComponent(code));
  } catch (error) {
    return "https://infinitytheuniverse.com/army/list/" + encodeURIComponent(code);
  }
}

function buildPublicSnapshotDecodedArmy_(decoded) {
  return {
    decoderVersion: String(decoded.decoderVersion || ""), pipelineVersion: String(decoded.pipelineVersion || ""), tacticalSchemaVersion: String(decoded.tacticalSchemaVersion || ""), enrichment: decoded.enrichment || null, faction: String(decoded.faction || ""),
    sectorial: String(decoded.sectorial || ""), listName: String(decoded.listName || ""),
    totals: {
      combatGroups: Number(decoded.totals && decoded.totals.combatGroups) || 0,
      points: Number(decoded.totals && decoded.totals.points) || 0,
      swc: Number(decoded.totals && decoded.totals.swc) || 0
    },
    orderCounts: {
      regular: Number(decoded.orderCounts && decoded.orderCounts.regular) || 0,
      irregular: Number(decoded.orderCounts && decoded.orderCounts.irregular) || 0,
      impetuous: Number(decoded.orderCounts && decoded.orderCounts.impetuous) || 0,
      lieutenant: Number(decoded.orderCounts && decoded.orderCounts.lieutenant) || 0
    },
    combatGroups: (decoded.combatGroups || []).map(function(group) {
      return {
        combatGroup: Number(group.combatGroup) || 0,
        entries: (group.entries || []).map(function(entry) {
          return {
            combatGroup: Number(entry.combatGroup) || 0, combinedId: String(entry.combinedId || ""),
            profile: String(entry.profile || ""), unit: String(entry.unit || ""),
            bs: entry.bs == null ? null : Number(entry.bs),
            troopType: String(entry.troopType || ""), points: Number(entry.points) || 0,
            swc: Number(entry.swc) || 0, structure: entry.structure == null ? null : Number(entry.structure),
            wounds: entry.wounds == null ? null : Number(entry.wounds),
            chainOfCommand: Boolean(entry.chainOfCommand), doctor: Boolean(entry.doctor),
            engineer: Boolean(entry.engineer), forwardObserver: Boolean(entry.forwardObserver),
            hacker: Boolean(entry.hacker), lieutenant: Boolean(entry.lieutenant),
            specialist: Boolean(entry.specialist), equipment: (entry.equipment || []).map(String),
            orderTypes: (entry.orderTypes || []).map(String), skills: (entry.skills || []).map(String),
            weapons: (entry.weapons || []).map(String),
            weaponProfiles: (entry.weaponProfiles || []).map(function(weapon) {
              return { id: weapon.id == null ? null : Number(weapon.id), name: String(weapon.name || ""), mode: weapon.mode == null ? null : String(weapon.mode), variant: weapon.variant == null ? null : String(weapon.variant), modeResolution: weapon.modeResolution == null ? null : String(weapon.modeResolution), type: weapon.type == null ? "" : String(weapon.type), modifiers: (weapon.modifiers || []).map(String), burst: weapon.burst == null ? null : Number(weapon.burst), burstStatus: String(weapon.burstStatus || "unknown"), source: weapon.source == null ? null : String(weapon.source) };
            }),
            fireteamEligibility: entry.fireteamEligibility
              ? { state: String(entry.fireteamEligibility.state || "unknown"), verified: entry.fireteamEligibility.verified === true, teams: (entry.fireteamEligibility.teams || []).map(String) }
              : null,
            canonicalProfile: entry.canonicalProfile == null ? null : String(entry.canonicalProfile),
            canonicalUnitId: entry.canonicalUnitId == null ? null : Number(entry.canonicalUnitId),
            canonicalOptionId: entry.canonicalOptionId == null ? null : Number(entry.canonicalOptionId),
            canonicalSource: entry.canonicalSource || null
          };
        })
      };
    })
  };
}

function buildPublicSnapshotSchedule_(frozen, standings, events, games, missionCatalog) {
  const operationsRows = frozen.leagueOperationsTable.rows || [];
  const operation = operationsRows.length ? operationsRows[operationsRows.length - 1] : [];
  const requests = (frozen.schedulingTable.rows || []).filter(function(row) { return String(row[0] || "").trim(); })
    .map(function(row) {
      return {
        id: String(row[0] || ""), fromPlayer: String(row[1] || ""), toPlayer: String(row[2] || ""),
        proposedDate: String(row[3] || ""), proposedTime: String(row[4] || ""),
        location: String(row[5] || ""), status: String(row[7] || "Pending"),
        createdAt: String(row[9] || ""), updatedAt: String(row[10] || ""),
        eventId: String(row[11] || EVENT_ENGINE_DEFAULT_EVENT_ID)
      };
    });
  const leagueEvent = (events || []).filter(function(event) { return event.id === EVENT_ENGINE_DEFAULT_EVENT_ID; })[0] || null;
  const remainingMatchups = buildPublicSnapshotRemainingMatchups_(frozen.playersTable, games || []);
  return [{
    eventId: EVENT_ENGINE_DEFAULT_EVENT_ID, eventName: leagueEvent ? leagueEvent.name : "Current League",
    currentSeason: leagueEvent ? leagueEvent.name : "Current League",
    weekNumber: String(operation[0] || ""),
    missions: [
      buildPublicSnapshotLeagueMission_(
        operation[1],
        [operation[2], operation[3]],
        operation[9],
        missionCatalog
      ),
      buildPublicSnapshotLeagueMission_(
        operation[4],
        [operation[5], operation[6]],
        operation[10],
        missionCatalog
      )
    ],
    updatedAt: String(operation[7] || ""),
    divisionProgress: (standings || []).map(function(division) {
      const possible = division.players > 1 ? division.players * (division.players - 1) / 2 : 0;
      return {
        division: division.division, players: division.players, gamesCompleted: division.gamesPlayed,
        gamesRemaining: Math.max(0, possible - division.gamesPlayed),
        completionPercentage: publicSnapshotPercentage_(division.gamesPlayed, possible)
      };
    }),
    remainingMatchups: remainingMatchups,
    requests: requests
  }];
}

function buildPublicSnapshotLeagueMission_(mission, maps, missionGeistId, missionCatalog) {
  const record = {
    mission: String(mission || ""),
    maps: (maps || []).map(function(map) { return String(map || ""); })
  };
  const id = String(missionGeistId || "").trim();
  if (!id) return record;

  record.missionGeistId = id;
  const catalogMission = (missionCatalog && missionCatalog.missions || []).filter(function(item) {
    return String(item && item.id || "").trim() === id;
  })[0];
  if (catalogMission && catalogMission.canonicalUrl)
    record.missionGeistCanonicalUrl = String(catalogMission.canonicalUrl);
  return record;
}

function buildPublicSnapshotHallOfFameStrict_(armyListsReadModel) {
  const registry = buildPlayerRegistry();
  updateRegistryStatistics(registry);
  const displayNames = buildHallOfFameDisplayNameMap(registry);
  const games = getAllRecentGameObjects();
  const achievementsByPlayer = buildHallOfFameAchievementIndex(
    getAllHallOfFameAchievementRecords()
  );
  const armyListCounts = buildHallOfFameArmyListCountIndex(
    Array.isArray(armyListsReadModel.lists) ? armyListsReadModel.lists : []
  );
  const standings = getHallOfFameStandingsFromRegistry(registry, displayNames);
  const context = {
    registry: registry, displayNames: displayNames, games: games,
    achievementsByPlayer: achievementsByPlayer, armyListCounts: armyListCounts,
    standings: standings, seasonHistory: buildSeasonHistoryCards()
  };
  const records = getLeagueRecords(games);
  const careers = buildHallOfFameCareers(standings, context);
  return {
    leaders: {
      tournamentPoints: getHallOfFameLeaders(standings, "tp"),
      objectivePoints: getHallOfFameLeaders(standings, "op"),
      victoryPoints: getHallOfFameLeaders(standings, "vp"),
      wins: getHallOfFameLeaders(standings, "wins"),
      draws: getHallOfFameLeaders(standings, "draws"),
      games: getHallOfFameLeaders(standings, "games")
    },
    records: records,
    careerLeaders: buildHallOfFameCareerLeaders(careers),
    recordBook: buildHallOfFameRecordBook(games, standings, careers, records),
    leagueHistory: buildLeagueHistoryTimeline(standings, records),
    seasonHistory: context.seasonHistory,
    playerCareers: careers.slice(0, HALL_OF_FAME_LIMIT)
  };
}

function buildPublicSnapshotStatistics_(players, games, hallOfFame) {
  const sorted = function(field) {
    return players.slice().sort(function(left, right) { return right[field] - left[field] || left.player.localeCompare(right.player); })
      .slice(0, 10).map(function(player) {
        return {
          division: player.division, player: player.player, displayName: player.displayName,
          rank: player.rank, games: player.games, wins: player.wins, losses: player.losses,
          draws: player.draws, tp: player.tp, op: player.op, vp: player.vp
        };
      });
  };
  const result = {
    leaders: { wins: sorted("wins"), draws: sorted("draws"), games: sorted("games"),
      tournamentPoints: sorted("tp"), objectivePoints: sorted("op"), victoryPoints: sorted("vp") },
    records: buildPublicSnapshotRecords_(games), careerLeaders: {}, recordBook: [],
    leagueHistory: [], seasonHistory: [], playerCareers: []
  };
  if (hallOfFame && typeof hallOfFame === "object") {
    ["careerLeaders", "recordBook", "leagueHistory", "seasonHistory", "playerCareers"].forEach(function(key) {
      if (hallOfFame[key]) result[key] = pickPublicHallOfFameValue_(hallOfFame[key]);
    });
  }
  return [result];
}

function buildPublicSnapshotRecords_(games) {
  const highest = (games || []).slice().sort(function(left, right) {
    const a = String(left.vp || "").split(/[–-]/).reduce(function(sum, value) { return sum + (Number(value) || 0); }, 0);
    const b = String(right.vp || "").split(/[–-]/).reduce(function(sum, value) { return sum + (Number(value) || 0); }, 0);
    return b - a;
  })[0] || null;
  return { highestScoringGame: highest ? { gameId: highest.id, value: highest.vp,
    label: highest.winner + " vs " + highest.loser } : null };
}

function pickPublicHallOfFameValue_(value) {
  if (Array.isArray(value)) return value.map(pickPublicHallOfFameValue_);
  if (!value || typeof value !== "object") return value;
  const allowed = ["achievementPoints", "achievements", "achievementsEarned", "awards", "body",
    "championships", "date", "details", "displayName", "division", "draws", "finalRank", "games",
    "hallOfFameEntries", "holder", "id", "losses", "movement", "op", "player", "promotions",
    "rank", "record", "relegations", "season", "seasons", "seasonsPlayed", "specialAwards", "story",
    "timestamp", "title", "tp", "type", "value", "vp", "winPercentage", "wins"];
  const output = {};
  allowed.forEach(function(key) { if (value[key] !== undefined) output[key] = pickPublicHallOfFameValue_(value[key]); });
  return output;
}

function buildPublicSnapshotCommunity_(frozen) {
  const settings = {}; const settingsColumns = publicSnapshotColumns_(frozen.settingsTable.headers || []);
  (frozen.settingsTable.rows || []).forEach(function(row) {
    const key = publicSnapshotCell_(row, settingsColumns, ["key"]);
    if (["currentSeason", "joinCommunityFormUrl", "discordInvite", "discordServerName",
      "top40GameSubmissionFormUrl"].indexOf(key) !== -1)
      settings[key] = publicSnapshotCell_(row, settingsColumns, ["value"]);
  });
  const streams = buildPublicSnapshotRows_(frozen.streamsTable, {
    date: ["date"], division: ["division"], mission: ["mission"], player1: ["player 1"],
    player1Faction: ["player 1 faction"], player2: ["player 2"], player2Faction: ["player 2 faction"],
    youtubeUrl: ["youtube url"], featured: ["featured"], title: ["stream title"], streamer: ["streamer"],
    platform: ["platform"], description: ["description"], thumbnailUrl: ["thumbnail url"],
    active: ["active"], gameId: ["battle report id"], streamType: ["stream type"]
  }).filter(function(stream) { return stream.youtubeUrl && String(stream.active).toLowerCase() !== "false"; });
  const news = buildPublicSnapshotRows_(frozen.newsTable, {
    id: ["id"], title: ["title"], body: ["body"], timestamp: ["date", "timestamp"],
    type: ["type"], link: ["link"], relatedPlayer: ["related player"],
    relatedFaction: ["related faction"], relatedMission: ["related mission"]
  }).filter(function(item) { return item.title && item.body; });
  const timeline = buildPublicSnapshotRows_(frozen.timelineTable, {
    id: ["id"], title: ["title"], body: ["body"], timestamp: ["timestamp", "date"],
    type: ["type"], link: ["link"], relatedPlayer: ["related player"],
    relatedFaction: ["related faction"], relatedMission: ["related mission"]
  }).filter(function(item) { return item.title || item.body; });
  return [{ settings: settings, streams: streams, news: news, timeline: timeline, notifications: [] }];
}

function buildPublicSnapshotRows_(table, shape) {
  const columns = publicSnapshotColumns_(table.headers || []);
  return (table.rows || []).map(function(row) {
    const output = {};
    Object.keys(shape).forEach(function(key) { output[key] = publicSnapshotCell_(row, columns, shape[key]); });
    return output;
  });
}

function stablePublicSnapshotJson_(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stablePublicSnapshotJson_).join(",") + "]";
  return "{" + Object.keys(value).sort().map(function(key) {
    return JSON.stringify(key) + ":" + stablePublicSnapshotJson_(value[key]);
  }).join(",") + "}";
}

function sha256PublicSnapshotText_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(function(value) { return (value + 256).toString(16).slice(-2); }).join("");
}

function utf8PublicSnapshotBytes_(text) {
  return Utilities.newBlob(text).getBytes().length;
}

// Internal Drive storage only. Keep publication bytes and legacy reads unchanged.
function snapshotStoredText_(folder, name, value, text) {
  if (name !== 'army-intelligence-detail.json' || !Array.isArray(value.data)) return text;
  try {
    const data = stablePublicSnapshotJson_(value.data);
    const digest = sha256PublicSnapshotText_(data);
    const root = folder.getParents().next();
    const key = 'army-detail-' + digest + '.json.gz';
    const matches = root.getFilesByName(key);
    if (!matches.hasNext()) {
      const packed = Utilities.gzip(Utilities.newBlob(data, 'application/json', 'detail.json'), key);
      root.createFile(packed);
    }
    const ref = JSON.stringify({storage:'army-gzip-v1',digest:digest,snapshotId:value.snapshotId,
      schemaVersion:value.schemaVersion,sourceCutoff:value.sourceCutoff});
    if (snapshotExpandText_(root, ref) === text) return ref;
  } catch (e) { console.warn('Using self-contained army export'); }
  return text;
}

function snapshotExpandText_(root, text) {
  if (!text.startsWith('{"storage":"army-gzip-v1",')) return text;
  const ref = JSON.parse(text);
  if (!/^[a-f0-9]{64}$/.test(ref.digest)) throw Error('Invalid army digest');
  const it = root.getFilesByName('army-detail-' + ref.digest + '.json.gz');
  if (!it.hasNext()) throw Error('Missing army archive');
  const data = Utilities.ungzip(it.next().getBlob()).getDataAsString('UTF-8');
  if (sha256PublicSnapshotText_(data) !== ref.digest) throw Error('Army archive checksum mismatch');
  return '{"data":' + data + ',"schemaVersion":' + JSON.stringify(ref.schemaVersion) +
    ',"snapshotId":' + JSON.stringify(ref.snapshotId) + ',"sourceCutoff":' + JSON.stringify(ref.sourceCutoff) + '}';
}

function snapshotReadText_(file) {
  const raw = file.getBlob().getDataAsString('UTF-8');
  if (!raw.startsWith('{"storage":"army-gzip-v1",')) return raw;
  return snapshotExpandText_(file.getParents().next().getParents().next(),raw);
}

function writePublicSnapshotFile_(folder, name, value) {
  const text = stablePublicSnapshotJson_(value);
  const file = folder.createFile(name, snapshotStoredText_(folder, name, value, text), MimeType.PLAIN_TEXT);
  const reference = {
    file: name, fileId: file.getId(), byteCount: utf8PublicSnapshotBytes_(text),
    sha256: sha256PublicSnapshotText_(text)
  };
  validatePublicSnapshotFile_(reference.fileId, value.snapshotId, value.sourceCutoff, name === "snapshot.json", name);
  const persisted = snapshotReadText_(DriveApp.getFileById(reference.fileId));
  if (reference.sha256 !== sha256PublicSnapshotText_(persisted) ||
      reference.byteCount !== utf8PublicSnapshotBytes_(persisted))
    throw new Error("Public snapshot read-back mismatch: " + name);
  return reference;
}

function validatePublicSnapshotFile_(fileId, snapshotId, sourceCutoff, metadata, filename) {
  const text = snapshotReadText_(DriveApp.getFileById(fileId));
  let value = null;
  try { value = JSON.parse(text); } catch (error) { throw new Error("Public snapshot JSON is invalid."); }
  if (!value || value.snapshotId !== snapshotId || value.sourceCutoff !== sourceCutoff)
    throw new Error("Public snapshot metadata mismatch.");
  if (!metadata && !Array.isArray(value.data)) {
    if (filename === "mission-catalog.json") validateMissionGeistCatalog_(value.data);
    else if (filename === "top-40-registrations.json")
      validatePublicSnapshotTop40Registrations_(value.data, sourceCutoff);
    else throw new Error("Public snapshot data file is invalid.");
  }
  assertPublicSnapshotSafe_(value, "snapshot", filename);
}

function assertPublicSnapshotSafe_(value, path, filename) {
  if (!value || typeof value !== "object") return;
  Object.keys(value).forEach(function(key) {
    const normalized = key.replace(/[^a-z0-9]/gi, "").toLowerCase();
    const missionGeistRightsAuthor = filename === "mission-catalog.json" &&
      key === "author" && typeof value[key] === "string" &&
      /^snapshot\.data\.missions\.\d+\.rights\.author$/.test(path + "." + key);
    ["armycode", "auth", "commissioner", "credential", "email", "password",
      "privatenote", "secret", "session", "token", "webhook"].forEach(function(forbidden) {
      if (!missionGeistRightsAuthor && normalized.indexOf(forbidden) !== -1)
        throw new Error("Public snapshot contains forbidden key at " + path + "." + key);
    });
    assertPublicSnapshotSafe_(value[key], path + "." + key, filename);
  });
}

function validatePublicSnapshotV1_(snapshotId, sourceCutoff, datasets, files, gameContext) {
  ["players", "games", "events", "missions", "mission-catalog", "factions", "standings", "army-lists",
    "army-intelligence-summary", "army-intelligence-detail", "schedule", "statistics",
    "community", "top-40-registrations"].forEach(function(name) {
    if (!files[name]) throw new Error("Required public snapshot file is missing: " + name);
    validatePublicSnapshotFile_(files[name].fileId, snapshotId, sourceCutoff, false, name + ".json");
  });
  validatePublicSnapshotDatasets_(datasets, gameContext);
}

function calculatePublicSnapshotLeagueRecord_(games, player) {
  return (games || []).filter(isPublicSnapshotCurrentLeagueGame_).reduce(function(record, game) {
    let side = 0;
    if (game.player1 === player) side = 1;
    else if (game.player2 === player) side = 2;
    if (!side) return record;
    const draw = game.winner === "Draw";
    record.games += 1;
    if (draw) record.draws += 1;
    else if (game.winner === player) record.wins += 1;
    else record.losses += 1;
    record.tp += side === 1 ? game.player1Tp : game.player2Tp;
    record.op += side === 1 ? game.player1Op : game.player2Op;
    record.vp += side === 1 ? game.player1Vp : game.player2Vp;
    return record;
  }, { games: 0, wins: 0, losses: 0, draws: 0, tp: 0, op: 0, vp: 0 });
}

function validatePublicSnapshotArmyUsage_(players, publicGames, gameContext) {
  const expectedByPlayer = {};
  (gameContext || []).forEach(function(game) {
    const publicGame = (publicGames || []).filter(function(value) {
      return String(value.id) === String(game.gameId);
    })[0];
    if (!publicGame) throw new Error("Public snapshot Army Usage game is missing: " + game.gameId);
    ["player1", "player1DisplayName", "player1Faction", "player2", "player2DisplayName", "player2Faction"].forEach(function(field) {
      if (String(publicGame[field] || "") !== String(game[field] || ""))
        throw new Error("Public snapshot game side does not match canonical history: " + game.gameId + " " + field);
    });
    [[game.player1, game.player1Faction], [game.player2, game.player2Faction]].forEach(function(side) {
      const player = String(side[0] || "").trim();
      const key = normalizePublicSnapshotIdentity_(player);
      if (!key) return;
      if (!expectedByPlayer[key]) expectedByPlayer[key] = { games: 0, armyUsage: {} };
      expectedByPlayer[key].games += 1;
      recordPublicSnapshotArmyUsage_(expectedByPlayer[key], side[1], game);
    });
  });
  (players || []).forEach(function(player) {
    const key = normalizePublicSnapshotIdentity_(player.player);
    const expected = expectedByPlayer[key] || { games: 0, armyUsage: {} };
    const usage = finalizePublicSnapshotArmyUsage_(expected.armyUsage);
    if (Number(player.games) !== expected.games)
      throw new Error("Public snapshot Player game total does not match canonical history: " + player.player);
    if (stablePublicSnapshotJson_(player.armyUsage || []) !== stablePublicSnapshotJson_(usage))
      throw new Error("Public snapshot Player Army Usage does not match canonical history: " + player.player);
    if (String(player.preferredArmy || "") !== resolvePublicSnapshotPreferredArmy_(usage))
      throw new Error("Public snapshot Player preferred Army does not match canonical history: " + player.player);
  });
}

function validatePublicSnapshotDatasets_(datasets, gameContext) {
  validateMissionGeistCatalog_(datasets["mission-catalog"]);
  validatePublicSnapshotTop40Registrations_(datasets["top-40-registrations"]);
  const gameIds = {};
  datasets.games.forEach(function(game) {
    if (gameIds[game.id]) throw new Error("Public snapshot contains duplicate Game ID: " + game.id);
    gameIds[game.id] = true;
  });
  if (!datasets.games.length || !datasets.players.length || datasets.standings.length !== 3)
    throw new Error("Public snapshot counts are not sane.");
  if (!Array.isArray(datasets.schedule) || datasets.schedule.length !== 1)
    throw new Error("Public snapshot schedule dataset is not sane.");
  validatePublicSnapshotRemainingMatchups_(datasets.schedule[0].remainingMatchups);
  [CONFIG.DIVISIONS.MAIN_MAN, CONFIG.DIVISIONS.PGA, CONFIG.DIVISIONS.PGB].forEach(function(division) {
    if (!datasets.standings.some(function(row) { return row.division === division; }))
      throw new Error("Public snapshot standings division is missing: " + division);
  });
  const game73 = datasets.games.filter(function(game) {
    return String(game.winnerArmyListId) === "3296098999" &&
      String(game.loserArmyListId) === "4483300877";
  });
  const canonicalGame73 = (gameContext || []).filter(function(game) {
    const winnerIsPlayer1 = game.winner === game.player1;
    const winnerArmyListId = winnerIsPlayer1 ? game.player1ArmyListId : game.player2ArmyListId;
    const loserArmyListId = winnerIsPlayer1 ? game.player2ArmyListId : game.player1ArmyListId;
    return String(winnerArmyListId) === "3296098999" && String(loserArmyListId) === "4483300877";
  });
  if (game73.length !== 1 || game73[0].winner !== "Lobo" || game73[0].loser !== "Nighthawkmk2" ||
      game73[0].mission !== "Dead Man's Switch" || canonicalGame73.length !== 1 ||
      game73[0].winnerArmyListId !== "3296098999" || game73[0].loserArmyListId !== "4483300877")
    throw new Error("Public snapshot Game 73 acceptance fixture failed.");
  const canonicalGame73WinnerIsPlayer1 = canonicalGame73[0].winner === canonicalGame73[0].player1;
  ["tp", "op", "vp"].forEach(function(field) {
    const prefix = field === "tp" ? "Tp" : field === "op" ? "Op" : "Vp";
    const expected = publicSnapshotScore_(
      canonicalGame73[0]["player1" + prefix],
      canonicalGame73[0]["player2" + prefix],
      canonicalGame73WinnerIsPlayer1,
      false
    );
    if (game73[0][field] !== expected)
      throw new Error("Public snapshot Game 73 score does not match canonical history: " + field);
  });
  ["3296098999", "4483300877", "4113389343"].forEach(function(id) {
    if (!datasets["army-lists"].some(function(list) { return String(list.id) === id; }))
      throw new Error("Public snapshot Army List fixture is missing: " + id);
  });
  const main = datasets.standings.filter(function(row) { return row.division === CONFIG.DIVISIONS.MAIN_MAN; })[0];
  const lobo = main && main.standings.filter(function(row) { return row.player === "Lobo"; })[0];
  const nighthawkmk2 = main && main.standings.filter(function(row) {
    return row.player === "Nighthawkmk2";
  })[0];
  [["Lobo", lobo], ["Nighthawkmk2", nighthawkmk2]].forEach(function(tuple) {
    const expected = calculatePublicSnapshotLeagueRecord_(gameContext, tuple[0]);
    const actual = tuple[1];
    if (!actual || ["games", "wins", "losses", "draws", "tp", "op", "vp"].some(function(field) {
      return actual[field] !== expected[field];
    })) throw new Error("Public snapshot standings acceptance failed: " + tuple[0]);
  });
  validatePublicSnapshotArmyUsage_(datasets.players, datasets.games, gameContext);
  Object.keys(datasets).forEach(function(name) {
    assertPublicSnapshotSafe_({ data: datasets[name] }, "snapshot", name + ".json");
  });
  if (stablePublicSnapshotJson_(datasets.games).toLowerCase().indexOf("armycode") !== -1)
    throw new Error("Public snapshot Games contain raw Army Codes.");
}

function validatePublicSnapshotTop40Registrations_(registration, sourceCutoff) {
  if (!registration || !Array.isArray(registration.players))
    throw new Error("Public Top 40 registration snapshot is invalid.");
  if (!registration.generatedAt || Number.isNaN(new Date(registration.generatedAt).getTime()))
    throw new Error("Public Top 40 registration generation timestamp is invalid.");
  if (sourceCutoff && registration.generatedAt !== sourceCutoff)
    throw new Error("Public Top 40 registration timestamp does not match the snapshot cutoff.");
  const seen = {};
  registration.players.forEach(function(player, index) {
    const name = String(player && player.name || "");
    const normalized = name.toLowerCase();
    if (!name || name !== name.trim() || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name) ||
        player.position !== index + 1 || Object.keys(player).sort().join(",") !== "name,position" ||
        seen[normalized])
      throw new Error("Public Top 40 registration player is invalid.");
    seen[normalized] = true;
  });
  if (Object.keys(registration).sort().join(",") !== "generatedAt,players")
    throw new Error("Public Top 40 registration snapshot contains unexpected fields.");
}
// Verify the latest production payload without updating any published pointer.
function verifyArmySnapshotStorage() {
  const props = PropertiesService.getScriptProperties();
  const root = DriveApp.getFolderById(props.getProperty(PUBLIC_SNAPSHOT_V1_ROOT_PROPERTY));
  const id = props.getProperty(PUBLIC_SNAPSHOT_V1_LAST_VALIDATED_PROPERTY);
  const folder = root.getFoldersByName(id).next();
  const name = 'army-intelligence-detail.json';
  const source = folder.getFilesByName(name).next();
  const text = snapshotReadText_(source);
  const value = JSON.parse(text);
  if (value.snapshotId !== id) throw Error('Unexpected snapshot');
  const ref = snapshotStoredText_(folder,name,value,text);
  if (ref === text || snapshotExpandText_(root,ref) !== text) throw Error('Round trip failed');
  const archive = root.getFilesByName('army-detail-' + JSON.parse(ref).digest + '.json.gz').next();
  console.log(JSON.stringify({id,originalBytes:utf8PublicSnapshotBytes_(text),packedBytes:archive.getSize(),
    referenceBytes:utf8PublicSnapshotBytes_(ref),alreadyShared:source.getSize() === utf8PublicSnapshotBytes_(ref)}));
}
