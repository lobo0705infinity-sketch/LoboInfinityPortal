import { calculate } from './llr/run.mjs'
import { withResponseDetails, listActions, briefSummary } from './response-details.mjs'
import { ratingExplanations } from './rating-explanations.mjs'
import { appendTtsEmbed, ttsDiscordAttachment } from './tts-2d-export.mjs'
import { InfListRenderError, renderInfListPng, validateArmyCode } from '../scripts/inf-list-render-poc.mjs'
import { ApplicationCommandOptionType } from 'discord.js'
import { formatInfListLegality } from './inf-list-legality.mjs'
import { formatInfListClassifiedEmbeds } from './inf-list-classifieds.mjs'

export const INF_LIST_SLASH_COMMAND = 'inf-list'
export const INF_LIST_OPTION = 'army-code'
export const INF_LIST_MOBILE_OPTION = 'mobile-gunfighter'
export const INF_LIST_SHARE_OPTION = 'share-public'
export const SUCCESS_TEXT = 'Here is a link to your army list'
export const INF_LIST_COMMAND_DEFINITION = Object.freeze({
  name: INF_LIST_SLASH_COMMAND,
  description: 'Create a readable Infinity Army list',
  options: [{
    name: INF_LIST_OPTION,
    description: 'Infinity Army code',
    required: true,
    type: ApplicationCommandOptionType.String,
    max_length: 4096,
  }, {
    name: INF_LIST_MOBILE_OPTION,
    description: 'Include the optional 85/15 Mobile Gunfighter ranking',
    required: false,
    type: ApplicationCommandOptionType.Boolean,
  }, {
    name: INF_LIST_SHARE_OPTION,
    description: 'Explicitly share this list and its analysis in the current channel (default private)',
    required: false,
    type: ApplicationCommandOptionType.Boolean,
  }],
})

const malformedCodes = new Set([
  'army_code_too_long',
  'invalid_army_code',
  'url_not_allowed',
])
const unavailableRenderer = new Set([
  'classification_unavailable',
  'invalid_render',
  'renderer_invalid_redirect',
  'renderer_timeout',
  'renderer_unavailable',
])

export function createConcurrencyLimiter(limit = 2) {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('Concurrency limit must be a positive integer.')
  let active = 0
  const waiting = []

  async function acquire() {
    if (active < limit) {
      active += 1
      return
    }
    await new Promise((resolve) => waiting.push(resolve))
    active += 1
  }

  function release() {
    active -= 1
    waiting.shift()?.()
  }

  return async function withSlot(task) {
    await acquire()
    try {
      return await task()
    } finally {
      release()
    }
  }
}

const sharedRenderLimiter = createConcurrencyLimiter(2)

const metaKey = process.env.INFINITYTHEMETA_API_KEY
let metaRows = new Map()
let nextMetaRefresh = 0
let pendingMetaRefresh
const normalizeFaction = value => String(value).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '')

async function refreshTournamentResults() {
  if (pendingMetaRefresh) return pendingMetaRefresh
  if (!metaKey || Date.now() < nextMetaRefresh) return
  pendingMetaRefresh = (async () => {
    nextMetaRefresh = Date.now() + 60_000
    const response = await fetch('https://api.infinitythemeta.com/v1/factions/stats?season=18&tier=300&limit=1000', {
      headers: { Authorization: 'Bearer ' + metaKey }, redirect: 'error', signal: AbortSignal.timeout(4000),
    })
    if (!response.ok) {
      const retry = Number(response.headers.get('retry-after'))
      if (Number.isFinite(retry) && retry > 60) nextMetaRefresh = Date.now() + retry * 1000
      throw Error('HTTP ' + response.status)
    }
    const { data } = await response.json()
    const rows = new Map()
    for (const row of data) {
      if (row.season === '18' && row.games > 0 && Number.isFinite(row.win_rate)) rows.set(normalizeFaction(row.faction), row)
    }
    metaRows = rows
    nextMetaRefresh = Date.now() + 3_600_000
    console.info('InfinityTheMeta loaded Season 18 tournament records for', rows.size, 'factions')
  })().catch(error => console.warn('InfinityTheMeta refresh failed:', error.message))
    .finally(() => { pendingMetaRefresh = undefined })
  return pendingMetaRefresh
}

void refreshTournamentResults()

