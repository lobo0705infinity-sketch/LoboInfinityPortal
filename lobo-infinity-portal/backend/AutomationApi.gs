/*******************************************************
 * LOBO INFINITY LEAGUE 3.0
 * AutomationApi.gs
 *
 * Event-driven League Automation Center.
 *******************************************************/

const AUTOMATION_EVENT_HEADERS = [
  "Event ID",
  "Event Type",
  "Category",
  "Priority",
  "Player",
  "Division",
  "Timestamp",
  "Message",
  "Payload",
  "Destinations",
  "Status"
];

const AUTOMATION_RULE_HEADERS = [
  "Event Type",
  "Enabled",
  "Portal",
  "Discord",
  "Timeline",
  "News",
  "Commissioner Feed",
  "Email",
  "Push",
  "Public API",
  "Priority",
  "Template ID"
];

const AUTOMATION_TEMPLATE_HEADERS = [
  "Template ID",
  "Event Type",
  "Name",
  "Title",
  "Body",
  "Discord Format",
  "Enabled"
];

const AUTOMATION_QUEUE_HEADERS = [
  "Queue ID",
  "Event ID",
  "Event Type",
  "Destination",
  "Status",
  "Timestamp",
  "Attempts",
  "Last Attempt",
  "Reason",
  "Payload"
];

const AUTOMATION_EVENT_DEFINITIONS = [
  ["gameSubmitted", "Match Results", "high", "Game Submitted"],
  ["gameCorrected", "Match Results", "high", "Game Corrected"],
  ["achievementUnlocked", "Achievements", "normal", "Achievement Unlocked"],
  ["promotion", "Season", "high", "Promotion"],
  ["relegation", "Season", "high", "Relegation"],
  ["seasonReminder", "Season", "normal", "Season Reminder"],
  ["seasonStarted", "Season", "high", "Season Started"],
  ["seasonEnded", "Season", "high", "Season Ended"],
  ["divisionChampion", "Hall of Fame", "high", "Division Champion"],
  ["leagueChampion", "Hall of Fame", "high", "League Champion"],
  ["hallOfFame", "Hall of Fame", "high", "Hall of Fame"],
  ["recordBroken", "Records", "high", "Record Broken"],
  ["playerJoined", "Identity", "normal", "Player Joined"],
  ["identityLinked", "Identity", "normal", "Identity Linked"],
  ["commissionerNews", "News", "normal", "Commissioner News"],
  ["streamScheduled", "Streams", "normal", "Stream Scheduled"],
  ["systemWarning", "System", "high", "System Warning"],
  ["integrityAlert", "Integrity", "critical", "Integrity Alert"],
  ["eventLifecycleTransition", "Event Lifecycle", "high", "Event Lifecycle Transition"],
  ["weeklyRecap", "Weekly Automation", "normal", "Weekly Recap"]
];

const AUTOMATION_DEFAULT_TEMPLATES = [
  ["gameSubmitted", "Game Result", "{{message}}", "{{player}} recorded a league result in {{division}}.", "embed"],
  ["achievementUnlocked", "Achievement", "{{player}} unlocked an achievement", "{{message}}", "embed"],
  ["promotion", "Promotion", "{{player}} promoted", "{{message}}", "embed"],
  ["relegation", "Relegation", "{{player}} relegated", "{{message}}", "embed"],
  ["seasonReminder", "Season Reminder", "{{player}} season reminder", "{{message}}", "embed"],
  ["weeklyRecap", "Weekly Recap", "Weekly League Recap", "{{message}}", "embed"],
  ["seasonSummary", "Season Summary", "Season Summary", "{{message}}", "embed"],
  ["hallOfFame", "Hall of Fame", "{{player}} enters the Hall of Fame", "{{message}}", "embed"],
  ["eventLifecycleTransition", "Event Lifecycle", "Event lifecycle updated", "{{message}}", "embed"],
  ["commissionerNews", "Commissioner News", "{{message}}", "{{message}}", "embed"]
];

const AUTOMATION_DESTINATIONS = [
  "portal",
  "discord",
  "timeline",
  "news",
  "commissionerFeed",
  "email",
  "push",
  "publicApi"
];

function getAutomationCenter() {

  const rules =
    getAutomationRules();

  const queue =
    getAutomationQueue(100);

  const events =
    getAutomationEvents(50);

  const discord =
    getDiscordOperationsStatus();

  return jsonOutput({
    success: true,
    automation: {
      status:
        buildAutomationStatus(
          queue,
          discord
        ),
      eventTypes:
        AUTOMATION_EVENT_DEFINITIONS.map(function(definition) {
          return buildAutomationEventType(definition, rules);
        }),
      destinations:
        AUTOMATION_DESTINATIONS,
      rules: rules,
      templates:
        getAutomationTemplates(),
      queue: queue,
      events: events,
      discord: discord
    }
  });

}

function publishAutomationEvent(e) {

  const params =
    getOperationsParams(e);

  return jsonOutput(
    publishLeagueAutomationEvent({
      eventType:
        getAutomationString(params.eventType) ||
        getAutomationString(params.event) ||
        "commissionerNews",
      category:
        getAutomationString(params.category),
      priority:
        getAutomationString(params.priority),
      player:
        getAutomationString(params.player),
      division:
        getAutomationString(params.division),
      message:
        getAutomationString(params.message) ||
        getAutomationString(params.content),
      payload:
        params.payload || "",
      replay:
        getAutomationBoolean(params.replay)
    })
  );

}

function updateAutomationRule(e) {

  const params =
    getOperationsParams(e);

  const eventType =
    getAutomationString(params.eventType);

  if (eventType === "")
    return jsonOutput({
      success: false,
      error: "Event type is required."
    });

  setAutomationRuleValues(eventType, {
    enabled: getAutomationBoolean(params.enabled),
    portal: getAutomationBoolean(params.portal),
    discord: getAutomationBoolean(params.discord),
    timeline: getAutomationBoolean(params.timeline),
    news: getAutomationBoolean(params.news),
    commissionerFeed: getAutomationBoolean(params.commissionerFeed),
    email: getAutomationBoolean(params.email),
    push: getAutomationBoolean(params.push),
    publicApi: getAutomationBoolean(params.publicApi),
    priority:
      getAutomationString(params.priority),
    templateId:
      getAutomationString(params.templateId)
  });

  return getAutomationCenter();

}

