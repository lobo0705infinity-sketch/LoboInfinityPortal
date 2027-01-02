import SponsorCredit from '../components/SponsorCredit'
import workshopSetups from '../../shared/workshop-r27.json'
import { januaryPreference, regions } from './januaryLeagueRegions'
import './JanuaryLeaguePlayers.css'
import { januaryReturningDivisions } from './januaryLeaguePlacement'
import { indexPlayerProfiles, januaryRegistrationKey, playerNameKey } from './playerDirectory'
import PlayerRatings, { PlayerRating, useRatings } from './PlayerRatings'
import Top40PublicationStatus from './Top40PublicationStatus'
import Top40MapPage from './Top40MapPage'
import { eventEditionName, eventLifecycle, isPastEvent } from '../config/eventLifecycle'
import AuroraPortalCard from '../campaign/AuroraPortalCard'
import { getConfiguredEventDisplayName } from '../services/leagueEventDisplay'
import { eventUrlSlug, resolveEventId } from '../config/eventBranding'
import { useRememberedScroll } from '../components/useRememberedScroll'
import StreamThumbnail from '../components/StreamThumbnail'
import PageLoading from '../components/PageLoading'
import TablePagination from '../components/TablePagination'
import { useTablePagination } from '../components/useTablePagination'
import { presentStream } from './streamPresentation'
import leagueOverviewArtwork from '../assets/current-league-overview-hero.png'
import teamOverviewArtwork from '../assets/team-tournament-overview-hero.png'
import CompactArtwork from '../components/CompactArtwork'
import ArmyListsTable from './ArmyListsTable'
import leagueStandingsArtwork from '../assets/current-league-standings-hero.png'
import leagueScheduleArtwork from '../assets/current-league-schedule-hero.png'
import leagueRegistrationArtwork from '../assets/current-league-registration-hero.png'
import playersArtwork from '../assets/players-hero.png'
import missionsArtwork from '../assets/missions-hero.png'
import streamsArtwork from '../assets/streams-hero.png'
import PublicTabs from '../components/EventSectionTabs'
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { buildCapabilityNavigationItem, getEventNavigationConfig } from '../config/eventNavigation'
import { getDiscordCommunityLink } from '../config/communityLinks'
import { useSettings } from '../contexts/SettingsContext'
import { buildArmyIntelligenceFactionPath } from '../services/armyIntelligenceNavigation'
import { featuredReportHighlight, selectFeaturedReport } from '../../shared/featured-report.mjs'
import { resolveLoboWorkshopMapLabel, resolveLoboWorkshopMissionMap } from '../../shared/lobo-workshop-maps.mjs'
import { useSnapshotData } from './useSnapshotData'
import { sortPublicStreamsByDate } from './streamOrdering'
import type { MissionGeistCatalog, MissionGeistCatalogMission } from '../services/publicSnapshot'
import { resolveMissionGeistNavigation } from '../config/missionGeistNavigation'
const SnapshotArmyIntelligence = lazy(() => import('./SnapshotArmyIntelligence'))
const Season2League = lazy(() => import('./Season2League'))
const Top40RulesPage = lazy(() => import('../components/Top40RulesPage'))
const Top40RegistrationPage = lazy(() => import('../components/Top40RegistrationPage'))
const Top40BracketPage = lazy(() => import('../components/Top40BracketPage'))
const Top40ResultsPage = lazy(() => import('./Top40ResultsPage'))
const Top40PreparationPage = lazy(() => import('./Top40PreparationPage'))
const AuroraCampaign = lazy(() => import('../campaign/AuroraCampaign'))
import teamTournamentStandingsHero from '../assets/team-tournament-standings-hero.png'
import { resolvePlayerProfileHero, type PlayerProfileHeroArtwork } from '../config/playerProfileHeroArtwork'
import { CANONICAL_ARMY_REGISTRY } from '../config/armies'
import { resolveFactionProfileHero, type FactionProfileHeroArtwork } from '../config/factionProfileHeroArtwork'
import { buildFactionMissionPerformance, buildFactionPlayerPerformance, getFactionGameObservations, summarizeFactionObservations, type FactionGameObservation } from './factionAnalytics'
import { buildMissionFactionPerformance } from './missionProfileAnalytics'
import { getEventMissionGames, summarizeMissionForEvent } from './missionSnapshotScope'
import { getPlayerGameResult, isPlayerInGame } from './playerGameResult'
import { getGameParticipants } from './gameParticipants'
import { getPublicTeamTournamentParticipants, orderPublicTeamTournamentGames, orderPublicTeamTournamentStandings } from './teamTournamentPresentation'
import type { PublicArmyList, PublicCommunity, PublicEvent, PublicFaction, PublicGame, PublicMission, PublicPlayer, PublicSchedule, PublicStanding, PublicStandingsDivision, PublicTeamTournamentStanding } from './snapshotTypes'
import './SnapshotPublicApp.css'
import '../pages/PortalGuide.css'

const SubmitResult = lazy(() => import('../pages/SubmitResult'))
const SubmitArmyList = lazy(() => import('../pages/SubmitArmyList'))
const PublicGameDetails = lazy(() => import('../pages/GameDetails'))
const Rules = lazy(() => import('../pages/Rules'))
const PortalGuide = lazy(() => import('../pages/PortalGuide'))
const LittleHelper = lazy(() => import('../pages/LittleHelper'))
const CombatLab = lazy(() => import('../pages/CombatLab'))
const JoinCommunity = lazy(() => import('../pages/JoinCommunity'))
const ArmyLab = lazy(() => import('../pages/PortalWorkspace').then(m=>({default:m.ArmyLab})))
const RulesMissions = lazy(() => import('../pages/PortalWorkspace').then(m=>({default:m.RulesMissions})))
const GameWorkspace = lazy(() => import('../pages/PortalWorkspace').then(m=>({default:m.GameWorkspace})))
const MapLibrary = lazy(() => import('./MapLibrary'))

export default function SnapshotPublicApp() {
  const location = useLocation()
  return <>{/^\/event\/(?:lobos-top-40|event-lobo-s-american-top-40)(?:\/(?:overview|registration|bracket|results))?\/?$/.test(location.pathname) ? <Top40PublicationStatus/> : null}<Routes>
    <Route path="/" element={<Dashboard />} />
    <Route path="/dashboard" element={<Dashboard />} />
    <Route path="/join" element={<Suspense fallback={<Loading />}><JoinCommunity /></Suspense>} />
    <Route path="/players" element={<Players />} />
    <Route path="/elo" element={<PlayerRatings />} />
    <Route path="/community" element={<Community />} />
    <Route path="/players/:playerName" element={<PlayerProfile />} />
    <Route path="/player/:playerName" element={<PlayerProfile />} />
    <Route path="/games" element={<Games />} />
    <Route path="/games/:id" element={<PublicGameDetails />} />
    <Route path="/maps" element={<Suspense fallback={<Loading />}><MapLibrary /></Suspense>} />
    <Route path="/maps/:slug" element={<Suspense fallback={<Loading />}><MapLibrary /></Suspense>} />
    <Route path="/game/:id" element={<PublicGameDetails />} />
    <Route path="/standings" element={<Standings />} />
    <Route path="/factions" element={<Factions />} />
    <Route path="/factions/:name" element={<FactionProfile />} />
    <Route path="/faction/:name" element={<FactionProfile />} />
    <Route path="/mission-results" element={<Missions />} />
    <Route path="/missions" element={<Missions />} />
    <Route path="/menu" element={<Navigate replace to="/" />} />
    <Route path="/explore" element={<Navigate replace to="/" />} />
    <Route path="/portal-guide" element={<Suspense fallback={<Loading />}><PortalGuide /></Suspense>} />
    <Route path="/little-helper" element={<Suspense fallback={<Loading />}><LittleHelper /></Suspense>} />
    <Route path="/army-lab" element={<Suspense fallback={<Loading />}><ArmyLab /></Suspense>} />
    <Route path="/rules-missions" element={<Suspense fallback={<Loading />}><RulesMissions /></Suspense>} />
    <Route path="/game-workspace" element={<Suspense fallback={<Loading />}><GameWorkspace /></Suspense>} />
    <Route path="/scouting" element={<Suspense fallback={<Loading />}><CombatLab key="scouting" initialTab="scout" /></Suspense>} />
    <Route path="/combat-lab" element={<Suspense fallback={<Loading />}><CombatLab key="combat" /></Suspense>} />
    <Route path="/missions/:missionName" element={<MissionProfile />} />
    <Route path="/mission/:missionName" element={<MissionProfile />} />
    <Route path="/compare" element={<Compare />} />
    <Route path="/rivalries" element={<Navigate replace to="/compare" />} />
    <Route path="/analytics" element={<Analytics />} />
    <Route path="/hall-of-fame" element={<Navigate replace to="/analytics" />} />
    <Route path="/army-lists" element={<ArmyLists />} />
    <Route path="/army-intelligence" element={<SnapshotArmyIntelligence />} />
    <Route path="/intelligence" element={<Navigate replace to="/army-intelligence" />} />
    <Route path="/schedule" element={<Schedule />} />
    <Route path="/league-operations" element={<Navigate replace to="/events" />} />
    <Route path="/streams" element={<StreamsDirectory />} />
    <Route path="/events" element={<Events />} />
    <Route path="/campaign/aurora-vii" element={<AuroraCampaign />} />
    <Route path="/campaign/aurora-vii/territories/:territoryId" element={<AuroraCampaign />} />
    <Route path="/campaign/aurora-vii/:section" element={<AuroraCampaign />} />
    <Route path="/event/lobos-top-40" element={<Top40PreparationPage />} />
    <Route path="/event/lobos-top-40/overview" element={<Top40PreparationPage />} />
    <Route path="/event/lobos-top-40/rules" element={<Top40RulesPage />} />
    <Route path="/event/lobos-top-40/registration" element={<Top40RegistrationPage />} />
    <Route path="/event/lobos-top-40/map-1" element={<Top40MapPage />} />
    <Route path="/event/lobos-top-40/maps/:mapKey" element={<Top40MapPage />} />
    <Route path="/event/lobos-top-40/bracket" element={<Top40BracketPage />} />
    <Route path="/event/lobos-top-40/results" element={<Top40ResultsPage />} />
    <Route path="/event/event-august-2026-team-tournament/registration" element={<Navigate replace to="/event/event-august-2026-team-tournament" />} />
    <Route path="/event/event-august-2026-team-tournament/tournament/registration" element={<Navigate replace to="/event/event-august-2026-team-tournament" />} />
    <Route path="/event/:eventId/teams" element={<TeamTournamentTeamsRedirect />} />
    <Route path="/event/:eventId/tournament/teams" element={<TeamTournamentTeamsRedirect />} />
    <Route path="/event/:eventId" element={<EventPage />} />
    <Route path="/event/:eventId/:section" element={<EventPage />} />
    <Route path="/event/:eventId/tournament/:section" element={<EventPage />} />
    <Route path="/team-tournament" element={<Navigate replace to="/event/event-august-2026-team-tournament" />} />
    <Route path="/submit-game" element={<Suspense fallback={<Loading />}><SubmitResult /></Suspense>} />
    <Route path="/event/:eventId/submit-result" element={<Navigate replace to="/submit-game" />} />
    <Route path="/casual-result" element={<Navigate replace to="/submit-game?gameType=casual" />} />
    <Route path="/army-lists/submit" element={<Suspense fallback={<Loading />}><SubmitArmyList /></Suspense>} />
    <Route path="/rules" element={<Suspense fallback={<Loading />}><Rules /></Suspense>} />
    <Route path="/match-finder" element={<Navigate replace to="/event/event-league-season-2" />} />
    <Route path="/news" element={<Navigate replace to="/community" />} />
    <Route path="/notifications" element={<Navigate replace to="/community" />} />
    <Route path="/timeline" element={<Navigate replace to="/community" />} />
    <Route path="*" element={<NotFound />} />
  </Routes></>
}

function TeamTournamentTeamsRedirect(){const {eventId=''}=useParams();return <Navigate replace to={`/event/${eventId}`}/>}

function useFeaturedReportPin() {
  const [pinnedId, setPinnedId] = useState<number | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/featured-report', { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject(new Error('Featured report setting unavailable')))
      .then((result: { pinnedId: number | null }) => setPinnedId(result.pinnedId))
      .catch(() => { /* Keep automatic selection when the setting is unavailable. */ })
    return () => controller.abort()
  }, [])
  return pinnedId
}

