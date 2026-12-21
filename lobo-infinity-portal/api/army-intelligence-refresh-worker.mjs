import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import serverlessChromium from '@sparticuz/chromium'
import { chromium as playwrightChromium } from 'playwright-core'
import { createHash, timingSafeEqual } from 'node:crypto'
import {
  ARMY_INTELLIGENCE_DECODER_VERSION,
  decodeArmyListToFiles,
  repairAppendedScoreSuffix,
  normalizeArmyCodeInput,
  decodeArmyCode,
} from '../scripts/infinity-army-decode.mjs'
import { createCanonicalEnricher } from '../scripts/army-intelligence-canonical-enrichment.mjs'
import {
  ARMY_INTELLIGENCE_PIPELINE_VERSION,
  ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION,
  snapshotHasCompleteTacticalMetadata,
} from '../scripts/army-intelligence-snapshot-schema.mjs'

const require = createRequire(import.meta.url)
const CanonicalSnapshotFactory = require('../backend/CanonicalSnapshotFactory.gs')

// Canonical enrichment launches a real browser and may need several minutes per
// list. Scheduled runs are capped at one list below to fit Vercel's ceiling.
const DEFAULT_REFRESH_BATCH_LIMIT = 5
const APPS_SCRIPT_FETCH_ATTEMPTS = 3

