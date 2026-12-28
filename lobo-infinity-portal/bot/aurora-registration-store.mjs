import { mkdir, readFile, open, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { advanceRegistrationCap, publicRegistration, validateRegistrationState, AURORA_REGISTRATION_FACTIONS } from '../shared/aurora-registration.mjs'

// One Railway replica owns this volume. Serialize every read/modify/write and
// persist by atomic rename; never reset an unreadable existing ledger.
export function createRegistrationStore(path) {
  let queue = Promise.resolve()
  const serialized = action => {
    const result = queue.then(action)
    queue = result.catch(() => {})
    return result
  }
  async function read() {
    try { return validateRegistrationState(JSON.parse(await readFile(path, 'utf8'))) }
    catch (error) { if (error.code === 'ENOENT') return { version: 1, cap: 5, players: [] }; throw error }
  }
  async function write(state) {
    validateRegistrationState(state)
    await mkdir(dirname(path), { recursive: true, mode: 0o700 })
    const temporary = `${path}.${randomUUID()}.tmp`
    const file = await open(temporary, 'wx', 0o600)
    try { await file.writeFile(JSON.stringify(state)); await file.sync() } finally { await file.close() }
    await rename(temporary, path)
    const directory = await open(dirname(path), 'r')
    try { await directory.sync() } finally { await directory.close() }
  }
  return {
    players: () => serialized(async () => (await read()).players),
    summary: () => serialized(async () => publicRegistration(advanceRegistrationCap(await read()))),
    pending: () => serialized(async () => (await read()).players.filter(player => player.roleStatus === 'pending')),
    player: userId => serialized(async () => (await read()).players.find(player => player.userId === userId)),
    register: input => serialized(async () => {
      const state = advanceRegistrationCap(await read())
      const previous = state.players.find(player => player.userId === input.userId)
      if (previous) {
        if (previous.faction !== input.faction) throw Error('You are already registered for another faction. Contact Lobo to request a faction change.')
        return previous
      }
      if (!/^\d{17,20}$/.test(input.userId) || !AURORA_REGISTRATION_FACTIONS.some(faction => faction.id === input.faction)) throw Error('Choose an eligible campaign faction.')
      const name = String(input.name || '').normalize('NFKC').trim()
      if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) throw Error('Enter a player name between 1 and 80 characters.')
      if (state.players.some(player => player.name.toLocaleLowerCase('en-US') === name.toLocaleLowerCase('en-US'))) throw Error('That player name is already registered. Contact Lobo if it belongs to you.')
      if (state.players.filter(player => player.faction === input.faction).length >= state.cap) throw Error(`That faction has reached ${state.cap} players. It reopens when every faction reaches ${state.cap}.`)
      const player = { userId: input.userId, name, faction: input.faction, registeredAt: new Date().toISOString(), roleStatus: 'pending' }
      state.players.push(player); advanceRegistrationCap(state); await write(state)
      return player
    }),
    changeFaction: (userId, faction) => serialized(async () => {
      const state = advanceRegistrationCap(await read())
      const player = state.players.find(value => value.userId === userId)
      if (!player) throw Error('That Discord player is not registered for Aurora VII.')
      if (!AURORA_REGISTRATION_FACTIONS.some(value => value.id === faction)) throw Error('Choose an eligible campaign faction.')
      if (player.faction === faction) return player
      if (state.players.filter(value => value.faction === faction).length >= state.cap) throw Error(`That faction has reached ${state.cap} players. Choose an available faction.`)
      player.faction = faction; player.roleStatus = 'pending'
      advanceRegistrationCap(state); await write(state)
      return player
    }),
    repairMentionName: ({userId,expectedName,name}) => serialized(async () => {
      if(!/^\d{17,20}$/.test(userId)||![`<@${userId}>`,`<@!${userId}>`].includes(expectedName))throw Error('Only an exact self-mention registration can be repaired.')
      if(typeof name!=='string'||name!==name.normalize('NFKC').trim()||!name||name.length>80||/[\u0000-\u001f\u007f]/.test(name)||/^<@!?\d+>$/.test(name))throw Error('Choose a canonical player name.')
      const state=await read(),player=state.players.find(p=>p.userId===userId)
      if(!player||player.name!==expectedName)throw Error('The exact registration changed. Re-run the audit.')
      if(state.players.some(p=>p.userId!==userId&&p.name.normalize('NFKC').trim().toLocaleLowerCase('en-US')===name.toLocaleLowerCase('en-US')))throw Error('That campaign name belongs to another registration.')
      player.name=name
      await write(state)
      return player
    }),
    assigned: userId => serialized(async () => {
      const state = await read(); const player = state.players.find(player => player.userId === userId)
      if (player) { player.roleStatus = 'assigned'; await write(state) }
    }),
    remove: userId => serialized(async () => {
      const state = await read(); state.players = state.players.filter(player => player.userId !== userId)
      // A withdrawal never lowers an already-opened registration tier.
      await write(state)
    }),
  }
}
