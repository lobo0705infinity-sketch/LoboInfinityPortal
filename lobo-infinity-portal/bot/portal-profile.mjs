import { randomBytes } from 'node:crypto'

// Only explicit Commissioner links qualify. Never infer access from rating matches.
export function confirmedPlayer(id, links, roster, key) {
  const matches = Object.entries(links).filter(([, link]) => link.userId === id)
  if (matches.length !== 1) return null
  const [name, link] = matches[0]
  const rows = roster.filter(row => key(row.player) === name)
  if (!link.confirmedAt || rows.length !== 1 || rows[0].player !== link.playerName) return null
  return rows[0].player
}

export function profileSessions(now) {
  const active = new Map()
  function purge() {
    for (const [token, s] of active) if (s.expires <= now()) active.delete(token)
  }
  return {
    signIn(id, prior) {
      purge()
      active.delete(prior)
      if (active.size >= 5000) throw Error('Session capacity exceeded')
      const token = randomBytes(32).toString('base64url')
      active.set(token, { id, expires: now() + 3600000 })
      return token
    },
    get(token) { purge(); return active.get(token) },
    remove(token) { active.delete(token) }
  }
}