export default async function handler(request, response) {
  const startedAt = Date.now()
  const automatic = isScheduledRequest(request)
  const scopedBackfill = Boolean(request.headers?.['x-army-backfill-token'])

  if (!automatic && request.method !== 'POST') {
    response.setHeader('allow', 'GET, POST')
    response.status(405).json({ error: 'Method not allowed.', success: false })
    return
  }

  try {
    const body = request.method === 'POST' ? await readJsonBody(request) : {}
    const apiUrl = String(body.apiUrl || process.env.VITE_API_URL || '').trim()
    const sessionToken = String(body.sessionToken || '').trim()
    const workerToken = String(process.env.ARMY_INTELLIGENCE_WORKER_TOKEN || '').trim()
    const backfillToken = String(process.env.ARMY_INTELLIGENCE_BACKFILL_TOKEN || '').trim()
    const requestedBatchLimit = Math.max(1, Number(body.batchLimit) || DEFAULT_REFRESH_BATCH_LIMIT)
    // One enriched list can take minutes. Scheduled five-list calls have timed
    // out before persistence; let each scheduled invocation finish one list.
    // Explicit backfills retain their requested batch size.
    const batchLimit = automatic && !scopedBackfill ? 1 : requestedBatchLimit
    const requestedSectorial = String(body.sectorial || '').trim()
    const publishPublicSnapshot = automatic && body.publishPublicSnapshot === true
    const deferReadModelRebuild = scopedBackfill && body.deferReadModelRebuild === true
    const finalizeMigration = scopedBackfill && body.finalizeMigration === true
    const dryRun = scopedBackfill && body.dryRun === true
    const exportSources = body.exportSources === true
    const requestedSnapshotKeys = Array.isArray(body.snapshotKeys)
      ? new Set(body.snapshotKeys.map((key) => String(key || '').trim()).filter(Boolean))
      : new Set()
    const excludedSnapshotKeys = Array.isArray(body.excludeSnapshotKeys)
      ? new Set(body.excludeSnapshotKeys.map((key) => String(key || '').trim()).filter(Boolean))
      : new Set()

    if (!apiUrl) {
      response.status(500).json({ error: 'Missing API URL.', success: false })
      return
    }

    if (exportSources && !isAuthorizedBackfillRequest(request, backfillToken)) {
      response.status(401).json({ error: 'Backfill authentication is required for source export.', success: false })
      return
    }

    if (automatic && !isAuthorizedScheduledRequest(request, workerToken, backfillToken)) {
      response.status(401).json({ error: 'Automatic refresh authentication is required.', success: false })
      return
    }

    if (!automatic && !sessionToken) {
      response.status(401).json({ error: 'Commissioner authentication is required.', success: false })
      return
    }

    if (automatic && !workerToken) {
      response.status(500).json({ error: 'Automatic refresh credential is unavailable.', success: false })
      return
    }

    const upstreamCredential = automatic
      ? { workerToken }
      : { sessionToken }

    const scheduled = automatic && !scopedBackfill
    const signal = scheduled ? AbortSignal.timeout(Math.max(1, startedAt + 285000 - Date.now())) : undefined
    const authoritativeSources = await loadAuthoritativeSources(apiUrl, upstreamCredential, signal)

    if (exportSources) {
      response.status(200).json({
        sources: authoritativeSources.map(exportAuthoritativeSource),
        success: true,
        totalDistinctLists: new Set(authoritativeSources.map((source) => source.snapshotKey)).size,
      })
      return
    }

    const sources = filterRequestedSources(
      authoritativeSources,
      {
        sectorial: requestedSectorial,
        excludeSnapshotKeys: excludedSnapshotKeys,
        snapshotKeys: requestedSnapshotKeys,
      },
    )
    const state = await loadSnapshotState(apiUrl, upstreamCredential, signal)
    const allCandidates = selectRefreshCandidates(sources, state)
    const currentCount = sources.length - allCandidates.length
    const eligible = scheduled ? scheduledQueue(allCandidates, state, startedAt) : allCandidates
    const candidates = eligible.slice(0, batchLimit)

    logWorkerEvent('army_intelligence_invocation', {
      candidateCount: allCandidates.length,
      quarantined: allCandidates.length - eligible.length,
      dryRun,
      invocationSource: getInvocationSource(request),
      snapshotKeys: candidates.map((source) => source.snapshotKey),
    })

    if (dryRun) {
      const keyCounts = new Map()
      for (const source of sources) keyCounts.set(source.snapshotKey, (keyCounts.get(source.snapshotKey) || 0) + 1)
      response.status(200).json({
        audit: true,
        currentVersionSnapshots: currentCount,
        duplicateSnapshotKeys: Array.from(keyCounts).filter(([, count]) => count > 1).map(([snapshotKey, count]) => ({ snapshotKey, count })),
        missingStoredSnapshots: sources.filter((source) => !state.has(source.snapshotKey)).map((source) => source.snapshotKey),
        obsoleteSnapshots: allCandidates.map((source) => source.snapshotKey),
        pipelineVersion: ARMY_INTELLIGENCE_PIPELINE_VERSION,
        staleSnapshots: allCandidates.length,
        storedSnapshots: state.size,
        success: true,
        sourceSnapshotKeys: sources.map((source) => source.snapshotKey),
        totalDistinctLists: new Set(sources.map((source) => source.snapshotKey)).size,
      })
      return
    }

    const outputDir = candidates.length && await mkdtemp(join(tmpdir(), 'lobo-army-intelligence-'))
    const snapshots = []
    const failures = []
    const processed = []

    let browser
    let enrich
    const deadline = scheduled ? startedAt + 235000 : Infinity
    let deferred = false
    if (candidates.length && Date.now() < deadline) try {
      browser = await playwrightChromium.launch({
        args: serverlessChromium.args,
        timeout: scheduled ? Math.max(1, Math.min(30000, deadline - Date.now())) : 30000,
        executablePath: await serverlessChromium.executablePath(),
        headless: true,
      })
      enrich = await beforeDeadline(() => createCanonicalEnricher({ browser, cacheDir: join(outputDir, 'fireteams') }), deadline)
    } catch (error) {
      if (error instanceof RefreshDeferred || Date.now() >= deadline) deferred = true
      else failures.push({ reason: `Canonical enrichment unavailable: ${error instanceof Error ? error.message : String(error)}`, snapshotKey: '' })
    }
    for (const source of candidates) {
      try {
        if (scheduled && !enrich) deferred = true
        if (deferred) break
        const result = await beforeDeadline(() => decodeArmyListToFiles({
          input: source.armyCode,
          signal,
          outputDir,
        }), deadline)
        if (!enrich) throw new Error('Canonical enrichment unavailable; decoded snapshot was not persisted.')
        const enriched = await beforeDeadline(() => enrich(result.list), deadline)
        if (enriched.enrichment?.status !== 'complete') {
          const detail = [`fireteamStatus=${enriched.enrichment?.fireteamStatus || 'unknown'}`, `unitCount=${enriched.enrichment?.unitCount ?? 0}`, enriched.enrichment?.warning ? `warning=${enriched.enrichment.warning}` : ''].filter(Boolean).join('; ')
          throw new Error(`Canonical enrichment incomplete (${detail}); decoded snapshot was not persisted.`)
        }
        snapshots.push(
          CanonicalSnapshotFactory.createSourceRefreshSnapshot(
            source,
            bindSourceCode(source, enriched),
            '',
            'decoded',
          ),
        )
        processed.push({
          listName: result.list?.listName || source.mission || '',
          player: source.player,
          sectorial: result.list?.sectorial || source.sectorial || '',
          snapshotKey: source.snapshotKey,
          status: 'decoded',
        })
      } catch (error) {
        if (error instanceof RefreshDeferred) { deferred = true; break }
        const message = error instanceof Error ? error.message : String(error)
        const failure = {
          listName: source.mission || source.event || '',
          player: source.player,
          reason: message,
          sectorial: source.sectorial || '',
          snapshotKey: source.snapshotKey,
        }
        failures.push(failure)
        snapshots.push(
          CanonicalSnapshotFactory.createSourceRefreshSnapshot(
            source,
            null,
            scheduled && !/^Invalid (?:IDs in )?Army Code:/.test(message)
              ? message + ' [attempt ' + (attempts(source, state) + 1) + ']'
              : message,
            'failed',
          ),
        )
        processed.push({
          ...failure,
          status: 'failed',
        })
      }
    }
    if (browser) await beforeDeadline(() => browser.close(), scheduled ? startedAt + 270000 : Infinity)
    if (deferred) {
      logWorkerEvent('army_intelligence_deferred', { remaining: allCandidates.length })
      response.status(503).json({ success: false, hasMore: true, remaining: allCandidates.length, error: 'Refresh deferred to the next scheduled run.' })
      return
    }

    let receipt
    if (snapshots.length > 0 || publishPublicSnapshot || finalizeMigration) {
      receipt = await postSnapshots(apiUrl, snapshots, upstreamCredential, {
        signal,
        deferReadModelRebuild,
        finalizeMigration,
        publishPublicSnapshot,
      })
    }

    const durableState = !snapshots.length && !publishPublicSnapshot && !finalizeMigration ? state : await loadSnapshotState(apiUrl, upstreamCredential, signal)
    const durableCandidates = selectRefreshCandidates(sources, durableState)
    const activeCount = scheduled ? scheduledQueue(durableCandidates, durableState, startedAt).length : durableCandidates.length
    const durableKeyCounts = new Map()
    for (const source of sources) durableKeyCounts.set(source.snapshotKey, (durableKeyCounts.get(source.snapshotKey) || 0) + 1)
    const outcomes = snapshots.map(snapshot => verifyWrite(snapshot, durableState.get(snapshot.snapshotKey), receipt))
    const unverified = outcomes.filter(row => !row.persisted).length
    logWorkerEvent('army_intelligence_persisted_outcomes', {
      invocationSource: getInvocationSource(request),
      outcomes,
      remaining: activeCount,
      quarantined: durableCandidates.length - activeCount,
    })
    response.status(200).json({
      candidateCount: allCandidates.length,
      currentCount: sources.length - durableCandidates.length,
      decoded: outcomes.filter(row => row.persisted && row.status === 'decoded').length,
      unverified,
      failed: failures.length,
      failures,
      hasMore: scheduled ? activeCount > 0 : allCandidates.length > candidates.length,
      processed,
      remaining: activeCount,
      quarantined: durableCandidates.length - activeCount,
      duplicateSnapshotKeys: Array.from(durableKeyCounts).filter(([, count]) => count > 1).map(([snapshotKey, count]) => ({ snapshotKey, count })),
      requestedSectorial,
      requestedSnapshotKeys: Array.from(requestedSnapshotKeys),
      skipped: sources.length - durableCandidates.length,
      sourceCount: sources.length,
      success: !unverified && !failures.length,
      updated: snapshots.length - unverified,
    })
  } catch (error) {
    logWorkerEvent('army_intelligence_deferred', {
      cause: /timeout|timed out|abort/i.test(String(error?.message)) ? 'deadline' : 'worker_or_upstream',
      invocationSource: getInvocationSource(request),
    })
    response.status(500).json({
      error: error instanceof Error ? error.message : String(error),
      success: false,
    })
  }
}

