import { spawnSync } from 'node:child_process'

const catalog = 'lobo-infinity-portal/shared/lobo-workshop-current.json'
const gate = 'lobo-infinity-portal/scripts/build-benchmark-gate.mjs'
const knownProduction = 'a07771458d7b67586f27c49d478817dfa1451f0f'
const sha = /^[0-9a-f]{40}$/
const git = (...args) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
const allowed = path => path === catalog || path === gate || path === 'lobo-infinity-portal/src/public/MapLibrary.tsx' ||
  (path.startsWith('lobo-infinity-portal/public/assets/maps/') &&
   !path.includes('/army-spawner') && /\.(json|zip|webp|jpg|png|obj|lua)$/i.test(path))

async function changedFiles(base, head) {
  if (git('rev-parse', 'HEAD').stdout?.trim() === head &&
      git('merge-base', '--is-ancestor', base, head).status === 0) {
    const diff = git('diff', '--no-renames', '--name-only', '-z', base, head)
    if (diff.status === 0) return diff.stdout.split('\0').filter(Boolean)
  }
  // Vercel builds can lack local Git history. Use immutable commit IDs.
  const url = 'https://api.github.com/repos/lobo0705infinity-sketch/LoboInfinityPortal/compare/' + base + '...' + head
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) return []
  const diff = await response.json()
  if (diff.status !== 'ahead' || diff.behind_by !== 0 || !diff.files || diff.files.length >= 300) return []
  return diff.files.flatMap(file => file.previous_filename ? [file.previous_filename, file.filename] : [file.filename])
}

async function mapRelease() {
  const head = process.env.VERCEL_GIT_COMMIT_SHA
  if (!sha.test(head ?? '')) return false
  // An isolated release may have no previous deploy on its branch. The known
  // production baseline is safe only when the entire diff passes the same check.
  for (const base of new Set([process.env.VERCEL_GIT_PREVIOUS_SHA, knownProduction])) {
    if (!sha.test(base ?? '') || base === head) continue
    try {
      const files = await changedFiles(base, head)
      if (files.some(path => path !== gate) && files.every(allowed)) {
        console.log('Verified map-only diff against ' + base)
        return true
      }
    } catch (error) { console.warn('Could not verify map-only diff:', error.message) }
  }
  return false
}

if (await mapRelease()) console.log('Map-only release. Skipping Army benchmark tests.')
else process.exitCode = spawnSync('npm', ['run', 'test:benchmarks'], { stdio: 'inherit' }).status ?? 1
