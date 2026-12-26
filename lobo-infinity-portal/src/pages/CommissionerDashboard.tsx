import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import EventManagerPanel from '../components/EventManagerPanel'
import MarketingGrowth from './MarketingGrowth'
import Loading from '../components/Loading'
import Skeleton from '../components/Skeleton'
import {
  apiClient,
  type ArmyList,
  type CommissionerSchedulingData,
  type EventLifecycleData,
  type OperationsDashboardData,
  type OperationsIdentityRecord,
  type OperationsLogData,
  type OperationsLogEntry,
  type OperationsQueueData,
  type OperationsQueueItem,
  type OperationsStateData,
  type OperationsSubsystemState,
  type PortalSettings,
} from '../services/api'
import { formatPlayerName } from '../services/formatting'
import { getActiveNativeSessionToken } from '../services/apiCore'
import { getPublicSnapshotDataset } from '../services/publicSnapshot'
import { isSelectableFeaturedReport, selectFeaturedReport } from '../../shared/featured-report.mjs'
import type { PublicGame } from '../public/snapshotTypes'

type OperationsState =
  | {
      status: 'loading'
    }
  | {
      data: OperationsDashboardData
      status: 'success'
    }
  | {
      error: string
      status: 'error'
    }

type OperationsAction = (
  action: string,
  params?: Record<string, string | number | boolean>,
) => Promise<void>

const permissionRows = [
  ['View operations', 'Assistant Commissioner', 'Assistant Commissioner and Commissioner'],
  ['News', 'Assistant Commissioner', 'Create, edit, archive, and delete news'],
  ['Streams', 'Assistant Commissioner', 'Create, edit, feature, and delete streams'],
  ['Player audit', 'Commissioner', 'Run full league data audit'],
  ['Identity audit', 'Commissioner', 'Audit Google Email to Players sheet mapping'],
  ['Season reset', 'Commissioner', 'Record reset operation and refresh caches'],
  ['Promotion', 'Commissioner', 'Record promotion operation'],
  ['Relegation', 'Commissioner', 'Record relegation operation'],
  ['Cache clear', 'Commissioner', 'Clear all Apps Script cache groups'],
  ['Statistics rebuild', 'Commissioner', 'Run backend statistics rebuild'],
  ['Import', 'Commissioner', 'Record import operation'],
  ['Export', 'Commissioner', 'Generate operations export payload'],
  ['Backup', 'Commissioner', 'Generate backup payload'],
  ['Restore', 'Commissioner', 'Record restore operation'],
  ['Discord settings', 'Commissioner', 'Configure webhook and automation limits'],
  ['Discord announcements', 'Assistant Commissioner', 'Preview, send, and resend announcements'],
  ['Event lifecycle', 'Commissioner', 'Advance or rollback Event lifecycle stages'],
  ['Event Manager', 'Commissioner', 'Create, operate, and archive Event Engine events'],
] as const

function CommissionerDashboard() {
  const auth = useAuth()
  const location = useLocation()
  const requestedPanel = getRequestedCommandCenterPanel(location.search)
  const showLegacyTools = new URLSearchParams(location.search).get('legacy') === '1'
  const requiresDashboardData =
    showLegacyTools || requestedPanel === 'identity' || requestedPanel === 'settings'
  const [state, setState] = useState<OperationsState>({
    status: 'loading',
  })
  const [workingAction, setWorkingAction] = useState('')
  const [openPanels, setOpenPanels] = useState<string[]>(() =>
    requestedPanel ? ['eventManager', requestedPanel] : ['eventManager'],
  )
  const [loadedPanels, setLoadedPanels] = useState<string[]>(['eventManager'])
  const [loadingPanels, setLoadingPanels] = useState<string[]>([])
  const canViewOperations = auth.isAtLeastRole('Assistant Commissioner')

  const loadOperations = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await apiClient.getOperationsSummary({ signal })
      setState({
        data,
        status: 'success',
      })
    } catch (error) {
      if (!signal?.aborted) {
        setState({
          error:
            error instanceof Error
              ? error.message
              : 'Commissioner operations could not be loaded.',
          status: 'error',
        })
      }
    }
  }, [])

  async function ensurePanel(panel: string) {
    if (
      loadedPanels.includes(panel) ||
      loadingPanels.includes(panel) ||
      state.status !== 'success'
    ) {
      return
    }

    setLoadingPanels((current) => [...current, panel])

    try {
      const nextData = await loadOperationsPanel(panel)

      setState((current) => {
        if (current.status !== 'success') {
          return current
        }

        return {
          data: mergeOperationsData(current.data, nextData),
          status: 'success',
        }
      })
      setLoadedPanels((current) => [...current, panel])
    } finally {
      setLoadingPanels((current) => current.filter((item) => item !== panel))
    }
  }

  function togglePanel(panel: string) {
    setOpenPanels((current) =>
      current.includes(panel)
        ? current.filter((item) => item !== panel)
        : [...current, panel],
    )
    void ensurePanel(panel)
  }

  useEffect(() => {
    if (
      auth.status !== 'ready' ||
      !auth.authenticated ||
      !canViewOperations ||
      !requiresDashboardData
    ) {
      return
    }

    const controller = new AbortController()
    void Promise.resolve().then(() => loadOperations(controller.signal))

    return () => {
      controller.abort()
    }
  }, [
    auth.authenticated,
    auth.status,
    canViewOperations,
    loadOperations,
    requiresDashboardData,
  ])

  useEffect(() => {
    if (!requiresDashboardData || !requestedPanel || state.status !== 'success') {
      return
    }

    setOpenPanels((current) =>
      current.includes(requestedPanel) ? current : [...current, requestedPanel],
    )
    void ensurePanel(requestedPanel)
  }, [requestedPanel, state.status])

  async function runAction(
    action: string,
    params: Record<string, string | number | boolean> = {},
  ) {
    setWorkingAction(action)
    try {
      await apiClient.operationsAction(action, params)
      await loadOperations()
    } finally {
      setWorkingAction('')
    }
  }

  if (auth.status === 'loading') {
    return (
      <main className="portal-shell">
        <PageHeader />
        <section className="dashboard-state" aria-label="Operations loading">
          <Loading />
        </section>
      </main>
    )
  }

  if (!auth.authenticated || !canViewOperations) {
    return (
      <main className="portal-shell">
        <PageHeader />
        <section className="panel operations-access-card">
          <p className="eyebrow">Commissioner Access</p>
          <h2>Authorized League Staff Only</h2>
          <p>
            Sign in with an enabled Assistant Commissioner or Commissioner
            account to use operations tools. Apps Script enforces the same role
            checks server-side.
          </p>
        </section>
      </main>
    )
  }

  if (!showLegacyTools && (!requestedPanel || requestedPanel === 'eventManager')) {
    return <CompactCommandCenter />
  }

  if (!showLegacyTools && requestedPanel === 'operations') {
    return (
      <main className="portal-shell">
        <PageHeader />
        <OperationsEngineDashboard />
      </main>
    )
  }

  if (!showLegacyTools && requestedPanel === 'scheduling') {
    return (
      <main className="portal-shell">
        <PageHeader />
        <section className="panel operations-panel">
          <CommissionerSchedulingPanel />
        </section>
      </main>
    )
  }

  if (state.status === 'loading') {
    return (
      <main className="portal-shell">
        <PageHeader />
        <section className="operations-summary" aria-label="Operations summary loading">
          <Skeleton label="Operations status loading" rows={4} />
          <Skeleton label="Operations cache loading" rows={4} />
          <Skeleton label="Operations identity loading" rows={4} />
        </section>
        <section className="panel event-manager-entry" aria-label="Event manager loading">
          <Skeleton label="Event manager entry loading" rows={5} />
        </section>
        <section className="operations-grid" aria-label="Operations panels loading">
          <Skeleton label="Operations panel loading" rows={7} />
          <Skeleton label="Operations panel loading" rows={7} />
          <Skeleton label="Operations panel loading" rows={7} />
        </section>
      </main>
    )
  }

  if (state.status === 'error') {
    return (
      <main className="portal-shell">
        <PageHeader />
        <section className="dashboard-state" aria-label="Operations error">
          <p role="alert">{state.error}</p>
        </section>
      </main>
    )
  }

  const { data } = state

  if (!showLegacyTools) {
    if (requestedPanel === 'identity') {
      return (
        <main className="portal-shell">
          <PageHeader />
          {loadingPanels.includes('identity') ? (
            <section className="panel operations-panel"><Skeleton label="Identity management loading" rows={8} /></section>
          ) : (
            <IdentityManagementPanel
              canManage={auth.hasPermission('manageSettings')}
              data={data}
              onAction={runAction}
              workingAction={workingAction}
            />
          )}
        </main>
      )
    }

    if (requestedPanel === 'settings') {
      return (
        <main className="portal-shell">
          <PageHeader />
          <SettingsPanel
            canManage={auth.hasPermission('manageSettings')}
            onAction={runAction}
            settings={data.settings}
          />
          <FeaturedReportPanel canManage={auth.hasPermission('manageSettings')} />
        </main>
      )
    }

    return <CompactCommandCenter />
  }

  return (
    <main className="portal-shell">
      <PageHeader />
      <OperationsSummary data={data} />
        <section className="panel event-manager-entry" aria-labelledby="event-manager-entry-title">
          <div>
            <p className="eyebrow">Event Operations</p>
            <h2 id="event-manager-entry-title">Commissioner Event Manager</h2>
            <p>
            Create Events, open registration, manage participants, operate Team
            Tournament teams and pairings, and set the current active Event from
            the portal.
          </p>
          </div>
          <a href="#event-manager-panel">Open Event Manager</a>
        </section>
        <section className="panel event-manager-entry" aria-labelledby="game-center-entry-title">
          <div>
            <p className="eyebrow">Game Database</p>
            <h2 id="game-center-entry-title">Game Center</h2>
            <p>
              Search, sort, and filter every League, Casual, and Team Tournament
              game from the canonical game engine data.
            </p>
          </div>
          <Link to="/commissioner/game-center">Open Game Center</Link>
        </section>
        <section className="panel event-manager-entry" aria-labelledby="army-list-links-entry-title">
          <div>
            <p className="eyebrow">Army Lists</p>
            <h2 id="army-list-links-entry-title">Army List Links</h2>
            <p>
              Link approved Army Lists to historical game records for exact
              future Competitive Intelligence measurement.
            </p>
          </div>
          <Link to="/commissioner/army-list-links">Open Army List Links</Link>
        </section>
        <section className="operations-grid" aria-label="Operations status">
        <LeagueHealthPanel data={data} />
        <SeasonStatusPanel data={data} />
        <IdentityStatusPanel data={data} />
        <NotificationStatusPanel data={data} />
        <DiscordStatusPanel data={data} />
        <StatisticsPanel data={data} />
        <DeploymentPanel data={data} />
      </section>
      <section className="operations-grid" aria-label="Commissioner workflows">
        <LazyOperationsPanel
          isLoading={loadingPanels.includes('identity')}
          isOpen={openPanels.includes('identity')}
          onToggle={() => togglePanel('identity')}
          title="Identity Management"
        >
          <IdentityManagementPanel
            canManage={auth.hasPermission('manageSettings')}
            data={data}
            onAction={runAction}
            workingAction={workingAction}
          />
        </LazyOperationsPanel>
        <LazyOperationsPanel
          isLoading={loadingPanels.includes('content')}
          isOpen={openPanels.includes('content')}
          onToggle={() => togglePanel('content')}
          title="Content Operations"
        >
          <CommunityManagerEntry
            newsCount={data.news.length}
            streamCount={data.streams.length}
          />
          <ArmyListApproval lists={data.pendingArmyLists} onAction={runAction} />
          <PlayerManagementPanel data={data} />
        </LazyOperationsPanel>
        <LazyOperationsPanel
          id="event-manager-panel"
          isLoading={loadingPanels.includes('eventManager')}
          isOpen={openPanels.includes('eventManager')}
          onToggle={() => togglePanel('eventManager')}
          title="Event Manager"
        >
          <EventManagerPanel canManage={auth.hasPermission('runSeasonControl')} />
        </LazyOperationsPanel>
        <LazyOperationsPanel
          isLoading={loadingPanels.includes('lifecycle')}
          isOpen={openPanels.includes('lifecycle')}
          onToggle={() => togglePanel('lifecycle')}
          title="Event Lifecycle"
        >
          <EventLifecyclePanel
            canManage={auth.hasPermission('runSeasonControl')}
            lifecycle={data.eventLifecycle}
            onAction={runAction}
            workingAction={workingAction}
          />
        </LazyOperationsPanel>
        <LazyOperationsPanel
          isLoading={loadingPanels.includes('scheduling')}
          isOpen={openPanels.includes('scheduling')}
          onToggle={() => togglePanel('scheduling')}
          title="Scheduling"
        >
          <CommissionerSchedulingPanel />
        </LazyOperationsPanel>
        <PromotionRelegationPanel
          canRun={auth.hasPermission('runSeasonControl')}
          onAction={runAction}
          workingAction={workingAction}
        />
        <OperationsEngineDashboard />
        <LazyOperationsPanel
          isLoading={loadingPanels.includes('discord')}
          isOpen={openPanels.includes('discord')}
          onToggle={() => togglePanel('discord')}
          title="Discord Automation"
        >
          <DiscordAutomationPanel
            canManage={auth.hasPermission('manageSettings')}
            canSend={auth.hasPermission('manageNews')}
            data={data}
            onAction={runAction}
            workingAction={workingAction}
          />
        </LazyOperationsPanel>
      </section>
      <section className="operations-grid two-column" aria-label="Audit and one-click operations">
        <LazyOperationsPanel
          isLoading={loadingPanels.includes('audit')}
          isOpen={openPanels.includes('audit')}
          onToggle={() => togglePanel('audit')}
          title="League Audit"
        >
          <AuditPanel
            audit={data.audit}
            canRun={auth.hasPermission('runLeagueAudit')}
            onAction={runAction}
            workingAction={workingAction}
          />
        </LazyOperationsPanel>
        <OperationsCommandPanel
          canRun={auth.hasPermission('runSeasonControl')}
          onAction={runAction}
          workingAction={workingAction}
        />
      </section>
      <section className="operations-grid two-column" aria-label="Settings and permissions">
        <SettingsPanel
          canManage={auth.hasPermission('manageSettings')}
          onAction={runAction}
          settings={data.settings}
          showLegacyFields={showLegacyTools}
        />
        <FeaturedReportPanel canManage={auth.hasPermission('manageSettings')} />
        <PermissionMatrix />
      </section>
    </main>
  )
}