function getInvocationSource(request) {
  if (String(request.headers?.['x-army-backfill-token'] || '').trim()) return 'backfill'
  if (String(request.headers?.authorization || '').trim().startsWith('Bearer ')) return 'scheduled'
  return 'commissioner'
}

function logWorkerEvent(event, fields) {
  console.info(JSON.stringify({ event, ...fields }))
}

export function exportAuthoritativeSource(source) {
  return {
    snapshotKey: String(source.snapshotKey || ''),
    armyCode: String(source.armyCode || ''),
    armyListId: String(source.armyListId || ''),
    player: String(source.player || ''),
    sourceId: String(source.sourceId || ''),
    sourcePlayer: String(source.sourcePlayer || ''),
    faction: String(source.faction || ''),
    sectorial: String(source.sectorial || ''),
    sourceType: String(source.sourceType || ''),
  }
}

function attempts(source, state) {
  const row = state.get(source.snapshotKey)
  if (row?.status !== 'failed' || row.armyCodeHash !== source.armyCodeHash ||
      row.pipelineVersion !== ARMY_INTELLIGENCE_PIPELINE_VERSION ||
      row.tacticalSchemaVersion !== ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION) return 0
  return Number(/\[attempt (\d+)\]$/.exec(row.error)?.[1] || 0)
}

