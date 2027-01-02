
function handleLoboFormSubmit(e) {
  if (!e || !e.range || !e.namedValues) throw new Error("A spreadsheet form-submit event is required.");
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sourceSheet = e.range.getSheet();
    const formType = lifResolveFormType_(sourceSheet);
    const responseKey = sourceSheet.getSheetId() + ":" + e.range.getRow();
    const target = SpreadsheetApp.openById(lifRequireProperty_(LIF_FORMS.PROPERTIES.TARGET_SPREADSHEET_ID));
    const log = lifEnsureImportLog_(target);

    if (formType === LIF_FORMS.TYPES.JOIN) {
      lifImportCommunityPlayer_(e, log, responseKey);
      return;
    }

    const namedValues = formType === LIF_FORMS.TYPES.CASUAL || formType === LIF_FORMS.TYPES.TOP40
      ? lifBuildCasualNamedValuesFromResponseRow_(e)
      : e.namedValues;
    // Native Date cells preserve the exact report instant regardless of the
    // form's display locale or any delay before the import trigger runs.
    const responseTimestamp = String((namedValues["LLH Game Code"] || [""])[0] || "").trim()
      ? sourceSheet.getRange(e.range.getRow(), 1).getValue()
      : e.values && e.values[0];
    if (formType === LIF_FORMS.TYPES.TOP40) {
      importTop40FormSubmission_(namedValues, responseTimestamp, responseKey, log, target, e.range.getRow());
      return;
    }
    if (formType === LIF_FORMS.TYPES.LEAGUE && season2IsCurrentLeagueForm_(target,namedValues)) {
      lifImportScheduledLeague_(sourceSheet,e.range.getRow(),target,log,responseKey);
      return;
    }
    const command = createSubmissionCommand({
      source: "google-form",
      workflow: formType,
      namedValues: namedValues,
      timestamp: responseTimestamp,
      targetSpreadsheet: target,
      importLog: log,
      responseKey: responseKey
    });

    submitCanonicalGame(command);
  } finally {
    lock.releaseLock();
  }
}

function lifResolveFormType_(sheet) {
  const url = String(sheet.getFormUrl() || "");
  const sheetName = String(sheet.getName() || "").trim();
  const props = lifGetProperties_();
  const mappings = [
    [LIF_FORMS.PROPERTIES.LEAGUE_FORM_ID, LIF_FORMS.TYPES.LEAGUE],
    [LIF_FORMS.PROPERTIES.TEAM_FORM_ID, LIF_FORMS.TYPES.TEAM],
    [LIF_FORMS.PROPERTIES.CASUAL_FORM_ID, LIF_FORMS.TYPES.CASUAL],
    [LIF_FORMS.PROPERTIES.TOP40_FORM_ID, LIF_FORMS.TYPES.TOP40],
    [LIF_FORMS.PROPERTIES.JOIN_FORM_ID, LIF_FORMS.TYPES.JOIN]
  ];
  for (let i = 0; i < mappings.length; i += 1) {
    const id = props.getProperty(mappings[i][0]);
    if (id && url.indexOf(id) >= 0) return mappings[i][1];
  }
  if (sheetName === LIF_FORMS.TARGET_SHEET) return LIF_FORMS.TYPES.LEAGUE;
  if (sheetName === "Form Responses 15") return LIF_FORMS.TYPES.TEAM;
  throw new Error("The response sheet is not linked to an installed Lobo form.");
}

function lifImportCommunityPlayer_(e, log, responseKey) {
  if (lifWasImported_(log, responseKey))
    return;

  const values = e.namedValues || {};
  const handle = String(
    (values[LIF_FORMS.FIELDS.PLAYER_HANDLE] || [""])[0] || ""
  ).trim();
  const result = createCanonicalPlayer(handle);

  lifWriteImportLog_(
    log,
    responseKey,
    LIF_FORMS.TYPES.JOIN,
    result.row || "",
    result.duplicate ? "Duplicate" : "Imported",
    result.duplicate
      ? "Canonical Player already exists; no changes were made."
      : "Canonical Player created."
  );

  if (!result.duplicate && typeof refreshCasualSubmissionForm === "function") {
    try {
      refreshCasualSubmissionForm();
    }
    catch (err) {
      const safeMessage = "Casual Form player synchronization failed: " + String(err && err.message || err || "Unknown error");
      lifWriteImportLog_(
        log,
        responseKey + ":casual-form-sync",
        LIF_FORMS.TYPES.CASUAL,
        result.row || "",
        "Sync Failed",
        safeMessage
      );
      Logger.log(safeMessage);
    }
  }
}