function updateAutomationTemplate(e) {

  const params =
    getOperationsParams(e);

  const templateId =
    getAutomationString(params.templateId);

  if (templateId === "")
    return jsonOutput({
      success: false,
      error: "Template ID is required."
    });

  setAutomationTemplateValues(templateId, {
    eventType: getAutomationString(params.eventType),
    name: getAutomationString(params.name),
    title: getAutomationString(params.title),
    body: getAutomationString(params.body),
    discordFormat: getAutomationString(params.discordFormat) || "embed",
    enabled: getAutomationBoolean(params.enabled)
  });

  return getAutomationCenter();

}

function runAutomation(e) {

  const params =
    getOperationsParams(e);

  const cadence =
    getAutomationString(params.cadence) ||
    "weekly";

  const results = [
    publishLeagueAutomationEvent({
      eventType: "weeklyRecap",
      category: "Weekly Automation",
      priority: "normal",
      message: "Weekly standings, player of the week, promotion race, relegation race, league health, and commissioner summary generated.",
      payload: JSON.stringify({
        cadence: cadence,
        standings: getStandingsSnapshot(),
        health: getAutomationHealthSummary()
      })
    }),
    publishLeagueAutomationEvent({
      eventType: "recordBroken",
      category: "Records",
      priority: "normal",
      message: "League records reviewed for the weekly recap.",
      payload: JSON.stringify({
        records: safeAutomationJson(getRecords)
      })
    }),
    publishLeagueAutomationEvent({
      eventType: "integrityAlert",
      category: "Integrity",
      priority: "high",
      message: "League health summary generated for commissioner review.",
      payload: JSON.stringify(getAutomationHealthSummary())
    })
  ];

  setDiscordConfigValues({
    lastAutomationRun:
      getAutomationTimestamp()
  });

  return jsonOutput({
    success: true,
    results: results,
    automation:
      buildAutomationCenterObject()
  });

}

function pauseAutomation() {

  setDiscordConfigValues({
    enabled: "false"
  });

  return getAutomationCenter();

}

function resumeAutomation() {

  setDiscordConfigValues({
    enabled: "true"
  });

  return getAutomationCenter();

}

function replayLastAutomationEvent() {

  const events =
    getAutomationEvents(1);

  if (events.length === 0)
    return jsonOutput({
      success: false,
      error: "No automation events are available to replay."
    });

  return jsonOutput(
    replayAutomationEvent(events[0])
  );

}

function replayAutomationWeek() {

  return runAutomation({
    parameter: {
      cadence: "weekly"
    }
  });

}

function replayAutomationSeason() {

  const results = [
    publishLeagueAutomationEvent({
      eventType: "seasonEnded",
      category: "Season",
      priority: "high",
      message: "Season automation replay generated.",
      payload: JSON.stringify({
        season: getSeasonStatusObject(),
        standings: getStandingsSnapshot()
      }),
      replay: true
    }),
    publishLeagueAutomationEvent({
      eventType: "hallOfFame",
      category: "Hall of Fame",
      priority: "high",
      message: "Hall of Fame automation replay generated.",
      payload: JSON.stringify({
        hallOfFame: safeAutomationJson(getHallOfFame)
      }),
      replay: true
    })
  ];

  return jsonOutput({
    success: true,
    results: results,
    automation:
      buildAutomationCenterObject()
  });

}

function clearAutomationQueue() {

  const sheet =
    ensureAutomationQueueSheet();

  if (sheet.getLastRow() > 1)
    sheet.deleteRows(
      2,
      sheet.getLastRow() - 1
    );

  return getAutomationCenter();

}

function retryAutomationFailed() {

  const failed =
    getAutomationQueue(ensureAutomationQueueSheet().getLastRow())
      .filter(function(item) {
        return item.status === "Failed" || item.status === "Retry";
      });

  const results =
    failed.map(function(item) {
      return processAutomationQueueItem(item, false);
    });

  return jsonOutput({
    success: true,
    results: results,
    automation:
      buildAutomationCenterObject()
  });

}

function publishLeagueAutomationEvent(event) {

  const rules =
    getAutomationRules();

  const rule =
    rules[event.eventType] ||
    buildDefaultAutomationRule(event.eventType);

  if (!rule.enabled)
    return {
      success: true,
      skipped: true,
      reason: "Automation rule disabled.",
      eventType: event.eventType
    };

  const eventRecord =
    appendAutomationEvent(event, rule);

  const destinations =
    getRuleDestinations(rule);

  const queueItems =
    destinations.map(function(destination) {
      return enqueueAutomationDestination(
        eventRecord,
        destination
      );
    });

  const results =
    queueItems.map(function(item) {
      return processAutomationQueueItem(
        item,
        false
      );
    });

  return {
    success: true,
    event: eventRecord,
    queued: queueItems.length,
    results: results
  };

}

const AUTOMATION_QUEUE_BATCH_LIMIT = 4;
const AUTOMATION_GAME_EVENT_LOOKBACK = 100;

