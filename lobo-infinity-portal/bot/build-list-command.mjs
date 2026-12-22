import { buildOffThread } from './build-search-worker.mjs'
import { capabilityLine } from './llr/calibration.mjs'
import { RESPONSE_DETAILS } from './response-details.mjs'
import { createInfListResponse } from './inf-list-command.mjs'
import { assessGeneratedListClassifieds } from './generated-list-classifieds.mjs'
import { ApplicationCommandOptionType } from 'discord.js'
import { resolve } from 'node:path'
import { readArtifact } from '../scripts/benchmark-artifacts.mjs'
import { CANONICAL_MISSIONS } from '../src/config/missions.ts'
import { LIVE_ROSTER_UNIT_SLUGS } from './official-army-rosters.mjs'
import { loadGunfighterBenchmarkCatalog } from './gunfighter-catalog-store.mjs'
import { loadAroBenchmarkCatalog } from './aro-catalog-store.mjs'
import { loadCloseCombatCatalog } from './close-combat-catalog-store.mjs'
import { loadMobilityCatalog } from './mobility-catalog-store.mjs'
import { calculate } from './llr/run.mjs'
import { plans } from './llr/missions.mjs'
import { prioritizeEconomy, rosterDistance, availableProfiles, ListBuilderError, rosterConnections,
  resolveRequiredProfile } from './build-list-generator.mjs'
import { loadTeamTypeEvidence } from './build-list-team-evidence.mjs'

export const BUILD_LIST_COMMAND = 'build-list'
export const BUILD_LIST_FACTION_OPTION = 'faction'
export const BUILD_LIST_MISSION_OPTION = 'mission'
export const BUILD_LIST_MUST_INCLUDE_OPTION = 'must-include'
export const BUILD_LIST_EXTRA_MODEL_OPTIONS = Object.freeze(['model-2', 'model-3', 'model-4', 'model-5'])
export const BUILD_LIST_COMMAND_DEFINITION = Object.freeze({
  name: BUILD_LIST_COMMAND,
  description: 'Build legal Infinity Army lists for a faction and mission',
  options: [
    { name: BUILD_LIST_FACTION_OPTION, description: 'Start typing a faction or sectorial, then select it', required: true, type: ApplicationCommandOptionType.String, autocomplete: true },
    { name: BUILD_LIST_MISSION_OPTION, description: 'Choose All Comers or start typing a mission', required: true, type: ApplicationCommandOptionType.String, autocomplete: true },
    { name: BUILD_LIST_MUST_INCLUDE_OPTION, description: 'Model 1: start typing to select (commas also work)', required: false, type: ApplicationCommandOptionType.String, autocomplete: true },
    ...BUILD_LIST_EXTRA_MODEL_OPTIONS.map((name, index) => ({
      name, description: `Model ${index + 2}: start typing to select`, required: false,
      type: ApplicationCommandOptionType.String, autocomplete: true,
    })),
    { name: 'partial-list', description: 'Paste an Infinity Army code or list URL to keep these profiles and combat groups', type: ApplicationCommandOptionType.String, required: false, max_length: 3000 },
    { name: 'points', description: 'Army points (default: 300)', required: false, type: ApplicationCommandOptionType.Integer,
      choices: [100, 150, 200, 250, 300, 350, 400].map(value => ({ name: String(value), value })) },
  ],
})

const cache = new Map()
let bundledSourcePromise = null
const cacheAge = 20 * 60 * 1000
const headers = { accept: 'application/json, text/plain, */*', origin: 'https://infinityuniverse.com', referer: 'https://infinityuniverse.com/' }
const normalize = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

export async function getCurrentArmySource(factionName, fetchImpl = fetch) {
  const metadata = await cachedJson('metadata', 'https://api.corvusbelli.com/army/infinity/en/metadata', fetchImpl)
  const query = normalize(factionName)
  if (!query || query.length > 70) throw new ListBuilderError('Enter a faction or sectorial name.')
  const candidates = (metadata.factions || []).filter(item => String(item.id) === String(factionName).trim() || normalize(item.slug) === query || normalize(item.name) === query)
  const broad = candidates.length ? candidates : (metadata.factions || []).filter(item => normalize(item.slug).includes(query) || normalize(item.name).includes(query))
  if (broad.length !== 1) throw new ListBuilderError(broad.length ? 'That faction name matches several armies; use the sectorial name.' : `Unknown faction: ${factionName}.`)
  const faction = broad[0]
  if (!LIVE_ROSTER_UNIT_SLUGS.has(Number(faction.id))) throw new ListBuilderError('That faction has no verified Army roster yet.')
  const payload = await cachedJson(`units:${faction.id}`, `https://api.corvusbelli.com/army/units/en/${faction.id}`, fetchImpl)
  if (!Array.isArray(payload?.units)) throw new ListBuilderError('Current Army unit data are unavailable.')
  if (payload.fireteamChart && !Array.isArray(payload.fireteamChart.teams)) throw new ListBuilderError('Current Army Fireteam data are unavailable.')
  return { faction, metadata, payload: payload.fireteamChart ? payload : { ...payload, fireteamChart: { teams: [], spec: {} } } }
}

