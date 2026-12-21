/*******************************************************
 * ArmyIntelligenceApi.gs
 *
 * Disposable decoded army-list snapshots. Source game and
 * community army-list records remain authoritative.
 *******************************************************/

const ARMY_INTELLIGENCE_READ_MODEL_KEY = "armyIntelligence:v4";
const ARMY_INTELLIGENCE_READ_MODEL_CHUNK_SIZE = 45000;
const ARMY_INTELLIGENCE_WORKER_TOKEN_HASH =
  "d7f5f3b0ac7b579da01c271143fd1103a282f5aa1996d547c4b946b0c78d5e4f";
const ARMY_INTELLIGENCE_READ_MODEL_HEADERS = [
  "Key",
  "Generated At",
  "Chunk Index",
  "Payload JSON Chunk"
];

function getArmyIntelligenceSources() {

  return jsonOutput({
    success: true,
    sources: buildArmyIntelligenceSources()
  });

}

function requireArmyIntelligenceWorkerOrPermission(e, handler) {

  if (isAuthorizedArmyIntelligenceWorkerRequest(e))
    return handler({
      authenticated: true,
      machine: true,
      user: {
        enabled: true,
        role: "Commissioner"
      }
    });

  return requireApiPermission(e, "manageCache", handler);

}

function isAuthorizedArmyIntelligenceWorkerRequest(e) {

  const parameters = getApiParameters(e);
  const token = getApiParameter(parameters, "workerToken");

  if (!token)
    return false;

  const storedHash =
    getArmyIntelligenceString(ARMY_INTELLIGENCE_WORKER_TOKEN_HASH);

  if (!storedHash)
    return false;

  return constantTimeArmyIntelligenceStringEqual(
    getArmyIntelligenceHash(token),
    storedHash
  );

}

function constantTimeArmyIntelligenceStringEqual(left, right) {

  const leftText = getArmyIntelligenceString(left);
  const rightText = getArmyIntelligenceString(right);
  const length = Math.max(leftText.length, rightText.length);
  let difference = leftText.length ^ rightText.length;

  for (let index = 0; index < length; index++)
    difference |=
      (leftText.charCodeAt(index % (leftText.length || 1)) || 0) ^
      (rightText.charCodeAt(index % (rightText.length || 1)) || 0);

  return difference === 0;

}

function refreshArmyIntelligence(e) {
  ensureCanonicalGameIdentities_(lifGetTargetSpreadsheet_().getSheetByName(CONFIG.SHEETS.FORM));

  const parameters =
    getApiParameters(e);

  const snapshotsJson =
    getApiParameter(parameters, "snapshots");

  if (!snapshotsJson)
    return jsonOutput({
      success: true,
      sourceCount: buildArmyIntelligenceSources().length,
      status: "Ready",
      updated: 0
    });

  const snapshots =
    JSON.parse(snapshotsJson);

  if (!Array.isArray(snapshots))
    throw new Error("snapshots must be a JSON array.");

  const publishPublicSnapshot =
    getApiParameter(parameters, "publishPublicSnapshot") === "true";

  const deferReadModelRebuild =
    getApiParameter(parameters, "deferReadModelRebuild") === "true";

  const finalizeMigration =
    getApiParameter(parameters, "finalizeMigration") === "true";

  if (!snapshots.length && finalizeMigration) {
    rebuildArmyIntelligenceReadModelPayloadAndPersist();
    rebuildArmyListsReadModelPayloadAndPersist();
    invalidatePortalCacheGroup("armyIntelligence");

    const finalizedPublication = publishPublicSnapshot
      ? runFullPublicSnapshotRefresh()
      : null;
    return jsonOutput({
      success: !publishPublicSnapshot || (finalizedPublication && finalizedPublication.success === true),
      publication: finalizedPublication,
      status: !publishPublicSnapshot || (finalizedPublication && finalizedPublication.success === true) ? "Migration finalized" : "Publication failed",
      updated: 0
    });
  }

  if (!snapshots.length && publishPublicSnapshot) {
    const triggerConfiguration = reconcileTwiceDailyPublicSnapshotTriggers();
    const publication = runFullPublicSnapshotRefresh();
    return jsonOutput({
      success: publication && publication.success === true,
      publication: publication,
      triggerConfiguration: triggerConfiguration,
      status: publication && publication.success === true ? "Published" : "Publication failed",
      updated: 0
    });
  }

  const authoritativeSources =
    buildArmyIntelligenceSources();

  const sourcesByKey = {};

  authoritativeSources.forEach(function(source) {
    sourcesByKey[source.snapshotKey] = source;
  });

  const persistedSnapshots =
    getPersistedArmyIntelligenceSnapshotLookup();

  const rejectedSnapshots = [];
  const rows =
    snapshots.map(function(snapshot) {
      try {
      const source =
        sourcesByKey[
          getArmyIntelligenceString(snapshot && snapshot.snapshotKey)
        ];

      if (!source)
        throw new Error("Army Intelligence snapshot source is not authoritative.");

      validateArmyIntelligenceRefreshSnapshot(source, snapshot);

      const persisted =
        findPersistedArmyIntelligenceSnapshot(
          source,
          persistedSnapshots
        );

      if (
        snapshot.status === "failed" &&
        persisted &&
        persisted.status === "decoded" &&
        !isDeterministicInvalidArmyIntelligenceFailure_(snapshot)
      )
        return null;

      return buildPersistedArmyIntelligenceSnapshotRow(source, snapshot);
      } catch (error) {
        rejectedSnapshots.push({ snapshotKey: getArmyIntelligenceString(snapshot && snapshot.snapshotKey),
          error: String(error.message || error).slice(0, 300) });
        return null;
      }
    })
    .filter(Boolean);

  upsertPersistedArmyIntelligenceSnapshotRows(rows);

  if (deferReadModelRebuild)
    return jsonOutput({
      deferredReadModelRebuild: true,
      sourceCount: authoritativeSources.length,
      status: "Persisted",
      success: true,
      rejectedSnapshots: rejectedSnapshots,
    updated: rows.length
    });

  armyReadBatch_ = {sources:authoritativeSources};
  try {
    rebuildArmyIntelligenceReadModelPayloadAndPersist();
    rebuildArmyListsReadModelPayloadAndPersist();
  } finally { armyReadBatch_ = null; }
  invalidatePortalCacheGroup("armyIntelligence");

  const publication = publishPublicSnapshot ? runFullPublicSnapshotRefresh() : null;

  return jsonOutput({
    success: true,
    publication: publication,
    sourceCount: authoritativeSources.length,
    status: "Refreshed",
    rejectedSnapshots: rejectedSnapshots,
    updated: rows.length
  });

}

