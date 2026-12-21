import { timingSafeEqual } from 'node:crypto'
import { refreshPublicSnapshotIfDue } from './_lib/public-snapshot-maintenance.mjs'

const DEFAULT_BATCH_LIMIT = 4

export default async function handler(request, response) {
  if (request.method !== 'POST') {
    response.setHeader('allow', 'POST')
    response.status(405).json({ error: 'Method not allowed.', success: false })
    return
  }

  const workerToken = String(process.env.ARMY_INTELLIGENCE_WORKER_TOKEN || '').trim()
  const authorization = String(request.headers?.authorization || '').trim()
  const suppliedToken = authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length).trim()
    : ''

  if (!workerToken || !safeEqual(suppliedToken, workerToken)) {
    response.status(401).json({ error: 'Background worker authentication is required.', success: false })
    return
  }

  try {
    const apiUrl = String(process.env.VITE_API_URL || '').trim()
    if (!apiUrl) {
      response.status(500).json({ error: 'Missing API URL.', success: false })
      return
    }

    // Neither upstream operation depends on the other. A slow export must
    // never prevent queue dispatch. Do not retry mutating requests here.
    const started = Date.now()
    const signal = AbortSignal.timeout(270_000)
    async function run(stage, operation) {
      try {
        const result = await operation()
        const recovery = result.canonicalRebuildRecovery
        const outcomes = Array.isArray(result.results) ? result.results : []
        const unsupported = outcomes.filter(item => item?.status === 'Unsupported').length
        const deferred = outcomes.filter(item => item?.deferred === true).length
        console.info(JSON.stringify({ event: 'maintenance_stage', stage, ms: Date.now() - started,
          phase: result.stage, queued: result.queued === true, railJob: result.railJob, priorRail: result.priorRail,
          attempted: result.attempted, failed: result.failed, unsupported, deferred,
          recoveryAttempted: recovery?.attempted, recoveryPending: recovery?.required,
          lockTimeout: /lock timeout/i.test(recovery?.error || ''),
          success: result.success && !result.failed && !deferred && recovery?.success !== false }))
        return result
      } catch (error) {
        console.warn(JSON.stringify({ event: 'maintenance_stage', stage, ms: Date.now() - started,
          success: false, timeout: signal.aborted || error?.name === 'TimeoutError' }))
        throw error
      }
    }
    const [queue, publication] = await Promise.allSettled([
      run('queue', async () => {
        const body = new URLSearchParams()
        body.set('action', 'processAutomationQueueBatch')
        body.set('batchLimit', String(DEFAULT_BATCH_LIMIT))
        body.set('workerToken', workerToken)

        const upstream = await fetch(apiUrl, {
          body,
          method: 'POST',
          redirect: 'follow', signal,
        })
        const text = await upstream.text()
        const payload = text ? JSON.parse(text) : {}

        if (!upstream.ok || (payload.success !== true && !payload.canonicalRebuildRecovery && !payload.stage)) throw new Error('Queue failed HTTP ' + upstream.status)
        return payload
      }),
      run('publication', () => refreshPublicSnapshotIfDue(apiUrl, workerToken, { signal })),
    ])
    if (queue.status === 'rejected') throw queue.reason
    if (publication.status === 'rejected') throw publication.reason
    const payload = queue.value
    response.status(payload.success === true ? 200 : 502).json({ ...payload, snapshotPublication: publication.value })
  } catch (error) {
    // Record only known failure classes. Upstream text can include private records.
    const reason = String(error?.message || '')
    const classes = {
      auth: /permission|authoriz|credential|access denied|forbidden/i,
      quota: /quota|too many|limit exceeded/i,
      timeout: /timed out|timeout|execution time/i,
      identity: /canonical|duplicate|game id/i,
      model: /persisted|read model|json position|unterminated|unexpected end|syntaxerror/i,
      validation: /validation|not sane|fixture|mismatch/i,
      sheet: /sheet|range|column/i,
      trigger: /trigger/i,
      pointer: /pointer|activation/i,
      transport: /non-JSON|fetch failed/i,
    }
    console.warn('Portal maintenance failure', {
      type: Object.entries(classes).find(([, pattern]) => pattern.test(reason))?.[0] || 'unknown',
      stage: reason.startsWith('Snapshot refresh') ? 'refresh' : 'worker',
      status: reason.match(/HTTP (\d{3})/)?.[1] || 'unknown',
    })
    response.status(500).json({
      error: error instanceof Error ? error.message : String(error),
      success: false,
    })
  }
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left))
  const rightBuffer = Buffer.from(String(right))
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}