function lifBuildCasualNamedValuesFromResponseRow_(e) {
  const sheet = e.range.getSheet();
  const lastColumn = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0];
  const values = sheet.getRange(e.range.getRow(), 1, 1, lastColumn).getDisplayValues()[0];
  return lifCollapseCasualResponseColumns_(headers, values);
}

function lifCollapseCasualResponseColumns_(headers, values) {
  const grouped = {};
  (headers || []).forEach(function(header, index) {
    const title = String(header || "").trim();
    if (!title) return;
    const value = String((values || [])[index] || "").trim();
    if (!grouped[title]) grouped[title] = [];
    if (value && grouped[title].indexOf(value) < 0) grouped[title].push(value);
  });
  const namedValues = {};
  Object.keys(grouped).forEach(function(title) {
    if (grouped[title].length > 1) {
      throw new Error("Casual response has conflicting values for duplicate header: " + title + ".");
    }
    namedValues[title] = [grouped[title][0] || ""];
  });
  return namedValues;
}

function lifReadSubmission_(named, formType, timestamp, targetSpreadsheet, season2Reviewed) {
  const f = LIF_FORMS.FIELDS;
  const get = function(title) { return String((named[title] || [""])[0] || "").trim(); };
  const selectedPlayer = get(f.PLAYER);
  const reviewedDraw = season2Reviewed === true ? season2ReadApprovedDraw_(targetSpreadsheet,true) : null;
  const reviewedPlayer = reviewedDraw ? season2ResolvePlayer_(reviewedDraw,selectedPlayer) : null;
  const leagueContext = formType === LIF_FORMS.TYPES.LEAGUE
    ? reviewedPlayer ? {eventId:"event-league-season-2",player:reviewedPlayer.name,division:SEASON2_DIVISION_NAMES_[reviewedPlayer.parent]} : lifResolveLeagueImportContext_(targetSpreadsheet, selectedPlayer)
    : null;
  const teamTournamentContext = formType === LIF_FORMS.TYPES.TEAM
    ? lifResolveTeamTournamentImportContext_(targetSpreadsheet, selectedPlayer)
    : null;
  return {
    timestamp: timestamp || new Date(), formType: formType,
    eventId: formType === LIF_FORMS.TYPES.CASUAL ? "" : leagueContext ? leagueContext.eventId : teamTournamentContext ? teamTournamentContext.eventId : "",
    division: formType === LIF_FORMS.TYPES.CASUAL ? "Casual" : leagueContext ? leagueContext.division : get(f.DIVISION) || "Team Tournament",
    round: get(f.ROUND), team: get(f.TEAM) || get("Your Team"), opponentTeam: get(f.OPPONENT_TEAM),
    mission: get(f.MISSION), player: leagueContext ? leagueContext.player : teamTournamentContext ? teamTournamentContext.player : selectedPlayer, opponent: get(f.OPPONENT),
    playerFaction: get(f.PLAYER_FACTION), opponentFaction: get(f.OPPONENT_FACTION),
    playerArmyCode: lifNormalizeArmyCode_(get(f.PLAYER_ARMY_CODE)),
    opponentArmyCode: lifNormalizeArmyCode_(get(f.OPPONENT_ARMY_CODE)),
    listExchangeCode: get("LLH Game Code"),
    playerTp: get(f.PLAYER_TP), opponentTp: get(f.OPPONENT_TP),
    playerOp: get(f.PLAYER_OP), opponentOp: get(f.OPPONENT_OP),
    playerVp: get(f.PLAYER_VP), opponentVp: get(f.OPPONENT_VP),
    gameResult: get(f.GAME_RESULT), firstTurn: get(f.FIRST_TURN),
    bestMoment: get(f.BEST_MOMENT), notes: get(f.NOTES),
    mapSlug: get(f.WORKSHOP_MAP) ? reviewedDraw ? season2MapByReportLabel_(reviewedDraw,get(f.WORKSHOP_MAP)) : lifWorkshopMapSlug_(formType,get(f.WORKSHOP_MAP)) : "",
    mapRating: get(f.MAP_RATING)
  };
}