// Rotate equal-priority jobs so one deadline deferral cannot monopolize a one-list run.
// Quarantined rows remain visible to audits and can be retried by scoped backfill.
export function scheduledQueue(sources, state, now) {
  const buckets = [[], [], []]
  for (const source of sources) buckets[attempts(source, state)]?.push(source)
  return buckets.flatMap(bucket => {
    if (!bucket.length) return []
    const offset = Math.floor(now / 60000 * 0.61803398875) % bucket.length
    return bucket.slice(offset).concat(bucket.slice(0, offset))
  })
}

// Same audited fingerprints as isArmyLegacyProfile in ArmyIntelligenceApi.gs.
const legacyProfileKeys = new Set([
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
])

export function selectRefreshCandidates(sources, state) {
  return sources.filter((source) => {
    const current = state.get(source.snapshotKey)
    if (current?.status === 'failed' && current.armyCodeHash === source.armyCodeHash &&
        current.error === "Invalid IDs in Army Code: Infinity-Data deterministically rejected an out-of-date unit option." &&
        legacyProfileKeys.has(createHash('sha256').update(source.snapshotKey + '|' + source.armyCodeHash).digest('hex'))) return false
    const unchangedCurrentSchemaFailure = Boolean(
      current &&
      current.armyCodeHash === source.armyCodeHash &&
      current.status === 'failed' &&
      current.pipelineVersion === ARMY_INTELLIGENCE_PIPELINE_VERSION &&
      current.tacticalSchemaVersion === ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION &&
      /^(?:Invalid IDs in Army Code: Infinity-Data deterministically rejected an out-of-date unit option\.|Invalid Army Code: malformed or contaminated source value\.)$/.test(current.error)
    )
    // An appended numeric game score can now be removed deterministically.
    // Retry only those previously terminal failures, without reprocessing healthy lists.
    if (unchangedCurrentSchemaFailure &&
        current.error === 'Invalid Army Code: malformed or contaminated source value.' &&
        repairAppendedScoreSuffix(String(source.armyCode || ''))) return true
    if (unchangedCurrentSchemaFailure) return false
    return (
      !current ||
      current.armyCodeHash !== source.armyCodeHash ||
      current.status !== 'decoded' ||
      current.pipelineVersion !== ARMY_INTELLIGENCE_PIPELINE_VERSION ||
      current.decoderVersion !== ARMY_INTELLIGENCE_DECODER_VERSION ||
      current.tacticalSchemaVersion !== ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION ||
      !current.hasProfileMetadata ||
      !current.hasTacticalMetadata
    )
  })
}

function isAuthorizedScheduledRequest(request, workerToken, backfillToken = '') {
  const authorization = String(request.headers?.authorization || '').trim()
  const suppliedSecret = authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length).trim()
    : ''
  const suppliedBackfillSecret = String(request.headers?.['x-army-backfill-token'] || '').trim()

  return Boolean(
    (workerToken && safeEqual(suppliedSecret, workerToken)) ||
    (backfillToken && safeEqual(suppliedBackfillSecret, backfillToken)),
  )
}