function isDeterministicInvalidArmyIntelligenceFailure_(snapshot) {

  return Boolean(
    snapshot &&
    snapshot.status === "failed" &&
    getArmyIntelligenceString(snapshot.pipelineVersion) === ARMY_INTELLIGENCE_PIPELINE_VERSION &&
    getArmyIntelligenceString(snapshot.tacticalSchemaVersion) === ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION &&
    /Invalid IDs in Army Code/i.test(getArmyIntelligenceString(snapshot.error))
  );

}

function validateArmyIntelligenceRefreshSnapshot(source, snapshot) {

  if (!snapshot || typeof snapshot !== "object")
    throw new Error("Invalid Army Intelligence snapshot.");

  const expected = {
    armyCodeHash: getArmyIntelligenceString(source.armyCodeHash),
    armyListId: getArmyIntelligenceString(source.armyListId),
    snapshotKey: getArmyIntelligenceString(source.snapshotKey),
    sourceId: getArmyIntelligenceString(source.sourceId),
    sourcePlayer: getArmyIntelligenceString(source.sourcePlayer),
    sourceType: getArmyIntelligenceString(source.sourceType)
  };

  Object.keys(expected).forEach(function(key) {
    if (getArmyIntelligenceString(snapshot[key]) !== expected[key])
      throw new Error("Army Intelligence snapshot identity mismatch: " + key + ".");
  });

  const status =
    getArmyIntelligenceString(snapshot.status);

  if (status !== "decoded" && status !== "failed")
    throw new Error("Invalid Army Intelligence snapshot status.");

  if (status === "decoded") {
    if (!snapshot.decoded || typeof snapshot.decoded !== "object")
      throw new Error("Decoded Army Intelligence snapshot is missing its payload.");

    const decoderVersion =
      getArmyIntelligenceString(snapshot.decoded.decoderVersion);

    if (!decoderVersion || decoderVersion !== getArmyIntelligenceString(snapshot.decoderVersion))
      throw new Error("Army Intelligence decoder version mismatch.");

    if (getArmyIntelligenceHash(snapshot.decoded.armyCode) !== expected.armyCodeHash)
      throw new Error("Army Intelligence snapshot Army Code mismatch.");

    if (
      getArmyIntelligenceString(snapshot.pipelineVersion) !== ARMY_INTELLIGENCE_PIPELINE_VERSION ||
      getArmyIntelligenceString(snapshot.decoded.pipelineVersion) !== ARMY_INTELLIGENCE_PIPELINE_VERSION ||
      getArmyIntelligenceString(snapshot.tacticalSchemaVersion) !== ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION ||
      getArmyIntelligenceString(snapshot.decoded.tacticalSchemaVersion) !== ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION
    ) throw new Error("Army Intelligence tactical snapshot schema mismatch.");

    validateArmyIntelligenceTacticalMetadata_(snapshot.decoded);
  }

}

function validateArmyIntelligenceTacticalMetadata_(decoded) {

  if (!decoded.enrichment || decoded.enrichment.status !== "complete")
    throw new Error("Army Intelligence tactical enrichment is incomplete.");

  const entries = getPersistedArmyIntelligenceDecodedEntries(decoded);
  if (!entries.length)
    throw new Error("Army Intelligence tactical snapshot has no profiles.");

  entries.forEach(function(entry) {
    if (entry.bs == null || !isFinite(Number(entry.bs)) || entry.cc == null || !isFinite(Number(entry.cc)) || !Array.isArray(entry.skills))
      throw new Error("Army Intelligence profile BS, CC, or skills are incomplete.");

    const sourceWeapons = Array.isArray(entry.weapons) ? entry.weapons : [];
    const canonicalWeapons = Array.isArray(entry.weaponProfiles) ? entry.weaponProfiles : [];
    if (sourceWeapons.length && !canonicalWeapons.length)
      throw new Error("Army Intelligence canonical weapon metadata is incomplete.");

    canonicalWeapons.forEach(function(weapon) {
      const canonicalBurst = weapon.burstStatus === "canonical" && weapon.burst != null && isFinite(Number(weapon.burst));
      const notApplicable = weapon.burstStatus === "not-applicable" && weapon.burst == null;
      if (!getArmyIntelligenceString(weapon.name) || (!canonicalBurst && !notApplicable))
        throw new Error("Army Intelligence canonical weapon Burst is incomplete.");
    });
  });

}

function buildPersistedArmyIntelligenceSnapshotRow(source, snapshot) {

  const decoded =
    snapshot.decoded || null;

  const totals =
    decoded && decoded.totals
      ? decoded.totals
      : {};

  const entries =
    getPersistedArmyIntelligenceDecodedEntries(decoded);

  const envelope = {
    armyCodeHash: source.armyCodeHash,
    armyListId: source.armyListId || "",
    decoded: decoded,
    decodedAt: snapshot.decodedAt || new Date().toISOString(),
    decoderVersion: snapshot.decoderVersion || "",
    error: snapshot.error || "",
    pipelineVersion: snapshot.pipelineVersion || "",
    snapshotKey: source.snapshotKey,
    sourceId: source.sourceId,
    sourcePlayer: source.sourcePlayer,
    sourceType: source.sourceType,
    tacticalSchemaVersion: snapshot.tacticalSchemaVersion || "",
    status: snapshot.status
  };

  return [
    getPersistedArmyIntelligenceStorageKey(source),
    envelope.decodedAt,
    envelope.decoderVersion,
    source.player,
    decoded && decoded.faction ? decoded.faction : source.faction,
    decoded && decoded.sectorial ? decoded.sectorial : source.sectorial,
    decoded && decoded.listName ? decoded.listName : source.mission,
    Number(totals.points) || 0,
    Number(totals.swc) || 0,
    entries.length,
    JSON.stringify(envelope)
  ];

}

function getPersistedArmyIntelligenceStorageKey(source) {

  const armyListId =
    getArmyIntelligenceString(source.armyListId);

  return armyListId
    ? "army-list:" + armyListId
    : "army-code:" + getArmyIntelligenceString(source.armyCodeHash);

}

function getPersistedArmyIntelligenceDecodedEntries(decoded) {

  const entries = [];

  ((decoded && decoded.combatGroups) || []).forEach(function(group) {
    (group.entries || []).forEach(function(entry) {
      entries.push(entry);
    });
  });

  return entries;

}

function upsertPersistedArmyIntelligenceSnapshotRows(rows) {

  if (rows.length === 0)
    return;

  const spreadsheet =
    lifGetTargetSpreadsheet_();

  let sheet =
    spreadsheet.getSheetByName(CONFIG.SHEETS.ARMY_INTELLIGENCE);

  if (!sheet)
    sheet = spreadsheet.insertSheet(CONFIG.SHEETS.ARMY_INTELLIGENCE);

  if (sheet.getLastRow() === 0)
    sheet.appendRow(ARMY_INTELLIGENCE_HEADERS);

  const keys = {};

  if (sheet.getLastRow() > 1)
    sheet
      .getRange(2, 1, sheet.getLastRow() - 1, 1)
      .getValues()
      .forEach(function(row, index) {
        const key = getArmyIntelligenceString(row[0]);
        if (key)
          keys[key] = index + 2;
      });

  rows.forEach(function(row) {
    const key = getArmyIntelligenceString(row[0]);

    if (keys[key])
      sheet.getRange(keys[key], 1, 1, ARMY_INTELLIGENCE_HEADERS.length).setValues([row]);
    else {
      sheet.appendRow(row);
      keys[key] = sheet.getLastRow();
    }
  });

}