function lifResolveTeamTournamentImportContext_(spreadsheet, selectedPlayer) {
  if (!spreadsheet) throw new Error("The target portal spreadsheet is required for Team Tournament imports.");
  const tournamentOptions = lifGetTeamTournamentFormOptions_();
  const selectedKey = lifNormalize_(selectedPlayer);
  const registeredPlayer = tournamentOptions.players
    .filter(function(player) {
      return lifNormalize_(player) === selectedKey;
    })[0];
  if (!registeredPlayer) throw new Error("Selected Player is not registered in the active Team Tournament.");
  return {
    eventId: tournamentOptions.eventId,
    player: String(registeredPlayer).trim()
  };
}

function lifResolveActiveTeamTournamentEventId_(spreadsheet) {
  if (!spreadsheet) throw new Error("The target portal spreadsheet is required to resolve the active Team Tournament.");
  const events = lifReadSheetObjects_(spreadsheet, "Events").filter(function(event) {
    return lifNormalize_(event["Type"]) === "team tournament" && lifLeagueRowIsActive_(event);
  });
  const current = events.filter(function(event) {
    return lifNormalize_(event["Status"]) === "current active event" ||
      lifNormalize_(event["Status"]) === "active" ||
      lifNormalize_(event["Lifecycle Stage"]) === "active";
  });
  if (current.length === 1) return String(current[0]["ID"] || "").trim();
  if (current.length > 1) throw new Error("Multiple active Team Tournament events were found.");
  const defaultId = typeof EVENT_ENGINE_DEFAULT_TEAM_TOURNAMENT_ID === "undefined"
    ? ""
    : String(EVENT_ENGINE_DEFAULT_TEAM_TOURNAMENT_ID || "").trim();
  const configured = events.filter(function(event) {
    return defaultId && String(event["ID"] || "").trim() === defaultId;
  });
  if (configured.length === 1) return defaultId;
  if (events.length === 1) return String(events[0]["ID"] || "").trim();
  if (!events.length) throw new Error("No active Team Tournament event was found.");
  throw new Error("Multiple Team Tournament events are active; the current event is ambiguous.");
}

function lifResolveLeagueImportContext_(spreadsheet, selectedPlayer) {
  if (!spreadsheet) throw new Error("The target portal spreadsheet is required for League imports.");
  const players = lifReadSheetObjects_(spreadsheet, "Players");
  const selectedKey = lifNormalize_(selectedPlayer);
  const player = players.filter(function(row) {
    return lifNormalize_(row["Player"]) === selectedKey || lifNormalize_(row["Display Name"]) === selectedKey;
  })[0];
  if (!player) throw new Error("Selected Player was not found in the Players sheet.");
  const canonicalPlayer = String(player["Player"] || selectedPlayer).trim();
  const displayName = String(player["Display Name"] || canonicalPlayer).trim();
  const playerKeys = [lifNormalize_(canonicalPlayer), lifNormalize_(displayName)];
  const activeLeagueEvents = {};
  lifReadSheetObjects_(spreadsheet, "Events").forEach(function(event) {
    if (lifNormalize_(event["Type"]) === "league" && lifLeagueRowIsActive_(event)) {
      const eventId = String(event["ID"] || "").trim();
      if (eventId) activeLeagueEvents[eventId] = true;
    }
  });
  const registrations = lifReadSheetObjects_(spreadsheet, "Event Participants").filter(function(registration) {
    const eventId = String(registration["Event ID"] || "").trim();
    const registrationKey = lifNormalize_(registration["Player"] || registration["Display Name"]);
    return activeLeagueEvents[eventId] && playerKeys.indexOf(registrationKey) >= 0 && lifLeagueRowIsActive_(registration);
  });
  if (!registrations.length) throw new Error("Selected Player has no current active League registration.");
  let registration = registrations.filter(function(row) {
    return String(row["Event ID"] || "").trim() === "event-current-league";
  })[0];
  if (!registration && registrations.length === 1) registration = registrations[0];
  if (!registration) throw new Error("Selected Player has multiple active League registrations; the current event is ambiguous.");
  const division = String(registration["Notes"] || player["Division"] || "").trim();
  if (!division) throw new Error("Selected Player has no League division in portal data.");
  return { eventId: String(registration["Event ID"] || "").trim(), division: division, player: canonicalPlayer };
}

