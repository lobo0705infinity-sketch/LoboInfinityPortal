function submitCanonicalGame(command) {
  const input = command || {};
  const source = canonicalSubmissionString_(input.source).toLowerCase();
  const workflow = canonicalSubmissionWorkflow_(input.workflow);

  if (source === "google-form")
    return canonicalSubmitGoogleFormGame_(input, workflow);

  if (source === "portal" && (workflow === "league" || workflow === "casual" || workflow === "top-40"))
    return canonicalSubmitPortalGame_(input, workflow);

  if (source === "portal" && workflow === "team-tournament")
    return canonicalSubmitPortalTeamTournamentGame_(input);

  return canonicalSubmissionFailure_(
    "Canonical game submission workflow is not supported.",
    null
  );
}

function canonicalSubmitGoogleFormGame_(command, workflow) {
  const log = command.importLog;
  const responseKey = command.responseKey;

  if (lifWasImported_(log, responseKey))
    return canonicalSubmissionSuccess_(
      "Already Imported",
      null,
      null,
      null,
      { workflow: workflow }
    );

  const submission = command.submission || lifReadSubmission_(
    command.namedValues,
    workflow,
    command.timestamp,
    command.targetSpreadsheet
  );
  let season2Fixture = null;
  if (submission.eventId === "event-league-season-2" || command.season2Review) {
    if (!command.season2Review) return season2HoldLeagueForm_(log,responseKey);
    season2Fixture = season2PrepareReviewedFormSubmission_(submission,command.season2Review);
    submission.player = season2Fixture.player; submission.opponent = season2Fixture.opponent;
    submission.eventId = "event-league-season-2"; submission.division = season2Fixture.division;
    submission.mission = season2Fixture.mission; submission.mapSlug = season2Fixture.mapSlug;
    submission.playedDate = season2Fixture.playedDate;
  }
  // A blank game code leaves the manually entered Army Codes intact.
  submission.listExchangeCode = String(submission.listExchangeCode || "").trim();
  if (submission.listExchangeCode) {
    const exchangeCommand = { params: { listExchangeCode: submission.listExchangeCode, player: submission.player, opponent: submission.opponent, listExchangeSubmittedAt: new Date(submission.timestamp).getTime() } };
    resolveListExchangeSubmission_(exchangeCommand);
    submission.playerArmyCode = exchangeCommand.params.playerArmyCode;
    submission.opponentArmyCode = exchangeCommand.params.opponentArmyCode;
    submission.listExchangeCode = exchangeCommand.params.listExchangeCode;
  }
  const validation = validateCanonicalGame({
    source: "google-form",
    workflow: workflow,
    submission: submission
  });

  if (!validation.valid) {
    lifWriteImportLog_(
      log,
      responseKey,
      workflow,
      "",
      "Rejected",
      validation.errors.join(" ")
    );
    throw new Error(validation.errors.join(" "));
  }

  const sheet = lifEnsureCanonicalSheet_(command.targetSpreadsheet);
  const row = buildCanonicalGameRow(
    canonicalSubmissionBuildGoogleFormGameCommand_(submission)
  );
  const rebuildObligation = !(season2Fixture && season2Fixture.alreadyReported) && typeof markCanonicalRebuildRequired_ === "function"
    ? markCanonicalRebuildRequired_({ reason: "canonical-game-append", workflow: workflow })
    : null;
  const persisted = appendCanonicalGameDurably_(sheet, row, season2Fixture ? season2Fixture.submissionKey : "google-form:" + responseKey, submission.listExchangeCode, new Date(submission.timestamp).getTime());
  const targetRow = persisted.targetRow;

  lifWriteImportLog_(log, responseKey, workflow, targetRow, persisted.duplicate && season2Fixture ? "Duplicate" : "Imported", "");
  SpreadsheetApp.flush();
  if (season2Fixture && persisted.duplicate) return canonicalSubmissionSuccess_("Already Imported",row,targetRow,validation,{workflow:workflow,gameId:persisted.gameId});
  canonicalSubmissionEnqueueGameAutomation_(targetRow, {
    eventId: submission.eventId,
    gameType: canonicalSubmissionGameType_(workflow)
  });
  coordinateCanonicalRebuild({
    importLog: log,
    responseKey: responseKey,
    workflow: workflow,
    targetRow: targetRow,
    logMissing: true,
    rebuildObligation: rebuildObligation
  });

  if (workflow === "team-tournament")
    invalidateTeamTournamentRuntimeCache(submission.eventId);

  return canonicalSubmissionSuccess_(
    "Imported",
    row,
    targetRow,
    validation,
    {
      workflow: workflow,
      submission: submission
    }
  );
}