function mergeOperationsData(
  current: OperationsDashboardData,
  next: OperationsDashboardData,
): OperationsDashboardData {
  return {
    ...current,
    summary: {
      ...current.summary,
      ...next.summary,
    },
    pendingArmyLists:
      next.pendingArmyLists.length > 0 ? next.pendingArmyLists : current.pendingArmyLists,
    streams: next.streams.length > 0 ? next.streams : current.streams,
    news: next.news.length > 0 ? next.news : current.news,
    players: next.players.length > 0 ? next.players : current.players,
    identity:
      next.identity.records.length > 0 || next.identity.audits.length > 0
        ? next.identity
        : current.identity,
    eventLifecycle:
      next.eventLifecycle.auditLog.length > 0 ||
      next.eventLifecycle.discord.status !== 'Not Loaded'
        ? next.eventLifecycle
        : current.eventLifecycle,
    discord:
      next.discord.configured || next.discord.log.length > 0
        ? next.discord
        : current.discord,
    settings: {
      ...current.settings,
      ...next.settings,
    },
    audit:
      next.audit.issues.length > 0 ? next.audit : current.audit,
  }
}

function getRequestedCommandCenterPanel(search: string) {
  const section = new URLSearchParams(search).get('section')

  if (section === 'users' || section === 'players') {
    return 'identity'
  }

  if (section === 'operations' || section === 'system') {
    return 'operations'
  }

  if (section === 'events') {
    return 'eventManager'
  }

  if (section === 'scheduling' || section === 'availability') {
    return 'scheduling'
  }

  if (section === 'settings') {
    return 'settings'
  }

  return ''
}

async function loadOperationsPanel(panel: string): Promise<OperationsDashboardData> {
  if (panel === 'identity') {
    return apiClient.getOperationsIdentity()
  }

  if (panel === 'content') {
    return apiClient.getOperationsContent()
  }

  if (panel === 'lifecycle') {
    return apiClient.getOperationsLifecycle()
  }

  if (panel === 'discord') {
    return apiClient.getOperationsDiscord()
  }

  if (panel === 'audit') {
    const audit = await apiClient.getOperationsAudit()
    const summary = await apiClient.getOperationsSummary()

    return {
      ...summary,
      audit,
      summary: {
        ...summary.summary,
        leagueAuditSummary: audit.summary,
      },
    }
  }

  return apiClient.getOperationsSummary()
}

function LazyOperationsPanel({
  children,
  id,
  isLoading,
  isOpen,
  onToggle,
  title,
}: {
  children: ReactNode
  id?: string
  isLoading: boolean
  isOpen: boolean
  onToggle: () => void
  title: string
}) {
  return (
    <section className="panel operations-panel" id={id}>
      <button className="integrity-card-button" onClick={onToggle} type="button">
        <span className="eyebrow">Lazy Loaded</span>
        <strong>{title}</strong>
        <small>{isOpen ? 'Close panel' : 'Open panel'}</small>
      </button>
      {isOpen ? (
        isLoading ? (
          <p>Loading {title}...</p>
        ) : (
          <div className="lazy-panel-body">{children}</div>
        )
      ) : null}
    </section>
  )
}