function getArmyIntelligence(e) {

  const parameters =
    getApiParameters(e);

  const scope =
    getApiParameter(parameters, "scope")
      .toLowerCase();

  const readModel =
    readArmyIntelligenceReadModelPayload();

  if (scope) {
    if (!readModel)
      return jsonOutput({
        success: false,
        error: "Army Intelligence read model is temporarily unavailable."
      });

    if (scope === "summary")
      return jsonOutput(
        buildArmyIntelligencePublicSummaryProjection(readModel)
      );

    if (scope === "faction")
      return jsonOutput(
        buildArmyIntelligencePublicFactionProjection(
          readModel,
          getApiParameter(parameters, "faction")
        )
      );

    return jsonOutput({
      success: false,
      error: "Unsupported Army Intelligence scope."
    });
  }

  if (readModel)
    return jsonOutput(readModel);

  return jsonOutput(
    rebuildArmyIntelligenceReadModelPayloadAndPersist()
  );

}

function getArmyIntelligenceSnapshotState() {

  const registry = buildKnownArmyListRegistry();

  return jsonOutput({
    success: true,
    lists: buildArmyIntelligenceListsFromCanonicalSources(registry.counts)
  });

}

// Audited 2026-12-21. Keep original receipts. Corrected submissions no longer match.
function isArmyLegacyProfile(row) {
  return row.status === "failed" && row.error === "Invalid IDs in Army Code: Infinity-Data deterministically rejected an out-of-date unit option." &&
    [
  "0272853e9a2d5b48cab0e890f5dc5087d4035ccff08f60cc88595e51247e67df",
  "073c19f5957e642147bac768cbb4e9bc8c08c5aaeebd497c4e2dc7f6870a60b4",
  "0aebd3b21a593af1595c32632dcc3bbf291867f333edb6971cc5200e18a137a1",
  "0eafb85f64154c2c149c73e0da240e6fc2d5cc78da8093c74b5365aff67e4a3a",
  "1142ff6bc7298b9c2241028bd0e98578a102091b2e74d3bf927544fdc6066cb4",
  "1520919ba1d92c5ed8f9646f0e55036123d86297f3ad95a6c80da690194a62ed",
  "170643e216813650f4b60103d6a3e88afe7f55cbd9d79d245597edeaa2062ea5",
  "184d1f68ce9554bacccc12bd023222c3eb0d2ad25e72e56e58a9e33bffff62e4",
  "2e40d623f571efe3b317373dcb54bfa6dc19f64a21d8517963d2ea540d4be609",
  "2ef8b319ed61f199c30b84a63aa21733ce6eabcfac1eb61fc0f4c79b2622de1a",
  "31a3a2ee4f954234c654e253e4a5a5c7095cd053b7f585889502396ab24ac07b",
  "3344e4a19dd3b8f8d7ae32a7ab6850278941fad5414c3ef5dbf924b499bee32c",
  "365d51c3fe15b3371642cc1f69a3fc3afc75fb71b22744b1dc4d9dba8ba64400",
  "375cbf2ede7df71add16c1ba8d991eeae8994a5b4754c0010edc68da4c9edb5c",
  "491b52728c7fcc637dde8460e291842c0a560fc4d8a2efbbe17800398faac413",
  "4c456c18fdec46b67d3247570d39773e77756e130e9adb5982e69ee254976702",
  "5a6b7320a498246492b6d81ba9d50c597b1922bc9087c8936cd3e5a47eca22ef",
  "5d96aca3729053f8c68306f809ec75f4f554946290b0aa80d7e083d4cadb440a",
  "68dfb98e43359f1c17ff97d5bab1a3cebf6f46bd7de67a71e2b0e195e59505ed",
  "6fc7e1e82a48a07ecee4ecbab1526fd91fecb484fe9158b48946eab5e4cd6235",
  "7579266283d702a9056ca761a2b6970e7db46c9d5ed16e127a490cd32bc2de80",
  "86acb9836e88f77a247756a36e5181fa39521738e5e79f119356f67f74011793",
  "873391720fe2181a7585a7cac7d3049b7f3b7c088fe2bdf38b382cb9e8034065",
  "8a5dd1346dc6be586e8cc25eb71b3e7809c5d7cdbebeae74b98e0b7f154f02bb",
  "9ba1e53e02cec42d4f67c88207fd2d7e1f9d18b78a522e174b2ecb963f674af8",
  "aa3ce7b2168d0a3600e99e5603291057772f7acff2f180c676a622997a3417eb",
  "aa5cd8805fc0b53daae5587c64c19bfb7ebca53f416ca271b637974f8aaa2f17",
  "ac07bebde432a5d251e84b9248366defe3d5b785be77c3380c2631a982c190d5",
  "ae914a810c81ad8558629a29f169802de7f8651b6b3c0ab48e8f6bda63c6e395",
  "b4fa6c466de9deac4dae9763dc8e48a72404d275118b0f524aff206755715869",
  "b725f691669233cd379e6a5b0c4230fa68e409eb9ba501a754af85b282c98fd8",
  "cfca1a5125330b5b3370c0a21466c4a63456adf6af602a9a1c137a77499a412b",
  "d7ccf85f84937619ef3ee72c07d10802e8ce9619a509a6473b9d9a349f0c8a62",
  "eae2dd54769633ccbcd7b91d1c2b6eef7dc6173db7494fd822a9fc6bae5ac5b1",
  "eceefeb1cb4b710a542965a1b24f93778886b6c531d9d71e9d2e4c95c765613d",
  "f05b669f4add38ad698b4d66d98793d1c819e4790485f03ec907d64c51ca1484",
  "f2155605453651e610dcc6aa70b1f89540936eab1f8d984f112411b4c610693a",
  "ff690c263c028b53c6b74e3a209dcb2430871b52c8b25e5a8050b5b0b1dcbe21"
].indexOf(getArmyIntelligenceHash(row.snapshotKey + "|" + row.armyCodeHash)) !== -1;
}