function canonicalSubmitPortalGame_(command, workflow) {
  const isSeason2 = workflow === "league" && command.params && String(command.params.eventId || "").trim() === "event-league-season-2";
  if (workflow === "league" && command.params && !isSeason2 && (command.params.fixtureId || command.params.drawVersion)) return canonicalSubmissionFailure_("Season 2 fixture requires exact event identity.",null);
  if (isSeason2) {
    try {
      const fixture=season2PreparePortalFixture_(command);
      command.params=Object.assign({},command.params,{eventId:"event-league-season-2",player:fixture.player,opponent:fixture.opponent});
    } catch (err) { return canonicalSubmissionFailure_(String(err.message || err),null); }
  }
  if (command.params && command.params.listExchangeCode) resolveListExchangeSubmission_(command);
  const validation = validateCanonicalGame({
    source: "portal",
    workflow: workflow,
    params: command.params,
    auth: command.auth,
    commissionerContext: command.commissionerContext
  });

  if (!validation.valid)
    return canonicalSubmissionFailure_(validation.error, validation);

  const row = buildCanonicalGameRow(
    canonicalSubmissionBuildPortalGameCommand_(command, workflow, validation.value)
  );
  const sheet = lifGetTargetSpreadsheet_().getSheetByName(CONFIG.SHEETS.FORM);

  if (!sheet)
    return canonicalSubmissionFailure_("Result datastore was not found.", validation);

  ensureResultSubmissionArmyListHeaders(sheet);
  const rebuildObligation = !(validation.value.season2Fixture && validation.value.season2Fixture.alreadyReported) && typeof markCanonicalRebuildRequired_ === "function"
    ? markCanonicalRebuildRequired_({ reason: "canonical-game-append", workflow: workflow })
    : null;
  // One durable identity per bracket match, including retries after an append timeout.
  const submissionKey = workflow === "top-40"
    ? top40MatchSubmissionKey_(command.params.eventId, command.params.matchId)
    : validation.value.season2Fixture ? validation.value.season2Fixture.submissionKey : null;
  const persisted = appendCanonicalGameDurably_(sheet, row, submissionKey, command.params && command.params.listExchangeCode, command.params && command.params.listExchangeSubmittedAt);
  const targetRow = persisted.targetRow;
  if (validation.value.season2Fixture && persisted.duplicate) return canonicalSubmissionSuccess_("Already Submitted",row,targetRow,validation,{workflow:workflow,eventId:validation.value.eventId,player:validation.value.player,opponent:validation.value.opponent,gameId:persisted.gameId});

  // Complete the bracket before audit, notifications, analytics or publication.
  // The saved submission key lets the independent recovery job resume any crash.
  if (workflow === "top-40") {
    completeTop40CanonicalCommit_(command.params.eventId, command.params.matchId, persisted.gameId);
    try {
      canonicalSubmissionRecordPortalAudit_(command.commissionerContext, workflow, validation.value, row);
      canonicalSubmissionEnqueueGameAutomation_(targetRow, {
        eventId:validation.value.eventId, gameType:"tournament"
      });
      invalidateResultSubmissionCaches();
    } catch (error) {
      // The durable outbox and rebuild obligation remain available to workers.
      console.error("TOP40_POST_COMMIT_DEFERRED " + String(error.message || error));
    }
    return canonicalSubmissionSuccess_("Submitted", row, targetRow, validation, {
      workflow:workflow, eventId:validation.value.eventId,
      player:validation.value.player, opponent:validation.value.opponent,
      gameId:persisted.gameId, bracketMatchId:command.params.matchId
    });
  }

  canonicalSubmissionRecordPortalAudit_(
    command.commissionerContext,
    workflow,
    validation.value,
    row
  );
  canonicalSubmissionEnqueueGameAutomation_(targetRow, {
    eventId: validation.value.eventId,
    gameType: canonicalSubmissionGameType_(workflow)
  });
  // The existing durable rebuild obligation is consumed by the queue worker.
  // A slow or failed analytics rebuild must never strand a Top 40 bracket.
  if (workflow !== "top-40") coordinateCanonicalRebuild({
    workflow: workflow,
    targetRow: null,
    logMissing: false,
    rebuildObligation: rebuildObligation
  });

  invalidateResultSubmissionCaches();

  return canonicalSubmissionSuccess_(
    "Submitted",
    row,
    null,
    validation,
    {
      workflow: workflow,
      eventId: validation.value.eventId,
      player: validation.value.player,
      opponent: validation.value.opponent,
      gameId: persisted.gameId,
      bracketMatchId: canonicalSubmissionString_(command.params && command.params.matchId)
    }
  );
}