async function loadBundledSource() {
  bundledSourcePromise ||= readArtifact(resolve(import.meta.dirname, '..', 'data', 'infinity-army', 'benchmark-official-source.json.gz.b64'))
  return bundledSourcePromise
}

async function loadBundledFactions() {
  return (await loadBundledSource()).metadata.factions
}

export async function searchBuildListFactions(query, loadFactions = loadBundledFactions) {
  const needle = normalize(query)
  return (await loadFactions())
    .filter(faction => LIVE_ROSTER_UNIT_SLUGS.has(Number(faction.id)))
    .filter(faction => !needle || normalize(faction.slug).includes(needle) || normalize(faction.name).includes(needle))
    .sort((a, b) => {
      const rank = faction => !needle || normalize(faction.slug).startsWith(needle) ? 0 : normalize(faction.name).startsWith(needle) ? 1 : 2
      return rank(a) - rank(b) || a.name.localeCompare(b.name)
    })
    .slice(0, 25)
    .map(faction => ({ name: String(faction.name).slice(0, 100), value: String(faction.id) }))
}

export function searchBuildListMissions(query) {
  const needle = normalize(query)
  return ['All Comers', ...CANONICAL_MISSIONS].filter(mission => !needle || normalize(mission).includes(needle))
    .slice(0, 25).map(mission => ({ name: mission, value: mission }))
}

export async function searchBuildListUnits(query, factionName, loadSource = loadBundledSource) {
  const source = await loadSource()
  const factionQuery = normalize(factionName)
  const factions = (source.metadata.factions || []).filter(item =>
    LIVE_ROSTER_UNIT_SLUGS.has(Number(item.id))
    && (String(item.id) === String(factionName).trim() || normalize(item.slug) === factionQuery || normalize(item.name) === factionQuery))
  if (factions.length !== 1) return []
  const faction = factions[0]
  const payload = source.payloads.find(item => item.url?.endsWith(`/units/en/${faction.id}`))
  if (!payload) return []
  const profiles = availableProfiles({ payload: payload.fireteamChart ? payload
    : { ...payload, fireteamChart: { teams: [], spec: {} } }, metadata: source.metadata,
    sectorialId: Number(faction.id), rosterSlugs: LIVE_ROSTER_UNIT_SLUGS.get(Number(faction.id)) })
  const availableUnitIds = new Set(profiles.map(profile => profile.unitId))
  const parts = String(query || '').split(',')
  const selected = parts.slice(0, -1).map(part => part.trim()).filter(Boolean)
  const selectedUnitIds = new Set(selected.map(value => resolveRequiredProfile(profiles, value)?.unitId).filter(Boolean))
  const needle = normalize(parts.at(-1))
  return payload.units.filter(unit => availableUnitIds.has(Number(unit.id)))
    .map(unit => {
      const unitProfiles = profiles.filter(profile => profile.unitId === Number(unit.id))
      const base = (unit.profileGroups || []).find(group => Number(group.id) === 1)
      const alias = base?.options?.[0]?.name || unitProfiles[0].optionName
      const value = [alias, unit.isc || unit.name, unit.slug].find(candidate => candidate && !candidate.includes(',')
        && resolveRequiredProfile(profiles, candidate)?.unitId === Number(unit.id)) || unit.slug
      return { name: `${alias} · ${unit.isc || unit.name}`.slice(0, 100), value, unit }
    })
    .filter(item => !needle || [item.value, item.unit.slug, item.unit.isc, item.unit.name].some(value => normalize(value).includes(needle)))
    .filter(item => !selectedUnitIds.has(Number(item.unit.id)))
    .map(({ name, value }) => ({ name, value: [...selected, value].join(', ') }))
    .filter(item => item.value.length <= 100)
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 25)
}

