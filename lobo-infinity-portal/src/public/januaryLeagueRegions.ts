import { januaryRegistrationKey } from './playerDirectory'

export const regions = ['Americas', 'Rest of the World', 'Region pending'] as const
export type LeagueRegion = typeof regions[number]
export type SignupPreference = { region?: string; combinedLeague?: boolean }

// Initial form answers, plus the organizer's confirmations for early signups.
// Live answers take precedence whenever the registration publication has them.
const openingPreferences = new Map<string, SignupPreference>()
function record(names: string[], region: LeagueRegion, combinedLeague: boolean) {
  for (const name of names) openingPreferences.set(januaryRegistrationKey(name), { region, combinedLeague })
}
record(['Robock', 'Erichagz', 'Retrofuturist', 'ZeroPain', 'EihaMagniese', 'Sebastian (Ozymandias)',
  'Blitchga (Bradford)', 'Xenghow', 'Lobo', 'Wax', 'Zhukov2', 'Omega_Tahu', 'Nighthawkmk2',
  'Anaxandrides', 'Sam'], 'Americas', true)
record(['BTSherman'], 'Americas', false)
record(['Snakes / Lucas', 'Defuser', 'tau24', 'BlessedBe', 'KharuS', 'Theronth', 'Genghis Cohen'], 'Rest of the World', true)
record(['xtapro', 'Kaktusgalaxus'], 'Rest of the World', false)

export function januaryPreference(name: string, participant?: Record<string, unknown>) {
  const fallback = openingPreferences.get(januaryRegistrationKey(name))
  const region = participant?.region ?? fallback?.region
  return {
    region: region === 'Americas' || region === 'Rest of the World' ? region : 'Region pending',
    combinedLeague: typeof participant?.combinedLeague === 'boolean' ? participant.combinedLeague : fallback?.combinedLeague,
  }
}
