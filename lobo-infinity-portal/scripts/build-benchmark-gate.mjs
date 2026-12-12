import { spawnSync } from 'node:child_process'

const git = (...args) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
const { VERCEL_GIT_PREVIOUS_SHA: previous, VERCEL_GIT_COMMIT_SHA: current } = process.env
const sha = /^[0-9a-f]{40}$/
function mapRelease() {
  if (!sha.test(previous ?? '') || !sha.test(current ?? '') || previous === current) return false
  if (git('rev-parse', 'HEAD').stdout?.trim() !== current) return false
  if (git('merge-base', '--is-ancestor', previous, current).status !== 0) return false
  const diff = git('diff', '--no-renames', '--name-only', '-z', previous, current)
  if (diff.status !== 0) return false
  const files = diff.stdout.split('\0').filter(Boolean)
  return files.length > 0 && files.every(path =>
    path === 'lobo-infinity-portal/shared/lobo-workshop-current.json' ||
    (path.startsWith('lobo-infinity-portal/public/assets/maps/') &&
     !path.includes('/army-spawner') && /\.(json|zip|webp|jpg|png|obj|lua)$/i.test(path)))
}

if (mapRelease()) {
  console.log('Map-only release. Skipping Army benchmark tests.')
} else {
  process.exitCode = spawnSync('npm', ['run', 'test:benchmarks'], { stdio: 'inherit' }).status ?? 1
}
