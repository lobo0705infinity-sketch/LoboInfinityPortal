import { inflateRawSync } from 'node:zlib'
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
  // Offsets point to the raw DEFLATE streams in this checksum-pinned ZIP.
  if (output.endsWith('/r27/Lobo-R27-Map-Bags.zip')) {
    const records = JSON.parse(await readFile(join(releasesDir,'r27-index.json'), 'utf8'))
    const catalog = JSON.parse(await readFile('shared/workshop-r27.json','utf8'))
    if (records.length !== 146 || new Set(records.map(r => r.guid)).size !== 146 ||
        catalog.length !== records.length) throw Error('Incomplete Workshop collection')
    for (const {guid, name, offset, size, sha256} of records) {
      const data = inflateRawSync(bytes.subarray(offset, offset + size))
      const entry = catalog.find(c => c.guid === guid)
      const bag = JSON.parse(data.toString()).ObjectStates[0]
      if (!entry || !/^[a-f0-9]{6}$/.test(guid) || bag.GUID !== guid ||
          bag.Nickname !== 'SET_' + name || !name.endsWith(entry.terrain) ||
          (entry.mission && !name.startsWith('ITS18 ' + entry.mission + ' ')) ||
          createHash('sha256').update(data).digest('hex') !== sha256) throw Error('Invalid bag ' + guid)
      await writeFile(join(dirname(output),guid+'.json'),data)
    }
  }
}