function isAuthorizedBackfillRequest(request, backfillToken) {
  const supplied = String(request.headers?.['x-army-backfill-token'] || '').trim()
  return Boolean(backfillToken && safeEqual(supplied, backfillToken))
}

function isScheduledRequest(request) {
  const authorization = String(request.headers?.authorization || '').trim()
  return request.method === 'GET' || Boolean(request.headers?.['x-army-backfill-token']) || (
    request.method === 'POST' && authorization.startsWith('Bearer ')
  )
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left))
  const rightBuffer = Buffer.from(String(right))
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}

async function readJsonBody(request) {
  const chunks = []
  for await (const chunk of request) {
    chunks.push(chunk)
  }

  const text = Buffer.concat(chunks).toString('utf8')
  return text ? JSON.parse(text) : {}
}

function filterRequestedSources(sources, filters) {
  return sources.filter((source) => {
    if (filters.excludeSnapshotKeys.size > 0 && filters.excludeSnapshotKeys.has(source.snapshotKey)) {
      return false
    }

    if (filters.snapshotKeys.size > 0 && !filters.snapshotKeys.has(source.snapshotKey)) {
      return false
    }

    if (filters.sectorial && source.sectorial !== filters.sectorial) {
      return false
    }

    return true
  })
}

async function loadAuthoritativeSources(apiUrl, credential, signal) {
  const payload = await getAction(apiUrl, 'armyIntelligenceSources', credential, signal)
  // Keep IGL submissions out until an authoritative post-event release exists.
  if (payload?.success !== true || !Array.isArray(payload.sources)) throw new Error('Source inventory unavailable.')
  return Array.isArray(payload.sources) ? payload.sources.filter(source =>
    !source.private && !source.isPrivate && source.visibility !== 'private' &&
    ![source.event, source.eventId, source.eventName, source.sourceType, source.sourceId].some(value =>
      /(?:^|[^a-z])igl(?:[^a-z]|$)|infinity[ -]+global[ -]+league/i.test(String(value || '')))) : []
}

async function loadSnapshotState(apiUrl, credential, signal) {
  const payload = await getAction(apiUrl, 'armyIntelligenceSnapshotState', credential, signal)
  if (payload?.success !== true || !Array.isArray(payload.lists)) throw new Error('Snapshot inventory unavailable.')
  const state = new Map()
  for (const list of payload.lists || []) {
    state.set(list.snapshotKey, {
      decodedAt: list.decodedAt,
      armyCodeHash: list.armyCodeHash,
      decoderVersion: list.decoded?.decoderVersion || '',
      error: String(list.error || ''),
      pipelineVersion: list.pipelineVersion || list.decoded?.pipelineVersion || '',
      hasProfileMetadata: snapshotHasDecodedProfileMetadata(list),
      hasTacticalMetadata: snapshotHasTacticalMetadata(list),
      tacticalSchemaVersion: list.tacticalSchemaVersion || list.decoded?.tacticalSchemaVersion || '',
      status: list.status,
    })
  }
  return state
}

function snapshotHasTacticalMetadata(list) {
  return snapshotHasCompleteTacticalMetadata(list)
}

function snapshotHasDecodedProfileMetadata(list) {
  if (list.status !== 'decoded' || !list.decoded) {
    return false
  }

  const groups = Array.isArray(list.decoded.combatGroups) ? list.decoded.combatGroups : []
  return groups.every((group) => {
    const entries = Array.isArray(group.entries) ? group.entries : []
    return entries.every((entry) =>
      Object.hasOwn(entry, 'troopType') &&
      Object.hasOwn(entry, 'skills') &&
      Object.hasOwn(entry, 'wounds') &&
      Object.hasOwn(entry, 'structure') &&
      Object.hasOwn(entry, 'weapons') &&
      Object.hasOwn(entry, 'equipment'),
    )
  })
}

async function getAction(apiUrl, action, params = {}, signal) {
  const url = new URL(apiUrl)
  url.searchParams.set('action', action)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && String(value).trim()) {
      url.searchParams.set(key, String(value))
    }
  }
  const response = await fetchAppsScriptWithRetry(url, { redirect: 'follow', signal })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`${action} failed with HTTP ${response.status}: ${text}`)
  }
  return JSON.parse(text)
}