function lifReadSheetObjects_(spreadsheet, sheetName) {
  const sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) throw new Error(sheetName + " sheet not found.");
  const values = sheet.getDataRange().getDisplayValues();
  if (!values.length) return [];
  const headers = values[0].map(function(value) { return String(value || "").trim(); });
  return values.slice(1).map(function(row) {
    const object = {};
    headers.forEach(function(header, index) { if (header) object[header] = row[index]; });
    return object;
  });
}

function lifLeagueRowIsActive_(row) {
  const terminal = { archived: true, canceled: true, cancelled: true, complete: true, completed: true, deleted: true, inactive: true, rejected: true, retired: true, withdrawn: true };
  return !terminal[lifNormalize_(row["Status"])] && !terminal[lifNormalize_(row["Lifecycle Stage"])] && lifNormalize_(row["Archive"]) !== "archived";
}

function lifResolveCanonicalFirstTurn_(submission) {
  const firstTurn = String(submission.firstTurn || "").trim();
  const normalized = lifNormalize_(firstTurn);
  if (normalized === "player" || normalized === lifNormalize_(submission.player)) {
    return String(submission.player || "").trim();
  }
  if (normalized === "opponent" || normalized === lifNormalize_(submission.opponent)) {
    return String(submission.opponent || "").trim();
  }
  return firstTurn;
}

function lifEnsureCanonicalSheet_(spreadsheet) {
  let sheet = spreadsheet.getSheetByName(LIF_FORMS.TARGET_SHEET);
  if (!sheet) sheet = spreadsheet.insertSheet(LIF_FORMS.TARGET_SHEET);
  if (sheet.getLastRow() === 0) sheet.appendRow(LIF_FORMS.CANONICAL_HEADERS.slice());
  const headers = sheet.getRange(1, 1, 1, LIF_FORMS.CANONICAL_HEADERS.length).getValues()[0];
  LIF_FORMS.CANONICAL_HEADERS.forEach(function(header, index) {
    if (!String(headers[index] || "").trim()) sheet.getRange(1, index + 1).setValue(header);
  });
  return sheet;
}

function lifEnsureImportLog_(spreadsheet) {
  let sheet = spreadsheet.getSheetByName(LIF_FORMS.IMPORT_LOG_SHEET);
  if (!sheet) sheet = spreadsheet.insertSheet(LIF_FORMS.IMPORT_LOG_SHEET);
  if (sheet.getLastRow() === 0) sheet.appendRow(LIF_FORMS.IMPORT_LOG_HEADERS.slice());
  return sheet;
}

function lifWasImported_(log, key) {
  if (log.getLastRow() < 2) return false;
  return log.getRange(2, 1, log.getLastRow() - 1, LIF_FORMS.IMPORT_LOG_HEADERS.length).getDisplayValues()
    .some(function(row) {
      return row[0] === key && (row[4] === "Imported" || row[4] === "Duplicate" ||
        (row[4] === "Rebuild Failed" && Number(row[3]) >= 2));
    });
}

function lifWriteImportLog_(log, key, type, row, status, message) {
  log.appendRow([key, type, new Date(), row, status, message]);
}

