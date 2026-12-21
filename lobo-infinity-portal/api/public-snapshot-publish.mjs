import { createHash, timingSafeEqual } from 'node:crypto'
import { BlobNotFoundError, head, put } from '@vercel/blob'

export const PUBLIC_SNAPSHOT_FILES = Object.freeze([
  'snapshot.json',
  'players.json',
  'games.json',
  'events.json',
  'missions.json',
  'mission-catalog.json',
  'factions.json',
  'standings.json',
  'army-lists.json',
  'army-intelligence-summary.json',
  'army-intelligence-detail.json',
  'schedule.json',
  'statistics.json',
  'community.json',
  'top-40-registrations.json',
])

const SNAPSHOT_ID_PATTERN = /^\d{8}T\d{6}Z$/
const MAX_PUBLICATION_BYTES = 4_000_000
export const SNAPSHOT_CHUNK_BYTES = 512_000
const MAX_SNAPSHOT_FILE_BYTES = 64_000_000

export default async function handler(request, response) {
  if (request.method !== 'POST') {
    response.setHeader('allow', 'POST')
    response.status(405).json({ error: 'Method not allowed.', success: false })
    return
  }

  const configuredToken = String(process.env.LOBO_SNAPSHOT_PUBLISH_TOKEN || '').trim()
  const authorization = String(request.headers?.authorization || '').trim()
  const suppliedToken = authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length).trim()
    : ''
  if (!configuredToken || !safeEqual(suppliedToken, configuredToken)) {
    response.status(401).json({ error: 'Snapshot publication authentication is required.', success: false })
    return
  }

  try {
    const result = await publishPublicSnapshot(request.body, { headObject: head, putObject: put })
    response.status(200).json({ success: true, ...result })
  } catch (error) {
    response.status(400).json({
      error: error instanceof Error ? error.message : String(error),
      success: false,
    })
  }
}

