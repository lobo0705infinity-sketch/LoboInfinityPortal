import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

// Materialize large downloadable ZIPs from versioned parts for both local and Vercel builds.
const releasesDir = 'data/map-installers'
const releases = JSON.parse(await readFile(join(releasesDir, 'releases.json'), 'utf8'))
for (const { output, parts, sha256 } of releases) {
  const bytes = Buffer.concat(await Promise.all(parts.map(part => readFile(join(releasesDir, part)))))
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new Error(`Map installer integrity check failed for ${output}`)
  }
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, bytes)
}