export function createBuildListAutocompleteHandler({ searchFaction = searchBuildListFactions,
  searchMission = searchBuildListMissions, searchUnit = searchBuildListUnits, logger = console } = {}) {
  return async interaction => {
    if (!interaction?.isAutocomplete?.() || interaction.commandName !== BUILD_LIST_COMMAND) return false
    try {
      const focused = interaction.options.getFocused(true)
      if (focused.name === BUILD_LIST_FACTION_OPTION) await interaction.respond(await searchFaction(focused.value))
      else if (focused.name === BUILD_LIST_MISSION_OPTION) await interaction.respond(await searchMission(focused.value))
      else if (focused.name === BUILD_LIST_MUST_INCLUDE_OPTION || BUILD_LIST_EXTRA_MODEL_OPTIONS.includes(focused.name)) {
        await interaction.respond(await searchUnit(focused.value, interaction.options.getString(BUILD_LIST_FACTION_OPTION)))
      }
      else return false
    }
    catch (error) {
      logger.error?.('Army list autocomplete failed:', error)
      try { await interaction.respond([]) } catch {}
    }
    return true
  }
}

async function cachedJson(key, url, fetchImpl) {
  const entry = cache.get(key)
  if (fetchImpl === fetch && entry && Date.now() - entry.at < cacheAge) return entry.value
  let response
  try { response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(15_000) }) }
  catch { throw new ListBuilderError('Infinity Army is unavailable right now. Try again shortly.') }
  if (!response.ok) throw new ListBuilderError('Infinity Army is unavailable right now. Try again shortly.')
  let value
  try { value = await response.json() }
  catch { throw new ListBuilderError('Infinity Army returned invalid profile data.') }
  if (fetchImpl === fetch) cache.set(key, { at: Date.now(), value })
  return value
}

export function selectMissionBuilds(candidates, ratings) {
  const ranked = candidates.flatMap((list,i) => {
    const r = ratings[i]
    return Number.isFinite(r?.rating) ? [{...list, rating:r.rating, rawRating:r.rawRating, capability:r.capability, rawCapability:r.rawCapability, branches:r.branches, fireteams:r.teams}] : []
  }).sort((a,b)=>b.rating-a.rating || (b.rawRating??0)-(a.rawRating??0) || b.capability-a.capability || b.score-a.score)
  if (!ranked.length) return []
  const preferred = prioritizeEconomy(ranked, 300, x => Math.round(x.rating * 100), 500)
  const first = preferred[0]
  const next = preferred.find(x=>rosterDistance(first.profiles,x.profiles) >= 0.15)
  if (next && Math.round(first.rating*100)-Math.round(next.rating*100)<=500) return [first,next]
  first.varietyNotes = [next ? 'Closest distinct alternative scored '+next.rating.toFixed(2)+'/100, more than five mission rating points behind.' : 'No other distinct rated roster found.']
  return [first]
}

export async function webChoices() {
  const factions = (await loadBundledFactions()).filter(f => LIVE_ROSTER_UNIT_SLUGS.has(Number(f.id)))
    .map(f => ({id:String(f.id),name:f.name})).sort((a,b)=>a.name.localeCompare(b.name))
  return { factions, missions:['All Comers', ...CANONICAL_MISSIONS] }
}
export async function generateListChoices({ faction, mission, partialList = '', mustInclude = '', points = 300,
  render, getSource = getCurrentArmySource, getCatalog = loadGunfighterBenchmarkCatalog,
  getAroCatalog = loadAroBenchmarkCatalog, getCloseCombatCatalog = loadCloseCombatCatalog,
  getMobilityCatalog = loadMobilityCatalog,
  getTeamEvidence = async () => loadTeamTypeEvidence(await loadBundledSource()) } = {}) {
  const all = normalize(mission) === 'all comers'
  if (all) mission = 'All Comers'
  const source = await getSource(faction)
  const [gunfighterCatalog, aroCatalog, closeCombatCatalog, mobilityCatalog, teamTypeEvidence] = await Promise.all([
    getCatalog(), getAroCatalog(), getCloseCombatCatalog(), getMobilityCatalog(), getTeamEvidence(),
  ])
  const chart = plans.find(p=>normalize(p[1].split(' · ')[0])===normalize(mission))
  const rated = points===300 && (all || !!chart)
  const candidates = await buildOffThread({ ...source, sectorialId: Number(source.faction.id),
    rosterSlugs: LIVE_ROSTER_UNIT_SLUGS.get(Number(source.faction.id)), gunfighterCatalog,
    aroCatalog, closeCombatCatalog, mobilityCatalog,
    mission, partialList, mustInclude: (Array.isArray(mustInclude) ? mustInclude : [mustInclude])
      .flatMap(value => String(value).split(',').map(name => name.trim()).filter(Boolean)), points, teamTypeEvidence, count: 2, allCandidates:rated })
  let lists=[]
  if (rated) {
    const ratings=await calculate(candidates.map(c=>c.code),{mission:all ? 'All Comers' : chart[1].split(' · ')[0]})
    lists=selectMissionBuilds(candidates,ratings)
  }
  if (!lists.length) lists=[{...(rated ? prioritizeEconomy(candidates, points, x => x.score, 6)[0] : candidates[0]),varietyNotes:['Mission rating unavailable for this mission, list format or scoring run. Showing one unranked build.']}]
  return {lists,source,all}
}

