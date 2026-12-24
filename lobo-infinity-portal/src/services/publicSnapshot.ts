import type { PublicPlayer } from '../public/snapshotTypes'
import { includeRegisteredPlayers, januaryRegistrationKey } from '../public/playerDirectory'
import { archivedEventEditions } from '../config/eventLifecycle'
import { eventDisplayName } from '../config/eventBranding'
const PUBLIC_BLOB_ORIGIN = 'https://ecwefvuvauaqpary.public.blob.vercel-storage.com/'
export const PUBLIC_SNAPSHOT_POINTER_URL = `${PUBLIC_BLOB_ORIGIN}public-snapshots/current.json`

export const PUBLIC_SNAPSHOT_DATASETS = [
  'players', 'games', 'events', 'missions', 'mission-catalog', 'factions', 'standings',
  'army-lists', 'army-intelligence-summary', 'army-intelligence-detail',
  'schedule', 'statistics', 'community', 'top-40-registrations', 'snapshot',
] as const

export type PublicSnapshotDataset = typeof PUBLIC_SNAPSHOT_DATASETS[number]

type SnapshotEnvelope<T> = {
  schemaVersion: number
  snapshotId: string
  sourceCutoff: string
  data: T
}

export type PublicSnapshotPointer = {
  schemaVersion: 1
  snapshotId: string
  sourceCutoff: string
  publishedAt?: string
  basePath: string
}

export type MissionGeistCatalogMission = {
  id: string
  name: string
  canonicalUrl: string
  rights: Record<string, unknown>
  sourceCollectionId: string
  sourceCollectionName: string
  current: boolean
}

export type MissionGeistCatalog = {
  schemaVersion: string
  contentHash: string
  generatedAt: string
  attribution: string
  missions: MissionGeistCatalogMission[]
}

const cache = new Map<PublicSnapshotDataset, Promise<unknown>>()
let pointerPromise: Promise<PublicSnapshotPointer> | undefined

export function getPinnedPublicSnapshot(signal?: AbortSignal) {
  if (pointerPromise) return pointerPromise
  const pending = fetch(PUBLIC_SNAPSHOT_POINTER_URL, {
    cache: 'no-cache',
    signal,
  })
    .then(async (response) => {
      if (!response.ok) throw new Error('Current public snapshot could not be discovered.')
      return response.json() as Promise<PublicSnapshotPointer>
    })
    .then(validatePointer)
  pointerPromise = pending
  pending.catch(() => {
    if (pointerPromise === pending) pointerPromise = undefined
  })
  return pending
}

export function getPublicSnapshotDataset<T>(
  dataset: PublicSnapshotDataset,
  signal?: AbortSignal,
): Promise<T> {
  const existing = cache.get(dataset)
  if (existing) return existing as Promise<T>
  const pending = Promise.all([
    getPinnedPublicSnapshot(signal),
    readPublicSnapshotFile<T>(dataset, signal),
  ]).then(async ([pointer, value]) => {
    if (dataset === 'snapshot') return value
    const envelope = value as SnapshotEnvelope<T>
    if (envelope.snapshotId !== pointer.snapshotId) {
      throw new Error(`Public snapshot generation mismatch: ${dataset}.json`)
    }
    if (dataset === 'players' || dataset === 'events') {
      const roster = await getJanuaryRegistration()
      const current = !!roster && Date.parse(roster.generatedAt) >= Date.parse(pointer.sourceCutoff)
      return dataset === 'players'
        ? includeRegisteredPlayers(envelope.data as PublicPlayer[], current ? roster.players : [])
        : applyJanuaryRegistration(normalizeEventNames(envelope.data), roster, current)
    }
    return envelope.data
  })
  cache.set(dataset, pending)
  pending.catch(() => cache.delete(dataset))
  return pending as Promise<T>
}

// A report that is still waiting for decoded lists can inspect a newer
// generation without invalidating the session's pinned, internally consistent
// snapshot. The caller decides whether the new data merits a page refresh.
export async function getNewerPublicSnapshotDataset<T>(
  dataset: PublicSnapshotDataset,
  sinceSnapshotId: string,
  signal?: AbortSignal,
): Promise<{ snapshotId: string; data: T } | null> {
  const pinned = await getPinnedPublicSnapshot(signal)
  const response = await fetch(PUBLIC_SNAPSHOT_POINTER_URL, { cache: 'no-cache', signal })
  if (!response.ok) return null
  const latest = validatePointer(await response.json() as PublicSnapshotPointer)
  if (latest.snapshotId === pinned.snapshotId || latest.snapshotId === sinceSnapshotId) return null
  const envelope = await readPublicSnapshotFile<SnapshotEnvelope<T>>(dataset, signal, latest)
  if (envelope.snapshotId !== latest.snapshotId) return null
  return { snapshotId: latest.snapshotId, data: dataset === 'events' ? normalizeEventNames(envelope.data) : envelope.data }
}