function enqueueGameSubmittedAutomationEvent(identity) {

  const gameId = Number(identity && identity.gameId);

  if (!Number.isInteger(gameId) || gameId <= 0)
    throw new Error("A canonical Game ID is required for game automation.");

  const eventId = "gameSubmitted-game-" + gameId;

  if (typeof markPublicAnalyticsProjectionDirty_ === "function")
    markPublicAnalyticsProjectionDirty_(identity && identity.eventId);
  if (typeof markPublicTeamTournamentProjectionDirty_ === "function")
    markPublicTeamTournamentProjectionDirty_(identity && identity.eventId);
  if (typeof markPublicPlayersProjectionDirty_ === "function")
    markPublicPlayersProjectionDirty_();
  if (typeof markPublicLeagueWorkspaceProjectionDirty_ === "function")
    markPublicLeagueWorkspaceProjectionDirty_();
  if (typeof markPublicArmyWorkspaceProjectionDirty_ === "function")
    markPublicArmyWorkspaceProjectionDirty_(["armyLists"]);
  if (typeof markPublicDetailProjectionDirty_ === "function")
    markPublicDetailProjectionDirty_(["games", "players", "factions", "missions"]);

  const eventExists = hasRecentAutomationEventId_(eventId);

  const rules = getAutomationRules();
  const rule = rules.gameSubmitted || buildDefaultAutomationRule("gameSubmitted");

  if (!rule.enabled)
    return {
      eventId: eventId,
      reason: "Automation rule disabled.",
      skipped: true,
      success: true
    };

  const payload = JSON.stringify({
    eventId: getAutomationString(identity.eventId),
    gameId: gameId,
    gameType: getAutomationString(identity.gameType)
  });
  const destinations = getRuleDestinations(rule);
  const timestamp = getAutomationTimestamp();
  const eventRecord = {
      category: "Match Results",
      destinations: destinations.join(","),
      division: "",
      eventId: eventId,
      eventType: "gameSubmitted",
      message: "A game was submitted.",
      payload: payload,
      player: "",
      priority: "high",
      status: "Published",
      timestamp: timestamp
  };

  if (!eventExists) ensureAutomationEventsSheet().appendRow([
      eventRecord.eventId,
      eventRecord.eventType,
      eventRecord.category,
      eventRecord.priority,
      eventRecord.player,
      eventRecord.division,
      eventRecord.timestamp,
      eventRecord.message,
      eventRecord.payload,
      eventRecord.destinations,
      eventRecord.status
  ]);

  if (destinations.length > 0) {
    const queueSheet = ensureAutomationQueueSheet();
    const existingQueueIds = queueSheet.getLastRow() > 1
      ? queueSheet.getRange(2, 1, queueSheet.getLastRow() - 1, 1).getValues().map(function(row) { return String(row[0]); })
      : [];
    const queueRows = destinations.filter(function(destination) {
      return existingQueueIds.indexOf(eventId + "-" + destination) < 0;
    }).map(function(destination) {
      const queueId = eventId + "-" + destination;
      return [
          queueId,
          eventId,
          "gameSubmitted",
          destination,
          "Pending",
          timestamp,
          0,
          "",
          "",
          JSON.stringify({
            payload: JSON.parse(payload)
          })
      ];
    });
    if (queueRows.length > 0) queueSheet
      .getRange(
        queueSheet.getLastRow() + 1,
        1,
        queueRows.length,
        AUTOMATION_QUEUE_HEADERS.length
      )
      .setValues(queueRows);
  }

  return {
    eventId: eventId,
    queued: destinations.length,
    success: true
  };

}

function hasRecentAutomationEventId_(eventId) {

  const sheet = ensureAutomationEventsSheet();
  const lastRow = sheet.getLastRow();

  if (lastRow <= 1)
    return false;

  const firstRow = 2;
  const values = sheet
    .getRange(firstRow, 1, lastRow - firstRow + 1, 1)
    .getValues();

  return values.some(function(row) {
    return getAutomationString(row[0]) === eventId;
  });

}

function processAutomationQueueBatch(e) {
  if (typeof railDispatch_ === "function" && e && e.parameter) {
    const delegated = railDispatch_(e);
    if (delegated) return delegated;
  }
  ensureCanonicalGameIdentities_(lifGetTargetSpreadsheet_().getSheetByName(CONFIG.SHEETS.FORM));

  const parameters = getApiParameters(e);
  const requestedLimit = Number(getApiParameter(parameters, "batchLimit"));
  const batchLimit = Math.max(
    1,
    Math.min(AUTOMATION_QUEUE_BATCH_LIMIT, requestedLimit || AUTOMATION_QUEUE_BATCH_LIMIT)
  );
  // Advance before expensive work. A failed rebuild cannot monopolize subsequent
  // scheduler calls. Dirty flags, queue rows and generation checks remain authoritative.
  const properties = PropertiesService.getScriptProperties();
  const key = "LOBO_QUEUE_MAINTENANCE_PHASE_V1";
  const phase = Number(properties.getProperty(key) || 0) % 3;
  properties.setProperty(key, String((phase + 1) % 3));
  if (phase === 1) {
    const recovery = recoverPendingCanonicalRebuildBestEffort_();
    return jsonOutput({success: recovery.success === true, canonicalRebuildRecovery: recovery,
      attempted: 0, failed: 0, results: [], stage: "rebuild"});
  }
  if (phase === 2) return processAutomationPublicationSlice_(properties);

  const outboxRecovery = recoverCanonicalGameOutbox_(20);
  const storyRuntimeRecovery = recoverLegacyStoryRuntimeFailures_();
  const items = selectPendingAutomationQueueItems_(batchLimit);
  const results = items.map(function(item) {
    try {
      return processAutomationQueueItem(item, false);
    }
    catch (error) {
      updateAutomationQueueItem(
        item.queueId,
        "Retry",
        Number(item.attempts) + 1,
        String(error && error.message ? error.message : error),
        item.rowNumber
      );
      return {
        error: String(error && error.message ? error.message : error),
        queueId: item.queueId,
        success: false
      };
    }
  });

  return jsonOutput({
    stage: "delivery", storyRuntimeRecovery: storyRuntimeRecovery, outboxRecovery: outboxRecovery,
    attempted: items.length, batchLimit: batchLimit,
    failed: results.filter(function(result) { return result.success === false; }).length,
    results: results, success: true
  });
}

function processAutomationPublicationSlice_(properties) {
  const publishers = [
    ["analyticsProjection", typeof publishDirtyPublicAnalyticsProjectionsBestEffort_ === "function" ? publishDirtyPublicAnalyticsProjectionsBestEffort_ : null],
    ["teamTournamentProjection", typeof publishDirtyPublicTeamTournamentProjectionBestEffort_ === "function" ? publishDirtyPublicTeamTournamentProjectionBestEffort_ : null],
    ["top40Projection", typeof publishDirtyTop40PublicProjectionBestEffort_ === "function" ? publishDirtyTop40PublicProjectionBestEffort_ : null],
    ["playersProjection", typeof publishDirtyPublicPlayersProjectionBestEffort_ === "function" ? publishDirtyPublicPlayersProjectionBestEffort_ : null],
    ["leagueWorkspaceProjection", typeof publishDirtyPublicLeagueWorkspaceProjectionBestEffort_ === "function" ? publishDirtyPublicLeagueWorkspaceProjectionBestEffort_ : null],
    ["armyWorkspaceProjection", typeof publishDirtyPublicArmyWorkspaceProjectionBestEffort_ === "function" ? publishDirtyPublicArmyWorkspaceProjectionBestEffort_ : null],
    ["detailProjection", typeof publishDirtyPublicDetailProjectionBestEffort_ === "function" ? publishDirtyPublicDetailProjectionBestEffort_ : null],
  ];
  const key = "LOBO_QUEUE_PUBLISH_CURSOR_V1";
  const start = Number(properties.getProperty(key) || 0) % publishers.length;
  const deadline = Date.now() + 120000;
  const result = {stage: "publication", attempted: 0, failed: 0, results: [], success: true};
  for (let i = 0; i < publishers.length && Date.now() < deadline; i++) {
    const index = (start + i) % publishers.length;
    const publisher = publishers[index];
    properties.setProperty(key, String((index + 1) % publishers.length));
    if (!publisher[1]) continue;
    const receipt = publisher[1]();
    result[publisher[0]] = receipt;
    if (receipt && receipt.success === false) result.success = false;
    if (receipt && (receipt.refreshed || receipt.attempted || receipt.success === false)) break;
  }
  return jsonOutput(result);
}

