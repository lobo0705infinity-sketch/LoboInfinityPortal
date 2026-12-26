import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  type ComponentType,
  type ReactNode,
} from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigationType, useParams } from 'react-router-dom'
import AuthProvider, { useAuth } from './auth/AuthContext'
import ApplicationErrorBoundary from './components/ApplicationErrorBoundary'
import Breadcrumbs from './components/Breadcrumbs'
import DeepLinkRedirect from './components/DeepLinkRedirect'
import Header from './components/Header'
import CommissionerLogin from './components/CommissionerLogin'
import CommissionerLauncher from './components/CommissionerLauncher'
import GlobalFooter from './components/GlobalFooter'
import Loading from './components/Loading'
import MobileBottomNavigation from './components/MobileBottomNavigation'
import RouteMeta from './components/RouteMeta'
import Sidebar from './components/Sidebar'
import UserActivityTracker from './components/UserActivityTracker'
import { SettingsProvider } from './contexts/SettingsContext'
import { recordRouteDiagnostic } from './services/diagnostics'
import { recordComponentMount } from './services/rumMetrics'
import './App.css'
import './DesktopRefinements.css'
import { PortalStart, PortalBar, PortalHub, portalSections, hubPath } from './public/PortalStart'
import SnapshotUpdated from './components/SnapshotUpdated'
import { SpeedInsights } from '@vercel/speed-insights/react'

const Analytics = lazyRoute('Analytics', () => import('./pages/Analytics'))
const ArmyIntelligence = lazyRoute('ArmyIntelligence', () => import('./pages/ArmyIntelligence'))
const ArmyLists = lazyRoute('ArmyLists', () => import('./pages/ArmyLists'))
const ArmyCodeValidation = lazyRoute('ArmyCodeValidation', () => import('./pages/ArmyCodeValidation'))
const AutomationCenter = lazyRoute('AutomationCenter', () => import('./pages/AutomationCenter'))
const CommunityManager = lazyRoute('CommunityManager', () => import('./pages/CommunityManager'))
const CommissionerArmyListLinks = lazyRoute('CommissionerArmyListLinks', () => import('./pages/CommissionerArmyListLinks'))
const CommissionerDashboard = lazyRoute('CommissionerDashboard', () => import('./pages/CommissionerDashboard'))
const AuroraRegistration = lazyRoute('AuroraRegistration', () => import('./campaign/AuroraRegistration'))
const AuroraReportingTest = lazyRoute('AuroraReportingTest', () => import('./campaign/AuroraReportingTest'))
const AuroraPublisher = lazyRoute('AuroraPublisher', () => import('./campaign/AuroraPublisher'))
const CommissionerEventManager = lazyRoute('CommissionerEventManager', () => import('./pages/CommissionerEventManager'))
const CommissionerEventOperations = lazyRoute('CommissionerEventOperations', () => import('./pages/CommissionerEventOperations'))
const CommissionerGameCenter = lazyRoute('CommissionerGameCenter', () => import('./pages/CommissionerGameCenter'))
const CommissionerGameScoreCorrection = lazyRoute('CommissionerGameScoreCorrection', () => import('./pages/CommissionerGameScoreCorrection'))
const CommissionerPlayers = lazyRoute('CommissionerPlayers', () => import('./pages/CommissionerPlayers'))
const CommissionerWorkspace = lazy(() => import('./pages/PortalWorkspace').then(m=>({default:m.CommissionerWorkspace})))
const CommissionerSystem = lazyRoute('CommissionerSystem', () => import('./pages/CommissionerSystem'))
const Dashboard = lazyRoute('Dashboard', () => import('./pages/Dashboard'))
const Diagnostics = lazyRoute('Diagnostics', () => import('./pages/Diagnostics'))
const EventHome = lazyRoute('EventHome', () => import('./pages/EventHome'))
const FactionProfile = lazyRoute('FactionProfile', () => import('./pages/FactionProfile'))
const Factions = lazyRoute('Factions', () => import('./pages/Factions'))
const GameDetails = lazyRoute('GameDetails', () => import('./pages/GameDetails'))
const LeagueIntegrity = lazyRoute('LeagueIntegrity', () => import('./pages/LeagueIntegrity'))
const MissionProfile = lazyRoute('MissionProfile', () => import('./pages/MissionProfile'))
const Missions = lazyRoute('Missions', () => import('./pages/Missions'))
const PastEvents = lazyRoute('PastEvents', () => import('./pages/PastEvents'))
const PlayerComparison = lazyRoute('PlayerComparison', () => import('./pages/PlayerComparison'))
const PlayerProfile = lazyRoute('PlayerProfile', () => import('./pages/PlayerProfile'))
const Players = lazyRoute('Players', () => import('./pages/Players'))
const Rules = lazyRoute('Rules', () => import('./pages/Rules'))
const Schedule = lazyRoute('Schedule', () => import('./pages/Schedule'))
const Standings = lazyRoute('Standings', () => import('./pages/Standings'))
const StreamedGames = lazyRoute('StreamedGames', () => import('./pages/StreamedGames'))
const SubmitArmyList = lazyRoute('SubmitArmyList', () => import('./pages/SubmitArmyList'))
const SubmitResult = lazyRoute('SubmitResult', () => import('./pages/SubmitResult'))
const TeamTournament = lazyRoute('TeamTournament', () => import('./pages/TeamTournament'))
const EventCalendar = lazy(() => import('./public/EventCalendar'))
const Igl = lazy(() => import('./public/Igl'))
const SnapshotPublicApp = lazyRoute('SnapshotPublicApp', () => import('./public/SnapshotPublicApp'))

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ApplicationErrorBoundary componentName="ApplicationShell">
          <CanonicalEventRoute />
        </ApplicationErrorBoundary>
      </BrowserRouter>
    </AuthProvider>
  )
}

