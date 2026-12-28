import {communityKey,validateCommunitySignup,requestCommunityRegistration,communityConflict,communityEnrollment,enrollCommunityAccount} from './community-registration.mjs'
import { matchProfiles, privateProfiles } from './profile-directory.mjs'
import { verifiedPortalIdentities, auditVerifiedPortalIdentities, explainProfileConflict, planAuroraMentionRepair } from './verified-identities.mjs'
import {snapshotMonitor} from './llr/refresh.mjs'
import { join } from 'node:path'
import { ApplicationCommandOptionType as Type, PermissionFlagsBits } from 'discord.js'
import { createTop40Store } from './top40-notifications.mjs'
import { AURORA_DISCORD_GUILD_ID } from '../shared/aurora-registration.mjs'
import { calculatePortalElo, campaignEloGames, ratingBand, ratingKey } from '../shared/portal-elo.mjs'

const BLOB = 'https://ecwefvuvauaqpary.public.blob.vercel-storage.com/'
const META = 'https://api.infinitythemeta.com/players/'
const validId = value => /^\d{17,20}$/.test(String(value || ''))
export async function loadRatingSnapshot(fetchObject = fetch) {
  async function json(url) {
    const r = await fetchObject(url, { cache: 'no-cache', signal: AbortSignal.timeout(20000) })
    if (!r.ok) throw Error('Rating source is unavailable.')
    return r.json()
  }
  const pointer = await json(`${BLOB}public-snapshots/current.json`)
  if (!/^\d{8}T\d{6}Z$/.test(pointer?.snapshotId) || pointer.basePath !== `public-snapshots/${pointer.snapshotId}/`) throw Error('Invalid rating snapshot pointer.')
  const [games, players] = await Promise.all(['games','players'].map(name => json(`${BLOB}${pointer.basePath}${name}.json`)))
  if ([games,players].some(e => e.snapshotId !== pointer.snapshotId || e.sourceCutoff !== pointer.sourceCutoff || !Array.isArray(e.data))) throw Error('Rating snapshot generations do not match.')
  return { snapshotId: pointer.snapshotId, sourceCutoff: pointer.sourceCutoff, games: games.data, players: players.data }
}

export async function loadMetaRatings(fetchObject = fetch) {
  async function page(offset) {
    const r = await fetchObject(`${META}?limit=200&offset=${offset}&min_games=0&active=0&provisional=true&unranked=true`, { signal: AbortSignal.timeout(20000) })
    if (!r.ok) throw Error('Infinity the Meta is unavailable.')
    const p = await r.json()
    if (!p.run?.run_id || !Number.isSafeInteger(p.total) || p.total < 1 || p.total > 20000 || !Array.isArray(p.rows)) throw Error('Invalid Infinity the Meta directory.')
    return p
  }
  const first = await page(0), pages = [first]
  // Preserve one published rating run across every directory page.
  for (let offset = first.rows.length; offset < first.total;) {
    if (!first.rows.length) throw Error('Infinity the Meta directory is incomplete.')
    const offsets = Array.from({ length: Math.min(4, Math.ceil((first.total - offset) / first.rows.length)) }, (_, i) => offset + i * first.rows.length)
    const batch = await Promise.all(offsets.map(page))
    pages.push(...batch); offset += offsets.length * first.rows.length
  }
  if (pages.some(p => p.run.run_id !== first.run.run_id || p.total !== first.total)) throw Error('Infinity the Meta rating run changed during import.')
  const rows = pages.flatMap(p => p.rows)
  if (rows.length !== first.total || new Set(rows.map(p => p.person_id)).size !== first.total || rows.some(p => !p.person_id || !p.name || !Number.isFinite(p.rating))) throw Error('Infinity the Meta directory is incomplete.')
  return { run: first.run, rows }
}

export async function listRatingMembers(guild) {
  const members = []; let after
  for (let page = 0; page < 50; page++) {
    const batch = [...(await guild.members.list({ limit: 1000, after, cache: false })).values()]
    members.push(...batch.filter(m => !m.user.bot))
    if (batch.length < 1000) return members
    const next = batch.at(-1)?.id
    if (!next || next === after) break
    after = next
  }
  throw Error('Complete Discord membership could not be loaded.')
}