// The installable trigger already owns the game pipeline lock. Never take
// approval, account identity or a fixture ID from a free-text form field.
function lifSeason2ReporterMatches_(ss, player, email) {
  const key = season2Key_(player), address = season2Key_(email);
  if (!address || !key) return false;
  const sources = [
    ["Users", "Display Name", "Google Email"],
    ["Players", "Player", "Google Email"],
    ["Event Participants", "Player", "Email"],
    ["Form Responses 2", "What is your Lobo Portal User Name?", "What is your email address?"]
  ];
  for (const [sheet, name, field] of sources) {
    if (!ss.getSheetByName(sheet)) continue;
    const records = lifReadSheetObjects_(ss, sheet).filter(r =>
      sheet !== "Event Participants" || r["Event ID"] === SEASON2_EVENT_ID_);
    const matches = records.filter(r => season2Key_(r[name]) === key);
    if (sheet === "Users" && matches.some(r => season2Key_(r.Enabled) !== "true")) return false;
    if (records.some(r => season2Key_(r[field]) === address && season2Key_(r[name]) !== key)) return false;
    const addresses = new Set(matches.map(r => season2Key_(r[field])).filter(Boolean));
    if (addresses.size) return addresses.size === 1 && addresses.has(address);
  }
  return false;
}

function lifImportScheduledLeague_(sheet, row, target, log, responseKey) {
  if (lifWasImported_(log, responseKey)) return;
  const type = LIF_FORMS.TYPES.LEAGUE;
  const width = sheet.getLastColumn();
  const headers = sheet.getRange(1,1,1,width).getDisplayValues()[0];
  const dateColumn = headers.indexOf("Played Date");
  const range = sheet.getRange(row,1,1,width);
  let reason = "Missing or ambiguous report fields";
  const hold = () => {
    const status = season2HoldLeagueForm_(log,responseKey);
    const last = log.getLastRow();
    const receipt = log.getRange(last,1,1,5).getDisplayValues()[0];
    if (receipt[0] === responseKey && receipt[4] === SEASON2_HELD_)
      log.getRange(last,6).setValue(reason);
    return status;
  };
  if (dateColumn < 0 || dateColumn !== headers.lastIndexOf("Played Date")) return hold();
  let named;
  try { named = lifCollapseCasualResponseColumns_(headers,range.getDisplayValues()[0]); }
  catch (error) { return hold(); }
  reason = "Reporter email does not uniquely match an active account or registration";
  if (!lifSeason2ReporterMatches_(target,(named.Player||[])[0],(named["Email Address"]||[])[0])) return hold();
  const playedDate = season2NormalizeDate_(sheet.getRange(row,dateColumn+1).getValue());
  const timestamp = sheet.getRange(row,1).getValue();
  const review = {authorized:true, playedDate, reason:"Matched reporter and approved Season 2 fixture"};
  season2ReadApprovedDraw_(target,true);
  let sub;
  try {
    reason = "Check participant and approved Workshop map";
    sub = lifReadSubmission_(named,type,timestamp,target,true);
    reason = "Check result, scores, factions, lists and first turn";
    const outcome = Number(sub.playerTp)-Number(sub.opponentTp);
    if (sub.gameResult !== (outcome > 0 ? "Player Victory" : outcome < 0 ? "Opponent Victory" : "Draw")) return hold();
    const validation = validateCanonicalGame({source:"google-form",workflow:type,submission:sub});
    // The canonical service resolves an LLH exchange and validates both actual lists before append.
    if (!validation.valid && validation.errors.some(e =>
      !sub.listExchangeCode || !/^(player|opponent)ArmyCode is required[.]$/.test(e))) return hold();
    reason = "Check scheduled opponents, play date, mission, map and complete scores";
    season2PrepareReviewedFormSubmission_(sub,review);
  } catch (error) {
    if (/Service|quota|timeout|spreadsheet|internal error/i.test(String(error))) throw error;
    return hold();
  }
  try {
    return submitCanonicalGame({source:"google-form",workflow:type,submission:sub,targetSpreadsheet:target,
      importLog:log,responseKey,season2Review:review});
  } catch (error) {
    if (lifWasImported_(log,responseKey) || !/different result|list exchange|game code|LLH code/i.test(String(error))) throw error;
    reason = "Conflicting previously reported result or invalid list exchange";
    return hold();
  }
}
