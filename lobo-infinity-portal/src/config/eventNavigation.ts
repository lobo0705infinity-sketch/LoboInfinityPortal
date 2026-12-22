import { eventUrlSlug } from './eventBranding'
import type { PortalIconName } from '../components/PortalIcon'

export type EventCapability =
  | 'overview'
  | 'bracket'
  | 'registration'
  | 'submitResult'
  | 'standings'
  | 'schedule'
  | 'players'
  | 'factions'
  | 'statistics'
  | 'rules'
  | 'teams'
  | 'pairings'
  | 'results'
  | 'map'
  | 'territories'
  | 'objectives'

export type EventNavigationConfig = {
  capabilities: EventCapability[]
  id: string
  label: string
  registrationUrl?: string
  routeOverrides?: Partial<Record<EventCapability, string>>
  type: string
}

export type EventCapabilityNavigationItem = {
  capability: EventCapability
  icon: PortalIconName
  label: string
  mobileNav?: string
  to: string
}

type NavigableEventCapability = Exclude<EventCapability, 'submitResult'>

export const capabilityLabels: Record<NavigableEventCapability, string> = {
  bracket: 'Bracket',
  factions: 'Factions',
  map: 'Map',
  objectives: 'Objectives',
  overview: 'Overview',
  pairings: 'Pairings',
  players: 'Players',
  registration: 'Registration',
  results: 'Results',
  rules: 'Rules',
  schedule: 'Schedule',
  standings: 'Standings',
  statistics: 'Statistics',
  teams: 'Teams',
  territories: 'Territories',
}

const capabilityIcons: Record<NavigableEventCapability, PortalIconName> = {
  bracket: 'compare',
  factions: 'factions',
  map: 'timeline',
  objectives: 'missions',
  overview: 'dashboard',
  pairings: 'compare',
  players: 'players',
  registration: 'submit',
  results: 'timeline',
  rules: 'rules',
  schedule: 'timeline',
  standings: 'standings',
  statistics: 'analytics',
  teams: 'players',
  territories: 'factions',
}

const defaultCapabilityRoutes: Record<NavigableEventCapability, string> = {
  bracket: '/event/:eventId/bracket',
  factions: '/factions?eventId=:eventId',
  map: '/event/:eventId#map',
  objectives: '/event/:eventId#objectives',
  overview: '/event/:eventId',
  pairings: '/event/:eventId#pairings',
  players: '/players?eventId=:eventId',
  registration: '/event/:eventId/registration',
  results: '/event/:eventId#results',
  rules: '/rules?eventId=:eventId',
  schedule: '/schedule?eventId=:eventId',
  standings: '/standings?eventId=:eventId',
  statistics: '/analytics?eventId=:eventId',
  teams: '/event/:eventId#teams',
  territories: '/event/:eventId#territories',
}

const mobileNavTargets: Partial<Record<EventCapability, string>> = {
  standings: '/standings',
}

export const currentEventNavigation: EventNavigationConfig = {
  id: 'event-league-season-2',
  label: 'January 2027 League',
  type: 'League',
  capabilities: ['overview', 'registration', 'players', 'standings', 'schedule', 'rules', 'results'],
  registrationUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSeXnlzg3auYe5K4eEeSteSjbGcemnpKREhMSSJjNE5wjqgt2w/viewform',
  routeOverrides: { schedule: '/event/:eventId/rounds', players: '/event/:eventId/players', results: '/event/:eventId/results' },
}

export const eventNavigation: EventNavigationConfig[] = [
  { id: 'event-current-league', label: 'July 2026 League', type: 'League', capabilities: ['overview', 'standings', 'schedule', 'rules'], routeOverrides: { schedule: '/event/:eventId/schedule' } },
  {
    capabilities: [
      'overview',
      'standings',
      'results',
      'rules',
    ],
    id: 'event-august-2026-team-tournament',
    label: 'Team Tournament',
    routeOverrides: {
      pairings: '/event/:eventId/tournament/pairings',
      results: '/event/:eventId/tournament/results',
      standings: '/event/:eventId/tournament/standings',
    },
    type: 'Team Tournament',
  },
  {
    capabilities: [
      'overview',
      'bracket',
      'results',
      'rules',
    ],
    id: 'event-lobo-s-american-top-40',
    label: "Lobo's Top 40",
    registrationUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSfCyQ-oaLlZf8-utdWm0Y2iWrU8QZiHLVBhWzmxaCUZj2cMqg/viewform',
    routeOverrides: {
      results: '/event/:eventId/results',
      rules: '/event/:eventId/rules',
    },
    type: 'Individual Double Elimination',
  },
]

export const eventNavigationOptions: EventNavigationConfig[] = [
  currentEventNavigation,
  ...eventNavigation,
]

export function getEventNavigationConfig(eventId: string) {
  return eventNavigationOptions.find((event) => event.id === eventId) ?? null
}

export function buildCapabilityNavigation(
  event: Pick<EventNavigationConfig, 'capabilities' | 'id' | 'routeOverrides'>,
) {
  return event.capabilities
    .filter(isNavigableEventCapability)
    .map((capability) =>
      buildCapabilityNavigationItem(event, capability),
    )
}

export function buildCapabilityNavigationItem(
  event: Pick<EventNavigationConfig, 'id' | 'routeOverrides'>,
  capability: NavigableEventCapability,
): EventCapabilityNavigationItem {
  if(event.id===currentEventNavigation.id && capability==='registration' && currentEventNavigation.registrationUrl)
    return {capability,icon:capabilityIcons[capability],label:'Register ↗',mobileNav:mobileNavTargets[capability],to:currentEventNavigation.registrationUrl}
  const routeTemplate =
    event.routeOverrides?.[capability] ?? defaultCapabilityRoutes[capability]
  const to = routeTemplate.replaceAll(':eventId', encodeURIComponent(routeTemplate.startsWith('/event/') ? eventUrlSlug(event.id) : event.id))

  return {
    capability,
    icon: capabilityIcons[capability],
    label: capabilityLabels[capability],
    mobileNav: mobileNavTargets[capability],
    to,
  }
}

export function isNavigableEventCapability(
  capability: EventCapability,
): capability is NavigableEventCapability {
  return capability !== 'submitResult'
}