function canonicalSubmitPortalTeamTournamentGame_(command) {
  if (command.params && command.params.listExchangeCode) resolveListExchangeSubmission_(command);
  const params = command.params || {};
  const validation = validateCanonicalGame({
    source: "portal",
    workflow: "team-tournament",
    params: params,
    auth: command.auth,
    commissionerContext: command.commissionerContext
  });

  if (!validation.valid)
    return canonicalSubmissionFailure_(validation.error, validation);

  const assignment = validation.value.assignment;
  const timestamp = getTeamTournamentTimestamp();
  const tournamentPoints = parseTeamTournamentSubmittedScore(params.tournamentPoints);
  const objectivePoints = parseTeamTournamentSubmittedScore(params.objectivePoints);
  const victoryPoints = parseTeamTournamentSubmittedScore(params.victoryPoints);
  const playerArmyCode = getTeamTournamentString(
    params.playerArmyCode || params.player1ArmyCode
  );
  const opponentArmyCode = getTeamTournamentString(
    params.opponentArmyCode || params.player2ArmyCode
  );
  const playerFaction =
    canonicalizeArmyName(params.playerFaction) ||
    getTeamTournamentArmyCodeFaction(playerArmyCode);
  const opponentFaction =
    canonicalizeArmyName(params.opponentFaction) ||
    getTeamTournamentArmyCodeFaction(opponentArmyCode);
  const submission = {
    timestamp: timestamp,
    formType: LIF_FORMS.TYPES.TEAM,
    eventId: validation.value.eventId,
    division: "Team Tournament",
    round: assignment.round,
    team: assignment.teamA,
    opponentTeam: assignment.teamB,
    mission: assignment.mission,
    player: assignment.player,
    opponent: assignment.opponent,
    playerFaction: playerFaction,
    opponentFaction: opponentFaction,
    playerArmyCode: playerArmyCode,
    opponentArmyCode: opponentArmyCode,
    playerTp: tournamentPoints.left,
    opponentTp: tournamentPoints.right,
    playerOp: objectivePoints.left,
    opponentOp: objectivePoints.right,
    playerVp: victoryPoints.left,
    opponentVp: victoryPoints.right,
    gameResult: getTeamTournamentCanonicalGameResult_(params.winner, assignment),
    firstTurn: getTeamTournamentCanonicalFirstTurn_(params.firstTurn, assignment),
    bestMoment: getTeamTournamentString(params.bestMoment),
    notes: getTeamTournamentString(params.notes),
    mapSlug: "", mapRating: ""
  };
  const sheet = lifEnsureCanonicalSheet_(lifGetTargetSpreadsheet_());
  const row = buildCanonicalGameRow(
    canonicalSubmissionBuildGoogleFormGameCommand_(submission)
  );
  const rebuildObligation = typeof markCanonicalRebuildRequired_ === "function"
    ? markCanonicalRebuildRequired_({ reason: "canonical-game-append", workflow: "team-tournament" })
    : null;
  const persisted = appendCanonicalGameDurably_(sheet, row, null, params.listExchangeCode);
  const targetRow = persisted.targetRow;

  SpreadsheetApp.flush();
  canonicalSubmissionEnqueueGameAutomation_(targetRow, {
    eventId: validation.value.eventId,
    gameType: "tournament"
  });
  coordinateCanonicalRebuild({
    workflow: "team-tournament",
    targetRow: targetRow,
    logMissing: true,
    rebuildObligation: rebuildObligation
  });

  invalidateTeamTournamentRuntimeCache(validation.value.eventId);

  return canonicalSubmissionSuccess_(
    "Submitted",
    row,
    targetRow,
    validation,
    {
      workflow: "team-tournament",
      eventId: validation.value.eventId,
      assignment: assignment,
      timestamp: timestamp,
      submission: submission
    }
  );
}