function buildArmyIntelligencePublicSummaryProjection(readModel) {
  const historical = readModel && Array.isArray(readModel.lists) && readModel.summary && readModel.summary.legacyLists == null
    ? readModel.lists.filter(isArmyLegacyProfile).length : 0;

  const summary =
    readModel && readModel.summary || {};

  const optionsByKey = {};

  (Array.isArray(readModel.lists) ? readModel.lists : [])
    .filter(isArmyIntelligencePublicDecodedSource)
    .forEach(function(list) {
      const decoded = list.decoded || {};
      const faction =
        canonicalizeArmyParentFaction(
          normalizeArmyIntelligencePublicArmyName(
            decoded.faction || list.faction
          )
        );

      [
        faction,
        normalizeArmyIntelligencePublicArmyName(
          decoded.sectorial || list.sectorial
        )
      ].forEach(function(name) {
        const key =
          normalizeArmyIntelligencePublicIdentity(name);

        if (
          key &&
          Object.prototype.hasOwnProperty.call(ARMY_REGISTRY_PARENT_MAP, name) &&
          !optionsByKey[key]
        )
          optionsByKey[key] = name;
      });
    });

  return {
    success: true,
    scope: "summary",
    options: Object.keys(optionsByKey)
      .map(function(key) {
        return optionsByKey[key];
      })
      .sort(function(left, right) {
        return left.localeCompare(right);
      }),
    decodedLists: Number(summary.decodedLists) || 0,
    pendingLists: Number(summary.pendingLists) || 0,
    legacyLists: Number(summary.legacyLists) || historical,
    failedLists: Math.max(0, (Number(summary.failedLists) || 0) - historical)
  };

}


const armyIndexes_ = new WeakMap();
function armyIndex_(model) {
  if (armyIndexes_.has(model)) return armyIndexes_.get(model);
  const index = {groups:new Map(), ids:new Map(), codes:new Map()};
  (model.lists || []).forEach(function(list) {
    if (!isArmyIntelligencePublicDecodedSource(list)) return;
    const group = normalizeArmyIntelligencePublicArmyName(list.decoded.sectorial || list.sectorial);
    if (!index.groups.has(group)) index.groups.set(group, []);
    index.groups.get(group).push(list);
  });
  (model.armyLists || []).forEach(function(list) {
    const id = getArmyIntelligenceString(list.id);
    const code = getArmyIntelligenceString(list.armyCode);
    if (id && !index.ids.has(id)) index.ids.set(id, list);
    if (code && !index.codes.has(code)) index.codes.set(code, list);
  });
  armyIndexes_.set(model, index);
  return index;
}

function buildArmyIntelligencePublicFactionProjection(readModel, requestedFaction) {

  const faction =
    normalizeArmyIntelligencePublicArmyName(requestedFaction);

  if (!faction)
    return {
      success: false,
      error: "A faction or sectorial is required."
    };

  const uniqueByIdentity = {};
  const uniqueLists = [];

  (armyIndex_(readModel).groups.get(faction) || []).forEach(function(list) {
      const identity =
        buildArmyIntelligencePublicListIdentity(list);

      if (!identity)
        return;

      const result =
        getArmyIntelligenceString(list.result)
          .toLowerCase();

      const existing =
        uniqueByIdentity[identity];

      if (existing) {
        if (result && existing.results.indexOf(result) === -1)
          existing.results.push(result);

        return;
      }

      const projection =
        Object.assign({}, list, {
          results: result ? [result] : []
        });

      uniqueByIdentity[identity] = projection;
      uniqueLists.push(projection);
    });

  return {
    success: true,
    scope: "faction",
    faction: faction,
    lists: uniqueLists,
    armyLists: buildArmyIntelligencePublicFactionArmyLists(
      uniqueLists,
      armyIndex_(readModel)
    )
  };

}

function isArmyIntelligencePublicDecodedSource(list) {

  const sourceType =
    getArmyIntelligenceString(list && list.sourceType)
      .toLowerCase();

  return Boolean(
    list &&
    list.status === "decoded" &&
    list.decoded &&
    ["league", "casual", "tournament"].indexOf(sourceType) !== -1
  );

}

function buildArmyIntelligencePublicListIdentity(list) {

  const player =
    normalizeArmyIntelligencePublicIdentity(list && list.player);

  const armyCodeHash =
    getArmyIntelligenceString(list && list.armyCodeHash)
      .toLowerCase();

  return player && armyCodeHash
    ? player + ":" + armyCodeHash
    : "";

}

function buildArmyIntelligencePublicFactionArmyLists(lists, armyLists) {

  const projected = [];
  const index = Array.isArray(armyLists) ? armyIndex_({armyLists:armyLists}) : armyLists;

  lists.forEach(function(list) {
    const sourceId =
      getArmyIntelligenceString(list.sourceId);

    const armyCode =
      getArmyIntelligenceString(list.armyCode);

    const match = index.ids.get(sourceId) || index.codes.get(armyCode);
    if (match)
      projected.push(match);
  });

  return projected;

}

const armyNames_ = new Map();
function normalizeArmyIntelligencePublicArmyName(value) {
  if (armyNames_.has(value)) return armyNames_.get(value);

  const canonical =
    canonicalizeArmyName(value);

  const key =
    normalizeArmyIntelligencePublicIdentity(canonical);

  const explicitNames = {
    "force de reponse rapide merovingienne": "Force de Réponse Rapide Merovingienne",
    "starco free company of the star": "StarCo"
  };

  if (explicitNames[key])
    return explicitNames[key];

  const registryName =
    Object.keys(ARMY_REGISTRY_PARENT_MAP)
      .find(function(name) {
        return normalizeArmyIntelligencePublicIdentity(name) === key;
      });

  armyNames_.set(value, registryName || canonical);
  return registryName || canonical;

}

