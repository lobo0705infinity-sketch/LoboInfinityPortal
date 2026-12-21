// Vercel ignoreCommand: 0 skips, 1 builds. Never skip an unverified range.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const rawOnly = /^lobo-infinity-portal\/public\/assets\/maps\/army-spawner-(?:current\/release\.json|\d{8}-r\d+\/army-spawner-[1-4]\.txt)$/
export function canSkip(paths) {
  return paths.length > 0 && paths.every(p => rawOnly.test(p) || /^docs\/.+\.md$/.test(p))
}

export function skip(env) {
  const head = env.VERCEL_GIT_COMMIT_SHA
  const base = env.VERCEL_GIT_PREVIOUS_SHA
  if (![head, base].every(x => /^[0-9a-f]{40}$/.test(x ?? '')) || head === base) return false
  const git = (...args) => execFileSync('git', args, {encoding:'utf8', timeout:5000, maxBuffer:4194304})
  if (git('rev-parse','HEAD').trim() !== head) return false
  git('merge-base','--is-ancestor',base,head)
  // Do not suppress deletions or renames, even from a raw-only directory.
  const diff = git('diff','--no-renames','--name-status','-z',base,head,'--',':/').split('\0')
  if (diff.pop() !== '' || diff.length % 2) return false
  const paths = []
  for (let i=0; i<diff.length; i+=2) {
    if (!['A','M'].includes(diff[i])) return false
    paths.push(diff[i+1])
  }
  return canSkip(paths)
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = 1
  try {
    if (skip(process.env)) {
      console.log('Only GitHub-hosted launcher data or repository documentation changed')
      process.exitCode = 0
    }
  } catch { console.log('No verified comparison available. Building normally.') }
}