function canonicalSubmissionEnqueueGameAutomation_(targetRow, context) {
  const sheet = lifGetTargetSpreadsheet_().getSheetByName(CONFIG.SHEETS.FORM);
  const row = sheet.getRange(Number(targetRow), 1, 1, sheet.getLastColumn()).getValues()[0];
  const gameId = canonicalGameId_(row, Number(targetRow) - 1);

  if (
    gameId <= 0 ||
    typeof enqueueGameSubmittedAutomationEvent !== "function"
  )
    return null;

  try {
    const receipt = enqueueGameSubmittedAutomationEvent({
      eventId: canonicalSubmissionString_(context && context.eventId),
      gameId: gameId,
      gameType: canonicalSubmissionString_(context && context.gameType)
    });
    if (receipt && receipt.success === true && !receipt.skipped)
      sheet.getRange(Number(targetRow), 28).setValue("Queued");
    return receipt;
  }
  catch (error) {
    Logger.log(
      "Game submitted automation enqueue failed for canonical Game ID " +
      gameId +
      ": " +
      String(error && error.message ? error.message : error)
    );
    return null;
  }
}

function canonicalSubmissionGameType_(workflow) {
  if (workflow === "team-tournament" || workflow === "top-40")
    return "tournament";

  return workflow === "casual" ? "casual" : "league";
}

function canonicalSubmissionBuildGoogleFormGameCommand_(submission) {
  const casual = submission.formType === LIF_FORMS.TYPES.CASUAL;
  const command = {
    division: submission.division,
    mission: submission.mission,
    player: submission.player,
    opponent: submission.opponent,
    playerTp: submission.playerTp,
    opponentTp: submission.opponentTp,
    playerOp: submission.playerOp,
    opponentOp: submission.opponentOp,
    playerVp: submission.playerVp,
    opponentVp: submission.opponentVp,
    firstTurn: submission.firstTurn,
    firstTurnMode: casual ? "legacy-casual" : "canonical",
    playerFaction: submission.playerFaction,
    opponentFaction: submission.opponentFaction,
    canonicalizeFactions: !casual,
    bestMoment: submission.bestMoment,
    mapSlug: submission.mapSlug,
    mapRating: submission.mapRating,
    eventId: submission.eventId,
    gameType: casual
      ? "casual"
      : submission.formType === LIF_FORMS.TYPES.TEAM
        ? "tournament"
        : "league",
    gameResult: submission.gameResult,
    gameResultMode: casual ? "winner-name" : "canonical",
    playerArmyCode: submission.playerArmyCode,
    opponentArmyCode: submission.opponentArmyCode,
    deriveArmyListIds: true
  };

  if (casual) {
    command.timestamp = submission.timestamp;
    command.date = new Date();
  } else if (submission.eventId === "event-league-season-2") {
    command.timestamp = submission.timestamp;
    command.date = submission.playedDate;
  }

  return command;
}