function CanonicalEventRoute() {
  const location = useLocation()
  const pathname = location.pathname.replace(/^\/event\/event-lobo-s-american-top-40(?=\/|$)/, '/event/lobos-top-40')
  if (pathname !== location.pathname) return <Navigate replace to={`${pathname}${location.search}${location.hash}`} state={location.state} />
  return <AuthShell />
}

function AuthShell() {
  const auth = useAuth()
  const location = useLocation()
  const routeKey = `${location.pathname}${location.search}${location.hash}`
  const campaignRoute = location.pathname === '/campaign/aurora-vii' || location.pathname.startsWith('/campaign/aurora-vii/')
  const home = location.pathname === '/'
  const igl = /^\/igl\/?$/.test(location.pathname)
  const calendar = /^\/calendar\/?$/.test(location.pathname)
  const commissionerRoute =
    location.pathname.startsWith('/commissioner') ||
    location.pathname === '/diagnostics' ||
    location.pathname === '/integrity' ||
    location.pathname === '/automation'
  const focused = !commissionerRoute
  const hub = portalSections.find(section => location.pathname === hubPath(section.id))

  useEffect(() => {
    recordRouteDiagnostic({
      durationMs: 0,
      error: '',
      event: 'routeRequested',
      name: getRouteDiagnosticName(location.pathname),
      pathname: routeKey,
      timestamp: new Date().toISOString(),
    })
  }, [location.pathname, routeKey])

  return (
    <SettingsProvider enabled={!commissionerRoute}>
      <div className={`app-shell auth-ready${focused ? (home ? ' lp-focus lp-home' : ' lp-focus') : ''}${campaignRoute ? ' aurora-focused-shell' : ''}`}>
        <SpeedInsights />
        <a className="skip-link" href="#main-content">Skip to content</a>
        <RouteMeta />
        <UserActivityTracker />
        <RouteScrollReset />
        {!campaignRoute && !focused ? <Sidebar /> : null}
        <div className="app-main">
          {focused ? <PortalBar path={location.pathname}/> : !campaignRoute ? <><Header /><Breadcrumbs /></> : null}
          <div id="main-content" tabIndex={-1}><ApplicationErrorBoundary componentName="RouteContent" resetKey={routeKey}>
            <Suspense fallback={<RouteLoading />}>
              {home ? <PortalStart/> : hub ? <PortalHub section={hub}/> : calendar ? <EventCalendar/> : igl ? <Igl/> : !commissionerRoute ? <SnapshotPublicApp /> : !auth.authenticated ? <CommissionerLogin /> : <Routes>
                <Route path="/" element={<MeasuredRoute name="Dashboard"><Dashboard /></MeasuredRoute>} />
                <Route path="/standings" element={<MeasuredRoute name="Standings"><Standings /></MeasuredRoute>} />
                <Route path="/league-operations" element={<Navigate replace to="/events" />} />
                <Route path="/community" element={<MeasuredRoute name="Players"><Players /></MeasuredRoute>} />
                <Route path="/players" element={<MeasuredRoute name="Players"><Players /></MeasuredRoute>} />
                <Route path="/rivalries" element={<Navigate replace to="/compare" />} />
                <Route path="/match-finder" element={<Navigate replace to="/event/event-league-season-2" />} />
                <Route path="/compare" element={<MeasuredRoute name="PlayerComparison"><PlayerComparison /></MeasuredRoute>} />
                <Route path="/players/:playerName" element={<MeasuredRoute name="PlayerProfile"><PlayerProfile /></MeasuredRoute>} />
                <Route path="/player/:playerName" element={<MeasuredRoute name="PlayerProfile"><PlayerProfile /></MeasuredRoute>} />
                <Route path="/career/:playerName" element={<DeepLinkRedirect target="career" />} />
                <Route path="/games/:id" element={<MeasuredRoute name="GameDetails"><GameDetails /></MeasuredRoute>} />
                <Route path="/game/:id" element={<MeasuredRoute name="GameDetails"><GameDetails /></MeasuredRoute>} />
                <Route path="/factions" element={<MeasuredRoute name="Factions"><Factions /></MeasuredRoute>} />
                <Route path="/factions/:name" element={<MeasuredRoute name="FactionProfile"><FactionProfile /></MeasuredRoute>} />
                <Route path="/faction/:name" element={<MeasuredRoute name="FactionProfile"><FactionProfile /></MeasuredRoute>} />
                <Route path="/missions" element={<MeasuredRoute name="Missions"><Missions /></MeasuredRoute>} />
                <Route path="/menu" element={<Navigate replace to="/" />} />
                <Route path="/missions/:missionName" element={<MeasuredRoute name="MissionProfile"><MissionProfile /></MeasuredRoute>} />
                <Route path="/mission/:missionName" element={<MeasuredRoute name="MissionProfile"><MissionProfile /></MeasuredRoute>} />
                <Route path="/season/:seasonName" element={<DeepLinkRedirect target="season" />} />
                <Route path="/weekly-report" element={<DeepLinkRedirect target="weeklyReport" />} />
                <Route path="/analytics" element={<MeasuredRoute name="Analytics"><Analytics /></MeasuredRoute>} />
                <Route path="/dashboard" element={<MeasuredRoute name="Dashboard"><Dashboard /></MeasuredRoute>} />
                <Route path="/intelligence" element={<Navigate replace to="/army-intelligence" />} />
                <Route path="/army-intelligence" element={<MeasuredRoute name="ArmyIntelligence"><ArmyIntelligence /></MeasuredRoute>} />
                <Route path="/hall-of-fame" element={<Navigate replace to="/analytics" />} />
                <Route path="/news" element={<Navigate replace to="/dashboard" />} />
                <Route path="/news/:id" element={<Navigate replace to="/dashboard" />} />
                <Route path="/events" element={<MeasuredRoute name="PastEvents"><PastEvents /></MeasuredRoute>} />
                <Route path="/event/:eventId" element={<MeasuredRoute name="EventHome"><EventHome /></MeasuredRoute>} />
                <Route path="/submit-game" element={<MeasuredRoute name="SubmitResult"><SubmitResult /></MeasuredRoute>} />
                <Route path="/event/:eventId/submit-result" element={<LegacySubmitResultRedirect />} />
                <Route path="/casual-result" element={<Navigate replace to="/submit-game?gameType=casual" />} />
                <Route path="/event/:eventId/tournament/:section" element={<MeasuredRoute name="TeamTournament"><TeamTournament /></MeasuredRoute>} />
                <Route path="/event/:eventId/tournament" element={<MeasuredRoute name="TeamTournament"><TeamTournament /></MeasuredRoute>} />
                <Route path="/event/:eventId/:section" element={<MeasuredRoute name="EventHome"><EventHome /></MeasuredRoute>} />
                <Route path="/commissioner" element={<MeasuredRoute name="CommissionerDashboard"><CommissionerDashboard /></MeasuredRoute>} />
                <Route path="/commissioner/aurora-vii/reporting-test" element={<MeasuredRoute name="AuroraReportingTest"><AuroraReportingTest /></MeasuredRoute>} />
                <Route path="/commissioner/aurora-vii/registration" element={<main className="portal-shell aurora-campaign"><header className="page-header"><h1>Aurora VII registration form</h1><p>View the live player registration form and current faction availability. Campaign registration uses Discord separately from commissioner sign-in.</p><Link to="/commissioner/aurora-vii">Back to campaign administration →</Link></header><AuroraRegistration /></main>} />
                <Route path="/commissioner/aurora-vii" element={<MeasuredRoute name="AuroraPublisher"><AuroraPublisher /></MeasuredRoute>} />
                <Route path="/commissioner/army-list-links" element={<MeasuredRoute name="CommissionerArmyListLinks"><CommissionerArmyListLinks /></MeasuredRoute>} />
                <Route path="/commissioner/game-center" element={<CommissionerLauncher
                  cards={[
                    { title: 'Game Center', description: 'Search and inspect canonical games.', to: '/commissioner/game-center/browse' },
                    { title: 'Score Corrections', description: 'Open Game Center and choose a game for the canonical score-correction workflow.', to: '/commissioner/game-center/browse' },
                    { title: 'Historical Army List Links', description: 'Correct historical game and Army List links.', to: '/commissioner/army-list-links' },
                    { title: 'Army Code Validation', description: 'Review Army List code exceptions.', to: '/commissioner/army-code-validation' },
                  ]}
                  description="Canonical game and Army List administration."
                  title="Games & Army Lists"
                />} />
                <Route path="/commissioner/game-center/browse" element={<MeasuredRoute name="CommissionerGameCenter"><CommissionerGameCenter /></MeasuredRoute>} />
                <Route path="/commissioner/game-center/:gameId/score-correction" element={<MeasuredRoute name="CommissionerGameScoreCorrection"><CommissionerGameScoreCorrection /></MeasuredRoute>} />
                <Route path="/commissioner/events" element={<CommissionerLauncher
                  cards={[
                    { title: 'Event Manager', description: 'Event setup, registration, participants, lifecycle, and archive.', to: '/commissioner/events/manage' },
                    { title: 'Scheduling Monitor', description: 'Outstanding League scheduling and Commissioner oversight.', to: '/commissioner?section=scheduling' },
                    { title: 'Portal Settings', description: 'Retained operational portal settings.', to: '/commissioner?section=settings' },
                    { title: 'Top 40 Operations', description: 'Seeding, bracket generation, missions, deadlines, and forfeits.', to: '/commissioner/events/top-40' },
                    { title: 'Team Tournament Operations', description: 'Teams, pairings, and required tournament administration.', to: '/commissioner/events/team-tournament' },
                    { title: 'Aurora VII', description: 'Campaign publication and administration.', to: '/commissioner/aurora-vii' },
                  ]}
                  description="Event administration and tournament operations."
                  title="Events"
                />} />
                <Route path="/commissioner/events/manage" element={<MeasuredRoute name="CommissionerEventManager"><CommissionerEventManager /></MeasuredRoute>} />
                <Route path="/commissioner/events/manage/details" element={<MeasuredRoute name="CommissionerEventManager"><CommissionerEventManager /></MeasuredRoute>} />
                <Route path="/commissioner/events/manage/registration" element={<MeasuredRoute name="CommissionerEventManager"><CommissionerEventManager /></MeasuredRoute>} />
                <Route path="/commissioner/events/manage/participants" element={<MeasuredRoute name="CommissionerEventManager"><CommissionerEventManager /></MeasuredRoute>} />
                <Route path="/commissioner/events/league-mission-map" element={<Navigate replace to="/commissioner/events" />} />
                <Route path="/commissioner/events/:operation" element={<MeasuredRoute name="CommissionerEventOperations"><CommissionerEventOperations /></MeasuredRoute>} />
                <Route path="/commissioner/event-manager" element={<Navigate replace to="/commissioner/events/manage" />} />
                <Route path="/commissioner/players" element={<CommissionerLauncher
                  cards={[
                    { title: 'Identity & Access', description: 'Account enable/disable, identity mapping, and repair.', to: '/commissioner?section=users' },
                    { title: 'Player Corrections', description: 'Display-name correction and safe deletion of accidental or test players.', to: '/commissioner/players/corrections' },
                  ]}
                  description="Player identity, access, and canonical corrections."
                  title="Players & Access"
                />} />
                <Route path="/commissioner/players/corrections" element={<MeasuredRoute name="CommissionerPlayers"><CommissionerPlayers /></MeasuredRoute>} />
                <Route path="/commissioner/community-manager" element={<CommissionerLauncher
                  cards={[
                    { title: 'Streams Manager', description: 'Create, edit, and delete canonical Stream records.', to: '/commissioner/community-manager/streams' },
                    { title: 'Discord & Automation', description: 'Discord settings, announcements, automation rules and templates, and queue recovery.', to: '/commissioner/automation' },
                  ]}
                  description="Community communications and automation administration."
                  title="Community"
                />} />
                <Route path="/commissioner/community-manager/streams" element={<MeasuredRoute name="CommunityManager"><CommunityManager /></MeasuredRoute>} />
                <Route path="/commissioner/system" element={<CommissionerLauncher
                  cards={[
                    { title: 'LLH administration', description: 'Bot health, rating reconciliation, identity linking, incorrect-answer reports and cache metrics.', to: '/commissioner/system/llh' },
                    { title: 'Integrity', description: 'League health, audit findings, report export, and approved emergency repairs.', to: '/commissioner/system/audit' },
                    { title: 'Operations Engine', description: 'Scheduled work, failures, queue state, and recent operational history.', to: '/commissioner?section=operations' },
                    { title: 'Automation Queue', description: 'Failed and retry automation recovery.', to: '/commissioner/automation' },
                    { title: 'Army Intelligence Recovery', description: 'Break-glass manual Army Intelligence refresh.', to: '/commissioner/system/recovery' },
                  ]}
                  description="System status and exceptional recovery tools."
                  title="System & Recovery"
                />} />
                <Route path="/commissioner/system/llh" element={<MeasuredRoute name="CommissionerWorkspace"><CommissionerWorkspace /></MeasuredRoute>} />
                <Route path="/commissioner/system/recovery" element={<MeasuredRoute name="CommissionerSystem"><CommissionerSystem /></MeasuredRoute>} />
                <Route path="/commissioner/army-code-validation" element={<MeasuredRoute name="ArmyCodeValidation"><ArmyCodeValidation /></MeasuredRoute>} />
                <Route path="/commissioner/system/diagnostics" element={<MeasuredRoute name="Diagnostics"><Diagnostics /></MeasuredRoute>} />
                <Route path="/commissioner/system/audit" element={<MeasuredRoute name="LeagueIntegrity"><LeagueIntegrity /></MeasuredRoute>} />
                <Route path="/commissioner/automation" element={<MeasuredRoute name="AutomationCenter"><AutomationCenter /></MeasuredRoute>} />
                <Route path="/diagnostics" element={<MeasuredRoute name="Diagnostics"><Diagnostics /></MeasuredRoute>} />
                <Route path="/automation" element={<Navigate replace to="/commissioner/automation" />} />
                <Route path="/integrity" element={<MeasuredRoute name="LeagueIntegrity"><LeagueIntegrity /></MeasuredRoute>} />
                <Route path="/alerts" element={<Navigate replace to="/dashboard" />} />
                <Route path="/notifications" element={<Navigate replace to="/dashboard" />} />
                <Route path="/profile" element={<Navigate replace to="/players" />} />
                <Route path="/achievement/:achievementId" element={<DeepLinkRedirect target="achievement" />} />
                <Route path="/schedule" element={<MeasuredRoute name="Schedule"><Schedule /></MeasuredRoute>} />
                <Route path="/timeline" element={<Navigate replace to="/dashboard" />} />
                <Route path="/team-tournament" element={<MeasuredRoute name="TeamTournament"><TeamTournament /></MeasuredRoute>} />
                <Route path="/streams" element={<MeasuredRoute name="StreamedGames"><StreamedGames /></MeasuredRoute>} />
                <Route path="/stream/:id" element={<DeepLinkRedirect target="stream" />} />
                <Route path="/army-lists" element={<MeasuredRoute name="ArmyLists"><ArmyLists /></MeasuredRoute>} />
                <Route path="/army-list/:id" element={<DeepLinkRedirect target="armyLists" />} />
                <Route path="/army-lists/submit" element={<MeasuredRoute name="SubmitArmyList"><SubmitArmyList /></MeasuredRoute>} />
                <Route path="/rules" element={<MeasuredRoute name="Rules"><Rules /></MeasuredRoute>} />
              </Routes>}
            </Suspense>
          </ApplicationErrorBoundary>
          </div>
          {!home && !igl && !commissionerRoute && !campaignRoute && <SnapshotUpdated/>}
          {!home && !campaignRoute ? <GlobalFooter /> : null}
        </div>
        {!focused && !campaignRoute ? <MobileBottomNavigation /> : null}
      </div>
    </SettingsProvider>
  )
}

