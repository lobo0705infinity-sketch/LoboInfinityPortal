import { stat } from 'node:fs/promises'

// Detect both edits and atomic file replacements in a running worker.
export async function rulesFileRevision(paths) {
  const files = await Promise.all(paths.map(path => stat(path, { bigint: true })))
  return files.map(f => [f.dev, f.ino, f.size, f.mtimeNs, f.ctimeNs].join(':')).join('|')
}

export function createRulesAnswerCache({ limit = 1000, ttlMs = 86400000, now = Date.now } = {}) {
  const entries = new Map()
  const pending = new Map()
  // Concurrent cold loads of the same files must share a key.
  const revisions = new WeakMap()
  let next = 0
  function revision(object) {
    if (object.revision) return object.revision
    if (!revisions.has(object)) revisions.set(object, ++next)
    return revisions.get(object)
  }

  return async function lookup(request, benchmarkIndex, provider) {
    const { question, corpus, modelResolution } = request
    const key = JSON.stringify([revision(corpus), revision(benchmarkIndex),
      String(question).trim().replace(/\s+/g, ' '), modelResolution])
    const hit = entries.get(key)
    if (hit) {
      entries.delete(key)
      if (now() < hit.expires) {
        entries.set(key, hit)
        return { ...structuredClone(hit.result), question }
      }
    }
    if (pending.has(key)) return { ...structuredClone(await pending.get(key)), question }

    const work = Promise.resolve().then(() => provider(request)).then(result => {
      if (result?.status === 'DEEPSEEK RULES ANSWER' && result.deepSeek?.answer?.trim()
          && result.deepSeek.sources?.length) {
        entries.set(key, { result: structuredClone(result), expires: now() + ttlMs })
        if (entries.size > limit) entries.delete(entries.keys().next().value)
      }
      return result
    }).finally(() => pending.delete(key))
    pending.set(key, work)
    return work
  }
}
