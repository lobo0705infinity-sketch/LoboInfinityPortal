import assert from 'node:assert/strict'
import { includeRegisteredPlayers, indexPlayerProfiles, januaryRegistrationKey, playerNameKey } from '../src/public/playerDirectory.ts'

const existing = includeRegisteredPlayers([], ['aro_wax', 'Blitchga', 'KaktusGalaxus', 'Snakes / Lucas'])
const wax = existing.find(p => p.player === 'aro_wax')!
wax.displayName = 'Wax'
wax.games = 13
const names = ['Wax', 'Blitchga (Bradford)', 'Kaktusgalaxus', 'Snakes / Lucas', 'BTSherman', 'BlessedBe', 'Omega_Tahu', 'tau24', 'Xenghow']
const players = includeRegisteredPlayers(existing, [...names, ' TAU24 '])
const index = indexPlayerProfiles(players)
assert.equal(players.length, names.length)
assert.deepEqual(names.map(name => index.get(playerNameKey(name))?.player),
  ['aro_wax', 'Blitchga', 'KaktusGalaxus', 'Snakes / Lucas', ...names.slice(4)])
assert.equal(index.get('wax'), wax)
assert.equal(index.get('xenghow')?.games, 0)
assert.equal(januaryRegistrationKey(' Wax '), januaryRegistrationKey('aro_wax'))
const exportedAgain = [...players, { ...wax, player: 'Wax', games: 0 }]
assert.deepEqual(includeRegisteredPlayers(exportedAgain, names), players, 'An empty alias registered in a later snapshot must not replace the established profile')
const homonyms = existing.slice(1, 3).map(player => ({ ...player, displayName: 'Ace' }))
assert.equal(indexPlayerProfiles(homonyms).has('ace'), false, 'An ambiguous display name cannot select another player')
assert.equal(indexPlayerProfiles(homonyms).get('blitchga')?.player, 'Blitchga')
console.log('January player profiles preserve histories, resolve aliases and publish new registrants once.')
