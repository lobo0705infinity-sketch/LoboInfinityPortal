import { Worker, parentPort, workerData } from 'node:worker_threads'
import { prepareArmySearch, searchPreparedArmy, ListBuilderError } from './build-list-generator.mjs'

// One reusable worker preserves recent-build variety and bounds CPU demand.
if (workerData === 'llh-search') {
  parentPort.on('message', input => {
    try { parentPort.postMessage({ lists: searchPreparedArmy(input) }) }
    catch (error) {
      parentPort.postMessage({ invalid: error instanceof ListBuilderError, error: String(error.message || error) })
    }
  })
}
let worker, active
const pending = []
export function buildOffThread(input) {
  if (pending.length >= 3) throw new ListBuilderError('List builder is busy. Please try again shortly.')
  return new Promise((resolve,reject) => {
    pending.push({input: prepareArmySearch(input), resolve, reject, deadline: Date.now()+600000})
    pump()
  })
}
function finish(error, lists) {
  const job = active
  clearTimeout(job.timer)
  active = null
  worker?.unref()
  if (error) job.reject(error)
  else job.resolve(lists)
  queueMicrotask(pump)
}
function stop(thread, error) {
  if (thread !== worker) return
  worker = null
  thread?.terminate()
  if (active) finish(error)
}
function pump() {
  if (active || !pending.length) return
  active = pending.shift()
  const remaining = active.deadline - Date.now()
  if (remaining <= 0) return finish(new ListBuilderError('List search expired. Please retry.'))
  try {
    if (!worker) {
      const thread = worker = new Worker(new URL(import.meta.url), { workerData:'llh-search' })
      thread.on('message', ({invalid,error,lists}) => {
        if (thread === worker && active)
          finish(error ? (invalid ? new ListBuilderError(error) : new Error(error)) : null, lists)
      })
      thread.on('error', error => stop(thread,error))
      thread.on('exit', () => stop(thread,new Error('List search exited')))
    }
    const thread = worker
    thread.ref()
    active.timer = setTimeout(() => stop(thread,new ListBuilderError('List search expired. Please retry.')),remaining)
    thread.postMessage(active.input)
  } catch (error) { stop(worker,error) }
}