// Exact unique aliases only; no substrings, similarity scores, or timezone stripping.
export function matchRatingMembers(members, players, links = {}, {conflictKeys=new Set(),conflictIds=new Set()}={}) {
  const result = new Map(), unresolved = []
  for (const player of players) {
    const key = ratingKey(player.player), explicit = links[key]?.userId
    if(conflictKeys.has(key)){unresolved.push({player:player.player,reason:'Conflicting confirmed Discord links'});continue}
    const aliases = new Set([player.player, player.displayName].filter(Boolean).map(ratingKey))
    const found = explicit ? members.filter(m => m.id === explicit) : members.filter(m =>
      [m.user.username, m.user.globalName, m.displayName].some(value => value && aliases.has(ratingKey(value))))
    if (found.length === 1&&!conflictIds.has(found[0].id)) result.set(key, found[0])
    else unresolved.push({ player: player.player, reason: found.length ? 'Ambiguous Discord name' : 'No Discord match' })
  }
  // Two portal identities cannot silently share one Discord account.
  const ids = new Map()
  for (const [key, member] of result) ids.set(member.id, [...(ids.get(member.id) || []), key])
  for (const keys of ids.values()) if (keys.length > 1) for (const key of keys) {
    result.delete(key); unresolved.push({ player: key, reason: 'Discord account matches multiple Portal players' })
  }
  return { matches: result, unresolved }
}

export async function syncRatingRoles(guild, assignments, state, save) {
  const me = guild.members.me || await guild.members.fetchMe()
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) throw Error('LLH needs Manage Roles to assign rating bands.')
  const roles = await guild.roles.fetch()
  state.ratingRoles ||= {}
  const report = { changed: 0, unchanged: 0, failed: [] }
  for (const { member, source, rating } of assignments) {
    const name = `${source === 'portal' ? 'Portal ELO' : 'Meta Rating'} ${rating === null ? 'Unrated' : ratingBand(rating)}`
    let id = state.ratingRoles[name], role = id && roles.get(id)
    if (!role) {
      const existing = [...roles.values()].filter(r => r.name === name)
      if (existing.length > 1) { report.failed.push({ source, member: member.displayName, reason: 'Duplicate rating roles' }); continue }
      role = existing[0]
      if (!role) { role = await guild.roles.create({ name, permissions: [], hoist: false, mentionable: false, reason: 'Lobo requested separate Meta and Portal rating roles.' }); roles.set(role.id, role) }
      id = role.id; state.ratingRoles[name] = id; await save(state)
    }
    if (role.managed || role.permissions.bitfield !== 0n || !role.editable || role.name !== name) { report.failed.push({ source, member: member.displayName, reason: 'Rating role permissions or hierarchy need attention' }); continue }
    const prefix = source === 'portal' ? 'Portal ELO ' : 'Meta Rating '
    const old = Object.entries(state.ratingRoles).filter(([n, roleId]) => n.startsWith(prefix) && roleId !== id && member.roles.cache.has(roleId)).map(([, roleId]) => roleId)
    try {
      if (!member.roles.cache.has(id)) {
        const updated = await member.roles.add(role, 'Update player rating band')
        if (!updated.roles.cache.has(id)) throw Error('Role assignment could not be verified.')
        report.changed++
      } else report.unchanged++
      // Add the replacement first, and modify only the tracked rating roles.
      for (const oldId of old) {
        const oldRole = roles.get(oldId)
        if (!oldRole || oldRole.managed || oldRole.permissions.bitfield !== 0n || !oldRole.editable || !oldRole.name.startsWith(prefix)) throw Error('Old rating role requires attention.')
        const updated = await member.roles.remove(oldId, 'Replace previous player rating band')
        if (updated.roles.cache.has(oldId)) throw Error('Old rating role removal could not be verified.')
      }
    } catch { report.failed.push({ source, member: member.displayName, reason: 'Discord role update failed' }) }
  }
  return report
}

export const RATINGS_COMMAND = { name: 'ratings', description: 'Manage Portal ELO and Infinity the Meta rating roles', dmPermission: false,
  defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(), options: [
    { name: 'validation', description: 'Private commissioner validation dashboard', type: Type.Subcommand },
    { name: 'status', description: 'Download sync results and unmatched players', type: Type.Subcommand },
    { name: 'sync', description: 'Refresh ratings and Discord roles now', type: Type.Subcommand },
    { name: 'link', description: 'Confirm a Portal player and optional Meta profile for an account', type: Type.Subcommand, options: [
      { name: 'account', description: 'The Discord member', type: Type.User, required: true },
      { name: 'player', description: 'Exact Portal player name', type: Type.String, required: true },
      { name: 'meta_id', description: 'Infinity the Meta profile person ID (pin:...)', type: Type.String },
    ] },
  ] }