export async function buildListResponses(input={}) {
  const {render}=input
  const {lists,source,all}=await generateListChoices(input)
  return Promise.all(lists.map(async (list, index) => {
    // Use the same output, controls and per-list detail state as /list analyse.
    // Keep the generated roster available if the external image service fails.
    const fallback = async () => ({
      officialArmyUrl: list.url, legality: list.legality,
      classifiedCoverage: assessGeneratedListClassifieds({ code: list.code, payload: source.payload, metadata: source.metadata }),
      ttsSource: { payload: source.payload, metadata: source.metadata },
    })
    let response
    try {
      response = await createInfListResponse({ armyCode: list.code, render })
    } catch (error) {
      console.warn('Builder image unavailable, using roster data', error.code || error.name)
      response = await createInfListResponse({ armyCode: list.code, render: fallback })
    }
    const initial = response[RESPONSE_DETAILS].initial
    const kept = list.profiles.filter(p => p.locked).length
    const heading = [
      `**Option ${index + 1} · ${list.faction} · ${list.mission}**`,
      list.economy && list.economy.troopers+' troopers · '+list.economy.orders+' orders incl. Lt',
      Number.isFinite(list.rating) && `**Mission rating** ${list.rating.toFixed(2)}/100 global · Raw ${list.rawRating.toFixed(2)}/100` +
        (all ? ` (average of ${list.branches} missions)` : list.branches > 1 ? ' (average across variants)' : ''),
      kept && `Kept ${kept} submitted selections in their original groups.`,
      ...(list.varietyNotes || []),
    ].filter(Boolean).join('\n')
    if (heading.length + initial.content.length < 2000) initial.content = heading + '\n' + initial.content
    Object.assign(response, initial)
    return response
  }))
}

export function formatBuiltList(list, index = 1) {
  const fireteams = list.fireteams.length
    ? list.fireteams.map(team => `• **${team.type} · Level ${team.level}**${team.effect?' · '+team.effect.role+' '+team.effect.score+'/100':''} (${team.name}, Group ${team.combatGroup}): ${team.members.map(name => name.split(' · ')[0]).join(' + ')}${team.level >= 2 ? ' · BS Attack (+1 SD)' : ''}`).join('\n')
    : '• No Fireteam selected for this roster.'
  const quality = list.quality ? [
    `**Combat coverage (global S target; A fallback)** Guns ${list.quality.sGunfighters}/3 S (${list.quality.gunfighters}/3 A+) · ARO ${list.quality.sAro}/3 S (${list.quality.aro}/3 A+) · CC ${list.quality.sCc}/3 S (${list.quality.cc}/3 A+) · Specialists ${list.quality.specialists}${list.quality.specialistTarget ? `/${list.quality.specialistTarget}` : ' (optional)'}`,
    ...[['Guns', list.quality.gunfighterTiers], ['ARO', list.quality.aroTiers], ['CC', list.quality.ccTiers]]
      .map(([role, tiers]) => `**${role} tiers** ${tiers.map(item => `${item.name} ${item.army || '—'}/${item.global || '—'}${item.linked ? ' linked' : ''}`).join(' · ') || 'None'} (army/global)`),
  ].join('\n') : ''
  const ltPlan = list.lieutenantPlan
  const ncoNote = ltPlan?.nco && !ltPlan.lieutenant.strategos && (ltPlan.kind === 'cheap-decoy' || ltPlan.lieutenant.lieutenantOrders > 1)
    ? ` · ${ltPlan.nco.optionName} NCO` : ''
  const leadershipNote = ltPlan?.kind === 'cheap-decoy'
    ? `**Lieutenant plan** ${ltPlan.lieutenant.optionName} + identical non-Lt decoy${ncoNote}`
    : ltPlan?.kind === 'apex-coc'
      ? `**Lieutenant plan** ${ltPlan.lieutenant.optionName} (S gunfighter) + ${ltPlan.partner.optionName} (Chain of Command)${ncoNote}`
      : ltPlan?.kind === 'apex-open'
        ? `**Lieutenant plan** ${ltPlan.lieutenant.optionName} (S gunfighter); Tactical Link reveals the Lt${ncoNote}`
        : ltPlan?.kind?.startsWith('active-')
          ? `**Lieutenant plan** ${ltPlan.lieutenant.optionName} · active combat Lt${ltPlan.partner ? ` + ${ltPlan.partner.optionName} (Chain of Command)` : '; no Chain of Command backup'}`
          : `**Lieutenant plan** ${ltPlan?.lieutenant?.optionName || 'No Lieutenant plan available'}`
  const header = `**Option ${index} · ${list.faction} · ${list.mission}** · ${list.points}/${list.legality.limits.points} pts · ${list.swc}/${list.legality.limits.swc} SWC${list.economy ? ` · ${list.economy.troopers} troopers · ${list.economy.orders} orders incl. Lt` : ''}`
  const missionNote = `**Mission plan** ${list.missionSummary || list.missionPlan?.focus || 'Complete mission objectives'}`
  const rating = Number.isFinite(list.rating) ? '**Mission rating** '+list.rating.toFixed(2)+'/100'+(list.branches>1?list.mission==='All Comers'?' (average of '+list.branches+' missions)':' (average across variants)':'')+(Number.isFinite(list.rawCapability)?'\n'+capabilityLine(list.rawCapability):'') : ''
  const kept = list.profiles.filter(p=>p.locked).length
  const locked = kept ? 'Kept '+kept+' submitted selections in their original groups.' : ''
  const body = [header, rating, locked, `**Proposed fireteams**\n${fireteams}`, quality, missionNote, leadershipNote].filter(Boolean).join('\n')
  const ending = `[Open in Infinity Army](${list.url})`
  const links = rosterConnections(list.profiles)
  for (let size = links.length; size >= 0; size--) {
    const support = `**Support links** ${size ? links.slice(0, size).join(' · ') : 'None identified'}`
    const message = `${body}\n${support}\n${ending}`
    if (message.length <= 1990) return message
  }
  if (rating) return [header,rating,locked,'**Proposed fireteams**',fireteams.slice(0,700),missionNote.slice(0,300),ending].join('\n')
  throw new ListBuilderError('The generated list is too long for Discord; try fewer required profiles.')
}