export async function publishPublicSnapshot(rawBody, {
  compareCurrent = true,
  fetchObject = fetch,
  headObject = head,
  putObject = put,
  assembled = false,
} = {}) {
  const body = typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('A JSON publication payload is required.')
  }

  const snapshotId = String(body.snapshotId || '').trim()
  const sourceCutoff = String(body.sourceCutoff || '').trim()
  const activate = body.activate === true
  if (!SNAPSHOT_ID_PATTERN.test(snapshotId)) throw new Error('Invalid snapshot ID.')
  if (!sourceCutoff || Number.isNaN(Date.parse(sourceCutoff))) throw new Error('Invalid source cutoff.')
  if (body.action === 'chunk' || body.action === 'finalize') {
    return publishChunkedSnapshot(body, { compareCurrent, fetchObject, headObject, putObject })
  }
  if (!body.files || typeof body.files !== 'object' || Array.isArray(body.files)) {
    throw new Error('The complete snapshot files are required.')
  }

  const names = Object.keys(body.files).sort()
  const expectedNames = [...PUBLIC_SNAPSHOT_FILES].sort()
  if (names.length !== expectedNames.length || names.some((name, index) => name !== expectedNames[index])) {
    throw new Error('Exactly the allowlisted snapshot files are required.')
  }

  let totalBytes = 0
  const prepared = PUBLIC_SNAPSHOT_FILES.map((filename) => {
    const text = body.files[filename]
    if (typeof text !== 'string') throw new Error(`Snapshot file must be UTF-8 JSON text: ${filename}`)
    const byteCount = Buffer.byteLength(text, 'utf8')
    totalBytes += byteCount
    const parsed = JSON.parse(text)
    if (String(parsed.snapshotId || '') !== snapshotId) throw new Error(`Snapshot ID mismatch: ${filename}`)
    if (String(parsed.sourceCutoff || '') !== sourceCutoff) throw new Error(`Source cutoff mismatch: ${filename}`)
    return {
      byteCount,
      contentHash: createHash('sha256').update(text, 'utf8').digest('hex'),
      filename,
      pathname: `public-snapshots/${snapshotId}/${filename}`,
      text,
    }
  })
  if (!assembled && Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_PUBLICATION_BYTES) {
    throw new Error('Snapshot publication request is too large; use chunk uploads.')
  }

  const currentSnapshot = await readCurrentSnapshot({ fetchObject, headObject })
  if (activate && currentSnapshot && Date.parse(sourceCutoff) < Date.parse(currentSnapshot.pointer.sourceCutoff)) {
    throw new Error('An older snapshot cannot replace the current snapshot.')
  }
  if (compareCurrent && currentSnapshot && await snapshotDataMatchesCurrent(prepared, currentSnapshot.baseUrl, fetchObject)) {
    return {
      snapshotId: currentSnapshot.pointer.snapshotId,
      sourceCutoff: currentSnapshot.pointer.sourceCutoff,
      files: [],
      uploaded: 0,
      activated: false,
      current: currentSnapshot.pointer,
      unchanged: true,
    }
  }

  const files = []
  for (const artifact of prepared) {
    let blob = null
    try {
      const existing = await headObject(artifact.pathname)
      if (existing.size !== artifact.byteCount) throw new Error(`Immutable snapshot object differs: ${artifact.filename}`)
      const response = await fetchObject(existing.url)
      if (!response.ok) throw new Error(`Immutable snapshot object could not be verified: ${artifact.filename}`)
      const existingText = await response.text()
      const existingHash = createHash('sha256').update(existingText, 'utf8').digest('hex')
      if (existingHash !== artifact.contentHash) throw new Error(`Immutable snapshot object differs: ${artifact.filename}`)
      blob = existing
    } catch (error) {
      if (!(error instanceof BlobNotFoundError)) throw error
      blob = await putObject(artifact.pathname, artifact.text, {
        access: 'public',
        addRandomSuffix: false,
        cacheControlMaxAge: 31_536_000,
        contentType: 'application/json; charset=utf-8',
      })
    }
    files.push({
      filename: artifact.filename,
      pathname: artifact.pathname,
      byteCount: artifact.byteCount,
      contentHash: artifact.contentHash,
      url: blob.url,
    })
  }

  let activatedCurrent = null
  if (activate) {
    if (files.length !== PUBLIC_SNAPSHOT_FILES.length) {
      throw new Error('The complete snapshot must be uploaded before activation.')
    }
    const armyFiles = await publishArmyFiles(JSON.parse(body.files['army-intelligence-detail.json']).data,
      currentSnapshot?.pointer?.armyFiles, putObject)
    const pointer = {
      ...(Object.keys(armyFiles).length ? { armyFiles } : {}),
      schemaVersion: 1,
      snapshotId,
      sourceCutoff,
      publishedAt: new Date().toISOString(),
      basePath: `public-snapshots/${snapshotId}/`,
    }
    const text = JSON.stringify(pointer)
    const pathname = 'public-snapshots/current.json'
    const blob = await putObject(pathname, text, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
      contentType: 'application/json; charset=utf-8',
    })
    activatedCurrent = {
      pathname,
      byteCount: Buffer.byteLength(text, 'utf8'),
      contentHash: createHash('sha256').update(text, 'utf8').digest('hex'),
      url: blob.url,
      ...pointer,
    }
  }

  return {
    snapshotId,
    sourceCutoff,
    files,
    uploaded: files.length,
    activated: Boolean(activatedCurrent),
    current: activatedCurrent,
    unchanged: false,
  }
}

function validateArtifactManifest(artifact) {
  if (!artifact || !PUBLIC_SNAPSHOT_FILES.includes(artifact.filename) ||
      !Number.isSafeInteger(artifact.byteCount) || artifact.byteCount < 1 ||
      artifact.byteCount > MAX_SNAPSHOT_FILE_BYTES || !/^[a-f0-9]{64}$/.test(artifact.contentHash) ||
      artifact.chunks !== Math.ceil(artifact.byteCount / SNAPSHOT_CHUNK_BYTES)) {
    throw new Error('Invalid snapshot artifact manifest.')
  }
}

function chunkPath(snapshotId, artifact, index) {
  return `public-snapshots/${snapshotId}/parts/${artifact.filename}/${artifact.contentHash}/${String(index).padStart(6, '0')}`
}