export async function createInfListResponse({
  armyCode,
  mobileGunfighter = false,
  render = renderInfListPng,
  withRenderSlot = sharedRenderLimiter,
} = {}) {
  const validatedArmyCode = validateArmyCode(armyCode)
  let scoring
  const result = await withRenderSlot(() => {
    scoring=calculate([validatedArmyCode],true)
    const eligibility=render===renderInfListPng ? {linkedKeys:scoring.then(([r])=>r.linkedKeys||[])} : {}
    return render({ input: validatedArmyCode, ...eligibility, ...(mobileGunfighter ? { mobileGunfighter: true } : {}) })
  })
  const files = []
  if (result.readableImageBuffer) {
    files.push({ attachment: result.readableImageBuffer, name: 'infinity-army-list-readable.png' })
  }
  for (const [index, tacticalPage] of (result.tacticalPages || []).entries()) {
    const suffix = result.tacticalPages.length > 1 ? `-${index + 1}` : ''
    files.push({ attachment: tacticalPage.imageBuffer, name: `infinity-army-tactical-brief${suffix}.png` })
  }
  const explanation = ratingExplanations(result.tacticalAnalysis, result.ttsSource?.metadata)
  if (explanation && files.length < 8) files.push({ attachment: Buffer.from(explanation), name: 'rating-explanations.txt' })
  const tts = ttsDiscordAttachment({ armyCode: validatedArmyCode, ...result.ttsSource })
  if (tts.files.some(file=>file.name.endsWith('.json'))) {
    tts.text = 'TTS model validation' + tts.text.slice(tts.text.indexOf('\n'))
  }
  files.push(...tts.files.filter(file=>!file.name.endsWith('.json')))
  const response = {
    allowedMentions: { repliedUser: false },
    content: `${formatInfListLegality(result.legality)}\n\n${SUCCESS_TEXT}\n\n[Open in Infinity Army](${result.officialArmyUrl})`,
    embeds: appendTtsEmbed(formatInfListClassifiedEmbeds(result.classifiedCoverage), tts),
    files,
  }
  const [rating] = await scoring
  await refreshTournamentResults()
  const tournament = [rating.faction, result.officialArmyUrl?.split("/").at(-2)].map(normalizeFaction).map(key => metaRows.get(key)).find(Boolean)
  for(const view of Object.values(rating.views||{}))for(const f of view.payload.files||[])f.attachment=Buffer.from(f.attachment)
  const full = briefSummary(result.tacticalAnalysis, result.classifiedCoverage, rating, result.resolvedProfiles)
  if (rating.views?.capability) {
    const current = result.ttsSource?.payload?.version
    if (current && current !== rating.army) rating.views.capability.payload.content += '\nRendered Army '+current+'. Capability uses the archived benchmark.'
  }
  const url = '[Open in Infinity Army](' + result.officialArmyUrl + ')'
  const legal = formatInfListLegality(result.legality)
  const budget = Math.max(0,1990-url.length-legal.length)
  const summary = full.length<=budget?full:full.slice(0,Math.max(0,budget-1))+'…'
  const compact = [legal,summary,url.length<1700?url:SUCCESS_TEXT].filter(Boolean).join('\n\n').slice(0,2000)
  const clip=(s,n)=>s.length<=n?s:s.slice(0,n-1)+'…'
  const armyTitle=clip([rating.faction,result.tacticalAnalysis?.army?.listName?.trim()].filter(x=>x&&x!=='-').join(' · '),224)
  const headline=rating.summary?.[0]
  const lead=headline?.startsWith('🔷')&&full.startsWith(headline)
  const overviewText=lead
    ? headline+'\n'+clip(legal,450)+'\n'+clip(full.slice(headline.length).trimStart(),1670-headline.length)
    : clip(legal,450)+'\n\n'+clip(full,1670)
  const overview = rating.panels ? {
    content: url.length<1700?url:SUCCESS_TEXT,
    embeds: [
      {title:'🟢 Army Overview · '+armyTitle,description:overviewText,
        color:legal.startsWith('✅')?0x19845a:legal.startsWith('❌')?0xab3636:0xab7a25},
      {title:'🔵 Tactical Assessment',description:clip(rating.panels.tactical,1910),color:0x347bc1},
      {title:'🟣 Mission Assessment',description:clip(rating.panels.missions,1430),color:0x8555bb,
        footer:{text:clip(rating.scorer+' · Army '+rating.army+' · '+rating.rules+' · Readiness and mission fit are estimates, not win probabilities.',152)}}
    ]
  } : {content:compact,embeds:[]}
  return withResponseDetails(response, {
    layout: 'analysis',
    initial: { ...overview, files: [] },
    views: {
      ...rating.views,
      ...(tournament ? { tournament: {
        label: 'Tournament Results',
        payload: { content: [
          '**' + rating.faction + ' · ITS Season 18 · 300 points**',
          tournament.wins + ' wins · ' + tournament.draws + ' draws · ' + tournament.losses + ' losses',
          (100 * tournament.win_rate).toFixed(1) + '% wins across ' + tournament.games + ' faction appearances.',
          'Source: InfinityTheMeta. This is the faction’s recorded tournament performance.',
        ].join('\n') },
      } } : {}),
      'copy-code': {
        label: 'Copy Code',
        payload: validatedArmyCode.length <= 1992
          ? { content: ['```', validatedArmyCode, '```'].join('\n') }
          : { files: [{ name: 'army-code.txt', attachment: Buffer.from(validatedArmyCode) }] },
      },
      ...(result.readableImageBuffer?{army:{label:'Army List',payload:{content:url.length<1900?url:'Your submitted Army list',files:files.filter(file=>file.name==='infinity-army-list-readable.png')}}}:{}),
      tactical: { label: 'Tactical Brief', payload: { content: 'Tactical brief for this submitted list.', files: files.filter(file => file.name.startsWith('infinity-army-tactical-brief')) } },
      ratings: { label: 'Ratings', payload: { content: rating.rankText || 'Combat rating explanations for this submitted list.', files: files.filter(file => file.name === 'rating-explanations.txt') } },
      classifieds: { label: 'Classifieds', payload: { embeds: formatInfListClassifiedEmbeds(result.classifiedCoverage) } },
      tts: { label: 'TTS Notes', payload: { embeds: [{ description: tts.text.slice(0,4000) }], files: tts.files.filter(file => file.name === 'tts-validation.txt') } },
    },
    actions: { identify: listActions(validatedArmyCode).identify },
  })
}