function RouteScrollReset() {
  const location = useLocation()
  const navigationType = useNavigationType()

  useEffect(() => {
    if (navigationType === 'POP' || typeof location.state?.eventTabOffset === 'number') {
      return
    }

    if (['/army-lists', '/games'].includes(location.pathname)) {
      try {
        if (sessionStorage.getItem(`lobo:directory-scroll:v1:${location.pathname}${location.search}`)) return
      } catch { /* Scroll restoration is optional when storage is unavailable. */ }
    }

    window.scrollTo({
      left: 0,
      top: 0,
      behavior: 'instant',
    })
  }, [location.pathname, location.search, location.state, navigationType])

  return null
}

function LegacySubmitResultRedirect() {
  const { eventId = 'event-current-league' } = useParams()

  return (
    <Navigate
      replace
      to={`/submit-game?eventId=${encodeURIComponent(eventId)}&gameType=event`}
    />
  )
}

function MeasuredRoute({ children, name }: { children: ReactNode; name: string }) {
  const location = useLocation()
  const startedAtRef = useRef(0)
  const pathname = `${location.pathname}${location.search}${location.hash}`

  useEffect(() => {
    const startedAt = performance.now()
    startedAtRef.current = startedAt
    recordRouteDiagnostic({
      durationMs: Math.round(performance.now() - startedAt),
      error: '',
      event: 'firstRender',
      name,
      pathname,
      timestamp: new Date().toISOString(),
    })
    recordComponentMount(name)

    const frame = window.requestAnimationFrame(() => {
      recordRouteDiagnostic({
        durationMs: Math.round(performance.now() - startedAt),
        error: '',
        event: 'finishedRender',
        name,
        pathname,
        timestamp: new Date().toISOString(),
      })
    })

    return () => {
      window.cancelAnimationFrame(frame)
      recordRouteDiagnostic({
        durationMs: Math.round(performance.now() - startedAt),
        error: '',
        event: 'routeUnmount',
        name,
        pathname,
        timestamp: new Date().toISOString(),
      })
    }
  }, [name, pathname])

  return (
    <>
      <DiagnosticRenderFailure name={name} />
      {children}
    </>
  )
}