function EventLifecyclePanel({
  canManage,
  lifecycle,
  onAction,
  workingAction,
}: {
  canManage: boolean
  lifecycle: EventLifecycleData
  onAction: OperationsAction
  workingAction: string
}) {
  const transition = lifecycle.nextTransition
  const rollback = lifecycle.rollback

  return (
    <section className="panel operations-panel event-lifecycle-panel">
      <PanelTitle eyebrow="Event Management" title="Event Lifecycle" />
      <div className="event-lifecycle-heading">
        <div>
          <span>{lifecycle.event.type}</span>
          <h3>{lifecycle.event.name}</h3>
          <p>{lifecycle.event.description}</p>
        </div>
        <strong>{lifecycle.currentStage}</strong>
      </div>
      <dl className="operations-metrics compact">
        <Metric
          label="Health Score"
          value={`${lifecycle.validation.healthScore}% ${lifecycle.validation.color}`}
        />
        <Metric label="Health" value={lifecycle.validation.overallStatus} />
        <Metric label="Status" value={lifecycle.status} />
        <Metric label="Participants" value={lifecycle.participants} />
        <Metric label="Registration" value={lifecycle.registration} />
        <Metric label="Rounds" value={lifecycle.rounds} />
        <Metric label="Automation" value={lifecycle.health.automationHealth} />
        <Metric label="Discord" value={lifecycle.discord.status} />
        <Metric label="Start" value={lifecycle.startDate || 'Not set'} />
        <Metric label="End" value={lifecycle.endDate || 'Not set'} />
        <Metric label="Current Season" value={lifecycle.currentSeason || 'Not set'} />
        <Metric label="Current Round" value={lifecycle.currentRound || 'Not set'} />
      </dl>
      <EventLifecycleStageTrack lifecycle={lifecycle} />
      <div className="operations-actions wrap">
        <button
          disabled={!canManage || !transition.available || workingAction !== ''}
          onClick={() => void confirmEventLifecycleTransition(lifecycle, onAction)}
          type="button"
        >
          {transition.label}
        </button>
        {!transition.available && transition.repairAction ? (
          <button
            disabled={!canManage || workingAction !== ''}
            onClick={() =>
              void confirmEventLifecycleRepair(
                lifecycle,
                transition.repairAction,
                onAction,
              )
            }
            type="button"
          >
            Repair: {transition.label}
          </button>
        ) : null}
        <button
          disabled={!canManage || !rollback.available || workingAction !== ''}
          onClick={() => void confirmEventLifecycleRollback(lifecycle, onAction)}
          type="button"
        >
          {rollback.label}
        </button>
      </div>
      <div className="operations-grid two-column event-lifecycle-subgrid">
        <section className="operations-record">
          <span>Event Health</span>
          <h3>{lifecycle.validation.overallStatus}</h3>
          <p>
            {lifecycle.health.gamesCompleted} games completed,{' '}
            {lifecycle.health.gamesRemaining} remaining,{' '}
            {lifecycle.health.missingPairings} missing pairings.
          </p>
          <small>
            {lifecycle.validation.blockingIssues.length} blocking issues -{' '}
            {lifecycle.validation.repairable} repairs available
          </small>
        </section>
        <section className="operations-record">
          <span>Automation Preview</span>
          <h3>{lifecycle.automation.template.title || 'Event lifecycle updated'}</h3>
          <p>{lifecycle.automation.template.body || '{{message}}'}</p>
          <small>
            Destinations: {lifecycle.automation.destinations.join(', ') || 'None configured'}
          </small>
        </section>
      </div>
      <div className="operations-stack">
        {lifecycle.validation.issues.length === 0 ? (
          <EmptyState text="Lifecycle validation is healthy." />
        ) : (
          lifecycle.validation.issues.map((issue) => (
            <article
              className={`operations-record ${issue.severity}`}
              key={issue.id}
            >
              <span>{issue.severity}</span>
              <h3>{issue.problem}</h3>
              <p>{issue.reason}</p>
              <small>{issue.impact}</small>
              <div className="operations-actions wrap">
                {issue.repairAction ? (
                  <button
                    disabled={!canManage || workingAction !== ''}
                    onClick={() =>
                      void confirmEventLifecycleRepair(
                        lifecycle,
                        issue.repairAction,
                        onAction,
                      )
                    }
                    type="button"
                  >
                    {issue.repairLabel || 'Repair'}
                  </button>
                ) : null}
              </div>
            </article>
          ))
        )}
      </div>
      <div className="operations-stack">
        {lifecycle.warnings.length === 0 ? (
          <EmptyState text="No event lifecycle warnings." />
        ) : (
          lifecycle.warnings.map((warning) => (
            <article
              className={`operations-record ${warning.severity}`}
              key={`${warning.severity}-${warning.message}`}
            >
              <span>{warning.severity}</span>
              <h3>{warning.message}</h3>
              <p>{warning.suggestedFix}</p>
            </article>
          ))
        )}
      </div>
      <div className="operations-stack">
        {lifecycle.auditLog.length === 0 ? (
          <EmptyState text="No lifecycle transitions have been recorded yet." />
        ) : (
          lifecycle.auditLog.slice(0, 5).map((entry) => (
            <article className="operations-record" key={`${entry.timestamp}-${entry.newStage}`}>
              <span>{entry.timestamp}</span>
              <h3>{entry.previousStage} to {entry.newStage}</h3>
              <p>
                {entry.problem
                  ? `${entry.problem} ${entry.repair ? `Repair: ${entry.repair}.` : ''}`
                  : entry.reason || 'Lifecycle transition recorded.'}
              </p>
              <small>{entry.commissioner || 'Unknown commissioner'}</small>
            </article>
          ))
        )}
      </div>
      {!rollback.available && rollback.reason ? (
        <p className="operations-empty">{rollback.reason}</p>
      ) : null}
    </section>
  )
}

function EventLifecycleStageTrack({
  lifecycle,
}: {
  lifecycle: EventLifecycleData
}) {
  return (
    <ol className="event-lifecycle-track" aria-label="Event lifecycle stages">
      {lifecycle.supportedStages.map((stage) => (
        <li
          className={stage === lifecycle.currentStage ? 'active' : ''}
          key={stage}
        >
          {stage}
        </li>
      ))}
    </ol>
  )
}

function PageHeader() {
  return (
    <section className="page-header" aria-labelledby="commissioner-title">
      <p className="eyebrow">League Operations</p>
      <h1 id="commissioner-title">Command Center</h1>
      <p>Commissioner administration and league operations.</p>
    </section>
  )
}

function CompactCommandCenter() {
  const auth = useAuth()
  const [expanded, setExpanded] = useState(false)
  const sections = [
    ['Events', 'Event setup, registration, participants, League operations, brackets, teams, and pairings.', '/commissioner/events'],
    ['Games & Army Lists', 'Game search, score corrections, historical Army List links, and Army Code Validation.', '/commissioner/game-center'],
    ['Players & Access', 'Identity management, account access, display-name corrections, and safe player cleanup.', '/commissioner/players'],
    ['Community', 'Streams, Discord, and automation administration.', '/commissioner/community-manager'],
    ['Featured Battle Report', 'Choose the report highlighted in Battle Reports.', '/commissioner?section=settings'],
    ['System & Recovery', 'System status, diagnostics, and exceptional recovery tools.', '/commissioner/system'],
  ] as const

  return (
    <main className="portal-shell">
      <PageHeader />
      <section className="operations-grid" aria-label="Commissioner operational sections">
        {sections.map(([title, body, to]) => (
          <Link className="panel operations-panel" key={title} to={to}>
            <p className="eyebrow">Commissioner</p>
            <h2>{title}</h2>
            <p className="operations-empty">{body}</p>
          </Link>
        ))}
      </section>
      {auth.hasPermission('manageSettings') && (
        <section className="panel operations-panel">
          <h2>Marketing &amp; Growth</h2>
          <p className="operations-empty">Traffic trends, active players and returning players</p>
          <div><button type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
            {expanded ? 'Close dashboard' : 'Open dashboard'}
          </button></div>
          {expanded && <MarketingGrowth />}
        </section>
      )}
    </main>
  )
}

function OperationsSummary({ data }: { data: OperationsDashboardData }) {
  const cards = [
    ['League Health', healthLabel(data)],
    ['Season', data.summary.seasonStatus.currentSeasonName],
    ['Linked Users', data.summary.identityStatus.linkedUsers],
    ['Notifications', data.summary.notificationStatus.total],
    ['Streams', data.streams.length],
    ['News', data.news.length],
    ['Players', data.players.length],
    ['Audit Issues', data.audit.issues.length],
  ] as const

  return (
    <section className="operations-summary" aria-label="Operations summary">
      {cards.map(([label, value]) => (
        <article className="stat-card operations-stat" key={label}>
          <div className="stat-card-header">
            <span className="stat-card-icon">OPS</span>
            <span className="stat-card-label">{label}</span>
          </div>
          <strong>{value}</strong>
          <p>Live operations signal</p>
        </article>
      ))}
    </section>
  )
}

function LeagueHealthPanel({ data }: { data: OperationsDashboardData }) {
  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="League Health" title="Operational Status" />
      <dl className="operations-metrics">
        <Metric label="Overall" value={healthLabel(data)} />
        <Metric label="Critical Issues" value={data.audit.summary.critical} />
        <Metric label="Warnings" value={data.audit.summary.warning} />
        <Metric label="Apps Script" value={data.summary.systemHealth.appsScript || 'Unknown'} />
        <Metric label="Sheets" value={data.summary.systemHealth.sheets || 'Unknown'} />
        <Metric label="Endpoints" value={data.summary.systemHealth.endpoints || 'Unknown'} />
      </dl>
      <div className="operations-actions">
        <Link to="/integrity">Open Integrity System</Link>
      </div>
    </section>
  )
}

function SeasonStatusPanel({ data }: { data: OperationsDashboardData }) {
  const season = data.summary.seasonStatus

  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Season Status" title={season.currentSeasonName} />
      <dl className="operations-metrics">
        <Metric label="Start" value={season.startDate || 'Not set'} />
        <Metric label="End" value={season.endDate || 'Not set'} />
        <Metric label="Weeks Completed" value={season.weeksCompleted} />
        <Metric label="Matches Played" value={season.matchesPlayed} />
        <Metric label="Remaining Matches" value={season.remainingMatches} />
        <Metric label="Registration" value={season.registrationOpen ? 'Open' : 'Closed'} />
      </dl>
    </section>
  )
}