export function createInfListInteractionHandler({
  render = renderInfListPng,
  withRenderSlot = sharedRenderLimiter,
  logger = console,
} = {}) {
  return async function handleInfListInteraction(interaction) {
    if (!interaction?.isChatInputCommand?.() || interaction.commandName !== INF_LIST_SLASH_COMMAND) return false
    try {
      // Direct analyses are private unless the requester explicitly enables
      // public sharing. No report or connected action can opt in implicitly.
      const sharePublic=interaction.guildId&&interaction.options.getBoolean?.(INF_LIST_SHARE_OPTION)===true
      await interaction.deferReply(sharePublic?{}:{flags:64})
      const armyCode = interaction.options.getString(INF_LIST_OPTION, true)
      const mobileGunfighter = interaction.options.getBoolean?.(INF_LIST_MOBILE_OPTION) === true
      await interaction.editReply(await createInfListResponse({ armyCode, mobileGunfighter, render, withRenderSlot }))
    } catch (error) {
      logger.error?.('Infinity Army list slash-command request failed.')
      try {
        const response = messageForError(error)
        if (interaction.deferred || interaction.replied) await interaction.editReply(response)
        else await interaction.reply({ content: response, ephemeral: true })
      } catch (replyError) {
        logger.error?.('Infinity Army list slash-command error response failed.')
      }
    }
    return true
  }
}

export async function ensureInfListCommand(client) {
  if (!client?.guilds?.cache) return []
  const registered = []
  for (const guild of client.guilds.cache.values()) {
    const commands = await guild.commands.fetch()
    let command = commands.find((candidate) => candidate.name === INF_LIST_SLASH_COMMAND)
    if (!command) command = await guild.commands.create(INF_LIST_COMMAND_DEFINITION)
    else if (!slashCommandMatches(command)) command = await command.edit(INF_LIST_COMMAND_DEFINITION)
    registered.push({ applicationId: command.applicationId, guildId: guild.id, id: command.id })
  }
  const globals = await client.application.commands.fetch()
  const obsolete = globals.find((command) => command.name === INF_LIST_SLASH_COMMAND)
  if (obsolete) await obsolete.delete()
  return registered
}

function slashCommandMatches(command) {
  const option = command.options?.[0]
  return command.description === INF_LIST_COMMAND_DEFINITION.description
    && command.options?.length === 3
    && option?.name === INF_LIST_OPTION
    && option?.required === true
    && option?.type === ApplicationCommandOptionType.String
    && option?.maxLength === 4096
    && command.options[1]?.name === INF_LIST_MOBILE_OPTION
    && command.options[1]?.type === ApplicationCommandOptionType.Boolean
    && !command.options[1]?.required
    && command.options[2]?.name===INF_LIST_SHARE_OPTION
    && command.options[2]?.type===ApplicationCommandOptionType.Boolean
    && !command.options[2]?.required
}

export function messageForError(error) {
  if (error instanceof InfListRenderError) {
    if (error.code === 'army_decode_failed') return "I couldn’t read this Army code. Copy a fresh code from Infinity Army and paste it in full. If it still fails, report it to Lobo with the code."
    if (malformedCodes.has(error.code)) return "That doesn't look like a valid Infinity Army code."
    if (error.code === 'renderer_rejected') return 'That Army code could not be rendered.'
    if (unavailableRenderer.has(error.code)) {
      return 'The Army list renderer is temporarily unavailable. Try again shortly.'
    }
  }
  return 'The Army list renderer is temporarily unavailable. Try again shortly.'
}
