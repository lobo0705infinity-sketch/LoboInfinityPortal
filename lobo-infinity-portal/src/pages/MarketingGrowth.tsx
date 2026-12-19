import { useEffect, useState } from 'react'
import { getPageAnalytics, type PageAnalyticsReportRow } from '../services/lightApi'
import { getPublicSnapshotDataset } from '../services/publicSnapshot'
import type { PublicGame } from '../public/snapshotTypes'
import { activity, traffic } from './growth'

function change(value: number, previous: number) {
  if (!previous) return 'No percentage baseline'
  const rate = (value / previous - 1) * 100
  return (rate > 0 ? '+' : '') + rate.toFixed(1) + '%'
}

export default function MarketingGrowth() {
  const [days, setDays] = useState(30)
  const [pages, setPages] = useState<PageAnalyticsReportRow[] | null>()
  const [games, setGames] = useState<PublicGame[] | null>()
  const [revision, refresh] = useState(0)
  useEffect(() => {
    let live = true
    setPages(undefined)
    setGames(undefined)
    void getPageAnalytics().then(rows => { if (live) setPages(rows) })
      .catch(() => { if (live) setPages(null) })
    void getPublicSnapshotDataset<PublicGame[]>('games').then(rows => { if (live) setGames(rows) })
      .catch(() => { if (live) setGames(null) })
    return () => { live = false }
  }, [revision])

  const views = traffic(pages ?? [])
  const players = activity(games ?? [], days)
  const top = [...(pages ?? [])].filter(p => p.last30Days > 0)
    .sort((a,b) => b.last30Days - a.last30Days).slice(0,5)
  return (
    <section className="operations-grid" aria-label="Marketing and growth metrics">
      <article className="panel operations-panel">
        <p className="eyebrow">Portal traffic</p>
        <h2>Page views</h2>
        {pages === undefined ? <p role="status">Loading traffic…</p> :
          !pages ? <p role="alert">Traffic unavailable.</p> :
          !views.total ? <p>No page views recorded.</p> : <>
            <h3>{views.week.toLocaleString()} in 7 days · {views.month.toLocaleString()} in 30 days</h3>
            <p>{views.daily.toFixed(1)} views/day this week vs {views.prior.toFixed(1)} over the preceding 23 days.
              {' '}<strong>{change(views.daily, views.prior)}</strong></p>
            {top.length > 0 && <h3>Most viewed in 30 days</h3>}
            {top.map(page => <div key={page.pageKey}>
              <div>{page.displayName} · {page.last30Days.toLocaleString()}</div>
              <progress style={{width:'100%'}} aria-label={page.displayName} max={top[0]!.last30Days} value={page.last30Days} />
            </div>)}
            <p className="operations-empty">{views.total.toLocaleString()} lifetime views. Repeat visits count. Daily averages assume tracking throughout the period.</p>
          </>}
      </article>
      <article className="panel operations-panel">
        <p className="eyebrow">Community growth</p>
        <h2>Player activity</h2>
        <label>Period <select value={days} onChange={event => setDays(Number(event.target.value))}>
          {[7,30,90].map(n => <option key={n} value={n}>Last {n} days</option>)}
        </select></label>
        {games === undefined ? <p role="status">Loading games…</p> :
          !games ? <p role="alert">Game history unavailable.</p> :
          players.oldest < 0 ? <p>No usable dated games.</p> : <>
            <h3>{players.active} active players · {players.recent} games</h3>
            {players.comparable ? <>
              <p>Compared with the preceding {days} days</p>
              <p>Players · {players.before} → {players.active} <strong>{change(players.active,players.before)}</strong></p>
              <p>Games · {players.prior} → {players.recent} <strong>{change(players.recent,players.prior)}</strong></p>
              <h3>Who played this period?</h3>
              <p>{players.retained} also played last period</p>
              <p>{players.returning} returned after a break</p>
              <p>{players.first} appeared for the first time in available reports</p>
            </> : <p>Game history is too short for a full comparison.</p>}
            <p className="operations-empty">Counts distinct players in reported games through today (UTC). First appearances may predate available records. {players.skipped} incomplete, invalid or future reports excluded.</p>
          </>}
      </article>
      <div><button type="button" onClick={() => refresh(n => n+1)}>Refresh dashboard</button></div>
    </section>
  )
}