function markCanonicalRebuildRecoveryProjectionsDirty_() {
  if (typeof markPublicAnalyticsProjectionDirty_ === "function")
    markPublicAnalyticsProjectionDirty_(EVENT_ENGINE_DEFAULT_EVENT_ID);
  if (typeof markPublicPlayersProjectionDirty_ === "function")
    markPublicPlayersProjectionDirty_();
  if (typeof markPublicLeagueWorkspaceProjectionDirty_ === "function")
    markPublicLeagueWorkspaceProjectionDirty_();
  if (typeof markPublicArmyWorkspaceProjectionDirty_ === "function")
    markPublicArmyWorkspaceProjectionDirty_(["armyLists"]);
  if (typeof markPublicDetailProjectionDirty_ === "function")
    markPublicDetailProjectionDirty_(["games", "players", "factions", "missions"]);
}

function runPreparedProjectionRecoveryMaintenance() {
  const marked = markPublicProjectionRecoveryBatch_([
    { propertyName: PUBLIC_ANALYTICS_DIRTY_EVENTS_PROPERTY, keys: [EVENT_ENGINE_DEFAULT_EVENT_ID] },
    { propertyName: PUBLIC_PLAYERS_PROJECTION_DIRTY_PROPERTY, keys: ["players"] },
    { propertyName: PUBLIC_LEAGUE_WORKSPACE_PROJECTION_DIRTY_PROPERTY, keys: ["dashboard"] }
  ]);
  const result = {
    success: true,
    recoveryRequested: true,
    maintenanceRun: false,
    obligationsMarked: Object.keys(marked),
    publicationsAttempted: 0,
    publicationsSucceeded: 0,
    publicationsPending: 3,
    obligations: getPreparedProjectionReliabilityStatus_()
  };
  Logger.log(JSON.stringify(result));
  return result;
}