async function publishChunkedSnapshot(body, dependencies) {
  const { headObject, putObject, fetchObject } = dependencies
  if (body.action === 'chunk') {
    const artifact = body.artifact
    validateArtifactManifest(artifact)
    const index = body.index
    if (!Number.isSafeInteger(index) || index < 0 || index >= artifact.chunks ||
        typeof body.content !== 'string' || body.content.length > Math.ceil(SNAPSHOT_CHUNK_BYTES / 3) * 4 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(body.content)) {
      throw new Error('Invalid snapshot chunk.')
    }
    const bytes = Buffer.from(body.content, 'base64')
    const expectedBytes = Math.min(SNAPSHOT_CHUNK_BYTES, artifact.byteCount - index * SNAPSHOT_CHUNK_BYTES)
    if (bytes.length !== expectedBytes) throw new Error('Snapshot chunk size mismatch.')
    const pathname = chunkPath(body.snapshotId, artifact, index)
    try {
      const existing = await headObject(pathname)
      const response = await fetchObject(existing.url)
      if (!response.ok || !Buffer.from(await response.arrayBuffer()).equals(bytes)) {
        throw new Error('Immutable snapshot chunk differs.')
      }
    } catch (error) {
      if (!(error instanceof BlobNotFoundError)) throw error
      await putObject(pathname, bytes, {
        access: 'public', addRandomSuffix: false, cacheControlMaxAge: 31_536_000,
        contentType: 'application/octet-stream',
      })
    }
    return { snapshotId: body.snapshotId, filename: artifact.filename, index, uploaded: 1, activated: false }
  }
  if (!Array.isArray(body.manifest) || body.manifest.length !== PUBLIC_SNAPSHOT_FILES.length ||
      new Set(body.manifest.map(item => item.filename)).size !== PUBLIC_SNAPSHOT_FILES.length) {
    throw new Error('The complete snapshot manifest is required.')
  }
  const files = {}
  for (const artifact of body.manifest) {
    validateArtifactManifest(artifact)
    const parts = []
    for (let index = 0; index < artifact.chunks; index++) {
      const existing = await headObject(chunkPath(body.snapshotId, artifact, index))
      const response = await fetchObject(existing.url)
      if (!response.ok) throw new Error(`Snapshot chunk could not be read: ${artifact.filename}`)
      parts.push(Buffer.from(await response.arrayBuffer()))
    }
    const bytes = Buffer.concat(parts)
    if (bytes.length !== artifact.byteCount || createHash('sha256').update(bytes).digest('hex') !== artifact.contentHash) {
      throw new Error(`Snapshot artifact verification failed: ${artifact.filename}`)
    }
    files[artifact.filename] = bytes.toString('utf8')
    if (!Buffer.from(files[artifact.filename], 'utf8').equals(bytes)) throw new Error('Snapshot artifact is not UTF-8.')
  }
  return publishPublicSnapshot({ ...body, action: undefined, files }, { ...dependencies, assembled: true })
}

async function readCurrentSnapshot({ fetchObject, headObject }) {
  try {
    const blob = await headObject('public-snapshots/current.json')
    const response = await fetchObject(blob.url)
    if (!response.ok) throw new Error('Current snapshot pointer could not be read.')
    const current = await response.json()
    if (!SNAPSHOT_ID_PATTERN.test(String(current.snapshotId || '')) || !current.basePath) {
      throw new Error('Current snapshot pointer is invalid.')
    }
    return {
      pointer: current,
      baseUrl: new URL(`/${String(current.basePath).replace(/^\/+/, '')}`, blob.url).href,
    }
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null
    throw error
  }
}

async function snapshotDataMatchesCurrent(prepared, baseUrl, fetchObject) {
  for (const artifact of prepared) {
    const response = await fetchObject(new URL(artifact.filename, baseUrl).href)
    if (!response.ok) throw new Error(`Current snapshot file could not be read: ${artifact.filename}`)
    const incoming = JSON.parse(artifact.text)
    const existing = await response.json()
    const incomingData = artifact.filename === 'snapshot.json' ? incoming.files : incoming.data
    const existingData = artifact.filename === 'snapshot.json' ? existing.files : existing.data
    if (stableJson(incomingData) !== stableJson(existingData)) return false
  }
  return true
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter((key) => key !== 'generatedAt').sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left))
  const rightBuffer = Buffer.from(String(right))
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}

// Optional, immutable accelerators. Older readers and partial uploads use the full snapshot.
export async function publishArmyFiles(groups, previous, putObject) {
  const index = Object.create(null)
  if (!Array.isArray(groups)) return index
  const pending = groups.filter(g => g?.faction && Array.isArray(g.lists) && Array.isArray(g.armyLists))
  const signal = AbortSignal.timeout(12000)
  await Promise.all(Array.from({ length: Math.min(5, pending.length) }, async () => {
    while (pending.length && !signal.aborted) {
      const group = pending.pop()
      const text = JSON.stringify(group)
      const hash = createHash('sha256').update(text).digest('hex')
      if (previous?.[group.faction] !== hash) {
        try {
          await putObject('public-snapshots/army-v1/' + hash + '.json', text, {
            access: 'public', addRandomSuffix: false, abortSignal: signal,
            cacheControlMaxAge: 31_536_000, contentType: 'application/json; charset=utf-8',
          })
        } catch { continue }
      }
      index[group.faction] = hash
    }
  }))
  return index
}