function DiagnosticRenderFailure({ name }: { name: string }) {
  const location = useLocation()
  if (new URLSearchParams(location.search).get('loboThrowRenderError') === name) {
    throw new Error(`Simulated render failure for ${name}`)
  }
  return null
}

function RouteLoading() {
  return (
    <main className="portal-shell">
      <section className="dashboard-state" aria-label="Page loading">
        <Loading />
      </section>
    </main>
  )
}

function lazyRoute<TProps>(
  name: string,
  loader: () => Promise<{ default: ComponentType<TProps> }>,
) {
  return lazy(async () => {
    const startedAt = performance.now()
    const pathname = typeof window === 'undefined'
      ? 'unknown'
      : `${window.location.pathname}${window.location.search}${window.location.hash}`

    recordRouteDiagnostic({
      durationMs: 0,
      error: '',
      event: 'chunkDownload',
      name,
      pathname,
      timestamp: new Date().toISOString(),
    })

    try {
      if (shouldSimulateChunkFailure(name)) {
        throw new Error(`Simulated chunk failure for ${name}`)
      }

      const module = await loader()
      recordRouteDiagnostic({
        durationMs: Math.round(performance.now() - startedAt),
        error: '',
        event: 'moduleEvaluated',
        name,
        pathname,
        timestamp: new Date().toISOString(),
      })

      return module
    } catch (error) {
      recordRouteDiagnostic({
        durationMs: Math.round(performance.now() - startedAt),
        error: error instanceof Error ? error.message : String(error),
        event: 'chunkFailure',
        name,
        pathname,
        timestamp: new Date().toISOString(),
      })
      throw error
    }
  })
}

function shouldSimulateChunkFailure(name: string) {
  if (typeof window === 'undefined') {
    return false
  }

  return new URLSearchParams(window.location.search)
    .get('loboSimulateChunkFailure') === name
}

function getRouteDiagnosticName(pathname: string) {
  if (pathname === '/') {
    return 'Dashboard'
  }

  return pathname
    .split('/')
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join('/') || 'UnknownRoute'
}

export default App
