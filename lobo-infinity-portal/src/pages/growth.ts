import type { PublicGame } from '../public/snapshotTypes'
import type { PageAnalyticsReportRow } from '../services/lightApi'

export function traffic(pages: PageAnalyticsReportRow[]) {
  let week = 0, month = 0, total = 0
  for (const page of pages) {
    week += page.last7Days
    month += page.last30Days
    total += page.allTime
  }
  return { week, month, total, daily: week / 7, prior: (month - week) / 23 }
}

export function activity(games: PublicGame[], days: number, now = Date.now()) {
  const day = 86400000
  const today = Math.floor(now / day)
  const current = new Set<string>()
  const previous = new Set<string>()
  const history = new Set<string>()
  const seen = new Set<number>()
  let recent = 0, prior = 0, oldest = -1, skipped = 0
  for (const game of games) {
    const age = today - Math.floor(Date.parse(game.date) / day)
    const players = [game.player1, game.player2].map(id => id.trim().toLowerCase())
    if (!Number.isFinite(age) || age < 0 || players.some(id => !id || id === 'bye' || id === 'tbd') || players[0] === players[1]) {
      skipped++
      continue
    }
    if (game.id > 0 && seen.has(game.id)) continue
    seen.add(game.id)
    oldest = Math.max(oldest, age)
    if (age < days) {
      recent++
      players.forEach(id => current.add(id))
    } else {
      players.forEach(id => history.add(id))
      if (age < days * 2) {
        prior++
        players.forEach(id => previous.add(id))
      }
    }
  }
  const retained = [...current].filter(id => previous.has(id)).length
  const first = [...current].filter(id => !history.has(id)).length
  return { active: current.size, before: previous.size, recent, prior, retained, first,
    returning: current.size - retained - first, comparable: oldest >= 2 * days - 1, skipped, oldest }
}
