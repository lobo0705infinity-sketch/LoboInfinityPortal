import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const publicApp = read('src/public/SnapshotPublicApp.tsx')
const config = JSON.parse(read('vercel.json'))
assert.ok(config.redirects.some(rule => rule.source === '/league-operations' && rule.destination === '/events'))
assert.ok(publicApp.includes('<Route path="/league-operations" element={<Navigate replace to="/events" />} />'))
assert.doesNotMatch(publicApp, /function LeagueOperations\(|data-page="league-operations"/)
for (const path of ['src/components/QuickJump.tsx', 'src/components/sidebarNavigation.ts', 'api/sitemap.mjs', 'shared/public-search-content.mjs']) {
  assert.ok(!read(path).includes('/league-operations'), `${path} must not advertise the retired section`)
}
assert.ok(publicApp.includes('path="/maps"') && publicApp.includes('path="/missions"') && publicApp.includes('path="/schedule"'))
console.log('Mission & Map is retired. Schedules, missions and the Map Library remain available.')
