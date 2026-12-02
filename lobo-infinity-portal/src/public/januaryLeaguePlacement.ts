import type { PublicStandingsDivision } from './snapshotTypes'
import { januaryRegistrationKey } from './playerDirectory'

const julyTiers = ['Main Man', 'Proving Grounds A', 'Proving Grounds B']

export function januaryReturningDivisions(standings: PublicStandingsDivision[]) {
  const returning = new Map<string, string>()
  for (const division of standings) {
    if (division.eventId !== 'event-current-league') continue
    const tier = julyTiers.indexOf(division.divisionLabel)
    if (tier < 0) continue
    for (const row of division.standings) {
      let placement = tier
      if (row.rank > 0 && row.rank <= 2 && tier > 0) placement--
      else if (row.rank > division.standings.length - 2 && tier < julyTiers.length - 1) placement++
      returning.set(januaryRegistrationKey(row.player), julyTiers[placement])
    }
  }
  return returning
}