function normalizeArmyIntelligencePublicIdentity(value) {

  return getArmyIntelligenceString(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

}

function rebuildArmyIntelligenceReadModel() {

  const payload =
    rebuildArmyIntelligenceReadModelPayloadAndPersist();

  return {
    lists: payload.lists.length
  };

}

function rebuildArmyIntelligenceReadModelPayloadAndPersist() {

  const payload =
    rebuildArmyIntelligenceReadModelPayload();

  const rows =
    buildArmyIntelligenceReadModelRowsFromPayload(
      payload
    );

  const spreadsheet =
    lifGetTargetSpreadsheet_();

  if (!spreadsheet.getSheetByName(CONFIG.SHEETS.ARMY_INTELLIGENCE_READ_MODEL))
    spreadsheet.insertSheet(CONFIG.SHEETS.ARMY_INTELLIGENCE_READ_MODEL);

  writeSheet(
    CONFIG.SHEETS.ARMY_INTELLIGENCE_READ_MODEL,
    rows
  );

  if (typeof markPublicArmyWorkspaceProjectionDirty_ === "function")
    markPublicArmyWorkspaceProjectionDirty_(["intelligence"]);

  return payload;

}

function rebuildArmyIntelligenceReadModelPayload() {

  const knownArmyListRegistry =
    buildKnownArmyListRegistry();

  const responseLists =
    buildArmyIntelligenceListsFromCanonicalSources(
      knownArmyListRegistry.counts
    );

  return {
    success: true,
    armyLists: knownArmyListRegistry.lists,
    lists: responseLists,
    summary: buildArmyIntelligenceSummary(responseLists)
  };

}

function buildArmyIntelligenceReadModelRows(armyIntelligenceRows) {

  const payload =
    buildArmyIntelligenceReadModelPayloadFromRows(
      armyIntelligenceRows
    );

  return buildArmyIntelligenceReadModelRowsFromPayload(payload);

}

function buildArmyIntelligenceReadModelRowsFromPayload(payload) {

  const generatedAt =
    new Date().toISOString();

  const json =
    JSON.stringify(payload);

  const rows = [
    ARMY_INTELLIGENCE_READ_MODEL_HEADERS
  ];

  for (
    let offset = 0, index = 1;
    offset < json.length;
    offset += ARMY_INTELLIGENCE_READ_MODEL_CHUNK_SIZE, index += 1
  )
    rows.push([
      ARMY_INTELLIGENCE_READ_MODEL_KEY,
      generatedAt,
      index,
      "\u200B" + json.slice(
        offset,
        offset + ARMY_INTELLIGENCE_READ_MODEL_CHUNK_SIZE
      )
    ]);

  if (rows.length === 1)
    rows.push([
      ARMY_INTELLIGENCE_READ_MODEL_KEY,
      generatedAt,
      1,
      "\u200B" + json
    ]);

  return rows;

}

function buildArmyIntelligenceReadModelPayloadFromRows(armyIntelligenceRows) {

  const responseLists =
    mapDeterministicArmyIntelligenceRows(
      armyIntelligenceRows
    );

  const armyLists =
    buildArmyIntelligenceArmyListsFromReadModelLists(
      responseLists
    );

  return {
    success: true,
    armyLists: armyLists,
    lists: responseLists,
    summary: buildArmyIntelligenceSummary(responseLists)
  };

}

function buildArmyIntelligenceArmyListsFromReadModelLists(lists) {

  return lists.map(function(list) {

    const decoded =
      list.decoded || {};

    const totals =
      decoded.totals || {};

    return {
      id: Number(list.sourceId) || 0,
      armyCode: getArmyIntelligenceString(list.armyCode),
      armyLink: "",
      armyName: getArmyIntelligenceString(decoded.listName),
      faction: getArmyIntelligenceString(list.faction),
      player: getArmyIntelligenceString(list.player),
      playerDisplayName: getArmyIntelligenceString(list.player),
      points: Number(totals.points) || 0,
      sectorial: getArmyIntelligenceString(list.sectorial),
      source: "League",
      submissionDate: getArmyIntelligenceString(list.date),
      swc: Number(totals.swc) || 0
    };

  });

}

function readArmyIntelligenceReadModelPayload() {

  const sheet =
    lifGetTargetSpreadsheet_()
      .getSheetByName(CONFIG.SHEETS.ARMY_INTELLIGENCE_READ_MODEL);

  if (!sheet || sheet.getLastRow() < 2)
    return null;

  const rows =
    sheet
      .getRange(
        2,
        1,
        sheet.getLastRow() - 1,
        ARMY_INTELLIGENCE_READ_MODEL_HEADERS.length
      )
      .getValues()
      .filter(function(row) {
        return row[0] === ARMY_INTELLIGENCE_READ_MODEL_KEY;
      })
      .sort(function(left, right) {
        return Number(left[2]) - Number(right[2]);
      });

  if (rows.length === 0)
    return null;

  const json =
    rows.map(function(row) {
      // Keep chunks literal in Sheets and preserve JSON string whitespace.
      // Legacy chunks remain readable; new chunks carry a non-formula prefix.
      const chunk = row[3] == null ? "" : String(row[3]);
      return chunk.charAt(0) === "\u200B" ? chunk.slice(1) : chunk;
    }).join("");

  if (!json)
    return null;

  const payload =
    JSON.parse(json);

  payload.success = true;

  return normalizeArmyIntelligenceReadModelRoleFlags(payload);

}

function normalizeArmyIntelligenceReadModelRoleFlags(payload) {

  (payload.lists || []).forEach(function(list) {

    ((list.decoded || {}).combatGroups || []).forEach(function(group) {

      (group.entries || []).forEach(function(entry) {

        entry.hacker =
          hasArmyIntelligenceProfileToken(
            getArmyIntelligenceStringArray(entry.skills),
            /\bhacker\b/i
          );

      });

    });

  });

  return payload;

}

function buildArmyIntelligenceListsFromCanonicalSources(knownArmyListCounts) {

  const snapshots =
    getPersistedArmyIntelligenceSnapshotLookup();

  return (armyReadBatch_ ? armyReadBatch_.sources : buildArmyIntelligenceSources())
    .map(function(source) {
      const snapshot =
        findPersistedArmyIntelligenceSnapshot(source, snapshots);

      return mergeArmyIntelligenceSourceAndSnapshot(
        source,
        snapshot
          ? {
              decodedAt: snapshot.decodedAt,
              decoded: snapshot.decoded || null,
              error: snapshot.error || "",
              pipelineVersion: snapshot.pipelineVersion || "",
              tacticalSchemaVersion: snapshot.tacticalSchemaVersion || "",
              status: snapshot.status
            }
          : {
              decodedAt: "",
              decodedJson: "",
              error: "Persisted Army Intelligence snapshot is missing.",
              pipelineVersion: "",
              tacticalSchemaVersion: "",
              status: "pending"
            },
        knownArmyListCounts
      );
    });

}

function getDeterministicArmyIntelligenceLists() {

  return (
    mapDeterministicArmyIntelligenceRows(
      readPersistedDeterministicArmyIntelligenceRows()
    )
  );

}

function mapDeterministicArmyIntelligenceRows(rows) {

  if (rows.length < 2)
    return [];

  return rows
    .slice(1)
    .map(buildDeterministicArmyIntelligenceList)
    .filter(function(list) {
      return list && list.status === "decoded";
    });

}

function readPersistedDeterministicArmyIntelligenceRows() {

  const sheet =
    lifGetTargetSpreadsheet_()
      .getSheetByName(CONFIG.SHEETS.ARMY_INTELLIGENCE);

  if (!sheet)
    return [];

  return sheet
    .getDataRange()
    .getValues();

}

function buildCurrentDeterministicArmyIntelligenceRows() {

  const sheet =
    lifGetTargetSpreadsheet_()
      .getSheetByName(CONFIG.SHEETS.ENGINE);

  if (!sheet)
    return [];

  const gameEngineRows =
    sheet
      .getDataRange()
      .getValues();

  if (gameEngineRows.length < 2)
    return [];

  return buildArmyIntelligenceForGameEngineRows(
    gameEngineRows
  );

}

function buildApprovedArmyListIntelligenceRows() {

  return readPersistedDeterministicArmyIntelligenceRows();

}

function buildDeterministicArmyIntelligenceList(row) {

  const armyListId =
    getArmyIntelligenceString(row[0]);

  if (!armyListId)
    return null;

  const snapshot =
    parseDeterministicArmyIntelligenceSnapshot(row[10]);

  const identity =
    snapshot && snapshot.armyCodeHash
      ? snapshot
      : {};

  const faction =
    getArmyIntelligenceString(row[4]);

  const sectorial =
    getArmyIntelligenceString(row[5]) || faction;

  const decoded =
    buildDeterministicArmyIntelligenceDecodedList(row, snapshot);

  return {
    armyCode:
      getArmyIntelligenceString(
        snapshot && snapshot.decoded && snapshot.decoded.armyCode
      ),
    armyCodeHash:
      getArmyIntelligenceString(identity.armyCodeHash) || armyListId,
    armyListId:
      getArmyIntelligenceString(identity.armyListId),
    date: getArmyIntelligenceString(row[1]),
    decoded: decoded,
    decodedAt: getArmyIntelligenceString(row[1]),
    error: getArmyIntelligenceString(identity.error),
    event: "",
    faction: faction,
    gameType: "League",
    knownArmyLists: 1,
    mission: "",
    opponent: "",
    player: getArmyIntelligenceString(row[3]),
    result: "",
    sectorial: sectorial,
    snapshotKey:
      getArmyIntelligenceString(identity.snapshotKey) || armyListId,
    sourceId:
      getArmyIntelligenceString(identity.armyListId) || armyListId,
    sourcePlayer:
      getArmyIntelligenceString(identity.sourcePlayer) || getArmyIntelligenceString(row[3]),
    sourceType:
      getArmyIntelligenceString(identity.sourceType) || "league",
    status:
      getArmyIntelligenceString(identity.status) || (decoded ? "decoded" : "failed")
  };

}

function parseDeterministicArmyIntelligenceSnapshot(value) {

  const text =
    getArmyIntelligenceString(value);

  if (!text)
    return null;

  try {
    return JSON.parse(text);
  }
  catch (err) {
    return null;
  }

}

function buildDeterministicArmyIntelligenceDecodedList(row, snapshot) {

  if (!snapshot)
    return null;

  if (snapshot.status === "decoded" && snapshot.decoded)
    return snapshot.decoded;

  const units =
    Array.isArray(snapshot.units)
      ? snapshot.units
      : [];

  const entries =
    units.map(function(unit) {
      return buildDeterministicArmyIntelligenceDecodedEntry(unit);
    });

  return {
    combatGroups: [
      {
        combatGroup: 1,
        entries: entries
      }
    ],
    decoderVersion:
      getArmyIntelligenceString(snapshot.decoderVersion) ||
      getArmyIntelligenceString(row[2]),
    faction: getArmyIntelligenceString(row[4]),
    listName: getArmyIntelligenceString(row[6]) || "Army List " + getArmyIntelligenceString(row[0]),
    orderCounts: {
      impetuous: 0,
      irregular: 0,
      lieutenant: 0,
      regular: Number(row[9]) || entries.length
    },
    sectorial: getArmyIntelligenceString(row[5]) || getArmyIntelligenceString(row[4]),
    totals: {
      combatGroups: 1,
      points: Number(row[7]) || Number(snapshot.points) || 0,
      swc: Number(row[8]) || Number(snapshot.swc) || 0
    }
  };

}

function buildDeterministicArmyIntelligenceDecodedEntry(unit) {

  const profile =
    getArmyIntelligenceString(unit && unit.decodedProfile) ||
    getArmyIntelligenceString(unit && unit.profile) ||
    "Unknown Profile";

  const equipment =
    getArmyIntelligenceStringArray(unit && unit.equipment);

  const skills =
    getArmyIntelligenceStringArray(unit && unit.skills);

  const weapons =
    getArmyIntelligenceStringArray(unit && unit.weapons);

  const chainOfCommand =
    Boolean(unit && unit.chainOfCommand) ||
    hasArmyIntelligenceProfileToken(skills, /chain\s+of\s+command/i);

  const doctor =
    Boolean(unit && unit.doctor) ||
    hasArmyIntelligenceProfileToken(skills, /\bdoctor\b/i);

  const engineer =
    Boolean(unit && unit.engineer) ||
    hasArmyIntelligenceProfileToken(skills, /\bengineer\b/i);

  const forwardObserver =
    Boolean(unit && unit.forwardObserver) ||
    hasArmyIntelligenceProfileToken(skills, /forward\s+observer/i);

  const hacker =
    hasArmyIntelligenceProfileToken(skills, /\bhacker\b/i);

  const lieutenant =
    Boolean(unit && unit.lieutenant) ||
    hasArmyIntelligenceProfileToken(skills.concat([profile]), /\blieutenant\b/i);

  return {
    combatGroup: Number(unit && unit.combatGroup) || 1,
    chainOfCommand: chainOfCommand,
    combinedId: profile,
    doctor: doctor,
    engineer: engineer,
    equipment: equipment,
    forwardObserver: forwardObserver,
    hacker: hacker,
    lieutenant: lieutenant,
    orderTypes: [],
    points: Number(unit && unit.points) || 0,
    profile: profile,
    skills: skills,
    specialist:
      Boolean(unit && unit.specialist) ||
      chainOfCommand ||
      doctor ||
      engineer ||
      forwardObserver ||
      hacker ||
      hasArmyIntelligenceProfileToken(skills, /\bparamedic\b/i),
    structure: null,
    swc: Number(unit && unit.swc) || 0,
    troopType: getArmyIntelligenceString(unit && unit.troopType),
    unit: getArmyIntelligenceString(unit && unit.unit) || profile,
    weapons: weapons,
    wounds: null
  };

}

function buildDeterministicArmyIntelligenceArmyLists(lists) {

  const listsById =
    getArmyIntelligenceSourceListLookup();

  return lists.map(function(list) {
    const source =
      listsById[list.sourceId] || {};

    return {
      id: Number(list.sourceId) || 0,
      armyCode: getArmyIntelligenceString(source.armyCode),
      armyLink: getArmyIntelligenceString(source.armyLink),
      armyName:
        getArmyIntelligenceString(source.armyName) ||
        getArmyIntelligenceString(list.decoded && list.decoded.listName),
      faction:
        getArmyIntelligenceString(source.faction) ||
        getArmyIntelligenceString(list.faction),
      player:
        getArmyIntelligenceString(source.player) ||
        getArmyIntelligenceString(list.player),
      playerDisplayName:
        getArmyIntelligenceString(source.playerDisplayName) ||
        getArmyIntelligenceString(source.player) ||
        getArmyIntelligenceString(list.player),
      points:
        Number(source.points) ||
        Number(list.decoded && list.decoded.totals && list.decoded.totals.points) ||
        0,
      sectorial:
        getArmyIntelligenceString(source.sectorial) ||
        getArmyIntelligenceString(list.sectorial),
      source: "League",
      submissionDate:
        getArmyIntelligenceString(source.submissionDate) ||
        getArmyIntelligenceString(list.date),
      swc:
        Number(source.swc) ||
        Number(list.decoded && list.decoded.totals && list.decoded.totals.swc) ||
        0
    };
  });

}

function buildArmyIntelligenceSources() {

  const armyListsById =
    getArmyIntelligenceSourceListLookup();
  const armyListsByPlayerAndFaction =
    CanonicalArmyCodeResolver.buildPlayerFactionLookup(
      armyListsById,
      getArmyIntelligencePlayerFactionKey
    );

  // Generated Game Analytics can lag behind submissions or a header migration.
  // Discover both league and casual rosters from the same authoritative rows
  // used by the public game/list exporter, preserving their canonical game IDs.
  const games =
    typeof getAllRecentGameObjectsFromCanonicalResponses === "function"
      ? getAllRecentGameObjectsFromCanonicalResponses().map(function(game) {
          return buildRecentGameResponse(game);
        })
      : typeof getAllRecentGameObjects === "function"
        ? getAllRecentGameObjects()
        : [];

  return CanonicalSourceDiscovery.discover({
    deduplicateGames: true,
    formatGameType: formatArmyIntelligenceGameType,
    games: games,
    hashArmyCode: getArmyIntelligenceHash,
    includeArmyListId: true,
    normalizeAll: true,
    normalizeKey: normalizeArmyIntelligenceKeyPart,
    normalizeString: getArmyIntelligenceString,
    resolveArmyCode: function(game, side, player, faction) {
      return CanonicalArmyCodeResolver.resolveWithFallback({
        armyListId: side === "winner" ? game.winnerArmyListId : game.loserArmyListId,
        directCode: CanonicalArmyCodeResolver.resolveGameSideCode(
          game,
          side,
          getArmyIntelligenceString
        ),
        faction: faction,
        getPlayerFactionKey: getArmyIntelligencePlayerFactionKey,
        listsById: armyListsById,
        normalizeString: getArmyIntelligenceString,
        player: player,
        playerFactionLookup: armyListsByPlayerAndFaction
      });
    },
    resolveEventName: function(game) {
      return game.eventName || game.eventId || "";
    },
    tournamentResult: function() {
      return "";
    },
    tournamentResults: []
  });

}

let armyReadBatch_ = null;
function getPersistedArmyIntelligenceSnapshotLookup() {
  if (armyReadBatch_ && armyReadBatch_.lookup) return armyReadBatch_.lookup;

  const lookup = {
    byArmyCodeHash: {},
    byArmyListId: {}
  };

  const rows =
    readPersistedDeterministicArmyIntelligenceRows();
  if (armyReadBatch_) armyReadBatch_.lookup = lookup;
  if (rows.length < 2)
    return lookup;

  rows.slice(1).forEach(function(row) {
    const snapshot =
      parseDeterministicArmyIntelligenceSnapshot(row[10]);

    if (!snapshot || !snapshot.armyCodeHash)
      return;

    const armyCodeHash =
      getArmyIntelligenceString(snapshot.armyCodeHash);

    const armyListId =
      getArmyIntelligenceString(snapshot.armyListId);

    if (armyCodeHash)
      lookup.byArmyCodeHash[armyCodeHash] = snapshot;

    if (armyListId)
      lookup.byArmyListId[armyListId] = snapshot;
  });

  return lookup;

}

function findPersistedArmyIntelligenceSnapshot(source, lookup) {

  const armyListId =
    getArmyIntelligenceString(source.armyListId);

  const armyCodeHash =
    getArmyIntelligenceString(source.armyCodeHash);

  const snapshot =
    (armyListId && lookup.byArmyListId[armyListId]) ||
    (armyCodeHash && lookup.byArmyCodeHash[armyCodeHash]) ||
    null;

  if (!snapshot)
    return null;

  if (getArmyIntelligenceString(snapshot.armyCodeHash) !== armyCodeHash)
    return null;

  if (
    armyListId &&
    getArmyIntelligenceString(snapshot.armyListId) &&
    getArmyIntelligenceString(snapshot.armyListId) !== armyListId
  )
    return null;

  return snapshot;

}

function getArmyIntelligencePlayerFactionKey(player, faction) {

  const playerKey =
    normalizeArmyIntelligenceKeyPart(player);

  const factionKey =
    normalizeArmyIntelligenceKeyPart(
      canonicalizeArmyName(faction)
    );

  return playerKey && factionKey
    ? playerKey + ":" + factionKey
    : "";

}

function syncLegacyArmyIntelligenceSnapshotsForCurrentSources() {

  const sources =
    buildArmyIntelligenceSources();

  return {
    sourceCount: sources.length,
    updated: 0
  };

}

function mergeArmyIntelligenceSourceAndSnapshot(source, snapshot, knownArmyListCounts) {

  const decoded =
    snapshot.decoded || parseArmyIntelligenceSnapshotJson(snapshot.decodedJson);

  const faction =
    decoded && decoded.faction ? decoded.faction : source.faction;

  return {
    armyCode: source.armyCode,
    armyCodeHash: source.armyCodeHash,
    armyListId: source.armyListId || "",
    date: source.date,
    decodedAt: snapshot.decodedAt,
    decoded: decoded,
    error: snapshot.error,
    event: source.event,
    faction: faction,
    gameType: source.gameType,
    knownArmyLists: getKnownArmyListCount(
      knownArmyListCounts,
      faction
    ),
    mission: source.mission,
    opponent: source.opponent,
    player: source.player,
    result: source.result,
    sectorial: decoded && decoded.sectorial ? decoded.sectorial : source.sectorial,
    snapshotKey: source.snapshotKey,
    sourceId: source.sourceId,
    sourcePlayer: source.sourcePlayer,
    sourceType: source.sourceType,
    pipelineVersion: snapshot.pipelineVersion || "",
    tacticalSchemaVersion: snapshot.tacticalSchemaVersion || "",
    status: snapshot.status || "pending"
  };

}

function buildKnownArmyListRegistry() {

  const counts = {};
  const lists = [];

  if (typeof getArmyListObjects !== "function")
    return {
      counts: counts,
      lists: lists
    };

  getArmyListObjects().forEach(function(list) {
    const faction =
      canonicalizeArmyParentFaction(
        list.faction ||
        (list.validation && list.validation.faction) ||
        ""
      );

    if (!faction)
      return;

    counts[faction] =
      (counts[faction] || 0) + 1;

    lists.push({
      id: list.id,
      armyCode: list.armyCode,
      armyLink: list.armyLink,
      armyName:
        list.armyName ||
        (list.validation && list.validation.armyName) ||
        "",
      faction: faction,
      player: list.player,
      playerDisplayName: list.playerDisplayName || list.player,
      points:
        Number(list.validation && list.validation.points) || 0,
      sectorial:
        list.sectorial ||
        (list.validation && list.validation.sectorial) ||
        "",
      source: "Community Library",
      submissionDate: list.submissionDate,
      swc:
        Number(list.validation && list.validation.swc) || 0
    });
  });

  return {
    counts: counts,
    lists: lists
  };

}

function getKnownArmyListCount(counts, faction) {

  const key =
    canonicalizeArmyParentFaction(faction);

  return counts[key] || 0;

}

function buildArmyIntelligenceSummary(lists) {

  const decoded =
    lists.filter(function(list) {
      return list.status === "decoded" && list.decoded;
    });

  const totals =
    decoded.reduce(function(accumulator, list) {
      const decodedList =
        list.decoded || {};

      const orderCounts =
        decodedList.orderCounts || {};

      accumulator.points += Number(decodedList.totals && decodedList.totals.points) || 0;
      accumulator.swc += Number(decodedList.totals && decodedList.totals.swc) || 0;
      accumulator.combatGroups += Number(decodedList.totals && decodedList.totals.combatGroups) || 0;
      accumulator.regularOrders += Number(orderCounts.regular) || 0;
      accumulator.irregularOrders += Number(orderCounts.irregular) || 0;

      collectArmyIntelligenceUnits(accumulator, list);

      return accumulator;
    }, {
      combatGroups: 0,
      doctorsEngineers: {},
      factions: {},
      hackers: {},
      irregularOrders: 0,
      lieutenants: {},
      points: 0,
      regularOrders: 0,
      sectorials: {},
      specialists: {},
      swc: 0,
      units: {}
    });

  decoded.forEach(function(list) {
    incrementArmyIntelligenceCount(totals.factions, list.faction || "Unknown");
    incrementArmyIntelligenceCount(totals.sectorials, list.sectorial || "Unknown");
  });

  const decodedCount =
    decoded.length;

  return {
    averageCombatGroups: averageArmyIntelligenceValue(totals.combatGroups, decodedCount),
    averageIrregularOrders: averageArmyIntelligenceValue(totals.irregularOrders, decodedCount),
    averagePoints: averageArmyIntelligenceValue(totals.points, decodedCount),
    averageRegularOrders: averageArmyIntelligenceValue(totals.regularOrders, decodedCount),
    averageSwc: averageArmyIntelligenceValue(totals.swc, decodedCount),
    decodedLists: decodedCount,
    legacyLists: lists.filter(isArmyLegacyProfile).length,
    failedLists:
      lists.filter(function(list) {
        return list.status === "failed" && !isArmyLegacyProfile(list);
      }).length,
    factions: mapArmyIntelligenceCounts(totals.factions),
    hackers: mapArmyIntelligenceCounts(totals.hackers),
    lieutenants: mapArmyIntelligenceCounts(totals.lieutenants),
    pendingLists:
      lists.filter(function(list) {
        return list.status === "pending";
      }).length,
    sectorials: mapArmyIntelligenceCounts(totals.sectorials),
    specialists: mapArmyIntelligenceCounts(totals.specialists),
    doctorsEngineers: mapArmyIntelligenceCounts(totals.doctorsEngineers),
    totalLists: lists.length,
    units: mapArmyIntelligenceCounts(totals.units)
  };

}

function collectArmyIntelligenceUnits(accumulator, list) {

  const decoded =
    list.decoded || {};

  const groups =
    decoded.combatGroups || [];

  groups.forEach(function(group) {
    (group.entries || []).forEach(function(entry) {
      const label =
        getArmyIntelligenceProfileAggregationLabel(entry) ||
        "Unknown";

      incrementArmyIntelligenceCount(accumulator.units, label);

      if (entry.lieutenant)
        incrementArmyIntelligenceCount(accumulator.lieutenants, label);

      if (entry.hacker)
        incrementArmyIntelligenceCount(accumulator.hackers, label);

      if (entry.specialist)
        incrementArmyIntelligenceCount(accumulator.specialists, label);

      if (entry.doctor || entry.engineer)
        incrementArmyIntelligenceCount(accumulator.doctorsEngineers, label);
    });
  });

}

function getArmyIntelligenceProfileAggregationLabel(entry) {

  return (
    getArmyIntelligenceString(entry && entry.profile) ||
    getArmyIntelligenceString(entry && entry.unit)
  );

}

function getArmyIntelligenceObjectsFromSheet(sheet) {

  if (!sheet || sheet.getLastRow() < 2)
    return [];

  const values =
    sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();

  const headers =
    values[0].map(getArmyIntelligenceString);

  return values.slice(1).map(function(row) {
    const record = {};

    headers.forEach(function(header, index) {
      if (header)
        record[header] = row[index];
    });

    return record;
  });

}

function parseArmyIntelligenceSnapshotJson(value) {

  const raw =
    getArmyIntelligenceString(value);

  if (!raw)
    return null;

  try {
    return JSON.parse(raw);
  } catch (error) {
    return null;
  }

}


function getArmyIntelligenceHash(value) {

  const digest =
    Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      getArmyIntelligenceString(value),
      Utilities.Charset.UTF_8
    );

  return digest.map(function(byte) {
    const value =
      byte < 0 ? byte + 256 : byte;

    return ("0" + value.toString(16)).slice(-2);
  }).join("");

}