function FeaturedBattleReport({report:featuredReport}:{report:PublicGame}) {
  return <section className="snapshot-dashboard-featured-report" aria-labelledby="dashboard-featured-report-title">
        <div>
          <p className="eyebrow">Featured battle report · BR-{featuredReport.id}</p>
          <h2 id="dashboard-featured-report-title">{featuredReport.mission}</h2>
          <p>{featuredReport.player1Faction} vs {featuredReport.player2Faction}. {featuredReportHighlight(featuredReport.bestMoment)}</p>
        </div>
        <nav aria-label="Explore the featured report">
          <Link className="snapshot-dashboard-featured-primary" to={`/games/${featuredReport.id}`}>Read the battle report <span aria-hidden="true">→</span></Link>
          <Link to={buildArmyIntelligenceFactionPath(featuredReport.player1Faction)}>Explore {featuredReport.player1Faction} army lists</Link>
          <Link to={`/missions/${encodeURIComponent(featuredReport.mission)}`}>Explore {featuredReport.mission} results</Link>
        </nav>
      </section>
}

function Dashboard() {
  const games = useSnapshotData<PublicGame[]>('games')
  const events = useSnapshotData<PublicEvent[]>('events')
  const pinnedId = useFeaturedReportPin()
  return <DataGate states={[games, events]}>{() => {
    const programs = [
      { tone: 'league', event: events.data!.find(event => event.id === 'event-league-season-2'), to: '/event/event-league-season-2', action: 'View League' },
      { tone: 'top-40', event: events.data!.find(event => event.id === 'event-lobo-s-american-top-40'), to: '/event/lobos-top-40', action: 'View Top 40' },
      { tone: 'team-tournament', event: events.data!.find(event => event.id === 'event-august-2026-team-tournament'), to: '/event/event-august-2026-team-tournament', action: 'View Tournament' }
    ].filter((program): program is { tone: string; event: PublicEvent; to: string; action: string } => Boolean(program.event) && !isPastEvent(program.event!))
    const quickAccess = [
      ['Players', '/players'], ['Standings', '/standings?eventId=event-league-season-2'], ['Games', '/games'], ['Factions', '/factions'], ['Missions', '/missions'],
      ['Schedule', '/event/event-league-season-2/rounds'], ['Streams', '/streams'], ['Submit Game', '/submit-game']
    ] as const
    const featuredReport = selectFeaturedReport(games.data!, pinnedId)
    return <Page title="Lobo Infinity Portal" eyebrow="Current public snapshot" intro="Lobo Infinity Portal community command network.">
      <section className="snapshot-dashboard-start" aria-labelledby="dashboard-start-title">
        <div className="snapshot-dashboard-section-heading">
          <p className="eyebrow">New to the portal?</p>
          <h2 id="dashboard-start-title">Choose your first move</h2>
        </div>
        <nav className="snapshot-dashboard-start-grid" aria-label="Start here">
          <Link to="/army-intelligence"><span>01 / Learn</span><strong>Explore Army Intelligence</strong><small>See what submitted armies bring to the table.</small></Link>
          <Link to={featuredReport ? `/games/${featuredReport.id}` : '/games'}><span>02 / Read</span><strong>Read a battle report</strong><small>{featuredReport ? `Start with ${featuredReport.mission} · Report #${featuredReport.id}` : 'See a real game and its story.'}</small></Link>
          <Link to="/events"><span>03 / Play</span><strong>Join a game or event</strong><small>Find an event or connect for casual play.</small></Link>
        </nav>
        <p className="snapshot-dashboard-public-note"><strong>What can I use without joining the league?</strong> Browse Army Intelligence, battle reports, players, factions, missions, streams, and public event results. Register for an event when you want to participate; casual games have a separate submission form.</p>
      </section>
      <a className="portal-walkthrough-card" href="https://www.youtube.com/watch?v=9doT_9mcISQ" target="_blank" rel="noopener noreferrer">
        <img src="/assets/portal-guide/poster-v2.jpg" alt="" width="640" height="360" loading="lazy" />
        <span><small>New to the portal?</small><strong>Watch the portal walkthrough on YouTube</strong><span>7:36 · Events, reports, army tools, and the Aurora VII campaign</span></span>
        <b aria-hidden="true">▶</b>
      </a>
      {featuredReport ? <FeaturedBattleReport report={featuredReport}/> : null}
      <section className="snapshot-dashboard-section snapshot-dashboard-programs" aria-labelledby="dashboard-programs-title">
        <div className="snapshot-dashboard-section-heading snapshot-dashboard-section-heading--action">
          <p className="eyebrow">Portal programs</p>
          <h2 id="dashboard-programs-title">What&apos;s Happening</h2>
          <Link className="snapshot-dashboard-section-link" to="/events">See all events <span aria-hidden="true">→</span></Link>
        </div>
        <div className="snapshot-dashboard-program-grid">
          <AuroraPortalCard/>
          {programs.map(program => <DashboardProgramCard key={program.tone} {...program} />)}
        </div>
      </section>
      <section className="panel snapshot-event-history-callout" aria-label="Past Events"><div><p className="eyebrow">Event Archive</p><h2>Past Events</h2><p>Champions, final standings, teams, and battle reports from completed events.</p></div><Link to="/events?view=past">Browse Past Events →</Link></section>
      <section className="snapshot-dashboard-section snapshot-dashboard-activity" aria-labelledby="dashboard-activity-title">
        <div className="snapshot-dashboard-section-heading snapshot-dashboard-section-heading--action">
          <p className="eyebrow">Across the portal</p>
          <h2 id="dashboard-activity-title">Latest Battle Reports</h2>
          <Link className="snapshot-dashboard-section-link" to="/games">Browse all reports <span aria-hidden="true">→</span></Link>
        </div>
        <Panel title="Recent Games Across the Portal"><DashboardGameTable games={[...games.data!].slice(-8).reverse()} /></Panel>
      </section>
      <section className="snapshot-dashboard-section snapshot-dashboard-quick-access" aria-labelledby="dashboard-quick-access-title">
        <div className="snapshot-dashboard-section-heading">
          <p className="eyebrow">Navigate the portal</p>
          <h2 id="dashboard-quick-access-title">Quick Access</h2>
        </div>
        <nav className="snapshot-dashboard-link-grid" aria-label="Portal quick access">
          {quickAccess.map(([label, to]) => <Link key={to} to={to}>{label}</Link>)}
        </nav>
      </section>
    </Page>
  }}</DataGate>
}

function DashboardProgramCard({event,to,action,tone}:{event:PublicEvent;to:string;action:string;tone:string}) {
  const metrics: Array<[string,string|number]> = []
  if (event.lifecycleStage && event.lifecycleStage !== event.status) metrics.push(['Stage', event.lifecycleStage])
  metrics.push(['Registered', event.registeredCount], ['Completed Games', event.completedGames])
  return <article className={`snapshot-dashboard-program snapshot-dashboard-program--${tone}`}>
    <div className="snapshot-dashboard-program-heading">
      <p>{event.type}</p><span>{event.status || event.lifecycleStage}</span>
    </div>
    <h3>{getConfiguredEventDisplayName({ eventId: event.id, eventName: event.name })}</h3>
    <dl className="snapshot-dashboard-program-metrics">
      {metrics.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}
    </dl>
    <Link className="snapshot-dashboard-program-link" to={to}>{action}</Link>
  </article>
}