export function createBuildListInteractionHandler({ build = buildListResponses, logger = console } = {}) {
  return async interaction => {
    if (!interaction?.isChatInputCommand?.() || interaction.commandName !== BUILD_LIST_COMMAND) return false
    try {
      await interaction.deferReply()
      const results = await build({
        faction: interaction.options.getString('faction', true),
        partialList: interaction.options.getString('partial-list') || '',
        mission: interaction.options.getString('mission', true),
        mustInclude: [BUILD_LIST_MUST_INCLUDE_OPTION, ...BUILD_LIST_EXTRA_MODEL_OPTIONS]
          .flatMap(name => (interaction.options.getString(name) || '').split(',').map(value => value.trim()).filter(Boolean)),
        points: interaction.options.getInteger('points') || 300,
      })
      await interaction.editReply(results[0])
      for (const result of results.slice(1)) await interaction.followUp(result)
    } catch (error) {
      logger.error?.('Army list generation failed:', error)
      const content = error instanceof ListBuilderError ? error.message : 'I could not build a verified list right now.'
      if (interaction.deferred || interaction.replied) await interaction.editReply({ content })
      else await interaction.reply({ content, ephemeral: true })
    }
    return true
  }
}

export async function ensureBuildListCommand(client) {
  if (!client?.guilds?.cache) return []
  const registered = []
  for (const guild of client.guilds.cache.values()) {
    const commands = await guild.commands.fetch()
    const existing = commands.find(command => command.name === BUILD_LIST_COMMAND)
    const matches = existing?.description === BUILD_LIST_COMMAND_DEFINITION.description
      && existing.options?.map(option => option.name).join(',') === BUILD_LIST_COMMAND_DEFINITION.options.map(option => option.name).join(',')
      && existing.options?.every((option, index) => Boolean(option.autocomplete) === Boolean(BUILD_LIST_COMMAND_DEFINITION.options[index].autocomplete)
        && option.description === BUILD_LIST_COMMAND_DEFINITION.options[index].description)
    const command = !existing ? await guild.commands.create(BUILD_LIST_COMMAND_DEFINITION)
      : matches ? existing : await existing.edit(BUILD_LIST_COMMAND_DEFINITION)
    registered.push({ applicationId: command.applicationId, guildId: guild.id, id: command.id })
  }
  const globals = await client.application.commands.fetch()
  const obsolete = globals.find(command => command.name === BUILD_LIST_COMMAND)
  if (obsolete) await obsolete.delete()
  return registered
}
