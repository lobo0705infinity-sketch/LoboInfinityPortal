import type { PublicPlayer } from './snapshotTypes'

export function playerNameKey(value: unknown) {
  return typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : ''
}

// These January signups refer to established profiles, even if a later registry
// export also contains an empty account under the name entered on the form.
const signupAliases = new Map([
  ['blitchga (bradford)', 'blitchga'],
  ['wax', 'aro_wax'],
])

export function januaryRegistrationKey(name: unknown) {
  const key = playerNameKey(name)
  return signupAliases.get(key) ?? key
}

export function indexPlayerProfiles(players: PublicPlayer[]) {
  const handles = new Map(players.map(player => [playerNameKey(player.player), player]))
  const displays = new Map<string, PublicPlayer | null>()
  for (const player of players) {
    const name = playerNameKey(player.displayName || player.player)
    displays.set(name, displays.has(name) ? null : player)
  }
  const index = new Map(handles)
  for (const [name, player] of displays) {
    if (player && !handles.has(name)) index.set(name, player)
  }
  for (const [alias, handle] of signupAliases) {
    const profile = handles.get(handle)
    const literalProfile = handles.get(alias)
    if (profile && !literalProfile?.games) index.set(alias, profile)
  }
  return index
}

export function includeRegisteredPlayers(players: PublicPlayer[], registrations: string[]) {
  const index = indexPlayerProfiles(players)
  const directory = players.filter(profile => {
    const key = playerNameKey(profile.player)
    return !signupAliases.has(key) || index.get(key) === profile
  })
  for (const registration of registrations) {
    const handle = registration.trim()
    const key = playerNameKey(handle)
    if (!key || index.has(key)) continue
    const player: PublicPlayer = {
      player: handle, displayName: handle, division: '', divisionLabel: '', rank: 0,
      games: 0, wins: 0, losses: 0, draws: 0, tp: 0, op: 0, vp: 0,
      faction: '', favoriteArmy: '', favoriteFaction: '', preferredArmy: '',
      armyUsage: [], favoriteMission: '', lastActive: '', statusBadges: ['New Player'],
    }
    index.set(key, player)
    directory.push(player)
  }
  return directory.sort((a, b) => a.player.localeCompare(b.player, undefined, { sensitivity: 'base', numeric: true }))
}