function DashboardGameTable({games}:{games:PublicGame[]}) {
  return games.length ? <>
    <div className="table-wrapper snapshot-table-shell snapshot-dashboard-games snapshot-desktop-game-table"><table className="snapshot-data-table"><thead><tr><th scope="col">Game</th><th scope="col">Date</th><th scope="col">Players</th><th scope="col">Event / Type</th><th scope="col">Mission</th><th scope="col"><abbr title="Tournament Points">TP</abbr></th><th scope="col"><abbr title="Objective Points">OP</abbr></th><th scope="col"><abbr title="Victory Points">VP</abbr></th></tr></thead><tbody>{games.map(game=><tr key={game.id}><td><Link className="snapshot-game-link" to={`/games/${game.id}`}>#{game.id}</Link></td><td>{formatDate(game.date)}</td><td><GameParticipants game={game}/></td><td><span className="snapshot-dashboard-game-event">{game.eventName || game.gameType || '—'}</span>{game.eventName && game.gameType && game.gameType !== game.eventName ? <small>{game.gameType}</small> : null}</td><td><span className="snapshot-table-badge">{game.mission}</span></td><td>{game.tp}</td><td>{game.op}</td><td>{game.vp}</td></tr>)}</tbody></table></div>
    <MobileGameList games={games} showEvent />
  </> : <PublicEmptyState message="No public games are available yet." />
}

function Players() {
  const players = useSnapshotData<PublicPlayer[]>('players')
  const events = useSnapshotData<PublicEvent[]>('events')
  return <DataGate states={[players, events]}>{() => <PlayersDirectory players={players.data!} events={events.data!} />}</DataGate>
}

type PlayerDirectoryEntry = {
  key: string
  player: string
  displayName: string
  context: string
  profile?: PublicPlayer
}

function PlayersDirectory({ players, events }: { players: PublicPlayer[]; events: PublicEvent[] }) {
  const [selectedEventId, setSelectedEventId] = useState('all')
  const [selectedLeagueDivision, setSelectedLeagueDivision] = useState('Main Man')
  const playerById = indexPlayerProfiles(players)
  const currentLeague = events.find(event => event.id === 'event-league-season-2')
  const leagueEntries = currentLeague ? eventPlayerEntries(currentLeague, playerById) : []
  const leagueDivisions = [...new Set(leagueEntries.map(entry => entry.profile?.divisionLabel || entry.profile?.division).filter(Boolean) as string[])]
    .sort((left, right) => left === 'Main Man' ? -1 : right === 'Main Man' ? 1 : left.localeCompare(right))
  const defaultLeagueDivision = leagueDivisions.includes('Main Man') ? 'Main Man' : leagueDivisions[0] || ''
  const selectedEvent = selectedEventId === 'all' ? undefined : events.find(event => event.id === selectedEventId)
  const activeLeagueDivision = selectedLeagueDivision === 'all'
    ? ''
    : leagueDivisions.includes(selectedLeagueDivision) ? selectedLeagueDivision : defaultLeagueDivision
  const allEntries = players.map(player => ({
    key: player.player,
    player: player.player,
    displayName: player.displayName,
    context: player.divisionLabel || player.division || 'Portal player',
    profile: player,
  }))
  const eventEntries = selectedEvent ? eventPlayerEntries(selectedEvent, playerById) : allEntries
  const visibleEntries = selectedEvent?.id === currentLeague?.id && activeLeagueDivision
    ? leagueEntries.filter(entry => (entry.profile?.divisionLabel || entry.profile?.division) === activeLeagueDivision)
    : eventEntries

  return <main className="portal-shell snapshot-public-page snapshot-players-page" data-page="players">
    <CompactArtwork title="Players" eyebrow="Lobo Infinity Portal" src={playersArtwork}/>
    <p><Link to="/elo">Lobo Portal ELO leaderboard →</Link></p>
    <section className="snapshot-players-controls" aria-label="Player directory filters">
      <label htmlFor="players-event-filter">Event:</label>
      <select id="players-event-filter" value={selectedEventId} onChange={event => {
        const nextEventId = event.target.value
        setSelectedEventId(nextEventId)
        if (nextEventId === currentLeague?.id) setSelectedLeagueDivision(defaultLeagueDivision)
      }}>
        <option value="all">All Events</option>
        {events.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}
      </select>
    </section>
    {selectedEvent?.id === currentLeague?.id ? <nav className="snapshot-players-division-switcher" aria-label="Current League player divisions">
      {leagueDivisions.map(division => <button type="button" key={division} aria-pressed={activeLeagueDivision === division} onClick={() => setSelectedLeagueDivision(division)}>{division}</button>)}
      <button type="button" aria-pressed={!activeLeagueDivision} onClick={() => setSelectedLeagueDivision('all')}>All League Players</button>
    </nav> : null}
    <section className="snapshot-player-directory" aria-label="Player directory">
      {visibleEntries.length ? visibleEntries.map(entry => <PlayerDirectoryCard key={entry.key} entry={entry} />) : <PublicEmptyState message="No registered players are available for this event in the current snapshot." />}
    </section>
  </main>
}

function eventPlayerEntries(event: PublicEvent, playerById: Map<string, PublicPlayer>): PlayerDirectoryEntry[] {
  const seen = new Set<string>()
  return event.participants.flatMap((participant, index) => {
    const player = participantText(participant, 'player')
    const profile = playerById.get(playerNameKey(player))
    const key = playerNameKey(profile?.player || player)
    if (!key || seen.has(key)) return []
    seen.add(key)
    return [{
      key: `${event.id}-${player}-${index}`,
      player,
      displayName: profile?.displayName || participantText(participant, 'displayName') || player,
      context: event.id === 'event-league-season-2'
        ? profile?.divisionLabel || profile?.division || event.name
        : participantText(participant, 'team') || event.name,
      profile,
    }]
  })
}

function participantText(participant: Record<string, unknown>, key: string) {
  const value = participant[key]
  return typeof value === 'string' ? value.trim() : ''
}

function PlayerDirectoryCard({ entry }: { entry: PlayerDirectoryEntry }) {
  const content = <>
    <span className="snapshot-player-directory-context">{entry.context}</span>
    <strong>{entry.displayName}</strong>
    {entry.profile ? <span className="snapshot-player-directory-record">{entry.profile.games} Games · {entry.profile.wins}-{entry.profile.losses}-{entry.profile.draws}</span> : null}
  </>
  return entry.profile
    ? <Link className="snapshot-player-directory-entry" to={`/players/${encodeURIComponent(entry.profile.player)}`}>{content}</Link>
    : <article className="snapshot-player-directory-entry">{content}</article>
}
function PlayerProfile(){const {playerName=''}=useParams();const players=useSnapshotData<PublicPlayer[]>('players');const games=useSnapshotData<PublicGame[]>('games');const events=useSnapshotData<PublicEvent[]>('events');return <DataGate states={[players,games,events]}>{()=>{const directory=indexPlayerProfiles(players.data!);const p=directory.get(playerNameKey(playerName));if(!p)return <Missing label="Player"/>;const history=sortPublicStreamsByDate(games.data!.filter(g=>isPlayerInGame(g,p.player)));return <main className="portal-shell snapshot-public-page snapshot-player-profile" data-page="player-profile"><PlayerProfileHero artwork={resolvePlayerProfileHero(p.preferredArmy)} division={p.divisionLabel||p.division} playerName={p.displayName}/><PlayerRating player={p.player}/><MetricGrid items={[['Games',p.games],['Record',`${p.wins}-${p.losses}-${p.draws}`],['TP',p.tp],['OP',p.op],['VP',p.vp]]} /><div className="snapshot-player-army"><span>Preferred army</span>{p.preferredArmy?<Link to={`/factions/${encodeURIComponent(p.preferredArmy)}`}>{p.preferredArmy}</Link>:<strong>No Army Selected</strong>}</div><Panel title="Event History"><CardGrid>{events.data!.filter(event=>history.some(game=>game.eventId===event.id)||event.participants?.some(participant=>directory.get(playerNameKey(String(participant.player||participant.name||'')))===p)||event.teams?.some(team=>Array.isArray(team.players)&&team.players.includes(p.player))).map(event=><LinkCard key={event.id} to={`/event/${eventUrlSlug(event.id)}`} title={eventEditionName(event)} meta={eventLifecycle(event)}/>)}</CardGrid></Panel><Panel title="Game History"><GameTable games={history} perspectivePlayer={p.player}/></Panel></main>}}</DataGate>}

function PlayerProfileHero({artwork,division,playerName}:{artwork:PlayerProfileHeroArtwork|null;division:string;playerName:string}){if(!artwork)return <section className="page-header snapshot-player-profile-fallback"><p className="eyebrow">{division}</p><h1>{playerName}</h1></section>;return <><CompactArtwork title={playerName} eyebrow={division} src={artwork.src} alt={artwork.alt}/></>}
function Games(){const state=useSnapshotData<PublicGame[]>('games');const pinnedId=useFeaturedReportPin();return <DataGate states={[state]}>{()=>{const featured=selectFeaturedReport(state.data!,pinnedId);return <main className="portal-shell snapshot-public-page" data-page="battle-reports"><CompactArtwork title="Battle Reports" eyebrow="Public results" src="/assets/portal-artwork/battle-reports-approved-v1.webp" alt="Ochre-armoured combat machine fighting through a ruined futuristic city"/><p className="snapshot-section-intro">Open a recorded game to read its result, submitted highlight, and review.</p>{featured?<FeaturedBattleReport report={featured}/>:null}<BattleReportDirectory games={state.data!}/></main>}}</DataGate>}
function BattleReportDirectory({games}:{games:PublicGame[]}) {
  const [params,setParams]=useSearchParams()
  const query=params.get('q') || '', mission=params.get('mission') || '', event=params.get('event') || ''
  const direction=params.get('direction')==='asc'?'asc':'desc'
  const update=(values:Record<string,string>)=>{const next=new URLSearchParams(params);for(const [key,value] of Object.entries(values)){if(value)next.set(key,value);else next.delete(key)}setParams(next,{replace:true})}
  const visible=games.filter(game=>(!mission||game.mission===mission)&&(!event||(game.eventName||game.gameType)===event)&&(!query||[game.player1,game.player2,game.player1DisplayName,game.player2DisplayName,game.mission,game.id].join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase())))
    .sort((a,b)=>(direction==='asc'?1:-1)*((Date.parse(a.date)-Date.parse(b.date))||a.id-b.id))
  return <><div className="snapshot-filter-row" aria-label="Battle report filters"><label><span>Search reports</span><input type="search" value={query} placeholder="Player, mission, report number…" onChange={e=>update({q:e.target.value})}/></label><label><span>Mission</span><select value={mission} onChange={e=>update({mission:e.target.value})}><option value="">All missions</option>{[...new Set(games.map(g=>g.mission))].filter(Boolean).sort().map(value=><option key={value}>{value}</option>)}</select></label><label><span>Event / type</span><select value={event} onChange={e=>update({event:e.target.value})}><option value="">All events and types</option>{[...new Set(games.map(g=>g.eventName||g.gameType))].filter(Boolean).sort().map(value=><option key={value}>{value}</option>)}</select></label><label><span>Date order</span><select value={direction} onChange={e=>update({direction:e.target.value})}><option value="desc">Newest first</option><option value="asc">Oldest first</option></select></label><button type="button" disabled={!query&&!mission&&!event} onClick={()=>update({q:'',mission:'',event:''})}>Clear filters</button></div><p role="status">{visible.length} of {games.length} reports</p><GameTable games={visible}/></>
}

function Standings(){const state=useSnapshotData<PublicStandingsDivision[]>('standings');const [params]=useSearchParams();const january=!params.get('eventId')||params.get('eventId')==='event-league-season-2';const events=useSnapshotData<PublicEvent[]>('events',january);if(january&&events.data?.some(event=>event.id==='event-league-season-2'&&event.season2Draw))return <Navigate replace to="/event/event-league-season-2/standings"/>;return <DataGate states={[state]}>{()=>{const currentLeagueDivisions=state.data!.filter(division=>division.eventId===(params.get('eventId')||'event-league-season-2'));return params.get('eventId')==='event-current-league'?<CurrentLeagueStandings divisions={currentLeagueDivisions}/>:<Page title="Current League Standings" eyebrow="Standings">{(!params.get('eventId') || params.get('eventId') === 'event-league-season-2') && <CompactArtwork title="League Standings" eyebrow="January 2027 League" src="/assets/january-2027-standings.webp"/>}{!currentLeagueDivisions.length && <PublicEmptyState message="Standings will appear after division placement."/>}{currentLeagueDivisions.map(d=><Panel key={d.division} title={d.divisionLabel}><StandingsTable rows={d.standings}/></Panel>)}</Page>}}</DataGate>}
function CurrentLeagueStandings({divisions}:{divisions:PublicStandingsDivision[]}){const mainMan=divisions.find(division=>division.divisionLabel==='Main Man')??divisions[0];const [selectedDivision,setSelectedDivision]=useState(mainMan?.division??'');const selected=divisions.find(division=>division.division===selectedDivision)??mainMan;if(!selected)return <Missing label="Standings"/>;return <main className="portal-shell snapshot-public-page snapshot-current-league-standings" data-page="current-league-standings"><CompactArtwork title="Current League Standings" eyebrow="July 2026 League" src={leagueStandingsArtwork}/><PublicTabs eventId="event-current-league" items={['overview','registration','standings','schedule','rules']}/><nav className="snapshot-standings-division-switcher" aria-label="Current League standings divisions">{divisions.map(division=><button type="button" key={division.division} aria-pressed={selected.division===division.division} onClick={()=>setSelectedDivision(division.division)}>{division.divisionLabel}</button>)}</nav><section className="snapshot-standings-division-heading"><h2>{selected.divisionLabel}</h2><span>{selected.standings.length} Players</span></section><section className="panel snapshot-standings-table-panel"><StandingsTable rows={selected.standings} expandedHeaders/></section></main>}
function Factions(){const state=useSnapshotData<PublicFaction[]>('factions');return <DataGate states={[state]}>{()=>{const prepared=new Map(state.data!.map(f=>[f.name,f]));const active=CANONICAL_ARMY_REGISTRY.filter(a=>a.active);const groups=[...new Set(active.map(a=>a.parentFaction))];return <main className="portal-shell snapshot-public-page snapshot-factions-page" data-page="factions"><CompactArtwork title="Factions" eyebrow="Army directory" src="/assets/faction-directory/faction-header-59140cf3.png"/><p className="snapshot-section-intro">Explore every active army and sectorial through its recorded Lobo Infinity League results.</p><div className="snapshot-faction-directory">{groups.map(group=><section className="snapshot-faction-group" key={group}><h2>{group}</h2><div className="snapshot-faction-directory-grid">{active.filter(a=>a.parentFaction===group).map(army=>{const stats=prepared.get(army.name);return <Link className={`panel snapshot-faction-directory-card${army.type==='Vanilla'?' snapshot-faction-directory-card--vanilla':''}`} key={army.id} to={`/factions/${encodeURIComponent(army.name)}`}><span className="eyebrow">{army.type}</span><h3>{army.name}</h3><dl><div><dt>Games</dt><dd>{stats?.games??0}</dd></div><div><dt>Record</dt><dd>{stats?`${stats.wins}-${stats.losses}-${stats.draws}`:'0-0-0'}</dd></div><div><dt>Win %</dt><dd>{stats?.games?formatPercent(stats.winRate):'—'}</dd></div></dl></Link>})}</div></section>)}</div></main>}}</DataGate>}
function FactionProfile(){const{name=''}=useParams();const factions=useSnapshotData<PublicFaction[]>('factions');const games=useSnapshotData<PublicGame[]>('games');const catalog=useSnapshotData<MissionGeistCatalog>('mission-catalog');return <DataGate states={[factions,games,catalog]}>{()=>{const factionName=decodeURIComponent(name);if(!CANONICAL_ARMY_REGISTRY.some(a=>a.active&&a.name===factionName))return <Missing label="Faction"/>;const prepared=factions.data!.find(f=>f.name===factionName);const observations=getFactionGameObservations(factionName,games.data!);const derived=summarizeFactionObservations(observations);const summary=prepared??{name:factionName,...derived,topPlayer:'',topPlayerDisplayName:'',lastPlayed:'',mostPlayedMission:'',recentGames:[],matchups:[]};return <main className="portal-shell snapshot-public-page snapshot-faction-profile" data-page="faction-profile"><FactionProfileHero artwork={resolveFactionProfileHero(factionName)} factionName={factionName}/><MetricGrid items={[['Games',summary.games],['Wins',summary.wins],['Losses',summary.losses],['Draws',summary.draws],['Win Rate',summary.games?formatPercent(summary.winRate):'—'],['Average TP',formatFactionAverage(summary.averageTP)],['Average OP',formatFactionAverage(summary.averageOP)],['Average VP',formatFactionAverage(summary.averageVP)]]}/><FactionMissionPerformanceTable missions={buildFactionMissionPerformance(observations)} catalog={catalog.data!.missions}/><FactionPlayersTable players={buildFactionPlayerPerformance(observations)}/><FactionRecentGames observations={observations.slice().sort((a,b)=>b.game.date.localeCompare(a.game.date)||b.game.id-a.game.id).slice(0,12)}/></main>}}</DataGate>}
function FactionProfileHero({artwork,factionName}:{artwork:FactionProfileHeroArtwork|null;factionName:string}){if(!artwork)return <section className="page-header snapshot-faction-profile-fallback"><p className="eyebrow">Faction Profile</p><h1>{factionName}</h1></section>;return <CompactArtwork title={factionName} eyebrow="Faction Profile" src={artwork.src} alt={artwork.alt}/>}
function FactionMissionPerformanceTable({missions,catalog}:{missions:ReturnType<typeof buildFactionMissionPerformance>;catalog:MissionGeistCatalogMission[]}){return <Panel title="Mission Performance">{missions.length?<div className="table-wrapper snapshot-table-shell"><table className="snapshot-data-table"><thead><tr><th scope="col">Mission</th><th scope="col">Games</th><th scope="col">W-L-D</th><th scope="col">Win %</th><th scope="col">Avg TP</th><th scope="col">Avg OP</th><th scope="col">Avg VP</th></tr></thead><tbody>{missions.map(m=><tr key={m.mission}><td><Link to={`/missions/${encodeURIComponent(m.mission)}`}>{m.mission}</Link><MissionCatalogNavigation mission={m} catalog={catalog}/></td><td>{m.games}</td><td>{m.wins}-{m.losses}-{m.draws}</td><td>{formatPercent(m.winRate)}</td><td>{formatFactionAverage(m.averageTP)}</td><td>{formatFactionAverage(m.averageOP)}</td><td>{formatFactionAverage(m.averageVP)}</td></tr>)}</tbody></table></div>:<PublicEmptyState message="No games recorded yet for this faction."/>}</Panel>}
function FactionPlayersTable({players}:{players:ReturnType<typeof buildFactionPlayerPerformance>}){return <Panel title="Players Using This Faction">{players.length?<div className="table-wrapper snapshot-table-shell"><table className="snapshot-data-table"><thead><tr><th scope="col">Player</th><th scope="col">Games</th><th scope="col">W-L-D</th><th scope="col">Win %</th></tr></thead><tbody>{players.map(p=><tr key={p.player}><td><Link to={`/players/${encodeURIComponent(p.player)}`}>{p.displayName}</Link></td><td>{p.games}</td><td>{p.wins}-{p.losses}-{p.draws}</td><td>{formatPercent(p.winRate)}</td></tr>)}</tbody></table></div>:<PublicEmptyState message="No players have recorded a game with this faction yet."/>}</Panel>}
function FactionRecentGames({observations}:{observations:FactionGameObservation[]}){return <Panel title="Recent Games">{observations.length?<div className="table-wrapper snapshot-table-shell"><table className="snapshot-data-table"><thead><tr><th scope="col">Date</th><th scope="col">Player</th><th scope="col">Opponent</th><th scope="col">Opponent Faction</th><th scope="col">Mission</th><th scope="col">Result</th><th scope="col"><abbr title="Tournament Points">TP</abbr></th><th scope="col"><abbr title="Objective Points">OP</abbr></th><th scope="col"><abbr title="Victory Points">VP</abbr></th></tr></thead><tbody>{observations.map(r=><tr key={`${r.game.id}-${r.player}`}><td>{formatDate(r.game.date)}</td><td><Link to={`/players/${encodeURIComponent(r.player)}`}>{r.playerName}</Link></td><td>{r.opponentName}</td><td>{r.opponentFaction}</td><td><Link to={`/missions/${encodeURIComponent(r.game.mission)}`}>{r.game.mission}</Link></td><td>{r.result}</td><td>{formatOptionalScore(r.tp)}</td><td>{formatOptionalScore(r.op)}</td><td>{formatOptionalScore(r.vp)}</td></tr>)}</tbody></table></div>:<PublicEmptyState message="No recent games are available for this faction."/>}</Panel>}
function Missions(){const missions=useSnapshotData<PublicMission[]>('missions');const events=useSnapshotData<PublicEvent[]>('events');const games=useSnapshotData<PublicGame[]>('games');const catalog=useSnapshotData<MissionGeistCatalog>('mission-catalog');return <DataGate states={[missions,events,games,catalog]}>{()=><MissionsDirectory missions={missions.data!} events={events.data!} games={games.data!} catalog={catalog.data!.missions}/>}</DataGate>}
function MissionsDirectory({missions,events,games,catalog}:{missions:PublicMission[];events:PublicEvent[];games:PublicGame[];catalog:MissionGeistCatalogMission[]}){
  const [searchParams,setSearchParams]=useSearchParams()
  const requestedEventId=searchParams.get('eventId')||'all'
  const selectedEventId=requestedEventId==='all'||events.some(event=>event.id===requestedEventId)?requestedEventId:'all'
  const visibleMissions=missions.map(mission=>summarizeMissionForEvent(mission,games,selectedEventId)).filter(mission=>mission.games>0)
  return <main className="portal-shell snapshot-public-page snapshot-missions-page" data-page="missions">
    <CompactArtwork title="Missions" eyebrow="Lobo Infinity Portal" src={missionsArtwork}/>
    <section className="snapshot-missions-controls" aria-label="Mission directory filters"><label htmlFor="missions-event-filter">Event:</label>
      <select id="missions-event-filter" value={selectedEventId} onChange={event=>setSearchParams(event.target.value==='all'?{}:{eventId:event.target.value})}>
        <option value="all">All Events</option>{events.map(event=><option key={event.id} value={event.id}>{event.name}</option>)}
      </select>
    </section>
    <section className="panel snapshot-missions-table-panel" aria-label="Mission directory">{visibleMissions.length?<div className="table-wrapper"><table className="snapshot-data-table"><thead><tr><th scope="col">Mission</th><th scope="col">Games Played</th><th scope="col">First-Turn Win Rate</th></tr></thead><tbody>{visibleMissions.map(mission=><tr key={mission.mission}><td><Link to={`/missions/${encodeURIComponent(mission.mission)}${selectedEventId==='all'?'':`?eventId=${encodeURIComponent(selectedEventId)}`}`}>{mission.mission}</Link><MissionCatalogNavigation mission={mission} catalog={catalog}/><MissionMapsLink name={mission.mission}/></td><td>{mission.games}</td><td>{formatPercent(mission.firstTurnWinRate)}</td></tr>)}</tbody></table></div>:<PublicEmptyState message="No missions are available for this event in the current snapshot."/>}</section>
  </main>
}
function MissionMapsLink({name}:{name:string}) {
  if (!workshopSetups.some(setup=>setup.mission===name)) return null
  return <div><Link to={`/maps?mission=${encodeURIComponent(name)}#browse-maps`}>View maps for {name}</Link></div>
}
function MissionProfile(){
  const {missionName=''}=useParams()
  const [searchParams]=useSearchParams()
  const selectedEventId=searchParams.get('eventId')||'all'
  const state=useSnapshotData<PublicMission[]>('missions')
  const games=useSnapshotData<PublicGame[]>('games')
  const catalog=useSnapshotData<MissionGeistCatalog>('mission-catalog')
  return <DataGate states={[state,games,catalog]}>{()=>{
    const m=state.data!.find(x=>x.mission===decodeURIComponent(missionName))
    if(!m)return <Missing label="Mission"/>
    const missionGames=getEventMissionGames(m.mission,games.data!,selectedEventId)
    const summary=summarizeMissionForEvent(m,games.data!,selectedEventId)
    const factionPerformance=buildMissionFactionPerformance(m.mission,missionGames)
    return <main className="portal-shell snapshot-public-page snapshot-mission-profile" data-page="mission-profile">
      <section className="page-header snapshot-mission-profile-header"><p className="eyebrow">Mission Profile</p><h1>{m.mission}</h1>{selectedEventId!=='all'?<p>Showing this event only. <Link to={`/missions?eventId=${encodeURIComponent(selectedEventId)}`}>Back to event missions</Link></p>:null}</section>
      <section className="snapshot-mission-dossier">
        <article className="panel snapshot-mission-identity">
          <p className="eyebrow">Mission Intelligence</p>
          <h2>{m.mission}</h2>
          <p>{summary.games ? summary.games+' recorded '+(summary.games===1?'game':'games')+(selectedEventId==='all'?' across all events.':' in this event.') : 'No games recorded yet for this mission in this event.'}</p>
          <MissionCatalogNavigation mission={m} catalog={catalog.data!.missions}/><MissionMapsLink name={m.mission}/>
        </article>
        <div className="snapshot-mission-primary-metrics"><MetricGrid items={[['Games',summary.games],['Average TP',formatMissionAverage(summary.averageTP)],['Average OP',formatMissionAverage(summary.averageOP)],['Average VP',formatMissionAverage(summary.averageVP)],['First-turn Win Rate',summary.games?formatPercent(summary.firstTurnWinRate):'—']]}/></div>
      </section>
      <dl className="panel snapshot-mission-context">
        <div><dt>Most Successful Faction</dt><dd>{summary.mostSuccessfulFaction||'—'}</dd></div>
        <div><dt>Most Played Faction</dt><dd>{summary.mostPlayedFaction||'—'}</dd></div>
        <div><dt>Last Played</dt><dd>{formatDate(summary.lastPlayed)}</dd></div>
      </dl>
      <MissionFactionPerformanceTable rows={factionPerformance}/>
      <MissionRecentGames games={missionGames.slice(0,10)}/>
    </main>
  }}</DataGate>
}
function MissionFactionPerformanceTable({rows}:{rows:ReturnType<typeof buildMissionFactionPerformance>}){
  return <Panel title="Faction Performance">{rows.length?<div className="table-wrapper snapshot-table-shell"><table className="snapshot-data-table"><thead><tr><th scope="col">Faction</th><th scope="col">Games</th><th scope="col">W-L-D</th><th scope="col">Win %</th></tr></thead><tbody>{rows.map(row=><tr key={row.faction}><td><Link to={'/factions/'+encodeURIComponent(row.faction)}>{row.faction}</Link></td><td>{row.games}</td><td>{row.wins}-{row.losses}-{row.draws}</td><td>{formatPercent(row.winRate)}</td></tr>)}</tbody></table></div>:<PublicEmptyState message="No faction performance is available for this mission yet."/>}</Panel>
}
function MissionRecentGames({games}:{games:PublicGame[]}){
  return <Panel title="Recent Games on This Mission">{games.length?<div className="table-wrapper snapshot-table-shell"><table className="snapshot-data-table"><thead><tr><th scope="col">Game</th><th scope="col">Date</th><th scope="col">Players</th><th scope="col">Faction Matchup</th><th scope="col">Winner</th><th scope="col"><abbr title="Tournament Points">TP</abbr></th><th scope="col"><abbr title="Objective Points">OP</abbr></th><th scope="col"><abbr title="Victory Points">VP</abbr></th></tr></thead><tbody>{games.map(game=><tr key={game.id}><td><Link className="snapshot-game-link" to={'/games/'+game.id}>#{game.id}</Link></td><td>{formatDate(game.date)}</td><td>{game.player1DisplayName}<span className="snapshot-versus">vs</span>{game.player2DisplayName}</td><td>{game.player1Faction}<span className="snapshot-versus">vs</span>{game.player2Faction}</td><td>{game.winnerDisplayName||game.winner||'Draw'}</td><td>{game.tp}</td><td>{game.op}</td><td>{game.vp}</td></tr>)}</tbody></table></div>:<PublicEmptyState message="No games have been recorded for this mission yet."/>}</Panel>
}

function Compare(){const players=useSnapshotData<PublicPlayer[]>('players');const [params,setParams]=useSearchParams();return <DataGate states={[players]}>{()=>{const left=params.get('left')||players.data![0]?.player||'';const right=params.get('right')||players.data![1]?.player||'';const selected=[players.data!.find(p=>p.player===left),players.data!.find(p=>p.player===right)];return <Page title="Compare Players" eyebrow="Player comparison"><div className="snapshot-filter-row">{[left,right].map((value,index)=><select key={index} value={value} onChange={e=>{const next=new URLSearchParams(params);next.set(index?'right':'left',e.target.value);setParams(next)}}>{players.data!.map(p=><option key={p.player} value={p.player}>{p.displayName}</option>)}</select>)}</div><div className="snapshot-compare-grid">{selected.map(p=>p?<Panel key={p.player} title={p.displayName}><PlayerRating player={p.player}/><MetricGrid items={[['Games',p.games],['Wins',p.wins],['TP',p.tp],['OP',p.op],['VP',p.vp]]}/></Panel>:null)}</div></Page>}}</DataGate>}
function Analytics(){const factions=useSnapshotData<PublicFaction[]>('factions');const missions=useSnapshotData<PublicMission[]>('missions');const games=useSnapshotData<PublicGame[]>('games');return <DataGate states={[factions,missions,games]}>{()=><Page title="League Statistics" eyebrow="Snapshot analytics"><MetricGrid items={[['Games',games.data!.length],['Factions',factions.data!.length],['Missions',missions.data!.length],['Most Active Faction',[...factions.data!].sort((a,b)=>b.games-a.games)[0]?.name||'—'],['Most Played Mission',[...missions.data!].sort((a,b)=>b.games-a.games)[0]?.mission||'—']]}/></Page>}</DataGate>}

function ArmyLists(){const state=useSnapshotData<PublicArmyList[]>('army-lists');return <DataGate states={[state]}>{()=><Page title="Army Lists" eyebrow="Public submitted lists"><ArmyListsTable lists={state.data!}/></Page>}</DataGate>}
function AssignedMaps({ maps, mission }: { maps?: string[]; mission?: string }) {
  const values = maps?.filter(Boolean) ?? []
  return values.length ? <>{values.map((value, index) => {
    const map = mission ? resolveLoboWorkshopMissionMap(value, mission) : resolveLoboWorkshopMapLabel(value)
    return <span key={`${value}-${index}`}>{index ? ' · ' : ''}{map ? <Link to={`/maps/${map.slug}`}>{map.workshopBagName}</Link> : value}</span>
  })}</> : <>Map assignment pending</>
}
function Schedule(){const state=useSnapshotData<PublicSchedule[]>('schedule');const [params]=useSearchParams();const january=!params.get('eventId')||params.get('eventId')==='event-league-season-2';const events=useSnapshotData<PublicEvent[]>('events',january);if(january&&events.data?.some(event=>event.id==='event-league-season-2'&&event.season2Draw))return <Navigate replace to="/event/event-league-season-2/rounds"/>;return <DataGate states={[state]}>{()=>{const s=state.data![0];return <Page title="League Schedule" eyebrow={s?.currentSeason||'League Operations'}><MetricGrid items={[['Event',s?.eventName||'—'],['League Week',s?.weekNumber||'—'],['Updated',formatDate(s?.updatedAt||'')]]}/><Panel title="Missions"><CardGrid>{(s?.missions??[]).map(m=><article className="snapshot-card" key={m.mission}><h3>{m.mission}</h3><p><AssignedMaps maps={m.maps} mission={m.mission}/></p><MissionGeistLink url={m.missionGeistCanonicalUrl} missionName={m.mission}/></article>)}</CardGrid></Panel></Page>}}</DataGate>}
function Community(){const state=useSnapshotData<PublicCommunity[]>('community');return <DataGate states={[state]}>{()=>{const c=state.data![0]??({} as PublicCommunity);return <Page title="Community" eyebrow={c.settings?.discordServerName||'Lobo Infinity League'}><MetricGrid items={[['Streams',c.streams?.length??0],['News',c.news?.length??0],['Timeline Updates',c.timeline?.length??0]]}/><RecordList title="News" records={c.news}/><RecordList title="Streams" records={c.streams}/><RecordList title="Timeline" records={c.timeline}/></Page>}}</DataGate>}
type PublicStream = { date: string; division: string; mission: string; player1: string; player2: string; title: string; youtubeUrl: string }
function getYouTubeThumbnailUrl(value:string){try{const url=new URL(value);const host=url.hostname.toLowerCase().replace(/^www\./,'');const id=host==='youtu.be'?url.pathname.split('/').filter(Boolean)[0]:(host==='youtube.com'||host.endsWith('.youtube.com'))?(url.searchParams.get('v')||url.pathname.match(/^\/(?:embed|shorts)\/([^/?]+)/)?.[1]||''):'';return /^[A-Za-z0-9_-]{11}$/.test(id)?`https://i.ytimg.com/vi/${id}/hqdefault.jpg`:''}catch{return ''}}
function StreamsDirectory(){
  const state=useSnapshotData<PublicCommunity[]>('community')
  const games=useSnapshotData<PublicGame[]>('games')
  return <DataGate states={[state,games]}>{()=>{
    const community=state.data![0]??({} as PublicCommunity)
    const streams=sortPublicStreamsByDate((community.streams as PublicStream[]).map(stream=>presentStream(stream,games.data!)))
    return <main className="portal-shell snapshot-public-page" data-page="streams">
      <CompactArtwork title="Streams" eyebrow="Lobo Infinity Community" src={streamsArtwork}/>
      {streams.length?<section className="panel snapshot-streams-directory"><div className="table-wrapper"><table>
        <thead><tr><th scope="col">Thumbnail</th><th scope="col">Matchup / Title</th><th scope="col">Date</th><th scope="col">Division</th><th scope="col">Mission</th><th scope="col">Watch</th></tr></thead>
        <tbody>{streams.map((stream,index)=>{
          const thumbnail=getYouTubeThumbnailUrl(stream.youtubeUrl)
          return <tr key={`${stream.youtubeUrl}-${index}`}>
            <td className="snapshot-streams-thumbnail">{thumbnail?<StreamThumbnail src={thumbnail} alt={`Thumbnail for ${stream.player1} versus ${stream.player2}`}/>:<span>Preview unavailable</span>}</td>
            <td><strong>{stream.player1} <span>vs</span> {stream.player2}</strong>{stream.title?<small>{stream.title}</small>:null}</td>
            <td>{formatDate(stream.date)}</td><td>{stream.division}</td><td><span className="snapshot-streams-mission">{stream.mission}</span></td>
            <td><a className="snapshot-streams-watch" aria-label={`Watch ${stream.player1} versus ${stream.player2}`} href={stream.youtubeUrl} target="_blank" rel="noopener noreferrer">Watch</a></td>
          </tr>
        })}</tbody>
      </table></div></section>:<PublicEmptyState message="No public streams are available yet."/>}
    </main>
  }}</DataGate>
}
function Events() {
  const state = useSnapshotData<PublicEvent[]>('events')
  const { settings } = useSettings()
  const [params] = useSearchParams()
  const past = params.get('view') === 'past'
  const discordUrl = getDiscordCommunityLink(settings)?.url
  return <DataGate states={[state]}>{() => {
    const events = state.data!.filter(event => !(/aurora\s*vii/i.test(event.name) && /narrative campaign/i.test(event.type)))
    const visible = events.filter(event => isPastEvent(event) === past)
      .sort((a, b) => past ? (Date.parse(b.endDate) || 0) - (Date.parse(a.endDate) || 0) : 0)
    return <Page title={past ? 'Past Events' : 'Events'} eyebrow={past ? 'Event Archive' : 'Find your next game'} intro={past ? 'Explore champions, final standings, rosters, rounds, and battle reports. Each edition keeps its original links.' : 'Choose a current or upcoming event, or connect with other players for a casual game.'}>
      <nav className="snapshot-tabs" aria-label="Browse events"><Link to="/events" className={!past ? 'active' : undefined} aria-current={!past ? 'page' : undefined}>Current &amp; Upcoming</Link><Link to="/events?view=past" className={past ? 'active' : undefined} aria-current={past ? 'page' : undefined}>Past Events ({events.filter(isPastEvent).length})</Link></nav>
      <CardGrid>{!past && <LinkCard to="/igl" title="IGL · Satellite 2027" meta="Six round starts · Jan 11 – Mar 2 · Final TBA"/>}{!past ? <LinkCard to="/campaign/aurora-vii" title="Aurora VII · Race for the Gate" meta="Narrative Campaign · 12 weeks · 6 Campaign Turns"/> : null}
        {visible.map(event => <LinkCard key={event.id} to={`/event/${eventUrlSlug(event.id)}`} title={eventEditionName({ ...event, name: getConfiguredEventDisplayName({ eventId: event.id, eventName: event.name }) })} meta={`${event.type} · ${eventLifecycle(event)} · ${event.completedGames} games`}/>)}
        {!visible.length && past ? <p>No completed events have been archived yet.</p> : null}
        {!past ? <article className="panel snapshot-card snapshot-casual-play-card"><h2>Casual play</h2><p>Connect with other players for a game. Casual results can be submitted separately from league games.</p><div><Link to="/join">Join the Game Network →</Link>{discordUrl ? <a href={discordUrl} rel="noopener noreferrer" target="_blank">Find players on Discord ↗</a> : null}<Link to="/submit-game?gameType=casual">Submit a casual game</Link></div></article> : null}
      </CardGrid>
    </Page>
  }}</DataGate>
}

function CombinedLeagueMark() {
  return <span className="jan-rings" role="img" aria-label="Would play in a combined league" title="Would play in a combined league" />
}

function JanuaryLeaguePlayers({ event, tabs, previousStandings }: { event: PublicEvent; tabs: string[]; previousStandings: PublicStandingsDivision[] }) {
  const ratings = useRatings()
  const profiles = useSnapshotData<PublicPlayer[]>('players')
  const [query, setQuery] = useState('')
  if (!profiles.data) return <DataGate states={[profiles]}>{() => null}</DataGate>
  const byId = indexPlayerProfiles(profiles.data)
  const returning = januaryReturningDivisions(previousStandings)
  const elo = new Map(ratings.value?.leaderboard.map(row => [januaryRegistrationKey(row.player), row.elo]))
  const participants = new Map(event.participants.map(row => [playerNameKey(row.player), row]))
  const roster = eventPlayerEntries(event, byId).map(entry => {
    const participant = participants.get(playerNameKey(entry.player))
    const subdivision = participant?.subdivisionLabel || participant?.subdivision
    const division = participant?.divisionLabel || participant?.division
    const key = januaryRegistrationKey(entry.profile?.player || entry.player)
    const carryover = returning.get(key)
    const januaryDivision = carryover && (typeof division === 'string' && division.trim() ? division : carryover)
    const rating = elo.get(key)
    const badge = januaryDivision || (rating != null ? `ELO ${rating}`
      : ratings.value ? 'ELO 1500 · Starting' : ratings.error ? 'ELO unavailable' : 'Loading ELO…')
    return { ...entry, ...januaryPreference(entry.player, participant), badge, januaryDivision,
      subdivision: subdivision ? [division, subdivision].filter(Boolean).join(' · ') : '' }
  }).sort((a, b) => a.player.localeCompare(b.player, undefined, { sensitivity: 'base', numeric: true }))
  const term = playerNameKey(query)
  const signupNames: Record<string, string> = { retrofuturist: 'Brayden', erichagz: 'Erichags' }
  const visible = roster.filter(entry => [entry.player, entry.displayName, entry.profile?.player, signupNames[playerNameKey(entry.player)]].some(name => playerNameKey(name).includes(term)))

  return <main className="portal-shell snapshot-public-page snapshot-event-page january-roster">
    <header className="jan-hero"><h1>January 2027<br/>League</h1><span>{roster.length} registered</span></header>
    <PublicTabs eventId={event.id} items={tabs}/>
    <div className="jan-tools"><h2>Players</h2><input type="search" aria-label="Find a player" placeholder="Find a player" value={query} onChange={event => setQuery(event.target.value)}/></div>
    <div className="jan-regions">{regions.map((region, index) => {
      const members = visible.filter(entry => entry.region === region)
      if (!members.length) return null
      return <section key={region} className={`jan-region jan-region-${index}`} aria-label={region}>
        <h3>{region} <span>{members.length}</span></h3>
        <ul>{members.map(entry => {
          const content = <>
            <span className="jan-placement" title={entry.januaryDivision ? 'January division after July promotions and relegations' : 'Portal ELO'}>{entry.badge}</span>
            <span className="jan-name">{entry.player}{entry.subdivision && <small>{entry.subdivision}</small>}</span>
            {entry.combinedLeague && <CombinedLeagueMark/>}
            {entry.profile && <span className="jan-arrow" aria-hidden="true">›</span>}</>
          return <li key={entry.key}>{entry.profile
            ? <Link to={`/players/${encodeURIComponent(entry.profile.player)}`}>{content}</Link>
            : <span className="jan-row">{content}</span>}</li>
        })}</ul>
      </section>
    })}</div>
    {visible.length ? <p className="jan-legend"><CombinedLeagueMark/> Would play in a combined league</p>
      : <PublicEmptyState message={roster.length ? 'No players match your search.' : 'No players have registered yet.'}/>}
  </main>
}

function EventPage(){const {eventId:routeEventId='',section='overview'}=useParams();const eventId=resolveEventId(routeEventId);const events=useSnapshotData<PublicEvent[]>('events');const games=useSnapshotData<PublicGame[]>('games');const standings=useSnapshotData<PublicStandingsDivision[]>('standings');const schedule=useSnapshotData<PublicSchedule[]>('schedule');return <DataGate states={[events,games,standings,schedule]}>{()=>{const event=events.data!.find(e=>e.id===eventId);if(!event)return <Missing label="Event"/>;const eventGames=games.data!.filter(g=>g.eventId===event.id);const isLeague=event.id==='event-current-league';const isLeagueRegistration=isLeague&&section==='registration';const isLeagueSchedule=isLeague&&section==='schedule';const isTeam=/team tournament/i.test(event.type);const isTop40=event.id==='event-lobo-s-american-top-40';const isTeamOverview=isTeam&&section==='overview';const isTeamStandings=isTeam&&section==='standings';const isTeamResults=isTeam&&section==='results';const currentLeagueDivisions=standings.data!.filter(division=>division.eventId==='event-current-league');if(isLeague&&section==='standings'&&!isPastEvent(event))return <CurrentLeagueStandings divisions={currentLeagueDivisions}/>;const january=event.id==='event-league-season-2';
if(january&&event.season2Draw&&section==='rules')return <Navigate replace to="/rules?eventId=event-league-season-2"/>;
if(january&&event.season2Draw)return <Suspense fallback={<Loading/>}><Season2League games={eventGames} event={{...event,season2Draw:event.season2Draw}} routeSection={section}/></Suspense>;
const nav=january?[
 'overview','players','rounds','rules',
 ...(standings.data!.some(d=>d.eventId===event.id&&d.standings.length)||section==='standings'?['standings']:[]),
 ...(event.bracket?.length?['bracket']:[]),
 ...(event.bracketMissions?.length?['missions']:[]),
 ...(eventGames.length||section==='results'?['results']:[]),
 ...(!isPastEvent(event)&&section!=='overview'&&section!=='registration'&&/registration open/i.test([event.status,event.lifecycleStage].join(' '))?['registration']:[])
]:isLeague?['overview','registration','standings','schedule','rules']:isTeam?['overview','standings','results','rules']:isTop40?['overview','bracket','results','rules']:['overview','players','bracket','rounds','missions','results','registration'];if(event.id==='event-league-season-2'&&section==='players')return <JanuaryLeaguePlayers event={event} previousStandings={currentLeagueDivisions} tabs={isPastEvent(event)?nav.filter(item=>item!=='registration'):nav}/>;const registrationUrl=isPastEvent(event)?undefined:getEventNavigationConfig(event.id)?.registrationUrl;return <main className="portal-shell snapshot-public-page snapshot-event-page" data-event={isLeague&&section==='overview'?'current-league-overview':isLeagueRegistration?'current-league-registration':isLeagueSchedule?'current-league-schedule':isTeamOverview?'team-tournament-overview':isTeamStandings?'team-tournament-standings':isTeamResults?'team-tournament-results':undefined}>{isTeamStandings?<TeamTournamentStandingsHero/>:isTeamOverview?<TeamTournamentOverviewHero/>:isTeamResults?<TeamTournamentResultsHero/>:<EventHero event={event}/>}<PublicTabs eventId={event.id} items={isPastEvent(event)?nav.filter(item=>item!=='registration'):nav} teamTournament={isTeam}/>{isPastEvent(event)?<EventArchiveSummary event={event} standings={standings.data!} games={eventGames}/>:null}{!isLeagueRegistration&&!isLeagueSchedule&&!isTeamOverview&&!isTeamStandings&&!isTeamResults?<MetricGrid items={[['Status',event.status||event.lifecycleStage],['Registered',event.registeredCount??event.participants?.length??0],['Completed Games',event.completedGames??eventGames.length],['Start',formatDate(event.startDate)],['End',formatDate(event.endDate)]]}/>:null}<EventSection section={section} event={event} games={eventGames} standings={standings.data!} schedule={schedule.data!} registrationUrl={registrationUrl}/></main>}}</DataGate>}
function EventArchiveSummary({ event, standings, games }: { event: PublicEvent; standings: PublicStandingsDivision[]; games: PublicGame[] }) {
  const teams = orderPublicTeamTournamentStandings(event.standings || [])
  const champion = teams[0]
  const tied = champion && teams[1] && ['objectivePoints', 'tournamentPoints', 'victoryPoints'].every(key => champion[key as keyof PublicTeamTournamentStanding] === teams[1][key as keyof PublicTeamTournamentStanding])
  const divisions = standings.filter(division => division.eventId === event.id)
  const gameDates = games.map(game => Date.parse(game.date)).filter(Number.isFinite).sort((a, b) => a - b)
  const recordedDates = gameDates.length ? `${formatDate(new Date(gameDates[0]).toISOString())} – ${formatDate(new Date(gameDates[gameDates.length - 1]).toISOString())}` : ''
  return <section className="panel snapshot-event-archive-summary" aria-label="Completed event"><p className="eyebrow">{eventLifecycle(event)} · Completed event</p><h2>{eventEditionName(event)}</h2><p>Registration and ordinary result reporting are closed. Contact the Commissioner for a correction.</p>
    <p>{event.startDate ? `Started ${formatDate(event.startDate)}` : ''}{event.startDate && event.endDate ? ' · ' : ''}{event.endDate ? `Ended ${formatDate(event.endDate)}` : ''}</p>
    {recordedDates ? <p>Recorded games: {recordedDates}</p> : null}
    {champion ? <div className="snapshot-event-champion"><span>{tied ? 'Joint leaders' : 'Champions'}</span><strong>{tied ? teams.filter(team => team.objectivePoints === champion.objectivePoints && team.tournamentPoints === champion.tournamentPoints && team.victoryPoints === champion.victoryPoints).map(team => team.teamName).join(' · ') : champion.teamName}</strong><p>{champion.objectivePoints} OP · {champion.tournamentPoints} TP · {champion.victoryPoints} VP</p></div> : null}
    {divisions.map(division => <p key={division.division}><strong>{division.divisionLabel}</strong> · {division.standings.filter(row => row.rank === 1).map(row => row.displayName || row.player).join(' · ') || 'Final standings pending'}</p>)}
    <Link to="/events?view=past">← All Past Events</Link>
  </section>
}
function JanuaryLeagueSignup({ overview, showSignup, hasStandings, hasResults }: { overview: boolean; showSignup: boolean; hasStandings: boolean; hasResults: boolean }) {
  return <section className="snapshot-event-overview">
    <div className="snapshot-current-league-registration-panel">
      <p className="eyebrow">January 1 – March 31, 2027</p>
      <h2>Play in Season 2</h2>
      <p>Play everyone in your subdivision once. Returning and new players both need to sign up.</p>
      {showSignup && <a className="snapshot-registration-form-cta" href="https://docs.google.com/forms/d/e/1FAIpQLSeXnlzg3auYe5K4eEeSteSjbGcemnpKREhMSSJjNE5wjqgt2w/viewform" target="_blank" rel="noopener noreferrer">Register for January</a>}
    </div>
    {overview && <Panel title="How the season works">
      <dl className="snapshot-overview-copy">
        <dt><strong>Group draw</strong></dt><dd>Each division has two subdivisions of five players, or six in Proving Grounds C.</dd>
        <dt><strong>Schedule</strong></dt><dd>Proving Grounds C plays five matches with no byes. All other divisions play four matches with one bye. Makeup games run March 12–31.</dd>
        <dt><strong>Returning players</strong></dt><dd>Your July division carries over after promotions and relegations.</dd>
        <dt><strong>New players</strong></dt><dd>Placement uses InfinityTheMeta ratings and adjustments approved by the League Organizer.</dd>
      </dl>
    </Panel>}
    {overview && (!hasStandings || !hasResults) && <nav className="snapshot-event-secondary-links" aria-label="Season results">
      {!hasStandings && <Link to="/event/event-league-season-2/standings">Standings (pending division placement)</Link>}
      {!hasResults && <Link to="/event/event-league-season-2/results">Results (no games yet)</Link>}
    </nav>}
  </section>
}

function JanuarySchedule({event}:{event:PublicEvent}){
 const date=(value:unknown)=>{
  const iso=String(value??'').slice(0,10)
  return /^\d{4}-\d{2}-\d{2}$/.test(iso)?new Date(iso+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}):''
 }
 return <Panel title="January – March 2027">
  <p>Play everyone in your subdivision once over five rounds. Proving Grounds C plays five matches with no byes. All other divisions play four matches with one bye.</p>
  {event.rounds.map((round,index)=><article key={String(round.id??index)} className="snapshot-archived-round">
   <h3>{String(round.name||'Round '+(index+1))}</h3>
   <p>{[date(round.startDate),date(round.endDate)].filter(Boolean).join(' – ')||'Dates pending'}</p>
   {typeof round.mission==='string'&&round.mission.trim()&&<p>{round.mission}</p>}
  </article>)}
  <article className="snapshot-archived-round"><h3>Makeup games</h3><p>Mar 12 – Mar 31</p></article>
 </Panel>
}
function EventSection({section,event,games,standings,schedule,registrationUrl}:{section:string;event:PublicEvent;games:PublicGame[];standings:PublicStandingsDivision[];schedule:PublicSchedule[];registrationUrl?:string}){if(isPastEvent(event)&&section==='registration')return <Panel title="Registration closed"><p>This event is complete. Contact the Commissioner for corrections.</p></Panel>;if(event.id==='event-league-season-2' && (section==='rounds'||section==='schedule'))return <JanuarySchedule event={event}/>
if (event.id === 'event-league-season-2' && (section === 'overview' || section === 'registration')) {
  return <JanuaryLeagueSignup overview={section === 'overview'} showSignup={!isPastEvent(event) && !/closed/i.test([event.status, event.lifecycleStage].join(' '))} hasStandings={standings.some(d=>d.eventId===event.id&&d.standings.length>0)} hasResults={games.length>0} />
}
const isTeam=/team tournament/i.test(event.type);const displayGames=isTeam?orderPublicTeamTournamentGames(games):games;const displayStandings=isTeam?orderPublicTeamTournamentStandings(event.standings??[]):event.standings??[];if(section==='overview'&&isTeam)return <TeamTournamentOverview event={{...event,standings:displayStandings}} games={displayGames}/>;if(section==='standings'&&isTeam)return <TeamTournamentStandings standings={displayStandings}/>;if(section==='standings'&&event.id==='event-league-season-2'&&!standings.some(d=>d.eventId===event.id&&d.standings.length))return <Panel title="Standings"><PublicEmptyState message="Standings will appear after division placement."/></Panel>;if(section==='standings')return <>{standings.filter(division=>division.eventId===event.id).map(d=><Panel key={d.division} title={d.divisionLabel}><StandingsTable rows={d.standings}/></Panel>)}</>;if(section==='statistics')return <MetricGrid items={[['Games',games.length],['Players',event.registeredCount||event.participants?.length||0],['Rounds',event.rounds?.length||0]]}/>;if(section==='schedule'&&event.id==='event-current-league')return <CurrentLeagueSchedule schedule={schedule}/>;if(section==='schedule')return <Panel title="Schedule"><RecordList records={schedule[0]?.missions??[]}/></Panel>;if(section==='teams')return <RecordList title="Teams" records={event.teams}/>;if(section==='pairings')return <RecordList title="Pairings" records={event.pairings}/>;if(section==='bracket')return <RecordList title="Bracket" records={event.bracket}/>;if(section==='rounds')return <RecordList title="Rounds" records={event.rounds}/>;if(section==='missions')return <RecordList title="Missions" records={event.bracketMissions}/>;if(section==='registration'&&event.id==='event-current-league')return <CurrentLeagueRegistration registrationUrl={registrationUrl}/>;if(section==='players'||section==='registration')return <RecordList title={section==='players'?'Participants':'Registration'} records={event.participants}/>;if(section==='results')return <Panel title="Results"><GameTable games={displayGames} teamTournament={isTeam}/></Panel>;if(event.id==='event-current-league')return <CurrentLeagueOverview event={event} games={games}/>;return <section className="snapshot-event-overview"><Panel title="Event Overview"><p className="snapshot-overview-copy">{event.rules||event.description||'Public event information will be updated in the next update.'}</p></Panel><Panel title="Recent Results"><GameTable games={sortPublicStreamsByDate(games).slice(0,8)}/></Panel></section>}
function TeamTournamentStandingsHero(){return <CompactArtwork title="Team Standings" eyebrow="Team Tournament" src={teamTournamentStandingsHero}/> }
function TeamTournamentOverviewHero(){return <CompactArtwork title="Team Tournament" eyebrow="August 2026" src={teamOverviewArtwork}/>}
function TeamTournamentResultsHero(){return <CompactArtwork title="Results" eyebrow="Team Tournament" src="/assets/team-tournament/team-tournament-results-fc3f8021.png"/> }
function TeamTournamentStandings({standings}:{standings:PublicTeamTournamentStanding[]}){return <Panel title="Team Standings">{standings.length?<div className="table-wrapper snapshot-table-shell"><table className="snapshot-data-table"><thead><tr><th scope="col">Rank</th><th scope="col">Team</th><th scope="col">Wins</th><th scope="col">Losses</th><th scope="col">Draws</th><th scope="col"><abbr title="Tournament Points">TP</abbr></th><th scope="col"><abbr title="Objective Points">OP</abbr></th><th scope="col"><abbr title="Victory Points">VP</abbr></th></tr></thead><tbody>{standings.map(team=><tr key={team.teamId}><td>{team.rank}</td><td><strong>{team.teamName}</strong></td><td>{team.wins}</td><td>{team.losses}</td><td>{team.draws}</td><td>{team.tournamentPoints}</td><td>{team.objectivePoints}</td><td>{team.victoryPoints}</td></tr>)}</tbody></table></div>:<PublicEmptyState message="Team Tournament standings are not available yet."/>}</Panel>}
function TeamTournamentOverview({event,games}:{event:PublicEvent;games:PublicGame[]}){
  const archived = isPastEvent(event)
  const activeRound = event.rounds.find(round => String(round.status ?? '').toLowerCase() === 'active')
  const activeRoundId = String(activeRound?.id ?? '')
  const activePairings = activeRoundId
    ? event.pairings.filter(pairing => String(pairing.roundId ?? '') === activeRoundId)
    : []
  const roundName = String(activeRound?.name ?? event.lifecycleStage ?? 'Current Round')
  const mission = String(activeRound?.mission ?? '').trim()
  const standingsUrl = `/event/${event.id}/tournament/standings`
  const resultsUrl = `/event/${event.id}/results`

  return <section className="snapshot-team-tournament-overview">
    <dl className="snapshot-team-tournament-status-strip" aria-label="Team Tournament status">
      <div><dt>Status</dt><dd>{eventLifecycle(event)}</dd></div>
      {!archived ? <div><dt>Current round</dt><dd>{roundName}</dd></div> : null}
      {!archived ? <div><dt>Mission</dt><dd>{mission || '—'}</dd></div> : null}
      <div><dt>Registered</dt><dd>{event.registeredCount}</dd></div>
      <div><dt>Games completed</dt><dd>{event.completedGames}</dd></div>
    </dl>
    <MissionGeistLink url={String(activeRound?.missionGeistCanonicalUrl ?? '') || undefined} missionName={String(activeRound?.mission ?? '')}/>

    <p className="snapshot-team-tournament-description">Team rosters, match results, standings, and rules.</p>


    <section className="snapshot-team-tournament-overview-panel snapshot-team-tournament-standings-preview">
      <header className="snapshot-team-tournament-overview-heading">
        <div><p className="eyebrow">Canonical standings</p><h2>{archived ? 'Final Team Standings' : 'Team Standings'}</h2></div>
        <Link className="snapshot-team-tournament-overview-link" to={standingsUrl}>View Full Standings</Link>
      </header>
      {event.standings?.length ? <div className="table-wrapper snapshot-table-shell"><table className="snapshot-data-table"><thead><tr><th scope="col">Rank</th><th scope="col">Team</th><th scope="col">Wins</th><th scope="col">Losses</th><th scope="col">Draws</th><th scope="col"><abbr title="Tournament Points">TP</abbr></th><th scope="col"><abbr title="Objective Points">OP</abbr></th><th scope="col"><abbr title="Victory Points">VP</abbr></th></tr></thead><tbody>{event.standings.map(team=><tr key={team.teamId}><td>{team.rank}</td><td><strong>{team.teamName}</strong></td><td>{team.wins}</td><td>{team.losses}</td><td>{team.draws}</td><td>{team.tournamentPoints}</td><td>{team.objectivePoints}</td><td>{team.victoryPoints}</td></tr>)}</tbody></table></div> : <PublicEmptyState message="Team Tournament standings are not available yet."/>}
    </section>

    <TeamTournamentTeams teams={event.teams}/>
    {archived ? <ArchivedTournamentRounds event={event}/> : <section className="snapshot-team-tournament-overview-panel snapshot-team-tournament-round-panel">
      <header className="snapshot-team-tournament-overview-heading">
        <div><p className="eyebrow">Current round</p><h2>{mission ? `${roundName} — ${mission}` : roundName}</h2></div>
      </header>
      {activePairings.length ? <ul className="snapshot-team-tournament-pairings">{activePairings.map((pairing,index)=>{const teamA=String(pairing.teamA ?? '');const teamB=String(pairing.teamB ?? '');return <li key={`${activeRoundId}-${index}`}><strong>{teamA}</strong><span>vs</span><strong>{teamB}</strong></li>})}</ul> : <PublicEmptyState message="Scheduled pairings are not available yet."/>}
    </section>}

    <section className="snapshot-team-tournament-overview-panel snapshot-team-tournament-results-panel">
      <header className="snapshot-team-tournament-overview-heading">
        <div><p className="eyebrow">Canonical games</p><h2>Recent Results</h2></div>
        <Link className="snapshot-team-tournament-overview-link" to={resultsUrl}>View All Results</Link>
      </header>
      <GameTable games={games.slice(0, 8)} teamTournament/>
    </section>
  </section>
}
function ArchivedTournamentRounds({ event }: { event: PublicEvent }) {
  return <Panel title="Rounds & Pairings">{event.rounds.length ? event.rounds.map((round, index) => {
    const pairings = event.pairings.filter(pairing => String(pairing.roundId || '') === String(round.id || ''))
    return <article key={String(round.id || index)} className="snapshot-archived-round"><h3>{String(round.name || `Round ${index + 1}`)}</h3>{round.mission ? <p>{String(round.mission)}</p> : null}<MissionGeistLink url={round.missionGeistCanonicalUrl}/>{pairings.length ? <ul>{pairings.map((pairing, pairingIndex) => <li key={pairingIndex}>{String(pairing.teamA || pairing.teamAName || 'Team A')} vs {String(pairing.teamB || pairing.teamBName || 'Team B')}</li>)}</ul> : <p>No recorded pairings for this round.</p>}</article>
  }) : <p>No round schedule was recorded. All submitted games remain available in Results.</p>}</Panel>
}
function TeamTournamentTeams({teams}:{teams:Array<Record<string,unknown>>}){
  return <section className="snapshot-team-tournament-overview-panel snapshot-team-tournament-teams" aria-labelledby="team-tournament-teams-title">
    <header className="snapshot-team-tournament-overview-heading"><div><p className="eyebrow">Registered rosters</p><h2 id="team-tournament-teams-title">Teams</h2></div></header>
    {teams.length?<div className="snapshot-team-tournament-team-grid">{teams.map((team,index)=>{
      const name=String(team.teamName??team.name??'').trim()
      const captain=String(team.captain??'').trim()
      const status=String(team.status??'').trim()
      const restriction=String(team.factionRestrictions??'').trim()
      const roster=Array.isArray(team.players)?team.players.map(String).map(player=>player.trim()).filter(Boolean):String(team.players??'').split(/[,;|]/).map(player=>player.trim()).filter(Boolean)
      const meaningfulRestriction=restriction&&!/^(none|no restrictions?|unrestricted|n\/a|any)$/i.test(restriction)
      return <article className="snapshot-team-tournament-team-card" key={String(team.teamId??'').trim()||name||String(index)}>
        <div className="snapshot-team-tournament-team-card-heading"><p className="eyebrow">Team</p><h3>{name||'Unnamed Team'}</h3>{status?<span>{status}</span>:null}</div>
        {captain?<p className="snapshot-team-tournament-team-captain"><span>Captain</span><strong>{captain}</strong></p>:null}
        {roster.length?<div className="snapshot-team-tournament-roster"><span>Players</span><ul>{roster.map((player,playerIndex)=><li key={`${player}-${playerIndex}`}>{player}</li>)}</ul></div>:null}
        {meaningfulRestriction?<p className="snapshot-team-tournament-team-restriction"><span>Faction Restrictions</span><strong>{restriction}</strong></p>:null}
      </article>
    })}</div>:<PublicEmptyState message="No teams are registered for this tournament yet."/>}
  </section>
}
function CurrentLeagueOverview({event,games}:{event:PublicEvent;games:PublicGame[]}){const rulesDestination=buildCapabilityNavigationItem({id:event.id},'rules').to;return <section className="snapshot-event-overview snapshot-current-league-overview"><SponsorCredit placement="event"/><Panel title="League Rules"><p className="snapshot-overview-copy">{event.rules||event.description||'Public event information will be updated in the next update.'}</p><Link className="snapshot-league-rules-cta" to={rulesDestination}>View League Rules</Link></Panel><Panel title="Recent Results"><GameTable games={sortPublicStreamsByDate(games).slice(0,8)}/></Panel></section>}
function CurrentLeagueRegistration({registrationUrl}:{registrationUrl?:string}){if(!registrationUrl)return <PublicEmptyState message="League registration is not available yet."/>;return <section className="snapshot-current-league-registration-panel" aria-labelledby="current-league-registration-title"><p className="eyebrow">July 2026 League</p><h2 id="current-league-registration-title">League Registration</h2><p>Registration for the July 2026 League is handled through the official registration form.</p><a className="snapshot-registration-form-cta" href={registrationUrl} target="_blank" rel="noopener noreferrer">REGISTER FOR THE LEAGUE</a></section>}
function CurrentLeagueSchedule({schedule}:{schedule:PublicSchedule[]}){const source=schedule.find(item=>item.eventId==='event-current-league')??schedule[0];const divisions=source?.remainingMatchups??[];const mainMan=divisions.find(division=>division.divisionLabel==='Main Man')??divisions[0];const [selectedDivision,setSelectedDivision]=useState(mainMan?.division??'');const selected=divisions.find(division=>division.division===selectedDivision)??mainMan;if(!selected)return <section className="snapshot-current-league-schedule"><PublicEmptyState message="Remaining matchups are not available yet."/></section>;return <section className="snapshot-current-league-schedule" aria-labelledby="current-league-schedule-title"><div className="snapshot-current-league-schedule-heading"><p className="eyebrow">League Match Schedule</p><h2 id="current-league-schedule-title">Remaining Matchups</h2></div><nav className="snapshot-standings-division-switcher snapshot-schedule-division-switcher" aria-label="Current League schedule divisions">{divisions.map(division=><button type="button" key={division.division} aria-pressed={selected.division===division.division} onClick={()=>setSelectedDivision(division.division)}>{division.divisionLabel}</button>)}</nav><section className="snapshot-schedule-division-heading"><div><h3>{selected.divisionLabel}</h3><span>{selected.playerCount} Players</span></div><p>Required opponents</p></section><section className="panel snapshot-schedule-table-panel"><div className="table-wrapper snapshot-schedule-table-shell"><table className="snapshot-schedule-table"><thead><tr><th scope="col">Player</th><th scope="col">Opponents Completed</th><th scope="col">Opponents Remaining</th><th scope="col">Remaining Opponents</th></tr></thead><tbody>{selected.players.map(player=><tr className={player.opponentsRemaining===0?'snapshot-schedule-complete':''} key={player.player}><td><Link to={`/players/${encodeURIComponent(player.player)}`}>{player.displayName||player.player}</Link></td><td>{player.opponentsCompleted}</td><td>{player.opponentsRemaining}</td><td>{player.remainingOpponents.length?<span className="snapshot-schedule-opponents">{player.remainingOpponents.map(opponent=>opponent.displayName||opponent.player).join(' ✦ ')}</span>:<span className="snapshot-schedule-complete-label">Complete</span>}</td></tr>)}</tbody></table></div></section></section>}

function EventHero({event}:{event:PublicEvent}){const{pathname}=useLocation();const january = event.id === 'event-league-season-2';
const leagueArt = event.id === 'event-current-league' || event.id === 'event-league-season-2';
if (leagueArt && (pathname.replace(/\/$/, '') === `/event/${event.id}` || /\/overview\/?$/.test(pathname)))return <CompactArtwork title={getConfiguredEventDisplayName({ eventId: event.id, eventName: event.name })} eyebrow={event.type} src={january ? '/assets/january-2027-overview.webp' : leagueOverviewArtwork}/>;if (leagueArt && /\/(registration|schedule|rounds)\/?$/.test(pathname)){const registration=/\/registration\/?$/.test(pathname);return <><CompactArtwork title={registration?'League Registration':'League Schedule'} eyebrow={getConfiguredEventDisplayName({ eventId: event.id, eventName: event.name })} src={registration ? (january ? '/assets/january-2027-registration.webp' : leagueRegistrationArtwork) : leagueScheduleArtwork} cropAspectRatio={registration?undefined:"1536 / 760"}/>{registration&&!isPastEvent(event)&&getEventNavigationConfig(event.id)?.registrationUrl?<a className="button" href={getEventNavigationConfig(event.id)!.registrationUrl} target="_blank" rel="noopener noreferrer">Register for the League</a>:null}</>;}if (leagueArt && /\/standings\/?$/.test(pathname)) return <CompactArtwork title="League Standings" eyebrow={getConfiguredEventDisplayName({ eventId: event.id, eventName: event.name })} src={january ? '/assets/january-2027-standings.webp' : leagueStandingsArtwork}/>;
if(event.id==='event-lobo-s-american-top-40'&&pathname===`/event/${event.id}`)return <CompactArtwork title="Lobo's Top 40" src="/assets/events/top-40-overview-v2.png"/>;const intro=event.id==='event-current-league'?'League standings, upcoming matchups, registration, and rules.':event.description;return <header className={`snapshot-event-hero ${/tournament/i.test(event.type)?'tournament':'league'}`}><div><p className="eyebrow">{event.type}</p><h1>{getConfiguredEventDisplayName({ eventId: event.id, eventName: event.name })}</h1>{intro?<p className="snapshot-event-tagline">{intro}</p>:null}</div><span className="snapshot-event-status">{event.status||event.lifecycleStage}</span>{event.id==='event-current-league'&&!isPastEvent(event)&&pathname===`/event/${event.id}/registration`&&getEventNavigationConfig(event.id)?.registrationUrl?<a className="snapshot-registration-hero-link" aria-label="Register for the League — open official registration form" href={getEventNavigationConfig(event.id)!.registrationUrl} target="_blank" rel="noopener noreferrer" />:null}</header>}

function MissionGeistLink({url,missionName}:{url?:string;missionName?:string}){if(!url)return null;try{const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.hostname!=='infinitygeist.com')return null}catch{return null}return <p className="snapshot-mission-geist-link"><a href={url} target="_blank" rel="noopener noreferrer" aria-label={`View ${missionName || "mission"} on Infinity Geist`}>View Mission ↗</a><span>Courtesy of Mission Geist</span></p>}
function MissionCatalogNavigation({mission,catalog}:{mission:{mission:string;missionGeistId?:string;missionGeistCanonicalUrl?:string};catalog:MissionGeistCatalogMission[]}){const navigation=resolveMissionGeistNavigation(mission,catalog);if(navigation.kind==='unmatched')return <span className="snapshot-mission-reference-unavailable">Mission reference unavailable</span>;if(navigation.kind==='exact'||navigation.kind==='unique')return <MissionGeistLink url={navigation.records[0].canonicalUrl} missionName={mission.mission}/>;return <details className="snapshot-mission-geist-versions"><summary>Choose mission version</summary><ul>{navigation.records.map(item=><li key={item.id}><a href={item.canonicalUrl} target="_blank" rel="noopener noreferrer">{item.sourceCollectionName||item.sourceCollectionId}</a></li>)}</ul><span>Courtesy of Mission Geist</span></details>}
function DataGate({states,children}:{states:Array<{data?:unknown;error?:string;retry?:()=>void}>;children:()=>ReactNode}){const error=states.find(s=>s.error)?.error;if(error)return <main className="portal-shell"><section className="dashboard-state"><h1>Data could not be loaded</h1><p role="alert">{error}</p><p>Check your connection and retry. Your filters will be kept.</p><button type="button" onClick={()=>states.filter(s=>s.error).forEach(s=>s.retry?.())}>Retry</button></section></main>;if(states.some(s=>s.data===undefined))return <Loading/>;return <>{children()}</>}
function Loading(){return <PageLoading/>}
function Missing({label}:{label:string}){return <Page title={`${label} not found`} eyebrow="Snapshot data"><p>The requested {label.toLowerCase()} is not present yet.</p></Page>}
function NotFound(){return <Missing label="Page"/>}
function Page({title,eyebrow,intro,children}:{title:string;eyebrow:string;intro?:string;children:ReactNode}){return <main className="portal-shell snapshot-public-page" data-page={title==='Lobo Infinity Portal'?'dashboard':title==='Army Lists'?'army-lists':undefined}><>{["Army Lists","All Events","Events","Past Events"].includes(title)?<CompactArtwork title={title} eyebrow={eyebrow} src={title==="Army Lists"?"/assets/portal-artwork/army-lists-approved-v1.webp":title==="Past Events"?"/assets/portal-artwork/past-events-sun-tze-v1.webp":"/assets/portal-artwork/events-joan-v2.webp"} alt={title==="Army Lists"?"Army Lists":title==="Past Events"?"Sun Tze in Yu Jing armour reviewing tournament archives beside trophies":"Joan of Arc 2.0 planning the next Infinity battle"}/>:<section className="page-header"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></section>}{intro?<p>{intro}</p>:null}</>{children}</main>}
function Panel({title,children}:{title:string;children:ReactNode}){return <section className="panel snapshot-panel"><div className="panel-heading"><h2>{title}</h2></div><div className="snapshot-panel-body">{children}</div></section>}
function MetricGrid({items}:{items:Array<[string,string|number]>}){return <section className="snapshot-metric-grid">{items.map(([label,value],index)=><article className={`snapshot-metric-card tone-${index%4}`} key={label}><span>{label}</span><strong>{value === '' ? '—' : value}</strong></article>)}</section>}
function CardGrid({children}:{children:ReactNode}){return <section className="snapshot-card-grid">{children}</section>}
function LinkCard({to,title,meta}:{to:string;title:string;meta:string}){return <Link className="panel snapshot-card snapshot-link-card" to={to}><h2>{title}</h2><p>{meta}</p></Link>}
function StandingsTable({rows,expandedHeaders=false}:{rows:PublicStanding[];expandedHeaders?:boolean}){return <div className="table-wrapper"><table><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">{expandedHeaders?'Games':'G'}</th><th scope="col">{expandedHeaders?'Wins':'W'}</th><th scope="col">{expandedHeaders?'Losses':'L'}</th><th scope="col">{expandedHeaders?'Draws':'D'}</th><th scope="col"><abbr title="Tournament Points">TP</abbr></th><th scope="col"><abbr title="Objective Points">OP</abbr></th><th scope="col"><abbr title="Victory Points">VP</abbr></th></tr></thead><tbody>{rows.map(r=><tr key={r.player}><td>{r.rank}</td><td><Link to={`/players/${encodeURIComponent(r.player)}`}>{r.displayName||r.player}</Link></td><td>{r.games}</td><td>{r.wins}</td><td>{r.losses}</td><td>{r.draws}</td><td>{r.tp}</td><td>{r.op}</td><td>{r.vp}</td></tr>)}</tbody></table></div>}
function GameTable({games,perspectivePlayer,teamTournament}:{games:PublicGame[];perspectivePlayer?:string;teamTournament?:boolean}){const location=useLocation();const pagination=useTablePagination(games,games.map(g=>g.id));const tableScroll=useRememberedScroll();return games.length?<>
  <div ref={tableScroll} className="table-wrapper snapshot-table-shell snapshot-desktop-game-table"><table className="snapshot-data-table"><thead><tr><th scope="col">Game</th><th scope="col">Date</th><th scope="col">Players</th><th scope="col">Mission</th>{perspectivePlayer?<th scope="col">Result</th>:null}<th scope="col"><abbr title="Tournament Points">TP</abbr></th><th scope="col"><abbr title="Objective Points">OP</abbr></th><th scope="col"><abbr title="Victory Points">VP</abbr></th></tr></thead><tbody>{pagination.rows.map(g=><tr key={g.id}><td><Link state={{directoryReturnTo:`${location.pathname}${location.search}`}} className="snapshot-game-link" to={`/games/${g.id}`}>#{g.id}</Link></td><td>{formatDate(g.date)}</td><td><GameParticipants game={g} teamTournament={teamTournament}/></td><td><span className="snapshot-table-badge">{g.mission}</span></td>{perspectivePlayer?<td><span className="snapshot-table-badge">{getPlayerGameResult(g,perspectivePlayer)}</span></td>:null}<td>{g.tp}</td><td>{g.op}</td><td>{g.vp}</td></tr>)}</tbody></table></div>
  <MobileGameList games={pagination.rows} perspectivePlayer={perspectivePlayer} teamTournament={teamTournament}/>
<TablePagination {...pagination}/></>:<PublicEmptyState message="No public games are available yet."/>}
function MobileGameList({games,perspectivePlayer,teamTournament,showEvent=false}:{games:PublicGame[];perspectivePlayer?:string;teamTournament?:boolean;showEvent?:boolean}){const location=useLocation();return <div className="snapshot-mobile-game-list" aria-label="Battle reports">{games.map(game=><Link state={{directoryReturnTo:`${location.pathname}${location.search}`}} className="snapshot-mobile-game" key={game.id} to={`/games/${game.id}`}>
  <span className="snapshot-mobile-game-meta">Report #{game.id} · {formatDate(game.date)}</span>
  <span className="snapshot-mobile-game-players"><GameParticipants game={game} teamTournament={teamTournament}/></span>
  <span className="snapshot-mobile-game-mission">{game.mission}{showEvent && game.eventName ? ` · ${game.eventName}` : ''}</span>
  <span className="snapshot-mobile-game-score">{perspectivePlayer ? `${getPlayerGameResult(game,perspectivePlayer)} · ` : ''}TP {game.tp} · OP {game.op} · VP {game.vp}</span>
</Link>)}</div>}
function GameParticipants({game,teamTournament}:{game:PublicGame;teamTournament?:boolean}){const useTeamTournament=teamTournament??(/team tournament/i.test(String(game.gameType||''))||/team tournament/i.test(String(game.eventName||'')));const[player1,player2]=useTeamTournament?getPublicTeamTournamentParticipants(game):getGameParticipants(game);return <><strong>{player1}</strong><span className="snapshot-versus">vs</span>{player2}</>}
function PublicEmptyState({message}:{message:string}){return <div className="snapshot-empty-state"><strong>No data yet</strong><p>{message}</p></div>}
function RecordList({title,records=[]}:{title?:string;records?:Array<Record<string,unknown>>}){return <Panel title={title||'Details'}>{records.length?<div className="snapshot-record-list">{records.map((record,index)=><article className="snapshot-record" key={index}>{Object.entries(record).filter(([k,v])=>!['missionGeistId','missionGeistCanonicalUrl'].includes(k)&&['string','number','boolean'].includes(typeof v)).slice(0,8).map(([k,v])=><p key={k}><strong>{titleCase(k)}:</strong> {String(v)}</p>)}<MissionGeistLink url={typeof record.missionGeistCanonicalUrl==='string'?record.missionGeistCanonicalUrl:undefined}/></article>)}</div>:<PublicEmptyState message="No public entries are available yet."/>}</Panel>}
function formatDate(value:string){if(!value)return '—';const d=new Date(value);return Number.isNaN(d.getTime())?value:d.toLocaleDateString()}
function formatPercent(value:number){return `${value>1?value:(value*100)}%`}
function formatMissionAverage(value:number){return Number.isFinite(value)?value.toFixed(2):'—'}
function formatFactionAverage(value:number){return Number.isFinite(value)?value.toFixed(2):'—'}
function formatOptionalScore(value:number|undefined){return Number.isFinite(value)?String(value):'—'}
function titleCase(value:string){return value.replace(/([A-Z])/g,' $1').replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase()).trim()}