function formatArmyIntelligenceGameType(value) {

  const normalized =
    getArmyIntelligenceString(value).toLowerCase();

  if (normalized === "casual")
    return "Casual";

  if (normalized === "tournament")
    return "Tournament";

  return "League";

}

function incrementArmyIntelligenceCount(counts, key) {

  const label =
    getArmyIntelligenceString(key) || "Unknown";

  counts[label] =
    (counts[label] || 0) + 1;

}

function mapArmyIntelligenceCounts(counts) {

  return Object.keys(counts)
    .map(function(name) {
      return {
        count: counts[name],
        name: name
      };
    })
    .sort(function(left, right) {
      return right.count - left.count || left.name.localeCompare(right.name);
    });

}

function averageArmyIntelligenceValue(total, count) {

  if (!count)
    return 0;

  return Math.round((total / count) * 10) / 10;

}

function normalizeArmyIntelligenceKeyPart(value) {

  return getArmyIntelligenceString(value).toLowerCase().replace(/[^a-z0-9]+/g, "-");

}

function getArmyIntelligenceString(value) {

  if (value === null || typeof value === "undefined")
    return "";

  return String(value).trim();

}

function getArmyIntelligenceStringArray(value) {

  if (Array.isArray(value))
    return value
      .map(function(item) {
        return getArmyIntelligenceString(item);
      })
      .filter(Boolean);

  const text =
    getArmyIntelligenceString(value);

  if (!text)
    return [];

  return text
    .split(/\s*,\s*/)
    .map(function(item) {
      return item.trim();
    })
    .filter(Boolean);

}

function hasArmyIntelligenceProfileToken(values, pattern) {

  return getArmyIntelligenceStringArray(values).some(function(value) {
    return pattern.test(value);
  });

}
