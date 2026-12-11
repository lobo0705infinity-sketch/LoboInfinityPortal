import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(resolve(root, 'data/infinity-rules/sources.json')))
const output = resolve(root, '.tmp/rules-preview-pdfs')
mkdirSync(output, { recursive: true })

for (const source of manifest.sources) {
  const target = resolve(output, source.sha256 + '.pdf')
  const temporary = target + '.part'
  try {
    const local = resolve(root, source.localFile)
    if (existsSync(local)) writeFileSync(temporary, readFileSync(local))
    else execFileSync('curl', ['--fail', '--silent', '--show-error', '--location', '--retry', '2',
      '--max-time', '90', '--proto', '=https', '--proto-redir', '=https', '-o', temporary, source.officialUrl])
    const hash = createHash('sha256').update(readFileSync(temporary)).digest('hex').toUpperCase()
    if (hash !== source.sha256) {
      console.warn('Skipping changed PDF edition:', source.title, source.version)
      continue
    }
    renameSync(temporary, target)
    console.log('Verified source for Discord page images:', source.title, source.version)
  } finally {
    rmSync(temporary, { force: true })
  }
}