function IdentityStatusPanel({ data }: { data: OperationsDashboardData }) {
  const identity = data.summary.identityStatus

  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Identity Status" title="Portal to League Mapping" />
      <dl className="operations-metrics">
        <Metric label="Portal Users" value={identity.totalUsers} />
        <Metric label="Enabled Users" value={identity.enabledUsers} />
        <Metric label="Disabled Users" value={identity.disabledUsers} />
        <Metric label="Linked Users" value={identity.linkedUsers} />
        <Metric label="Unlinked Users" value={identity.unlinkedUsers} />
        <Metric label="Players Without Email" value={identity.playersWithoutEmail} />
        <Metric label="Players Without User" value={identity.playersWithoutUser} />
        <Metric label="Staff Users" value={identity.commissionerUsers + identity.assistantUsers} />
      </dl>
    </section>
  )
}

function IdentityManagementPanel({
  canManage,
  data,
  onAction,
  workingAction,
}: {
  canManage: boolean
  data: OperationsDashboardData
  onAction: OperationsAction
  workingAction: string
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const records = data.identity.records.filter((record) =>
    identityRecordMatches(record, query, filter),
  )
  const selectedEmails = data.identity.records
    .filter((record) => selectedIds.includes(record.id) && record.googleEmail)
    .map((record) => record.googleEmail)
  const allVisibleSelected =
    records.length > 0 &&
    records.every((record) => selectedIds.includes(record.id))

  function toggleRecord(record: OperationsIdentityRecord) {
    setSelectedIds((current) =>
      current.includes(record.id)
        ? current.filter((id) => id !== record.id)
        : [...current, record.id],
    )
  }

  function toggleVisible() {
    if (allVisibleSelected) {
      setSelectedIds((current) =>
        current.filter((id) => !records.some((record) => record.id === id)),
      )
      return
    }

    setSelectedIds((current) =>
      Array.from(new Set([...current, ...records.map((record) => record.id)])),
    )
  }

  function bulkEmail() {
    if (selectedEmails.length === 0) {
      return
    }

    window.location.href = `mailto:${selectedEmails.join(',')}`
  }

  async function runBulk(action: string) {
    await onAction(action, {
      emails: selectedEmails.join(','),
    })
    setSelectedIds([])
  }

  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Identity Management" title="Google Email Mapping" />
      <div className="operations-form">
        <Input label="Search" onChange={setQuery} type="search" value={query} />
        <label>
          <span>Filter</span>
          <select onChange={(event) => setFilter(event.target.value)} value={filter}>
            <option value="all">All identities</option>
            <option value="linked">Linked</option>
            <option value="enabled">Enabled</option>
            <option value="disabled">Disabled</option>
            <option value="missingEmail">Missing Email</option>
            <option value="duplicateEmail">Duplicate Email</option>
            <option value="duplicatePlayer">Duplicate Player</option>
            <option value="neverLoggedIn">Never Logged In</option>
            <option value="brokenMapping">Broken Mapping</option>
          </select>
        </label>
      </div>
      <div className="operations-actions wrap">
        <button
          disabled={!canManage || selectedEmails.length === 0 || workingAction !== ''}
          onClick={() => void runBulk('identityBulkEnable')}
          type="button"
        >
          Bulk Enable
        </button>
        <button
          disabled={!canManage || selectedEmails.length === 0 || workingAction !== ''}
          onClick={() => void runBulk('identityBulkDisable')}
          type="button"
        >
          Bulk Disable
        </button>
        <button disabled={selectedEmails.length === 0} onClick={bulkEmail} type="button">
          Bulk Email
        </button>
        <button
          disabled={!canManage || workingAction !== ''}
          onClick={() => void onAction('repairIdentity')}
          type="button"
        >
          Repair Identity
        </button>
        <button
          disabled={!canManage || workingAction !== ''}
          onClick={() => void onAction('repairUsersSheet')}
          type="button"
        >
          Repair Users Sheet
        </button>
        <button
          disabled={!canManage || workingAction !== ''}
          onClick={() => void onAction('repairMissingAccounts')}
          type="button"
        >
          Repair Missing Accounts
        </button>
      </div>
      <dl className="operations-metrics compact">
        <Metric label="Records" value={records.length} />
        <Metric label="Selected" value={selectedEmails.length} />
        <Metric label="Audits" value={data.identity.audits.length} />
      </dl>
      <div className="standings-table" role="table" aria-label="Identity management">
        <div className="table-row table-head" role="row">
          <span>
            <input
              checked={allVisibleSelected}
              onChange={toggleVisible}
              type="checkbox"
            />
          </span>
          <span>League Player</span>
          <span>Display Name</span>
          <span>Division</span>
          <span>Google Email</span>
          <span>Portal User</span>
          <span>Role</span>
          <span>Last Login</span>
          <span>Last Seen</span>
          <span>Linked</span>
          <span>Enabled</span>
          <span>Flags</span>
        </div>
        {records.map((record) => (
          <div className="table-row" key={record.id} role="row">
            <span>
              <input
                checked={selectedIds.includes(record.id)}
                disabled={!record.googleEmail}
                onChange={() => toggleRecord(record)}
                type="checkbox"
              />
            </span>
            <strong>{record.player || 'Missing player'}</strong>
            <span>{formatPlayerName(record.player, record.displayName) || 'Missing display name'}</span>
            <span>{record.division || 'No division'}</span>
            <span>{record.googleEmail || 'Missing email'}</span>
            <span>{record.portalUser || 'Never logged in'}</span>
            <span>{record.role || 'No role'}</span>
            <span>{record.lastLogin || 'Never'}</span>
            <span>{record.lastSeen || 'Never'}</span>
            <span>{record.linked ? 'Yes' : 'No'}</span>
            <span>{record.enabled ? 'Yes' : 'No'}</span>
            <span>{identityFlags(record).join(', ') || 'Clean'}</span>
          </div>
        ))}
      </div>
      <div className="operations-stack">
        {data.identity.audits.slice(0, 10).map((audit) => (
          <article className={`operations-record ${audit.severity}`} key={`${audit.type}-${audit.player}-${audit.googleEmail}`}>
            <span>{audit.severity}</span>
            <h3>{audit.type}</h3>
            <p>{audit.message}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

function NotificationStatusPanel({ data }: { data: OperationsDashboardData }) {
  const notifications = data.summary.notificationStatus

  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Notifications" title="League Alert Status" />
      <dl className="operations-metrics">
        <Metric label="Generated Alerts" value={notifications.total} />
        <Metric label="High Priority" value={notifications.highPriority} />
        <Metric label="Normal Priority" value={notifications.normalPriority} />
        <Metric label="Unread For You" value={data.summary.notificationStatus.total} />
      </dl>
    </section>
  )
}

function DiscordStatusPanel({ data }: { data: OperationsDashboardData }) {
  const discord = data.discord

  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Discord" title="Automation Status" />
      <dl className="operations-metrics">
        <Metric label="Enabled" value={discord.enabled ? 'Yes' : 'No'} />
        <Metric label="Webhook" value={discord.configured ? discord.webhookMasked : 'Not configured'} />
        <Metric label="Queue" value={discord.queueDepth} />
        <Metric label="Failures" value={discord.failures} />
        <Metric label="Rate Limit" value={`${discord.rateLimitPerHour}/hour`} />
        <Metric label="Last Run" value={discord.lastAutomationRun || 'Never'} />
      </dl>
    </section>
  )
}

function StatisticsPanel({ data }: { data: OperationsDashboardData }) {
  const stats = data.summary.leagueStatistics

  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Statistics" title="League Data Volume" />
      <dl className="operations-metrics">
        <Metric label="Games" value={stats.games} />
        <Metric label="Active Players" value={stats.activePlayers} />
        <Metric label="Players" value={data.players.length} />
        <Metric label="Factions" value={stats.factions} />
        <Metric label="Missions" value={stats.missions} />
        <Metric label="Recent Matches" value={data.summary.recentMatchSubmissions.length} />
      </dl>
    </section>
  )
}

function DeploymentPanel({ data }: { data: OperationsDashboardData }) {
  const deployment = data.summary.deploymentStatus

  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Deployment" title="Release Status" />
      <dl className="operations-metrics">
        <Metric label="Portal Version" value={deployment.portalVersion} />
        <Metric label="Apps Script" value={deployment.appsScriptVersion} />
        <Metric label="Git Commit" value={deployment.gitCommit} />
        <Metric label="Checked At" value={deployment.checkedAt} />
        <Metric label="Deployment URL" value={deployment.deploymentUrl || 'Not recorded'} />
      </dl>
    </section>
  )
}

function ArmyListApproval({
  lists,
  onAction,
}: {
  lists: ArmyList[]
  onAction: OperationsAction
}) {
  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Approval Queue" title="Army List Approval" />
      {lists.length === 0 ? (
        <EmptyState text="No pending army lists." />
      ) : (
        <div className="operations-stack">
          {lists.map((list) => (
            <article className="operations-record" key={list.id}>
              <span>{list.faction}</span>
              <h3>{list.armyName}</h3>
              <p>
                {formatPlayerName(list.player, list.playerDisplayName)} -{' '}
                {list.mission || 'Mission not recorded'}
              </p>
              <small>{list.description || 'No description submitted.'}</small>
              <div className="operations-actions">
                <button onClick={() => void onAction('approveArmyList', { id: list.id })} type="button">
                  Approve
                </button>
                <button onClick={() => void onAction('rejectArmyList', { id: list.id })} type="button">
                  Reject
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

function CommunityManagerEntry({
  newsCount,
  streamCount,
}: {
  newsCount: number
  streamCount: number
}) {
  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Community Content" title="Community Manager" />
      <dl className="operations-metrics compact">
        <Metric label="News" value={newsCount} />
        <Metric label="Streams" value={streamCount} />
      </dl>
      <p className="operations-empty">
        Portal-wide News, Streams, Alerts, and Timeline entries are managed in
        the dedicated Community Manager.
      </p>
      <div className="operations-actions">
        <Link to="/commissioner/community-manager">Open Community Manager</Link>
      </div>
    </section>
  )
}

function PlayerManagementPanel({ data }: { data: OperationsDashboardData }) {
  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Player Management" title="Roster Operations" />
      <dl className="operations-metrics compact">
        <Metric label="Players" value={data.players.length} />
        <Metric label="Active" value={data.summary.leagueStatistics.activePlayers} />
        <Metric label="Linked Users" value={data.summary.identityStatus.linkedUsers} />
      </dl>
      <div className="operations-stack">
        {data.players.slice(0, 12).map((player) => (
          <Link
            className="operations-record"
            key={`${player.division}-${player.player}`}
            to={`/players/${encodeURIComponent(player.player)}`}
          >
            <span>{player.division}</span>
            <h3>{formatPlayerName(player.player, player.displayName)}</h3>
            <p>Rank #{player.rank} - {player.games} games</p>
          </Link>
        ))}
      </div>
    </section>
  )
}

function CommissionerSchedulingPanel() {
  const [state, setState] = useState<
    | {
        status: 'loading'
      }
    | {
        data: CommissionerSchedulingData
        status: 'success'
      }
    | {
        error: string
        status: 'error'
      }
  >({ status: 'loading' })

  useEffect(() => {
    const controller = new AbortController()

    apiClient
      .getCommissionerScheduling({ signal: controller.signal })
      .then((data) => setState({ data, status: 'success' }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return
        }

        setState({
          error:
            error instanceof Error
              ? error.message
              : 'Scheduling dashboard could not be loaded.',
          status: 'error',
        })
      })

    return () => {
      controller.abort()
    }
  }, [])

  if (state.status === 'loading') {
    return <p>Loading scheduling status...</p>
  }

  if (state.status === 'error') {
    return <p role="alert">{state.error}</p>
  }

  return (
    <div className="operations-stack">
      <PanelTitle eyebrow="Scheduling" title="Commissioner Scheduling" />
      <dl className="operations-metrics">
        <Metric
          label="Unanswered Requests"
          value={
            state.data.requests.filter((request) => request.status === 'Pending')
              .length
          }
        />
        <Metric
          label="Upcoming Matches"
          value={
            state.data.requests.filter((request) => request.status === 'Accepted')
              .length
          }
        />
        <Metric label="Generated" value={state.data.generatedAt} />
      </dl>
      <div className="operations-grid">
        {state.data.divisions.map((division) => (
          <section className="panel operations-panel" key={division.division}>
            <PanelTitle eyebrow="Division Completion" title={division.division} />
            <dl className="operations-metrics">
              <Metric
                label="Complete"
                value={`${division.progress.completionPercentage}%`}
              />
              <Metric
                label="Games Remaining"
                value={division.progress.gamesRemaining}
              />
              <Metric
                label="Behind Pace"
                value={division.playersBehind.length}
              />
              <Metric
                label="No Availability"
                value={division.inactivePlayers.length}
              />
              <Metric
                label="Outstanding Matchups"
                value={division.outstandingMatchups.length}
              />
            </dl>
            <div className="dashboard-news-list">
              {division.outstandingMatchups.slice(0, 3).map((matchup) => (
                <article
                  className="dashboard-news-item"
                  key={`${division.division}-${matchup.left}-${matchup.right}`}
                >
                  <span>Outstanding Match</span>
                  <strong>
                    {matchup.left} vs {matchup.right}
                  </strong>
                  <p>Required league game has not been completed.</p>
                </article>
              ))}
              {division.suggestedReminderRecipients.slice(0, 4).map((player) => (
                <Link
                  className="dashboard-news-item"
                  key={player.player}
                  to={player.profileLink || `/players/${encodeURIComponent(player.player)}`}
                >
                  <span>Reminder Candidate</span>
                  <strong>{formatPlayerName(player.player, player.displayName)}</strong>
                  <p>{player.games} games completed.</p>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function PromotionRelegationPanel({
  canRun,
  onAction,
  workingAction,
}: {
  canRun: boolean
  onAction: OperationsAction
  workingAction: string
}) {
  const actions = [
    ['Promotion', 'Promotion'],
    ['Relegation', 'Relegation'],
    ['Season Reset', 'Season Reset'],
  ] as const

  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Promotion/Relegation" title="Season Movement" />
      <p className="operations-empty">
        These controls record commissioner season operations and refresh league caches.
      </p>
      <div className="operations-actions wrap">
        {actions.map(([label, operation]) => (
          <button
            disabled={!canRun || workingAction !== ''}
            key={operation}
            onClick={() => void confirmSeasonOperation(operation, onAction)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  )
}

type OperationsEngineDashboardState =
  | {
      status: 'loading'
    }
  | {
      log: OperationsLogData
      queue: OperationsQueueData
      state: OperationsStateData
      status: 'success'
    }
  | {
      error: string
      status: 'error'
    }

function OperationsEngineDashboard() {
  const [engineState, setEngineState] = useState<OperationsEngineDashboardState>({
    status: 'loading',
  })

  useEffect(() => {
    const controller = new AbortController()

    async function loadOperationsEngineDashboard() {
      try {
        const [state, queue, log] = await Promise.all([
          apiClient.getOperationsState({ signal: controller.signal }),
          apiClient.getOperationsQueue({ signal: controller.signal }),
          apiClient.getOperationsLog({ signal: controller.signal }),
        ])

        setEngineState({
          log,
          queue,
          state,
          status: 'success',
        })
      } catch (error) {
        if (controller.signal.aborted) {
          return
        }

        setEngineState({
          error:
            error instanceof Error
              ? error.message
              : 'Operations Dashboard could not be loaded.',
          status: 'error',
        })
      }
    }

    void loadOperationsEngineDashboard()

    return () => {
      controller.abort()
    }
  }, [])

  if (engineState.status === 'loading') {
    return (
      <section className="panel operations-panel">
        <PanelTitle eyebrow="Operations Engine" title="System Status" />
        <Skeleton label="Operations Engine loading" rows={8} />
      </section>
    )
  }

  if (engineState.status === 'error') {
    return (
      <section className="panel operations-panel">
        <PanelTitle eyebrow="Operations Engine" title="System Status" />
        <p className="operations-empty" role="alert">{engineState.error}</p>
      </section>
    )
  }

  const { log, queue, state } = engineState
  const activeOperation = queue.queue.find((operation) => operation.status === 'Running') ?? null
  const recentLog = sortOperationsLog(log.log).slice(0, 10)
  const lastSuccessfulRun = findLastSuccessfulOperation(log.log)
  const lastFailure = findLastFailedOperation(log.log)
  const queueStats = getQueueStatistics(queue.queue)
  const retryStats = getRetryStatistics(queue.queue)

  return (
    <section className="panel operations-panel operations-engine-dashboard" aria-label="Commissioner Operations Dashboard">
      <PanelTitle eyebrow="Operations Engine" title="System Status" />
      <dl className="operations-metrics compact">
        <Metric label="Overall System Health" value={formatOperationsHealth(state)} />
        <Metric label="Subsystems Stale" value={state.staleCount} />
        <Metric label="Queued" value={queueStats.queued} />
        <Metric label="Running" value={queueStats.running} />
        <Metric label="Failed" value={queueStats.failed} />
        <Metric label="Retrying" value={retryStats.retrying} />
      </dl>
      <div className="operations-engine-section">
        <h3>Subsystem Health</h3>
        <div className="operations-engine-subsystems">
          {['gameEngine', 'armyIntelligence', 'competitiveIntelligence', 'cache'].map((subsystemId) => (
            <SubsystemHealthCard
              key={subsystemId}
              state={findSubsystemState(state.states, subsystemId)}
              subsystemId={subsystemId}
            />
          ))}
        </div>
      </div>
      <div className="operations-engine-section">
        <h3>Active Operation</h3>
        {activeOperation ? (
          <OperationSummaryCard operation={activeOperation} />
        ) : (
          <EmptyState text="No operation is currently running." />
        )}
      </div>
      <div className="operations-engine-section">
        <h3>Queue Statistics</h3>
        <dl className="operations-metrics compact">
          <Metric label="Total" value={queueStats.total} />
          <Metric label="Waiting" value={queueStats.waiting} />
          <Metric label="Completed" value={queueStats.completed} />
        </dl>
      </div>
      <div className="operations-engine-section">
        <h3>Retry Statistics</h3>
        <dl className="operations-metrics compact">
          <Metric label="Retries" value={retryStats.totalRetries} />
          <Metric label="Retry Items" value={retryStats.itemsWithRetries} />
          <Metric label="Max Retry" value={retryStats.maxRetryCount} />
        </dl>
      </div>
      <div className="operations-engine-section">
        <h3>Last Successful Run</h3>
        {lastSuccessfulRun ? (
          <OperationLogSummaryCard entry={lastSuccessfulRun} />
        ) : (
          <EmptyState text="No successful operation run has been logged." />
        )}
      </div>
      <div className="operations-engine-section">
        <h3>Last Failure</h3>
        {lastFailure ? (
          <OperationLogSummaryCard entry={lastFailure} />
        ) : (
          <EmptyState text="No operation failure has been logged." />
        )}
      </div>
      <div className="operations-engine-section operations-engine-table-section">
        <h3>Operations Queue</h3>
        <OperationsQueueTable queue={queue.queue} />
      </div>
      <div className="operations-engine-section operations-engine-table-section">
        <h3>Recent Operations Log</h3>
        <OperationsLogTable log={recentLog} />
      </div>
    </section>
  )
}

function SubsystemHealthCard({
  state,
  subsystemId,
}: {
  state: OperationsSubsystemState | null
  subsystemId: string
}) {
  const label = state?.subsystemName || formatSubsystemName(subsystemId)
  const status = state ? formatSubsystemStatus(state) : 'Unavailable'

  return (
    <article className={`operations-record ${getSubsystemTone(state)}`}>
      <span>{subsystemId}</span>
      <h3>{label}</h3>
      <p>{status}</p>
      <small>
        {state?.staleReason || state?.schemaVersion || 'No subsystem state reported.'}
      </small>
      {state?.lastBuiltAt ? <small>Last built: {formatOperationsTimestamp(state.lastBuiltAt)}</small> : null}
    </article>
  )
}

function OperationSummaryCard({ operation }: { operation: OperationsQueueItem }) {
  return (
    <article className={`operations-record ${getOperationTone(operation.status)}`}>
      <span>{operation.operationClass} - {operation.status}</span>
      <h3>{operation.operationType}</h3>
      <p>{operation.owningSubsystem} - priority {operation.priority}</p>
      <small>
        Trigger count {operation.triggerCount} - queued {formatOperationsTimestamp(operation.createdAt)}
      </small>
    </article>
  )
}

function OperationLogSummaryCard({ entry }: { entry: OperationsLogEntry }) {
  return (
    <article className={`operations-record ${getOperationTone(entry.status)}`}>
      <span>{entry.status || entry.eventType}</span>
      <h3>{entry.operationType || entry.operationId}</h3>
      <p>{entry.owningSubsystem} - {entry.trigger || 'No trigger recorded'}</p>
      <small>
        {formatOperationDuration(entry.durationMs)} - {entry.rowsProcessed} rows - {formatOperationsTimestamp(getLogTimestamp(entry))}
      </small>
    </article>
  )
}

function OperationsQueueTable({ queue }: { queue: OperationsQueueItem[] }) {
  const sortedQueue = queue.slice().sort(compareQueueItems)

  if (sortedQueue.length === 0) {
    return <EmptyState text="The Operations Queue is empty." />
  }

  return (
    <div className="operations-table-wrap">
      <table className="operations-table">
        <thead>
          <tr>
            <th>Operation Type</th>
            <th>Operation Class</th>
            <th>Status</th>
            <th>Owning Subsystem</th>
            <th>Priority</th>
            <th>Dependency</th>
            <th>Trigger Count</th>
            <th>Queue Position</th>
            <th>Created At</th>
            <th>Started At</th>
            <th>Retry Count</th>
          </tr>
        </thead>
        <tbody>
          {sortedQueue.map((operation) => (
            <tr key={operation.operationId}>
              <td>{operation.operationType}</td>
              <td>{operation.operationClass}</td>
              <td>{operation.status}</td>
              <td>{operation.owningSubsystem}</td>
              <td>{operation.priority}</td>
              <td>{operation.dependencyOperationId || 'None'}</td>
              <td>{operation.triggerCount}</td>
              <td>{operation.queuePosition || '-'}</td>
              <td>{formatOperationsTimestamp(operation.createdAt)}</td>
              <td>{formatOperationsTimestamp(operation.startedAt)}</td>
              <td>{operation.retryCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function OperationsLogTable({ log }: { log: OperationsLogEntry[] }) {
  if (log.length === 0) {
    return <EmptyState text="No Operations Log entries have been recorded." />
  }

  return (
    <div className="operations-table-wrap">
      <table className="operations-table">
        <thead>
          <tr>
            <th>Operation</th>
            <th>Subsystem</th>
            <th>Trigger</th>
            <th>Duration</th>
            <th>Rows Processed</th>
            <th>Verification Result</th>
            <th>Cache Invalidations</th>
            <th>Final Status</th>
            <th>Timestamp</th>
          </tr>
        </thead>
        <tbody>
          {log.map((entry) => (
            <tr key={entry.logId}>
              <td>{entry.operationType || entry.operationId}</td>
              <td>{entry.owningSubsystem}</td>
              <td>{entry.trigger || 'None'}</td>
              <td>{formatOperationDuration(entry.durationMs)}</td>
              <td>{entry.rowsProcessed}</td>
              <td>{formatVerificationResult(entry.verificationResult)}</td>
              <td>{formatUnknownList(entry.cacheInvalidations)}</td>
              <td>{entry.status || entry.eventType}</td>
              <td>{formatOperationsTimestamp(getLogTimestamp(entry))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function findSubsystemState(
  states: OperationsSubsystemState[],
  subsystemId: string,
) {
  return states.find((state) => state.subsystemId === subsystemId) ?? null
}

function formatOperationsHealth(state: OperationsStateData) {
  if (!state.healthy) {
    return 'Unhealthy'
  }

  if (state.stale) {
    return 'Stale'
  }

  return 'Healthy'
}

function formatSubsystemStatus(state: OperationsSubsystemState) {
  if (!state.healthy) {
    return 'Unhealthy'
  }

  if (state.stale) {
    return 'Stale'
  }

  return 'Healthy'
}

function getSubsystemTone(state: OperationsSubsystemState | null) {
  if (!state || !state.healthy) {
    return 'critical'
  }

  if (state.stale) {
    return 'warning'
  }

  return 'success'
}

function getOperationTone(status: string) {
  const normalizedStatus = status.toLowerCase()

  if (normalizedStatus === 'completed') {
    return 'success'
  }

  if (normalizedStatus === 'failed') {
    return 'critical'
  }

  if (normalizedStatus === 'running' || normalizedStatus === 'retrying') {
    return 'warning'
  }

  return 'pending'
}

function getQueueStatistics(queue: OperationsQueueItem[]) {
  return {
    completed: countQueueStatus(queue, 'Completed'),
    failed: countQueueStatus(queue, 'Failed'),
    queued: countQueueStatus(queue, 'Queued'),
    retrying: countQueueStatus(queue, 'Retrying'),
    running: countQueueStatus(queue, 'Running'),
    total: queue.length,
    waiting: countQueueStatus(queue, 'Waiting on Dependency'),
  }
}

function getRetryStatistics(queue: OperationsQueueItem[]) {
  const retryCounts = queue.map((operation) => operation.retryCount)
  const totalRetries = retryCounts.reduce((total, count) => total + count, 0)

  return {
    itemsWithRetries: queue.filter((operation) => operation.retryCount > 0).length,
    maxRetryCount: Math.max(0, ...retryCounts),
    retrying: countQueueStatus(queue, 'Retrying'),
    totalRetries,
  }
}

function countQueueStatus(queue: OperationsQueueItem[], status: string) {
  return queue.filter((operation) => operation.status === status).length
}

function compareQueueItems(left: OperationsQueueItem, right: OperationsQueueItem) {
  const leftPosition = left.queuePosition || Number.MAX_SAFE_INTEGER
  const rightPosition = right.queuePosition || Number.MAX_SAFE_INTEGER

  if (leftPosition !== rightPosition) {
    return leftPosition - rightPosition
  }

  return getTimestampValue(left.createdAt) - getTimestampValue(right.createdAt)
}

function sortOperationsLog(log: OperationsLogEntry[]) {
  return log
    .slice()
    .sort((left, right) => getTimestampValue(getLogTimestamp(right)) - getTimestampValue(getLogTimestamp(left)))
}

function findLastSuccessfulOperation(log: OperationsLogEntry[]) {
  return sortOperationsLog(log).find((entry) => {
    return (
      entry.eventType === 'Executed' &&
      entry.status === 'Completed' &&
      entry.success.toLowerCase() === 'true'
    )
  }) ?? null
}

function findLastFailedOperation(log: OperationsLogEntry[]) {
  return sortOperationsLog(log).find((entry) => {
    return (
      entry.eventType === 'Executed' &&
      (entry.status === 'Failed' || entry.success.toLowerCase() === 'false')
    )
  }) ?? null
}

function getLogTimestamp(entry: OperationsLogEntry) {
  return entry.completedAt || entry.createdAt || entry.startedAt || entry.triggeredAt
}

function getTimestampValue(value: string) {
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? timestamp : 0
}

function formatOperationsTimestamp(value: string) {
  if (!value) {
    return 'Not recorded'
  }

  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) {
    return value
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(timestamp))
}

function formatOperationDuration(durationMs: number) {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return '0ms'
  }

  if (durationMs < 1000) {
    return `${durationMs}ms`
  }

  return `${(durationMs / 1000).toFixed(1)}s`
}

function formatVerificationResult(result: Record<string, unknown>) {
  if (result.success === true) {
    return 'Passed'
  }

  if (result.success === false) {
    return 'Failed'
  }

  const errors = Array.isArray(result.errors) ? result.errors.length : 0
  if (errors > 0) {
    return `${errors} errors`
  }

  return Object.keys(result).length > 0 ? 'Recorded' : 'Not recorded'
}

function formatUnknownList(items: unknown[]) {
  if (items.length === 0) {
    return 'None'
  }

  return items.map((item) => String(item)).join(', ')
}

function formatSubsystemName(subsystemId: string) {
  switch (subsystemId) {
    case 'gameEngine':
      return 'Game Engine'
    case 'armyIntelligence':
      return 'Army Intelligence'
    case 'competitiveIntelligence':
      return 'Competitive Intelligence'
    case 'cache':
      return 'Cache'
    default:
      return subsystemId
  }
}

function AuditPanel({
  audit,
  canRun,
  onAction,
  workingAction,
}: {
  audit: OperationsDashboardData['audit']
  canRun: boolean
  onAction: OperationsAction
  workingAction: string
}) {
  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Audit" title="League Audit" />
      <dl className="operations-metrics compact">
        <Metric label="Critical" value={audit.summary.critical} />
        <Metric label="Warnings" value={audit.summary.warning} />
        <Metric label="Info" value={audit.summary.informational} />
      </dl>
      <div className="operations-actions wrap">
        <button disabled={!canRun || workingAction !== ''} onClick={() => void runOperationsCommand('Player Audit', onAction)} type="button">
          Player Audit
        </button>
        <button disabled={!canRun || workingAction !== ''} onClick={() => void runOperationsCommand('Identity Audit', onAction)} type="button">
          Identity Audit
        </button>
      </div>
      <div className="operations-stack">
        {audit.issues.slice(0, 10).map((issue) => (
          <Link className={`operations-record ${issue.severity}`} key={`${issue.severity}-${issue.description}`} to={issue.link || '/commissioner'}>
            <span>{issue.severity}</span>
            <h3>{issue.description}</h3>
            <p>{issue.suggestedFix}</p>
          </Link>
        ))}
      </div>
    </section>
  )
}

function OperationsCommandPanel({
  canRun,
  onAction,
  workingAction,
}: {
  canRun: boolean
  onAction: OperationsAction
  workingAction: string
}) {
  const commands = ['Import', 'Export', 'Backup', 'Restore'] as const

  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Operations" title="Data Operations" />
      <p className="operations-empty">
        Data operations are commissioner-only and are recorded to the season archive.
      </p>
      <div className="operations-actions wrap">
        {commands.map((command) => (
          <button
            disabled={!canRun || workingAction !== ''}
            key={command}
            onClick={() => void runOperationsCommand(command, onAction)}
            type="button"
          >
            {command}
          </button>
        ))}
      </div>
    </section>
  )
}

function DiscordAutomationPanel({
  canManage,
  canSend,
  data,
  onAction,
  workingAction,
}: {
  canManage: boolean
  canSend: boolean
  data: OperationsDashboardData
  onAction: OperationsAction
  workingAction: string
}) {
  const discord = data.discord
  const [settingsDraft, setSettingsDraft] = useState({
    adminChannel: discord.adminChannel,
    announcementChannel: discord.announcementChannel,
    automationEvents: discord.automationEvents.join(','),
    enabled: discord.enabled,
    rateLimitPerHour: String(discord.rateLimitPerHour || 12),
    retryLimit: String(discord.retryLimit || 3),
    webhookUrl: '',
  })
  const [announcementDraft, setAnnouncementDraft] = useState({
    content: '',
    event: 'manual',
    message: '',
    title: '',
  })

  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void onAction('updateDiscordSettings', {
      ...settingsDraft,
      enabled: settingsDraft.enabled,
    })
  }

  function sendAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void onAction('sendDiscordAnnouncement', announcementDraft)
  }

  const preview = discord.preview.embeds[0]
  const failedEntries = discord.log.filter((entry) => !entry.success)

  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Discord" title="League Automation" />
      <dl className="operations-metrics compact">
        <Metric label="Enabled" value={discord.enabled ? 'Yes' : 'No'} />
        <Metric label="Webhook" value={discord.configured ? discord.webhookMasked : 'Not configured'} />
        <Metric label="Announcements" value={discord.announcementChannel || 'Not set'} />
        <Metric label="Admin" value={discord.adminChannel || 'Not set'} />
        <Metric label="Queued" value={discord.queueDepth} />
        <Metric label="Failures" value={discord.failures} />
      </dl>
      <form className="operations-form" onSubmit={saveSettings}>
        <Input disabled={!canManage} label="Webhook URL" onChange={(value) => setSettingsDraft({ ...settingsDraft, webhookUrl: value })} value={settingsDraft.webhookUrl} />
        <Input disabled={!canManage} label="Announcement Channel" onChange={(value) => setSettingsDraft({ ...settingsDraft, announcementChannel: value })} value={settingsDraft.announcementChannel} />
        <Input disabled={!canManage} label="Admin Channel" onChange={(value) => setSettingsDraft({ ...settingsDraft, adminChannel: value })} value={settingsDraft.adminChannel} />
        <Input disabled={!canManage} label="Rate Limit Per Hour" onChange={(value) => setSettingsDraft({ ...settingsDraft, rateLimitPerHour: value })} type="number" value={settingsDraft.rateLimitPerHour} />
        <Input disabled={!canManage} label="Retry Limit" onChange={(value) => setSettingsDraft({ ...settingsDraft, retryLimit: value })} type="number" value={settingsDraft.retryLimit} />
        <label className="operations-form-wide">
          <span>Automation Events</span>
          <textarea
            disabled={!canManage}
            onChange={(event) => setSettingsDraft({ ...settingsDraft, automationEvents: event.target.value })}
            rows={3}
            value={settingsDraft.automationEvents}
          />
        </label>
        <label className="operations-check">
          <input
            checked={settingsDraft.enabled}
            disabled={!canManage}
            onChange={(event) => setSettingsDraft({ ...settingsDraft, enabled: event.target.checked })}
            type="checkbox"
          />
          Enable automation
        </label>
        <button disabled={!canManage || workingAction !== ''} type="submit">Save Discord Settings</button>
      </form>
      <form className="operations-form" onSubmit={sendAnnouncement}>
        <label>
          <span>Announcement Type</span>
          <select
            disabled={!canSend}
            onChange={(event) => setAnnouncementDraft({ ...announcementDraft, event: event.target.value })}
            value={announcementDraft.event}
          >
            <option value="manual">Manual</option>
            <option value="weeklyStandings">Weekly Standings</option>
            <option value="playerOfTheWeek">Player of the Week</option>
            <option value="leagueRecordsBroken">Records Broken</option>
            <option value="gameSubmitted">Latest Game</option>
            <option value="achievementUnlocked">Achievement</option>
            <option value="hallOfFameInduction">Hall of Fame</option>
          </select>
        </label>
        <Input disabled={!canSend} label="Title" onChange={(value) => setAnnouncementDraft({ ...announcementDraft, title: value })} value={announcementDraft.title} />
        <label className="operations-form-wide">
          <span>Message</span>
          <textarea
            disabled={!canSend}
            onChange={(event) => setAnnouncementDraft({ ...announcementDraft, message: event.target.value, content: event.target.value })}
            rows={4}
            value={announcementDraft.message}
          />
        </label>
        <button disabled={!canSend || workingAction !== ''} type="submit">Send Announcement</button>
      </form>
      <div className="operations-actions wrap">
        <button disabled={!canManage || workingAction !== ''} onClick={() => void onAction('testDiscordWebhook', { message: 'Discord automation test from Commissioner Dashboard.' })} type="button">
          Test Webhook
        </button>
        <button disabled={!canSend || workingAction !== ''} onClick={() => void onAction('runDiscordAutomationJob', { cadence: 'weekly' })} type="button">
          Run Weekly Automation
        </button>
        <button disabled={!canManage || workingAction !== ''} onClick={() => void onAction('disableDiscordAutomation')} type="button">
          Disable Automation
        </button>
      </div>
      {preview ? (
        <article className="operations-record">
          <span>{discord.preview.label || 'Preview'}</span>
          <h3>{preview.title || discord.preview.content || 'Discord preview'}</h3>
          <p>{preview.description || 'Preview updates from current league data.'}</p>
          <small>{preview.fields.map((field) => `${field.name}: ${field.value}`).join(' | ')}</small>
        </article>
      ) : (
        <EmptyState text="No Discord preview is available yet." />
      )}
      <div className="operations-stack">
        {discord.log.length === 0 ? (
          <EmptyState text="No Discord automation log entries." />
        ) : (
          discord.log.slice(0, 8).map((entry) => (
            <article className={`operations-record ${entry.success ? '' : 'warning'}`} key={`${entry.rowNumber}-${entry.timestamp}`}>
              <span>{entry.status || (entry.success ? 'Sent' : 'Retry')}</span>
              <h3>{entry.title || entry.event}</h3>
              <p>{entry.timestamp || 'No timestamp'} - {entry.failure || 'Delivered'}</p>
              {!entry.success && (
                <button
                  disabled={!canSend || workingAction !== ''}
                  onClick={() => void onAction('resendDiscordAnnouncement', { rowNumber: entry.rowNumber })}
                  type="button"
                >
                  Resend
                </button>
              )}
            </article>
          ))
        )}
      </div>
      {failedEntries.length > 0 && (
        <p className="operations-empty">
          {failedEntries.length} Discord messages need attention.
        </p>
      )}
    </section>
  )
}

function SettingsPanel({
  canManage,
  onAction,
  settings,
  showLegacyFields = false,
}: {
  canManage: boolean
  onAction: OperationsAction
  settings: PortalSettings
  showLegacyFields?: boolean
}) {
  const [draft, setDraft] = useState(settings)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void onAction('updateSettings', draft)
  }

  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Configuration" title="League Settings" />
      <form className="operations-form" onSubmit={submit}>
        <Input disabled={!canManage} label="League Name" onChange={(value) => setDraft({ ...draft, leagueName: value })} value={draft.leagueName} />
        <Input disabled={!canManage} label="Current Season" onChange={(value) => setDraft({ ...draft, currentSeason: value })} value={draft.currentSeason} />
        <Input disabled={!canManage} label="Google Form URL" onChange={(value) => setDraft({ ...draft, googleFormUrl: value })} value={draft.googleFormUrl} />
        <Input disabled={!canManage} label="Discord Invite URL" onChange={(value) => setDraft({ ...draft, discordInvite: value })} value={draft.discordInvite} />
        <Input disabled={!canManage} label="Discord Server Name" onChange={(value) => setDraft({ ...draft, discordServerName: value })} value={draft.discordServerName} />
        {showLegacyFields ? (
          <>
            <Input disabled={!canManage} label="Portal Version" onChange={(value) => setDraft({ ...draft, portalVersion: value })} value={draft.portalVersion} />
            <Input disabled={!canManage} label="Git Commit" onChange={(value) => setDraft({ ...draft, gitCommit: value })} value={draft.gitCommit} />
            <Input disabled={!canManage} label="Deployment URL" onChange={(value) => setDraft({ ...draft, deploymentUrl: value })} value={draft.deploymentUrl} />
          </>
        ) : null}
        <label className="operations-check">
          <input checked={draft.registrationOpen === 'true'} disabled={!canManage} onChange={(event) => setDraft({ ...draft, registrationOpen: String(event.target.checked) })} type="checkbox" />
          Registration open
        </label>
        <button disabled={!canManage} type="submit">Save Settings</button>
      </form>
    </section>
  )
}

function FeaturedReportPanel({ canManage }: { canManage: boolean }) {
  const [games, setGames] = useState<PublicGame[]>([])
  const [selected, setSelected] = useState('')
  const [savedPin, setSavedPin] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([
      getPublicSnapshotDataset<PublicGame[]>('games'),
      fetch('/api/featured-report', { cache: 'no-store' }).then(async response => {
        if (!response.ok) throw new Error('Could not load the featured report setting.')
        return response.json() as Promise<{ pinnedId: number | null }>
      }),
    ]).then(([reports, pin]) => {
      if (!active) return
      setGames(reports.filter(isSelectableFeaturedReport).sort((a, b) => b.id - a.id))
      setSavedPin(pin.pinnedId)
      setSelected(pin.pinnedId === null ? '' : String(pin.pinnedId))
    }).catch(() => { if (active) setError('Could not load the report choices. Try reopening Settings.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const current = selectFeaturedReport(games, savedPin)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const token = getActiveNativeSessionToken()
    if (!canManage || !token) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const response = await fetch('/api/featured-report', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ pinnedId: selected ? Number(selected) : null }),
      })
      const result = await response.json() as { pinnedId?: number | null; error?: string }
      if (!response.ok) throw new Error(result.error || 'Could not save the featured report.')
      setSavedPin(result.pinnedId ?? null)
      setMessage(selected ? `Report #${selected} is featured.` : 'Automatic selection is on.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the featured report.')
    } finally {
      setSaving(false)
    }
  }

  return <section className="panel operations-panel" aria-label="Featured Battle Report">
    <PanelTitle eyebrow="Battle Reports" title="Featured Battle Report" />
    <p className="operations-empty">Choose a published report to highlight in Battle Reports. Automatic selection uses the newest report with a submitted highlight.</p>
    {current ? <p className="operations-empty">Currently featured: <Link to={`/games/${current.id}`}>#{current.id} · {current.mission}</Link></p> : null}
    <form className="operations-form" onSubmit={save}>
      <label className="operations-form-wide" htmlFor="featured-report-choice">
        <span>Featured report</span>
        <select id="featured-report-choice" disabled={!canManage || loading || saving || Boolean(error && !games.length)} value={selected} onChange={event => { setSelected(event.target.value); setMessage('') }}>
          <option value="">Automatic · newest highlighted report</option>
          {games.map(game => <option key={game.id} value={game.id}>#{game.id} · {game.mission} · {game.player1Faction} vs {game.player2Faction}</option>)}
        </select>
      </label>
      <button disabled={!canManage || loading || saving || !games.length} type="submit">{saving ? 'Saving…' : 'Save Featured Report'}</button>
      {message ? <p className="operations-form-wide" role="status">{message}</p> : null}
      {error ? <p className="operations-form-wide" role="alert">{error}</p> : null}
    </form>
  </section>
}

function PermissionMatrix() {
  return (
    <section className="panel operations-panel">
      <PanelTitle eyebrow="Security" title="Permission Matrix" />
      <div className="standings-table" role="table" aria-label="Permission matrix">
        <div className="table-row table-head" role="row">
          <span>Operation</span>
          <span>Minimum Role</span>
          <span>Access</span>
        </div>
        {permissionRows.map(([operation, role, access]) => (
          <div className="table-row" key={operation} role="row">
            <strong>{operation}</strong>
            <span>{role}</span>
            <span>{access}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function PanelTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="panel-heading">
      <p className="eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
    </div>
  )
}

function EmptyState({ text }: { text: string }) {
  return <p className="operations-empty">{text}</p>
}

function Input({
  disabled = false,
  label,
  onChange,
  type = 'text',
  value,
}: {
  disabled?: boolean
  label: string
  onChange: (value: string) => void
  type?: string
  value: string
}) {
  return (
    <label>
      <span>{label}</span>
      <input disabled={disabled} onChange={(event) => onChange(event.target.value)} type={type} value={value} />
    </label>
  )
}

function Metric({ label, value }: { label: number | string; value: number | string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

function healthLabel(data: OperationsDashboardData) {
  if (data.audit.summary.critical > 0) {
    return 'Critical'
  }

  if (data.audit.summary.warning > 0 || data.summary.identityStatus.unlinkedUsers > 0) {
    return 'Needs Review'
  }

  return 'Healthy'
}

function identityRecordMatches(
  record: OperationsIdentityRecord,
  query: string,
  filter: string,
) {
  const searchText = [
    record.player,
    record.division,
    record.googleEmail,
    record.portalUser,
    record.role,
  ]
    .join(' ')
    .toLowerCase()
  const normalizedQuery = query.trim().toLowerCase()
  const matchesSearch =
    normalizedQuery === '' || searchText.includes(normalizedQuery)

  if (!matchesSearch) {
    return false
  }

  switch (filter) {
    case 'linked':
      return record.linked
    case 'enabled':
      return record.enabled
    case 'disabled':
      return !record.enabled
    case 'missingEmail':
      return record.missingEmail
    case 'duplicateEmail':
      return record.duplicateEmail
    case 'duplicatePlayer':
      return record.duplicatePlayer
    case 'neverLoggedIn':
      return record.neverLoggedIn
    case 'brokenMapping':
      return record.brokenMapping
    default:
      return true
  }
}

function identityFlags(record: OperationsIdentityRecord) {
  const flags: string[] = []

  if (record.missingEmail) {
    flags.push('Missing Email')
  }

  if (record.duplicateEmail) {
    flags.push('Duplicate Email')
  }

  if (record.duplicatePlayer) {
    flags.push('Duplicate Player')
  }

  if (record.neverLoggedIn) {
    flags.push('Never Logged In')
  }

  if (record.brokenMapping) {
    flags.push('Broken Mapping')
  }

  return flags
}

function confirmSeasonOperation(operation: string, onAction: OperationsAction) {
  const accepted = window.confirm(
    `${operation}\n\nThis is a commissioner-only operation and will be recorded in the season archive.`,
  )

  if (accepted) {
    return onAction('seasonOperation', { operation })
  }

  return Promise.resolve()
}

function confirmEventLifecycleTransition(
  lifecycle: EventLifecycleData,
  onAction: OperationsAction,
) {
  const transition = lifecycle.nextTransition
  const accepted = window.confirm(
    `${transition.confirmationTitle || transition.label}\n\nThis will:\n${transition.confirmationBody
      .map((item) => `- ${item}`)
      .join('\n')}\n\nContinue?`,
  )

  if (accepted) {
    return onAction('eventLifecycleTransition', {
      direction: 'advance',
      eventId: lifecycle.event.id,
      reason: transition.label,
    })
  }

  return Promise.resolve()
}

function confirmEventLifecycleRollback(
  lifecycle: EventLifecycleData,
  onAction: OperationsAction,
) {
  const rollback = lifecycle.rollback
  const accepted = window.confirm(
    `${rollback.label}?\n\n${rollback.reason}\n\nThis will create an audit entry and trigger configured lifecycle automation.\n\nContinue?`,
  )

  if (accepted) {
    return onAction('eventLifecycleTransition', {
      direction: 'rollback',
      eventId: lifecycle.event.id,
      reason: rollback.label,
    })
  }

  return Promise.resolve()
}

function confirmEventLifecycleRepair(
  lifecycle: EventLifecycleData,
  repairAction: string,
  onAction: OperationsAction,
) {
  const issue = lifecycle.validation.issues.find(
    (item) => item.repairAction === repairAction,
  )

  if (!issue) {
    return Promise.resolve()
  }

  const accepted = window.confirm(
    `${issue.repairLabel || 'Repair Lifecycle'}?\n\nProblem:\n${issue.problem}\n\nImpact:\n${issue.impact}\n\nThis will:\n- ${issue.recommendedAction}\n- Trigger automation\n- Create an audit entry\n- Refresh event and operations cache\n\nContinue?`,
  )

  if (accepted) {
    return onAction('eventLifecycleTransition', {
      direction: 'repair',
      eventId: lifecycle.event.id,
      reason: issue.recommendedAction,
      repairAction,
    })
  }

  return Promise.resolve()
}

function runOperationsCommand(command: string, onAction: OperationsAction) {
  return onAction('operationsCommand', { command })
}

export default CommissionerDashboard