export const ELO_COMMAND = { name: 'elo', description: 'See your Portal ELO, Meta rating, and the leaderboard', dmPermission: false,
  options: [{ name: 'player', description: 'Look up another server member', type: Type.User, required: false }] }

export function eloCommandReply({ projection, portalPlayer, metaPlayer, name }) {
  const portal = projection?.leaderboard.find(p => ratingKey(p.player) === ratingKey(portalPlayer))
  const safeName = String(name || 'Player').replace(/[\r\n<>@`*_]/g, ' ').slice(0,80)
  const lines = [`**${safeName} — player ratings**`]
  lines.push(portal ? `Portal ELO: **${portal.elo}** · #${portal.rank} · ${portal.games} games · ${portal.provisional ? 'Provisional' : 'Established'}`
    : portalPlayer ? 'Portal ELO: **Unrated** — no completed Portal games yet.' : 'Portal ELO: no confirmed Portal account match. Ask Lobo to link your account.')
  if (portal?.inactivity) {
    const idle = portal.inactivity
    lines.push(`Activity: **${idle.inactive ? 'Inactive' : 'Active'}** · last rated game ${portal.lastPlayed} (${idle.inactiveDays} days ago)`)
    if (idle.amount > 0) lines.push(`Inactivity decay since last game: **−${idle.amount.toFixed(2)} ELO**${idle.inactive ? ' · 1500 decay floor reached' : ` · ${idle.dailyRate.toFixed(2)} per day`}`)
    else if (!idle.inactive && idle.dailyRate > 0) lines.push(`Inactivity decay starts ${idle.startsOn} if no rated game is completed.`)
  }
  lines.push(metaPlayer ? `Infinity the Meta: **${Math.round(metaPlayer.rating)}** (Glicko-2)` : 'Infinity the Meta: no unique profile match is available yet.')
  if (projection?.leaderboard.length) lines.push('', '**Portal top five**', ...projection.leaderboard.slice(0,5).map(p => `${p.rank}. ${String(p.displayName || p.player).replace(/[\r\n<>@`*_]/g,' ').slice(0,80)} — **${p.elo}**${p.provisional ? ' · provisional' : ''}${p.inactivity?.inactive ? ' · inactive' : ''}`))
  lines.push('', 'Rating-band roles appear on member profiles. Portal and Meta ratings are separate.')
  return { content: lines.join('\n'), allowedMentions: { parse: [], repliedUser: false }, components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Open the ELO leaderboard', url: 'https://lobo-infinity-portal.vercel.app/elo' }] }] }
}

export function createPlayerRatings({ validationReport, store = createTop40Store(join(process.env.RAILWAY_VOLUME_MOUNT_PATH || '/data','player-ratings.json')),
  linkedPlayers = async () => [], repairAuroraMention = null, campaignGames = async () => [], loadSnapshot = loadRatingSnapshot, loadMeta = loadMetaRatings, now = () => new Date(), logger = console } = {}) {
  const profiles=privateProfiles(join(process.env.RAILWAY_VOLUME_MOUNT_PATH || '/data','private-player-codes.json'))
  const owner=()=>process.env.LLR_COMMISSIONER_ID || guild?.ownerId
  let directory=[], lastMeta
  const monitor=snapshotMonitor({logger})
  let guild, running, timer, validationData, projection, report = { status: 'starting' }, meta, metaAt = 0, dataIssue = true, linking = false
  let portalAccounts = new Map(), metaAccounts = new Map()
  async function tick() {
    if (running) return running
    if (linking) return
    let published = false
    running = (async () => {
      const state = await store.read(), snapshot = await loadSnapshot()
      directory=snapshot.players
      const confirmed = await linkedPlayers()
      const identities=verifiedPortalIdentities(snapshot.players,state.links,confirmed),links=identities.links
      const canonical = new Map(Object.entries(links).map(([name, p]) => [p.userId, snapshot.players.find(v => ratingKey(v.player) === name)?.player]))
      const campaign = (await campaignGames()).map(g => ({ ...g, playerA: { ...g.playerA, name: canonical.get(g.playerA.id) || g.playerA.name }, playerB: { ...g.playerB, name: canonical.get(g.playerB.id) || g.playerB.name } }))
      const calculatedAt = now()
      const freshness=monitor(snapshot,+calculatedAt)
      const elo = calculatePortalElo([...snapshot.games, ...campaignEloGames(campaign, snapshot.players)], { asOf: calculatedAt })
      const names = new Map(snapshot.players.map(p => [ratingKey(p.player), p.displayName]))
      elo.leaderboard.forEach(p => { p.displayName = names.get(ratingKey(p.player)) || p.displayName })
      projection = { ...elo, ...lastMeta, snapshotId: snapshot.snapshotId, sourceCutoff: snapshot.sourceCutoff, generatedAt: new Date(calculatedAt).toISOString() }
      const people = new Map(snapshot.players.map(p => [ratingKey(p.player), 1500]))
      for (const p of elo.leaderboard) people.set(ratingKey(p.player), p.rating)
      const results = new Map(snapshot.games.map(g => ['portal:' + g.id, g]))
      for (const g of campaignEloGames(campaign, snapshot.players)) results.set(g.id, { ...g, eventId: 'Aurora VII', mission: campaign.find(c => 'aurora:' + c.id === g.id)?.mission })
      validationData = { people, results, time: +calculatedAt, cutoff: freshness.cutoff, originalCutoff:snapshot.sourceCutoff, snapshot: snapshot.snapshotId }
      dataIssue = false
      published = true
      const members = await listRatingMembers(guild)
      const roster = [...snapshot.players, ...elo.leaderboard.filter(p => !snapshot.players.some(v => ratingKey(v.player) === ratingKey(p.player)))]
      const matched = matchRatingMembers(members, roster, links, identities)
      portalAccounts = new Map([...matched.matches].map(([player, member]) => [member.id, player]))
      const assignments = elo.leaderboard.flatMap(p => { const member = matched.matches.get(ratingKey(p.player)); return member ? [{ member, source: 'portal', rating: p.rating }] : [] })
      const rated = new Set(elo.leaderboard.map(p => ratingKey(p.player)))
      for (const [name, member] of matched.matches) if (!rated.has(name)) assignments.push({ member, source: 'portal', rating: null })
      let metaIssue = ''
      if (!meta || Date.now() - metaAt > 3600000) {
        try { meta = await loadMeta(); metaAt = Date.now() }
        catch { metaIssue = 'Infinity the Meta import failed; existing Meta roles were preserved.' }
      }
      const profileMatches = meta ? matchProfiles(roster,meta,state.links) : null
      if (profileMatches) { lastMeta={metaRatings:profileMatches.resolved,metaCutoff:meta.run?.closed_week_cutoff,metaStale:Boolean(metaIssue)}; projection={...projection,...lastMeta} }
      const metaUnmatched = []
      const metaCandidates = []
      if (meta && !metaIssue) for (const member of members) {
        const explicit = Object.values(state.links).find(p => p.userId === member.id)?.metaId
        const portalNames = [...matched.matches].filter(([, m]) => m.id === member.id).map(([name]) => name)
        const aliases = new Set([member.user.username, member.user.globalName, member.displayName, ...portalNames].filter(Boolean).map(ratingKey))
        const found = meta.rows.filter(p => explicit ? p.person_id === explicit : aliases.has(ratingKey(p.name)))
        if (found.length === 1) metaCandidates.push({ member, source: 'meta', rating: found[0].rating, personId: found[0].person_id })
        else metaUnmatched.push({ member: member.displayName, reason: found.length ? 'Ambiguous Meta profile' : 'No Meta profile match' })
      }
      for (const candidate of metaCandidates) {
        if (metaCandidates.filter(p => p.personId === candidate.personId).length === 1) assignments.push(candidate)
        else metaUnmatched.push({ member: candidate.member.displayName, reason: 'Meta profile matches multiple Discord accounts' })
      }
      if (meta && !metaIssue) metaAccounts = new Map(metaCandidates.filter(candidate => metaCandidates.filter(p => p.personId === candidate.personId).length === 1).map(candidate => [candidate.member.id, {rating:candidate.rating}]))
      const sync = await syncRatingRoles(guild, assignments, state, s => store.write(s))
      report = { status: freshness.stale || metaIssue || sync.failed.length ? 'attention' : 'current', snapshotId: snapshot.snapshotId, updatedAt: projection.generatedAt,
        portalPlayers: elo.leaderboard.length, portalGames: elo.gameCount, portalMatched: matched.matches.size,
        metaMatched: assignments.filter(a => a.source === 'meta').length, metaCutoff: meta?.run.closed_week_cutoff,
        metaIssue, profileReview:profileMatches?.review, portalUnmatched: matched.unresolved, metaUnmatched, ...sync }
      logger.info?.(`Player rating sync: ${JSON.stringify({ status: report.status, portalGames: report.portalGames, portalMatched: report.portalMatched, metaMatched: report.metaMatched, failed: sync.failed.length })}`)
    })().catch(error => { if (!published) dataIssue = true; report = { ...report, status: dataIssue ? 'unavailable' : 'attention', issue: error.message }; logger.error?.(`Player rating sync: ${error.message}`) }).finally(() => { running = null })
    return running
  }
  async function confirmedIdentities(){
    if(linking||dataIssue||!directory.length)return null
    return verifiedPortalIdentities(directory,(await store.read()).links,await linkedPlayers())
  }
  async function communityStatus(id){
    if(!validId(id))return {status:'signed-out'}
    const identities=await confirmedIdentities()
    if(identities?.confirmed.some(p=>p.userId===id)||id===owner())return {status:'linked'}
    const state=await store.read()
    const prior=Object.values(state.links).find(link=>link.userId===id)
    if(identities&&prior?.source==='discord-community-signup'&&(!identities.conflictIds.has(id)||!directory.some(p=>communityKey(p.player)===communityKey(prior.playerName))))return {status:'syncing'}
    if(communityEnrollment(state,id))return {status:'enrolled'}
    if(!identities)return {status:'unavailable'}
    // Even a legacy/conflicting profile can enroll from its authenticated ID.
    // Do not ask the Commissioner to approve enrollment.
    return {status:'ready'}
  }
  async function communityRegister(id,input){
    const valid=validateCommunitySignup(id,input)
    if(!valid)return {status:'invalid'}
    if(!guild||dataIssue||!directory.length||linking)return {status:'unavailable'}
    linking=true
    try{
      if(running)await running
      if(dataIssue||!directory.length)return {status:'unavailable'}
      const state=await store.read(), registrations=await linkedPlayers()
      const identities=verifiedPortalIdentities(directory,state.links,registrations)
      if(identities.confirmed.some(p=>p.userId===id)||id===owner())return {status:'linked'}
      const prior=Object.entries(state.links).find(([,link])=>link.userId===id)
      if(prior&&prior[1].source==='discord-community-signup'&&communityKey(prior[0])===communityKey(valid.player)&&!communityConflict({id,player:valid.player,links:state.links,registrations}))return {status:'syncing'}
      async function enroll(){
        // No code or unverified player-name mapping is persisted here.
        // Existing links and player records stay untouched.
        const result=enrollCommunityAccount(state,id)
        await store.write(state)
        return result
      }
      if(identities.conflictIds.has(id)||communityConflict({id,player:valid.player,links:state.links,registrations}))return await enroll()
      const key=ratingKey(valid.player),existingSnapshot=directory.some(p=>communityKey(p.player)===communityKey(valid.player)||communityKey(p.displayName)===communityKey(valid.player))
      // Historical player ownership needs stronger evidence than a name and
      // a short ITS identifier. Enrollment succeeds separately.
      // Still ask the backend: a durable receipt for this exact account
      // may exist after an interrupted signup. The backend never claims a
      // pre-existing player without that receipt.
      const result=await profiles.claimNew(valid.player,valid.code,()=>requestCommunityRegistration({...valid,existingSnapshot}))
      if(result.status==='review')return await enroll()
      if(communityConflict({id,player:result.player,links:state.links,registrations}))return await enroll()
      // Only a durable, idempotent backend creation receipt can authorize
      // adding a new link. Never overwrite a confirmed link or private code.
      state.links[key]={...(Object.hasOwn(state.links,key)?state.links[key]:{}),userId:id,playerName:result.player,confirmedAt:new Date().toISOString(),source:'discord-community-signup'}
      enrollCommunityAccount(state,id)
      await store.write(state)
      return {status:'syncing'}
    }catch{return {status:'unavailable'}}
    finally{linking=false}
  }
  return { tick, summary: () => report, communityStatus, communityRegister,
    async hasCommunityEnrollment(id){
      if(!guild||!validId(id))return false
      try{return Boolean(communityEnrollment(await store.read(),id))}catch{return false}
    },
    async communityReviewRequests(id){
      if(id!==owner())throw Error('Commissioner account required.')
      const state=await store.read()
      return Object.entries(state.communityReviews||{}).map(([account,r])=>({account,player:r.player,requestedAt:r.requestedAt}))
    },
    async confirmedExchangePlayers(guildId,{requireReady=false}={}){
      if(guildId!==AURORA_DISCORD_GUILD_ID)return []
      const identities=await confirmedIdentities()
      if(requireReady&&!identities)throw Error('Profile verification unavailable.')
      return identities?.confirmed||[]
    },
    async auditProfileLinks(id,expected){
      if(id!==owner())throw Error('Commissioner account required.')
      if(linking||dataIssue||!directory.length)throw Error('Profile verification unavailable.')
      const players=directory, snapshotId=projection?.snapshotId, explicit=(await store.read()).links, registrations=await linkedPlayers()
      if(linking||dataIssue||directory!==players||projection?.snapshotId!==snapshotId)throw Error('Profile verification unavailable.')
      const identities=verifiedPortalIdentities(players,explicit,registrations)
      const results=auditVerifiedPortalIdentities(players,identities,expected)
      if(results.length===1&&results[0].status==='conflict')results[0].details=explainProfileConflict(players,explicit,registrations,expected[0])
      return {snapshotId,results}
    },
    async isVerifiedPlayer(id) {
      if (!guild || !validId(id)) return false
      if (id === owner()) return true
      try{return (await confirmedIdentities())?.confirmed.filter(p=>p.userId===id).length===1}catch{return false}
    },
    async privateCode(body) {
      if (!guild || dataIssue || linking || typeof body?.token!=='string' || body.token.length!==24) return null
      const identities=await confirmedIdentities()
      if(!identities)return null
      return profiles.run(body,directory,identities.explicit,owner())
    },
    publicSummary: () => Object.fromEntries(['status','updatedAt','snapshotId','portalPlayers','portalGames','portalMatched','metaMatched','metaCutoff'].map(key => [key, report[key]])),
    validationContext: () => dataIssue ? null : validationData,
    publicProjection: () => { if (!projection || dataIssue) throw Error('Player ratings are temporarily unavailable.'); return projection },
    async start(client) {
      guild = client.guilds.cache.get(AURORA_DISCORD_GUILD_ID)
      if (!guild) throw Error('Lobo Discord is not connected.')
      await profiles.initialize().catch(()=>logger.error?.('Private player code initialization unavailable.'))
      const commands = await guild.commands.fetch(), existing = commands.find(c => c.name === 'ratings')
      if (existing) await existing.edit(RATINGS_COMMAND); else await guild.commands.create(RATINGS_COMMAND)
      const elo = commands.find(c => c.name === 'elo')
      if (elo) await elo.edit({ ...ELO_COMMAND, defaultMemberPermissions: null }); else await guild.commands.create(ELO_COMMAND)
      void tick(); timer = setInterval(() => void tick(), 60000); timer.unref()
    },
    stop() { clearInterval(timer) },
    async handler(interaction) {
      if (interaction.isChatInputCommand?.() && interaction.commandName === 'elo') {
        if (interaction.guildId !== AURORA_DISCORD_GUILD_ID) { await interaction.reply({content:'Use /elo in the Lobo server.',ephemeral:true}); return true }
        await interaction.deferReply({ephemeral:true})
        if (!projection || dataIssue) { await interaction.editReply({content:'Ratings are starting or temporarily unavailable. Try again shortly.'}); return true }
        const account = interaction.options.getUser('player') || interaction.user
        const member = interaction.options.getMember?.('player') || (account.id === interaction.user.id ? interaction.member : null)
        const reply = eloCommandReply({projection,portalPlayer:portalAccounts.get(account.id),metaPlayer:metaAccounts.get(account.id),name:member?.displayName || account.globalName || account.username})
        if (account.id===interaction.user.id) {
          const identities=await confirmedIdentities().catch(()=>null)
          const ticket=identities&&profiles.issue(account.id,account.id===owner(),identities.explicit)
          reply.content+=ticket ? '\nPrivate Portal profile key (5 min, one use)  `'+ticket+'`\nKeep this key private.' : '\nTo manage your Corvus Belli code, ask Lobo to confirm your Discord link.'
        }
        await interaction.editReply(reply)
        return true
      }
      if (!interaction.isChatInputCommand?.() || interaction.commandName !== 'ratings') return false
      if (interaction.guildId !== AURORA_DISCORD_GUILD_ID || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) { await interaction.reply({ content: 'Manage Server is required.', ephemeral: true }); return true }
      await interaction.deferReply({ ephemeral: true })
      try {
        const action = interaction.options.getSubcommand()
        if (action === 'validation') {
          const owner = process.env.LLR_COMMISSIONER_ID || interaction.guild?.ownerId
          if (!owner || interaction.user.id !== owner || !validationReport) {
            await interaction.editReply({ content: 'This dashboard is private to the commissioner.' })
            return true
          }
          const response = await validationReport().catch(() => ({ content: 'Private dashboard unavailable.' }))
          await interaction.editReply(response)
          return true
        }
        if (action === 'link') {
          if(interaction.user.id!==owner())throw Error('Only the Commissioner can confirm a private profile link.')
          linking = true
          // Serialize links with the sync so a background write cannot overwrite them.
          if (running) await running
          const account = interaction.options.getUser('account', true), player = interaction.options.getString('player', true).trim()
          const snapshot = await loadSnapshot(), p = snapshot.players.find(p => ratingKey(p.player) === ratingKey(player))
          if (!p || !account || account.bot || !validId(account.id)) throw Error('Choose a Portal player and a human Discord account.')
          const metaId = interaction.options.getString('meta_id')?.trim()
          if (metaId && !meta?.rows.some(p => p.person_id === metaId)) throw Error('Choose a profile ID from the imported Infinity the Meta directory.')
          const state = await store.read()
          if (Object.entries(state.links).some(([key, link]) => key !== ratingKey(p.player) && link.userId === account.id)) throw Error('That Discord account is linked to another Portal player.')
          if(state.links[ratingKey(p.player)]?.userId&&state.links[ratingKey(p.player)].userId!==account.id)throw Error('This player is already linked to another Discord account. Do not transfer ownership without separate recovery proof.')
          // Linking an account without a new Meta selection must preserve the existing rating pin.
          const priorMetaId=state.links[ratingKey(p.player)]?.metaId
          const selectedMetaId=metaId||priorMetaId
          const proposed={...state.links,[ratingKey(p.player)]:{userId:account.id,playerName:p.player,...(selectedMetaId?{metaId:selectedMetaId}:{}),confirmedAt:new Date().toISOString()}}
          let registrations=await linkedPlayers()
          let identities=verifiedPortalIdentities(snapshot.players,proposed,registrations)
          if(identities.explicit[ratingKey(p.player)]?.userId!==account.id&&interaction.options.getBoolean?.('repair_aurora_mention')===true&&repairAuroraMention){
            const plan=planAuroraMentionRepair(snapshot.players,proposed,registrations,{player:p.player,account:account.id})
            if(plan){
              await repairAuroraMention(plan)
              registrations=await linkedPlayers()
              identities=verifiedPortalIdentities(snapshot.players,proposed,registrations)
            }
          }
          if(identities.explicit[ratingKey(p.player)]?.userId!==account.id)throw Error('This conflicts with an existing confirmed registration or Portal link. Resolve the conflicting links first.')
          state.links=proposed
          if(state.communityReviews)delete state.communityReviews[account.id]
          await store.write(state)
          linking = false
        }
        if (action !== 'status') await tick()
        await interaction.editReply({ content: `Ratings: ${report.status}. Portal ${report.portalMatched || 0} matched; Meta ${report.metaMatched || 0} matched.`, files: [{ attachment: Buffer.from(JSON.stringify(report, null, 2)), name: 'rating-sync-report.json' }] })
      } catch (error) { await interaction.editReply({ content: error.message }) }
      finally { linking = false }
      return true
    },
  }
}