function canonicalSubmissionBuildPortalGameCommand_(command, workflow, validated) {
  const params = command.params || {};
  const submissionTimestamp = getResultSubmissionTimestamp();
  const submissionDate = validated.season2Fixture ? validated.season2Fixture.playedDate : getResultSubmissionDate();
  const playerArmyCode = getResultSubmissionArmyCode(
    params.playerArmyCode || params.player1ArmyCode ||
    (validated.playerArmyList.list && validated.playerArmyList.list.armyCode)
  );
  const opponentArmyCode = getResultSubmissionArmyCode(
    params.opponentArmyCode || params.player2ArmyCode ||
    (validated.opponentArmyList.list && validated.opponentArmyList.list.armyCode)
  );

  return {
    timestamp: submissionTimestamp,
    date: submissionDate,
    division: validated.season2Fixture ? validated.season2Fixture.division : workflow === "casual" ? "Casual" : workflow === "top-40" ? "Top 40" : getResultSubmissionString(params.division),
    mission: validated.season2Fixture ? validated.season2Fixture.mission : getResultSubmissionString(params.mission),
    player: validated.player,
    opponent: validated.opponent,
    playerTp: validated.playerTp,
    opponentTp: validated.opponentTp,
    playerOp: validated.playerOp,
    opponentOp: validated.opponentOp,
    playerVp: validated.playerVp,
    opponentVp: validated.opponentVp,
    firstTurn: validated.season2Fixture ? season2CanonicalFirstTurn_(params.firstTurn,validated.player,validated.opponent) : getResultSubmissionString(params.firstTurn),
    playerFaction: validated.playerFaction,
    opponentFaction: validated.opponentFaction,
    bestMoment: getResultSubmissionString(params.bestMoment),
    mapSlug: validated.season2Fixture ? validated.season2Fixture.mapSlug : "", mapRating: "",
    eventId: validated.eventId,
    gameType: workflow === "top-40" ? "tournament" : workflow,
    outcome: validated.resultIsDraw
      ? "draw"
      : validated.playerIsWinner
        ? "player"
        : "opponent",
    playerArmyCode: playerArmyCode,
    opponentArmyCode: opponentArmyCode,
    playerArmyListId: getResultSubmissionArmyListId(
      validated.playerArmyList,
      playerArmyCode
    ),
    opponentArmyListId: getResultSubmissionArmyListId(
      validated.opponentArmyList,
      opponentArmyCode
    )
  };
}

function canonicalSubmissionRecordPortalAudit_(commissionerContext, workflow, validated, row) {
  recordResultSubmissionCommissionerAudit(
    commissionerContext,
    workflow,
    {
      eventId: validated.eventId,
      player: validated.player,
      opponent: validated.opponent,
      mission: row[FORM.MISSION],
      result: row[FORM.GAME_RESULT],
      winnerArmyListId: row[FORM.WINNER_ARMY_LIST_ID],
      loserArmyListId: row[FORM.LOSER_ARMY_LIST_ID]
    }
  );
}

function canonicalSubmissionWorkflow_(value) {
  const normalized = canonicalSubmissionString_(value).toLowerCase();

  if (normalized === "team" || normalized === "team tournament" || normalized === "team-tournament")
    return "team-tournament";

  return normalized;
}

function canonicalSubmissionSuccess_(status, row, targetRow, validation, context) {
  return {
    success: true,
    status: status,
    row: row,
    targetRow: targetRow,
    validation: validation,
    context: context || {}
  };
}

function canonicalSubmissionFailure_(message, validation) {
  return {
    success: false,
    status: "Rejected",
    error: message,
    row: null,
    targetRow: null,
    validation: validation,
    context: {}
  };
}

function canonicalSubmissionString_(value) {
  return String(value || "").trim();
}