export function getPublicMissionGeistCatalog(signal?: AbortSignal) {
  return getPublicSnapshotDataset<MissionGeistCatalog>('mission-catalog', signal)
}

async function readPublicSnapshotFile<T>(dataset: PublicSnapshotDataset, signal?: AbortSignal, pointer?: PublicSnapshotPointer) {
  pointer ??= await getPinnedPublicSnapshot(signal)
  const base = new URL(pointer.basePath, PUBLIC_BLOB_ORIGIN)
  const response = await fetch(new URL(`${dataset}.json`, base), {
    cache: 'force-cache',
    signal,
  })
  if (!response.ok) throw new Error(`Public snapshot dataset could not be loaded: ${dataset}.json`)
  return response.json() as Promise<T>
}

export function clearPublicSnapshotMemoryCacheForTests() {
  cache.clear()
  pointerPromise = undefined
  januaryRegistration = undefined
}

function validatePointer(pointer: PublicSnapshotPointer) {
  if (
    pointer?.schemaVersion !== 1
    || !/^\d{8}T\d{6}Z$/.test(pointer.snapshotId)
    || pointer.basePath !== `public-snapshots/${pointer.snapshotId}/`
    || !pointer.sourceCutoff
  ) {
    throw new Error('Current public snapshot pointer is invalid.')
  }
  return Object.freeze({ ...pointer })
}

// The event export can contain more than one form entry for a single profile.
// Normalize before any signup overlay, including when that feed is unavailable.
function januaryParticipants(event: { id: string; participants?: Record<string, unknown>[] }) {
  if (event.id !== 'event-league-season-2' || !Array.isArray(event.participants)) return {}
  const seen = new Set<string>()
  const participants = event.participants.filter(row => {
    const key = januaryRegistrationKey(row.player)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
  return { participants, registeredCount: participants.length }
}

function normalizeEventNames<T>(data: T): T {
  if (!Array.isArray(data)) return data
  return data.map((event: { id: string; name: string }) => ({
    ...event, ...januaryParticipants(event), name: archivedEventEditions[event.id]?.name || eventDisplayName(event.id, event.name),
    ...(archivedEventEditions[event.id] ? { status: 'Archived', lifecycleStage: 'Archived' } : {}),
  })) as T
}

type JanuaryRegistration = { status: string; players: string[]; generatedAt: string; preferences?: { player: string; region?: string; combinedLeague?: boolean }[] }
let januaryRegistration: Promise<JanuaryRegistration | null> | undefined

function getJanuaryRegistration() {
  // The roster and directory must use the same publication within a pinned session.
  januaryRegistration ??= fetch(PUBLIC_BLOB_ORIGIN + 'public-events/january-2027-registration.json', {
    cache: 'no-cache', signal: globalThis.AbortSignal?.timeout?.(8000),
  }).then(async response => {
    if (!response.ok) return null
    const roster: JanuaryRegistration = await response.json()
    const timestamp = Date.parse(roster.generatedAt)
    if (!Number.isFinite(timestamp) || typeof roster.status !== 'string'
      || !Array.isArray(roster.players) || !roster.players.every(name => typeof name === 'string' && name.trim())) return null
    return roster
  }).catch(() => null)
  return januaryRegistration
}

function applyJanuaryRegistration<T>(events: T, roster: JanuaryRegistration | null, current: boolean): T {
  if (!Array.isArray(events) || !roster) return events
  return events.map(event => {
    if (event.id !== 'event-league-season-2') return event
    const previous = new Map<string, Record<string, unknown>>()
    for (const row of event.participants ?? []) previous.set(januaryRegistrationKey(row.player), row)
    const preferences = new Map((roster.preferences ?? []).map(pref => [januaryRegistrationKey(pref.player), pref]))
    // A newer event snapshot controls membership. The signup publication is
    // still the source of form preferences for players present in that snapshot.
    if (!current) return { ...event, participants: (event.participants ?? []).map((row: Record<string, unknown>) => {
      const pref = preferences.get(januaryRegistrationKey(row.player))
      return pref ? { ...pref, ...row } : row
    }) }
    const seen = new Set<string>()
    const participants = roster.players.flatMap(name => {
      const player = name.trim()
      const key = januaryRegistrationKey(player)
      if (seen.has(key)) return []
      seen.add(key)
      return [{ ...previous.get(key), ...preferences.get(key), player, displayName: player, status: 'Registered' }]
    })
    return { ...event, status: roster.status, lifecycleStage: roster.status, registrationOpen: roster.status === 'Registration Open', participants, registeredCount: participants.length }
  }) as T
}