function recoverLegacyStoryRuntimeFailures_() {
  const sheet = ensureAutomationQueueSheet();
  const lastRow = sheet.getLastRow();
  const recovered = [];
  if (lastRow <= 1) return recovered;
  const retryLimit = Number(getDiscordConfig().retryLimit) || 3;
  const rows = sheet.getRange(2, 1, lastRow - 1, AUTOMATION_QUEUE_HEADERS.length).getValues();
  rows.forEach(function(row, index) {
    const item = buildAutomationQueueItem(row);
    // The old unbundled story function returned a plain-text Vercel server
    // error before any Discord send. Recover only that identified failure;
    // webhook failures and already delivered jobs retain their retry state.
    if (item.eventType !== "gameSubmitted" || item.destination !== "discord" ||
        item.status !== "Retry" || Number(item.attempts) < retryLimit ||
        !/^Unexpected token ['"]A['"],[\s\S]*(?:server|not valid JSON)/i.test(item.reason)) return;
    updateAutomationQueueItem(item.queueId, "Retry", 0,
      "Recovered legacy story runtime failure (previous attempts " + item.attempts + "): " + item.reason,
      index + 2);
    recovered.push(item.queueId);
  });
  return recovered;
}

function selectPendingAutomationQueueItems_(limit) {

  const sheet = ensureAutomationQueueSheet();
  const lastRow = sheet.getLastRow();

  if (lastRow <= 1)
    return [];

  // A game can wait through several decode runs. Scan the whole queue so a
  // waiting story remains eligible even after 100 newer events arrive.
  const firstRow = 2;
  const values = sheet
    .getRange(
      firstRow,
      1,
      lastRow - firstRow + 1,
      AUTOMATION_QUEUE_HEADERS.length
    )
    .getValues();
  const retryLimit = Number(getDiscordConfig().retryLimit) || 3;

  return values
    .map(function(row, index) {
      const item = buildAutomationQueueItem(row);
      item.rowNumber = firstRow + index;
      return item;
    })
    .filter(function(item) {
      return (
        (item.status === "Pending" || item.status === "Retry" || item.status === "Waiting") &&
        Number(item.attempts) < retryLimit
      );
    })
    // Waiting for a list is normal, not a failed delivery. Rotate those
    // entries so an undecoded game cannot starve newer queue items.
    .sort(function(left, right) {
      return left.lastAttempt.localeCompare(right.lastAttempt) ||
        left.rowNumber - right.rowNumber;
    })
    .slice(0, limit);

}

function processAutomationQueueItem(item, force) {

  if (item.destination === "discord")
    return processDiscordQueueItem(
      item,
      force
    );

  updateAutomationQueueItem(
    item.queueId,
    "Unsupported",
    Number(item.attempts) + 1,
    "Delivery is not implemented for " + item.destination + ". No delivery was attempted.",
    item.rowNumber
  );

  return {
    success: false,
    destination:
      item.destination,
    status: "Unsupported"
  };

}

function processDiscordQueueItem(item, force) {

  const prepared = item.eventType === "gameSubmitted"
    ? buildAutomationGameStoryPayload_(item)
    : { ready: true, payload: buildAutomationDiscordPayload(item) };

  if (!prepared.ready) {
    const status = prepared.pending ? "Waiting" : "Failed";
    updateAutomationQueueItem(
      item.queueId,
      status,
      Number(item.attempts),
      prepared.reason,
      item.rowNumber
    );
    return {
      success: prepared.pending === true,
      deferred: prepared.pending === true,
      destination: "discord",
      status: status,
      reason: prepared.reason
    };
  }

  const result =
    sendDiscordAnnouncementPayload(
      item.eventType,
      prepared.payload,
      {
        dedupeKey: item.queueId,
        automationEventId: item.eventId,
        storyGenerated: item.eventType === "gameSubmitted",
        force: force === true
      }
    );

  // A paused Discord webhook has not delivered the story. Keep submitted
  // games in the queue without consuming a retry; resume can send them later.
  // A deduplicated prior delivery, by contrast, has already been sent.
  if (item.eventType === "gameSubmitted" && result.skipped === true && result.duplicate !== true) {
    updateAutomationQueueItem(
      item.queueId,
      "Waiting",
      Number(item.attempts),
      "Waiting for Discord automation to resume.",
      item.rowNumber
    );
    return {
      success: true,
      deferred: true,
      destination: "discord",
      status: "Waiting",
      reason: "Waiting for Discord automation to resume."
    };
  }

  updateAutomationQueueItem(
    item.queueId,
    result.success ? "Sent" : "Retry",
    Number(item.attempts) + 1,
    result.error || result.failure || "",
    item.rowNumber
  );

  return result;

}

function buildAutomationGameStoryPayload_(item) {

  const payload = parseAutomationPayload(item.payload);
  const eventPayload = parseAutomationPayload(payload.payload);
  const game = buildAutomationGamePayloadById_(eventPayload.gameId || eventPayload.id);

  if (!game)
    return { ready: false, pending: true, reason: "Waiting for the submitted canonical game." };

  const winnerId = String(game.winnerArmyListId || "").trim();
  const loserId = String(game.loserArmyListId || "").trim();
  if (winnerId && winnerId === loserId)
    return { ready: false, pending: true, reason: "Waiting for two distinct submitted army lists." };

  const normalize = function(value) {
    return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
  };
  const normalizeCode = function(value) {
    const code = String(value || "").trim();
    try { return decodeURIComponent(code).replace(/\s+/g, ""); }
    catch (error) { return code.replace(/\s+/g, ""); }
  };
  const sides = [
    { player: game.winner, opponent: game.loser, faction: game.winnerFaction,
      id: winnerId, code: game.winnerArmyCode },
    { player: game.loser, opponent: game.winner, faction: game.loserFaction,
      id: loserId, code: game.loserArmyCode }
  ];
  const intelligence = readArmyIntelligenceReadModelPayload();
  if (!intelligence || !Array.isArray(intelligence.lists))
    return { ready: false, pending: true, reason: "Waiting for the army-list decoder read model." };
  const lists = intelligence.lists.filter(function(list) {
    if (list.status !== "decoded" && list.status !== "failed" && list.status !== "pending")
      return false;
    return sides.some(function(side) {
      // A game's submitted code identifies its roster regardless of who
      // originally saved that code. The worker rechecks the canonical army
      // alias as well as the code, then rebinds its player.
      if (normalizeCode(side.code))
        return normalizeCode(list.armyCode) === normalizeCode(side.code);
      if (side.id && String(list.armyListId || "") === side.id)
        return normalize(list.player) === normalize(side.player);
      // The same unambiguous legacy fallback used by the Battle Report.
      return !list.armyListId && normalize(list.player) === normalize(side.player) &&
        normalize(list.opponent) === normalize(side.opponent) &&
        normalize(list.mission) === normalize(game.mission) &&
        Boolean(list.date && game.date) &&
        String(list.date).slice(0, 10) === String(game.date).slice(0, 10);
    });
  });
  if (lists.length > 100)
    return { ready: false, pending: true, reason: "Waiting for unambiguous game-linked army lists." };

  const token = getArmyIntelligenceSchedulerToken_();
  if (!token)
    throw new Error("The story worker credential is not configured.");

  const response = UrlFetchApp.fetch(AUTOMATION_GAME_STORY_WORKER_URL, {
    contentType: "application/json",
    headers: { Authorization: "Bearer " + token },
    method: "post",
    muteHttpExceptions: true,
    payload: JSON.stringify({ game: game, lists: lists })
  });
  const code = response.getResponseCode();
  const text = response.getContentText() || "";
  let result;
  try { result = JSON.parse(text); } catch (error) {
    throw new Error("The story worker returned non-JSON (HTTP " + code + "): " + text.slice(0, 200));
  }

  if (code < 200 || code >= 300)
    throw new Error("The story worker returned HTTP " + code + ": " + String(result.error || "Unknown error"));
  if (result.pending === true)
    return { ready: false, pending: true, reason: result.error || "Waiting for a linked story." };
  if (result.success !== true || !result.story)
    return { ready: false, pending: false, reason: result.error || "The story could not be generated." };

  return { ready: true, payload: buildDiscordGamePayload(game, result.story, result.rosterless === true) };

}

function buildAutomationDiscordPayload(item) {

  const payload =
    parseAutomationPayload(item.payload);

  const eventPayload =
    parseAutomationPayload(payload.payload);

  const template =
    getAutomationTemplateForEvent(item.eventType);

  const context = {
    player: getAutomationString(payload.player),
    division: getAutomationString(payload.division),
    message:
      getAutomationString(payload.message) ||
      item.eventType
  };

  const message =
    template
      ? renderAutomationTemplate(
          template.body,
          context
        )
      : context.message;

  const title =
    template
      ? renderAutomationTemplate(
          template.title,
          context
        )
      : getAutomationEventLabel(item.eventType);

  const content =
    getAutomationString(payload.message) ||
    item.eventType;

  const link =
    buildDeepLink(
      item.eventType,
      {
        id: payload.id,
        gameId: payload.gameId,
        listId: payload.listId,
        streamId: payload.streamId,
        newsId: payload.newsId,
        achievementId: payload.achievementId,
        player: context.player,
        division: context.division,
        message: context.message,
        payload: payload
      }
    );

  return buildDiscordManualPayload({
    content: content,
    eventType: item.eventType,
    link: link.url,
    title: title,
    message: message
  });

}

function buildAutomationGamePayloadById_(gameId) {

  const target = Number(gameId);

  if (!Number.isInteger(target) || target <= 0)
    return null;

  const sheet = lifGetTargetSpreadsheet_().getSheetByName(CONFIG.SHEETS.FORM);

  if (!sheet) return null;
  ensureCanonicalGameIdentities_(sheet);
  const values = sheet.getDataRange().getValues();
  const row = values.slice(1).find(function(candidate, index) {
    return canonicalGameId_(candidate, index + 1) === target;
  });

  if (!row || !validateGame(row))
    return null;

  const winner = determineWinner(row);
  // Use the exact public game projection for story identity, including draws,
  // registered display names and calendar dates. Add private codes below only.
  const playersTable = freezePublicSnapshotTable_(readPublicSnapshotSheet_(
    lifGetTargetSpreadsheet_(), CONFIG.SHEETS.PLAYERS));
  const gameContext = buildPublicSnapshotGameContext_(
    freezePublicSnapshotTable_({ headers: values[0], rows: [row] }),
    buildPublicSnapshotPlayerIndex_(playersTable));
  const game = buildPublicSnapshotGames_(gameContext, [])[0];
  // Analytics omits army codes when a submitted list ID is present. The story
  // worker needs the actual game-submitted codes to check a reused roster.
  // This private queue payload is never the public game projection.
  const winnerPlayerNumber = winner === 2 ? 2 : 1;
  game.winnerArmyCode = getGameEnginePlayerArmyCode(row, winnerPlayerNumber);
  game.loserArmyCode = getGameEnginePlayerArmyCode(row, winnerPlayerNumber === 1 ? 2 : 1);
  game.winnerRosterFingerprint = game.winnerArmyCode ? getArmyIntelligenceHash(game.winnerArmyCode) : "";
  game.loserRosterFingerprint = game.loserArmyCode ? getArmyIntelligenceHash(game.loserArmyCode) : "";
  return game;

}

function appendAutomationEvent(event, rule) {

  const sheet =
    ensureAutomationEventsSheet();

  const eventId =
    "evt-" +
    new Date().getTime() +
    "-" +
    Math.floor(Math.random() * 10000);

  const payload =
    typeof event.payload === "string"
      ? event.payload
      : JSON.stringify(event.payload || {});

  const record = {
    eventId: eventId,
    category:
      event.category ||
      getAutomationEventCategory(event.eventType),
    priority:
      event.priority ||
      rule.priority ||
      "normal",
    player:
      event.player || "",
    division:
      event.division || "",
    timestamp:
      getAutomationTimestamp(),
    message:
      event.message || getAutomationEventLabel(event.eventType),
    payload: payload,
    destinations:
      getRuleDestinations(rule).join(","),
    status:
      event.replay ? "Replayed" : "Published",
    eventType:
      event.eventType
  };

  sheet.appendRow([
    record.eventId,
    record.eventType,
    record.category,
    record.priority,
    record.player,
    record.division,
    record.timestamp,
    record.message,
    record.payload,
    record.destinations,
    record.status
  ]);

  return record;

}

function enqueueAutomationDestination(eventRecord, destination) {

  const sheet =
    ensureAutomationQueueSheet();

  const queueId =
    "queue-" +
    new Date().getTime() +
    "-" +
    Math.floor(Math.random() * 10000);

  const item = {
    queueId: queueId,
    eventId: eventRecord.eventId,
    eventType: eventRecord.eventType,
    destination: destination,
    status: "Pending",
    timestamp: getAutomationTimestamp(),
    attempts: 0,
    lastAttempt: "",
    reason: "",
    payload:
      JSON.stringify({
        title: getAutomationEventLabel(eventRecord.eventType),
        message: eventRecord.message,
        player: eventRecord.player,
        division: eventRecord.division,
        payload: parseAutomationPayload(eventRecord.payload)
      })
  };

  sheet.appendRow([
    item.queueId,
    item.eventId,
    item.eventType,
    item.destination,
    item.status,
    item.timestamp,
    item.attempts,
    item.lastAttempt,
    item.reason,
    item.payload
  ]);

  return item;

}

function replayAutomationEvent(event) {

  return publishLeagueAutomationEvent({
    eventType:
      getAutomationEventTypeFromRecord(event),
    category: event.category,
    priority: event.priority,
    player: event.player,
    division: event.division,
    message: event.message,
    payload: event.payload,
    replay: true
  });

}

function buildAutomationCenterObject() {

  const rules =
    getAutomationRules();

  const queue =
    getAutomationQueue(100);

  const discord =
    getDiscordOperationsStatus();

  return {
    status:
      buildAutomationStatus(queue, discord),
    eventTypes:
      AUTOMATION_EVENT_DEFINITIONS.map(function(definition) {
        return buildAutomationEventType(definition, rules);
      }),
    destinations:
      AUTOMATION_DESTINATIONS,
    rules: rules,
    templates:
      getAutomationTemplates(),
    queue: queue,
    events:
      getAutomationEvents(50),
    discord: discord
  };

}

function buildAutomationStatus(queue, discord) {

  const failed =
    queue.filter(function(item) {
      return item.status === "Failed" || item.status === "Retry";
    });

  const pending =
    queue.filter(function(item) {
      return item.status === "Pending";
    });

  return {
    enabled:
      discord.enabled,
    health:
      failed.length > 0
        ? "yellow"
        : discord.configured
          ? "green"
          : "red",
    discordConnected:
      discord.configured,
    webhookHealthy:
      discord.configured && failed.length === 0,
    lastMessage:
      discord.lastResult ? discord.lastResult.title : "",
    lastFailure:
      failed[0] ? failed[0].reason : "",
    queueSize:
      pending.length,
    retryQueue:
      failed.length,
    lastAutomationRun:
      discord.lastAutomationRun
  };

}

function buildAutomationEventType(definition, rules) {

  const eventType =
    definition[0];

  const rule =
    rules[eventType] ||
    buildDefaultAutomationRule(eventType);

  return {
    eventType: eventType,
    category: definition[1],
    priority: definition[2],
    label: definition[3],
    rule: rule
  };

}

function getAutomationRules() {

  const sheet =
    ensureAutomationRulesSheet();

  const values =
    sheet
      .getDataRange()
      .getValues();

  const rules = {};

  values
    .slice(1)
    .forEach(function(row) {
      const rule =
        buildAutomationRule(row);

      if (rule.eventType !== "")
        rules[rule.eventType] = rule;
    });

  return rules;

}

function getAutomationTemplates() {

  const sheet =
    ensureAutomationTemplatesSheet();

  return sheet
    .getDataRange()
    .getValues()
    .slice(1)
    .map(buildAutomationTemplate)
    .filter(function(template) {
      return template.templateId !== "";
    });

}

function getAutomationQueue(limit) {

  const sheet =
    ensureAutomationQueueSheet();

  const values =
    sheet
      .getDataRange()
      .getValues();

  if (values.length <= 1)
    return [];

  return values
    .slice(1)
    .map(buildAutomationQueueItem)
    .reverse()
    .slice(0, limit || 50);

}

function getAutomationEvents(limit) {

  const sheet =
    ensureAutomationEventsSheet();

  const values =
    sheet
      .getDataRange()
      .getValues();

  if (values.length <= 1)
    return [];

  return values
    .slice(1)
    .map(buildAutomationEventRecord)
    .reverse()
    .slice(0, limit || 50);

}

function setAutomationRuleValues(eventType, updates) {

  const sheet =
    ensureAutomationRulesSheet();

  const rowNumber =
    findAutomationSheetRow(sheet, 1, eventType) ||
    sheet.getLastRow() + 1;

  sheet
    .getRange(rowNumber, 1, 1, AUTOMATION_RULE_HEADERS.length)
    .setValues([[
      eventType,
      updates.enabled,
      updates.portal,
      updates.discord,
      updates.timeline,
      updates.news,
      updates.commissionerFeed,
      updates.email,
      updates.push,
      updates.publicApi,
      updates.priority || "normal",
      updates.templateId || eventType
    ]]);

}

function setAutomationTemplateValues(templateId, updates) {

  const sheet =
    ensureAutomationTemplatesSheet();

  const rowNumber =
    findAutomationSheetRow(sheet, 1, templateId) ||
    sheet.getLastRow() + 1;

  sheet
    .getRange(rowNumber, 1, 1, AUTOMATION_TEMPLATE_HEADERS.length)
    .setValues([[
      templateId,
      updates.eventType,
      updates.name,
      updates.title,
      updates.body,
      updates.discordFormat,
      updates.enabled
    ]]);

}

function updateAutomationQueueItem(queueId, status, attempts, reason, knownRowNumber) {

  const sheet =
    ensureAutomationQueueSheet();

  const rowNumber = Number(knownRowNumber) ||
    findAutomationSheetRow(sheet, 1, queueId);

  if (!rowNumber)
    return;

  sheet
    .getRange(rowNumber, 5)
    .setValue(status);

  sheet
    .getRange(rowNumber, 7)
    .setValue(attempts);

  sheet
    .getRange(rowNumber, 8)
    .setValue(getAutomationTimestamp());

  sheet
    .getRange(rowNumber, 9)
    .setValue(reason || "");

}

function ensureAutomationEventsSheet() {

  return ensureAutomationSheet(
    CONFIG.SHEETS.AUTOMATION_EVENTS,
    AUTOMATION_EVENT_HEADERS
  );

}

function ensureAutomationRulesSheet() {

  const sheet =
    ensureAutomationSheet(
      CONFIG.SHEETS.AUTOMATION_RULES,
      AUTOMATION_RULE_HEADERS
    );

  ensureAutomationDefaultRules(sheet);

  return sheet;

}

function ensureAutomationTemplatesSheet() {

  const sheet =
    ensureAutomationSheet(
      CONFIG.SHEETS.AUTOMATION_TEMPLATES,
      AUTOMATION_TEMPLATE_HEADERS
    );

  ensureAutomationDefaultTemplates(sheet);

  return sheet;

}

function ensureAutomationQueueSheet() {

  return ensureAutomationSheet(
    CONFIG.SHEETS.AUTOMATION_QUEUE,
    AUTOMATION_QUEUE_HEADERS
  );

}

function ensureAutomationSheet(name, headers) {

  const spreadsheet =
    lifGetTargetSpreadsheet_();

  let sheet =
    spreadsheet.getSheetByName(name);

  if (!sheet)
    sheet =
      spreadsheet.insertSheet(name);

  sheet
    .getRange(1, 1, 1, headers.length)
    .setValues([headers]);

  return sheet;

}

function ensureAutomationDefaultRules(sheet) {

  AUTOMATION_EVENT_DEFINITIONS.forEach(function(definition) {
    const eventType =
      definition[0];

    if (findAutomationSheetRow(sheet, 1, eventType))
      return;

    const defaultRule =
      buildDefaultAutomationRule(eventType);

    sheet.appendRow([
      eventType,
      defaultRule.enabled,
      defaultRule.portal,
      defaultRule.discord,
      defaultRule.timeline,
      defaultRule.news,
      defaultRule.commissionerFeed,
      defaultRule.email,
      defaultRule.push,
      defaultRule.publicApi,
      defaultRule.priority,
      defaultRule.templateId
    ]);
  });

}

function ensureAutomationDefaultTemplates(sheet) {

  AUTOMATION_DEFAULT_TEMPLATES.forEach(function(row) {
    const templateId =
      row[0];

    if (findAutomationSheetRow(sheet, 1, templateId))
      return;

    sheet.appendRow([
      templateId,
      row[0],
      row[1],
      row[2],
      row[3],
      row[4],
      true
    ]);
  });

}

function buildDefaultAutomationRule(eventType) {

  const enabledByDefault =
    [
      "gameSubmitted",
      "achievementUnlocked",
      "promotion",
      "relegation",
      "seasonStarted",
      "seasonEnded",
      "hallOfFame",
      "recordBroken",
      "commissionerNews",
      "streamScheduled",
      "systemWarning",
      "integrityAlert",
      "eventLifecycleTransition",
      "weeklyRecap"
    ].indexOf(eventType) !== -1;

  return {
    eventType: eventType,
    enabled: enabledByDefault,
    portal: enabledByDefault,
    discord:
      [
        "gameSubmitted",
        "achievementUnlocked",
        "promotion",
        "relegation",
        "hallOfFame",
        "recordBroken",
        "commissionerNews",
        "streamScheduled",
        "eventLifecycleTransition",
        "weeklyRecap"
      ].indexOf(eventType) !== -1,
    timeline:
      [
        "gameSubmitted",
        "achievementUnlocked",
        "promotion",
        "relegation",
        "hallOfFame",
        "recordBroken",
        "eventLifecycleTransition"
      ].indexOf(eventType) !== -1,
    news:
      [
        "commissionerNews",
        "seasonStarted",
        "seasonEnded",
        "eventLifecycleTransition",
        "leagueChampion",
        "divisionChampion"
      ].indexOf(eventType) !== -1,
    commissionerFeed: enabledByDefault,
    email: false,
    push: false,
    publicApi: false,
    priority:
      getAutomationEventPriority(eventType),
    templateId: eventType
  };

}

function getAutomationTemplateForEvent(eventType) {

  return getAutomationTemplates()
    .filter(function(template) {
      return (
        template.enabled &&
        template.eventType === eventType
      );
    })[0] || null;

}

function renderAutomationTemplate(template, context) {

  return getAutomationString(template)
    .replace(/{{player}}/g, context.player || "League")
    .replace(/{{division}}/g, context.division || "All Divisions")
    .replace(/{{message}}/g, context.message || "");

}

function buildAutomationRule(row) {

  return {
    eventType: getAutomationString(row[0]),
    enabled: getAutomationBoolean(row[1]),
    portal: getAutomationBoolean(row[2]),
    discord: getAutomationBoolean(row[3]),
    timeline: getAutomationBoolean(row[4]),
    news: getAutomationBoolean(row[5]),
    commissionerFeed: getAutomationBoolean(row[6]),
    email: getAutomationBoolean(row[7]),
    push: getAutomationBoolean(row[8]),
    publicApi: getAutomationBoolean(row[9]),
    priority: getAutomationString(row[10]) || "normal",
    templateId: getAutomationString(row[11])
  };

}

function buildAutomationTemplate(row) {

  return {
    templateId: getAutomationString(row[0]),
    eventType: getAutomationString(row[1]),
    name: getAutomationString(row[2]),
    title: getAutomationString(row[3]),
    body: getAutomationString(row[4]),
    discordFormat: getAutomationString(row[5]) || "embed",
    enabled: getAutomationBoolean(row[6])
  };

}

function buildAutomationQueueItem(row) {

  return {
    queueId: getAutomationString(row[0]),
    eventId: getAutomationString(row[1]),
    eventType: getAutomationString(row[2]),
    destination: getAutomationString(row[3]),
    status: getAutomationString(row[4]),
    timestamp: getAutomationString(row[5]),
    attempts: Number(row[6]) || 0,
    lastAttempt: getAutomationString(row[7]),
    reason: getAutomationString(row[8]),
    payload: getAutomationString(row[9])
  };

}

function buildAutomationEventRecord(row) {

  return {
    eventId: getAutomationString(row[0]),
    eventType: getAutomationString(row[1]),
    category: getAutomationString(row[2]),
    priority: getAutomationString(row[3]),
    player: getAutomationString(row[4]),
    division: getAutomationString(row[5]),
    timestamp: getAutomationString(row[6]),
    message: getAutomationString(row[7]),
    payload: getAutomationString(row[8]),
    destinations: getAutomationString(row[9]),
    status: getAutomationString(row[10])
  };

}

function getRuleDestinations(rule) {

  return AUTOMATION_DESTINATIONS
    .filter(function(destination) {
      return rule[destination] === true;
    });

}

function getAutomationEventTypeFromRecord(event) {

  return getAutomationString(event.eventType) ||
    AUTOMATION_EVENT_DEFINITIONS
      .filter(function(definition) {
        return definition[1] === event.category;
      })
      .map(function(definition) {
        return definition[0];
      })[0] ||
    "commissionerNews";

}

function getAutomationEventLabel(eventType) {

  const match =
    AUTOMATION_EVENT_DEFINITIONS
      .filter(function(definition) {
        return definition[0] === eventType;
      })[0];

  return match
    ? match[3]
    : eventType;

}

function getAutomationEventCategory(eventType) {

  const match =
    AUTOMATION_EVENT_DEFINITIONS
      .filter(function(definition) {
        return definition[0] === eventType;
      })[0];

  return match
    ? match[1]
    : "Automation";

}

function getAutomationEventPriority(eventType) {

  const match =
    AUTOMATION_EVENT_DEFINITIONS
      .filter(function(definition) {
        return definition[0] === eventType;
      })[0];

  return match
    ? match[2]
    : "normal";

}

function getStandingsSnapshot() {

  return {
    main:
      JSON.parse(getStandings({ parameter: { division: "main" } }).getContent()),
    pga:
      JSON.parse(getStandings({ parameter: { division: "pga" } }).getContent()),
    pgb:
      JSON.parse(getStandings({ parameter: { division: "pgb" } }).getContent())
  };

}

function getAutomationHealthSummary() {

  const integrity =
    JSON.parse(getIntegrityDashboard().getContent());

  return {
    healthScore:
      integrity.integrity ? integrity.integrity.healthScore : 0,
    healthStatus:
      integrity.integrity ? integrity.integrity.healthStatus : "unknown",
    errors:
      integrity.integrity ? integrity.integrity.summary.errors : 0,
    warnings:
      integrity.integrity ? integrity.integrity.summary.warnings : 0
  };

}

function safeAutomationJson(callback) {

  try {
    return JSON.parse(callback().getContent());
  }
  catch (err) {
    return {
      error:
        String(err && err.message ? err.message : err)
    };
  }

}

function findAutomationSheetRow(sheet, column, value) {

  const values =
    sheet
      .getDataRange()
      .getValues();

  for (
    let index = 1;
    index < values.length;
    index++
  ) {
    if (getAutomationString(values[index][column - 1]) === value)
      return index + 1;
  }

  return 0;

}

function parseAutomationPayload(payload) {

  if (payload && typeof payload === "object")
    return payload;

  try {
    return JSON.parse(getAutomationString(payload) || "{}");
  }
  catch (err) {
    return {};
  }

}

function getAutomationTimestamp() {

  return Utilities.formatDate(
    new Date(),
    Session.getScriptTimeZone(),
    "yyyy-MM-dd HH:mm:ss"
  );

}

function getAutomationString(value) {

  if (value === null || value === undefined)
    return "";

  return String(value).trim();

}

function getAutomationBoolean(value) {

  if (value === true)
    return true;

  return [
    "true",
    "yes",
    "1",
    "on"
  ].indexOf(
    getAutomationString(value).toLowerCase()
  ) !== -1;

}