async function postSnapshots(apiUrl, snapshots, credential, options = {}) {
  const url = new URL(apiUrl)
  url.searchParams.set('action', 'refreshArmyIntelligence')
  const body = new URLSearchParams()
  body.set('action', 'refreshArmyIntelligence')
  for (const [key, value] of Object.entries(credential)) {
    body.set(key, value)
  }
  body.set('snapshots', JSON.stringify(snapshots))
  if (options.deferReadModelRebuild) body.set('deferReadModelRebuild', 'true')
  if (options.finalizeMigration) body.set('finalizeMigration', 'true')
  if (options.publishPublicSnapshot) body.set('publishPublicSnapshot', 'true')

  const response = await fetchAppsScriptWithRetry(url, {
    body,
    method: 'POST',
    signal: options.signal,
    redirect: 'follow',
  })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`refreshArmyIntelligence failed with HTTP ${response.status}: ${text}`)
  }
  const payload = JSON.parse(text)
  if (payload.success !== true) {
    throw new Error(payload.error || payload.message || 'refreshArmyIntelligence failed.')
  }
  return payload
}

async function fetchAppsScriptWithRetry(url, options) {
  let lastResponse
  for (let attempt = 1; attempt <= APPS_SCRIPT_FETCH_ATTEMPTS; attempt += 1) {
    const response = await fetch(url, options)
    if (response.ok) return response

    const text = await response.text()
    lastResponse = new Response(text, {
      headers: response.headers,
      status: response.status,
      statusText: response.statusText,
    })
    const transientGoogleResponse = response.status === 404 && /unable to open the file|Page Not Found/i.test(text)
    if (!transientGoogleResponse || attempt === APPS_SCRIPT_FETCH_ATTEMPTS) return lastResponse
    await new Promise((resolve) => setTimeout(resolve, attempt * 500))
  }
  return lastResponse
}

class RefreshDeferred extends Error {}
async function beforeDeadline(run, deadline) {
  if (!Number.isFinite(deadline)) return run()
  const remaining = deadline - Date.now()
  if (remaining <= 0) throw new RefreshDeferred()
  let timer
  try {
    return await Promise.race([run(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new RefreshDeferred()), remaining)
    })])
  } finally {
    clearTimeout(timer)
  }
}

// The storage contract hashes the submitted string. Only bind a different decoding
// when the same decoder reproduces that exact transformation from the source.
export function bindSourceCode(source, decoded) {
  const original = String(source.armyCode).trim()
  if (createHash('sha256').update(original).digest('hex') !== source.armyCodeHash)
    throw new Error('Source fingerprint mismatch.')
  if (original === decoded.armyCode) return decoded
  let effective = normalizeArmyCodeInput(original)
  try { decodeArmyCode(effective) } catch {
    effective = repairAppendedScoreSuffix(effective)?.armyCode
  }
  if (!effective || effective !== decoded.armyCode) throw new Error('Unverified decoder transformation.')
  return { ...decoded, armyCode: original, sourceCodeRepaired: true }
}

export function verifyWrite(snapshot, row, receipt) {
  const { snapshotKey, status } = snapshot
  const rejection = receipt?.rejectedSnapshots?.find(item => item.snapshotKey === snapshotKey)
  let reason = ''
  if (rejection) reason = /Army Code mismatch/i.test(rejection.error) ? 'code_mismatch' : 'rejected'
  else if (!receipt?.updated) reason = 'no_write'
  else if (!row || row.armyCodeHash !== snapshot.armyCodeHash || row.status !== status) reason = 'readback_mismatch'
  else if (Date.parse(row.decodedAt) !== Date.parse(snapshot.decodedAt)) reason = 'different_revision'
  else if (status === 'failed' && row.error !== snapshot.error) reason = 'different_failure'
  else if (status === 'decoded' && selectRefreshCandidates([snapshot], new Map([[snapshotKey, row]])).length)
    reason = 'incomplete_metadata'
  return { snapshotKey, status, persisted: !reason, reason, repaired: !!snapshot.decoded?.sourceCodeRepaired }
}
