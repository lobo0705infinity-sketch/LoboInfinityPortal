#!/usr/bin/env node
async function deliverOther(client) {
  if(Date.now()>Date.parse('2026-12-23T19:30:00Z')) return
  const g=await client.guilds.fetch('855561217280442438')
  await g.roles.fetch()
  const me=await g.members.fetchMe({force:true})
  const dst=await g.channels.fetch('862064552232353842',{force:true})
  if(dst.name!=='other-announcement'||dst.type!==5) return
  const missing=['ViewChannel','SendMessages','AttachFiles','ReadMessageHistory','EmbedLinks'].filter(k=>!dst.permissionsFor(me).has(k))
  console.log('Other23 missing',JSON.stringify(missing))
  if(missing.length) return
  const messages=["🤝 **Infinity Global League × Lobo Infinity Portal**  •  1/3\n\nStarting with the **January 2027 Satellite**, IGL and the Lobo Infinity Portal are teaming up to make it easier to find your opponent, follow the standings and prepare for your next game.\n\n**How do I enter?**\nRegister on CorvuSphere by **January 10**. Round 1 opens **January 11** with **Battleground**. BlessedBe and the IGL team will continue to run the event. CorvuSphere is where you’ll find official pairings and report your results.\n\n📢 **Want a ping when you’re paired?**\nSign up for the Lobo Infinity Portal and link your Discord account. Once we can match your Portal profile to your CorvuSphere registration, Lobo’s Little Helper (LLH) can mention you alongside your opponent in the round announcement.\n\nLLH will post the full round in one place in **#tournament-announcements**, with the mission, deadline and a link to the official pairings.\n\n📊 **Follow the tournament**\nThe IGL hub brings together round dates, missions and standings. Army lists stay private during the event. Once IGL has officially wrapped up, we’ll share the lists available for release.\n\n**A Portal account is free and optional for IGL.** You’ll need one for personalized pairing mentions and verified player tools.\n\n📝 [Register on CorvuSphere](https://sphere.corvusbelli.com/tournament/61fd4ac6-654d-45d5-b66d-2a1d6655df21)\n🏆 [Visit the IGL tournament hub](https://lobo-infinity-portal.vercel.app/igl)","🐺 **Meet Lobo’s Little Helper**  •  2/3\n\nWhat happens to your plan if you lose your best gun on Turn 1?\n\nThat’s the kind of question you can put to **LLH**, the Portal’s Infinity N5 assistant. Sign up and get verified to use the AI and army list tools.\n\n📖 **Ask a rules question**\nDescribe the situation in plain English. For a tricky ARO or Fireteam interaction, include what each player declared and in what order. LLH can walk you through the sequence and point you to the relevant rules.\n\n🔍 **Analyze your army**\nPaste your Infinity Army code and ask LLH to check your list against the mission. For example:\n\n> Which specialists can reach the objectives? How many orders will they have left to get out? If my main attack piece goes down, who takes over?\n\nLLH can also flag gaps in hacking defense, combat group balance and your ability to withstand a first-turn attack.\n\n🛠️ **Build a list**\nStart with a faction and mission, or bring a favorite trooper, Fireteam or partial list. Tell LLH how you like to play and ask it to explain the trade-offs behind each recommendation.\n\nThe Portal also lets you track your game history and Elo, explore missions and maps, and find leagues, tournaments and narrative campaigns.\n\n🌐 [Sign up for the Lobo Infinity Portal](https://lobo-infinity-portal.vercel.app/)","🎲 **Explore the Lobo Workshop on Tabletop Simulator**  •  3/3\n\nTake a look at the screenshots below. You’ll see Military Orders and Bakunin fighting over a snowy objective, Kosmoflot moving through the trenches and Next Wave taking cover in a stone courtyard.\n\n🏙️ **146 custom 3D maps**\nScout the streets of Neon Shogunate from a rooftop, move through building interiors and check firing lanes from your miniature’s perspective. Switch between day and night, toggle deployment zones and scoring overlays, and load or clear the battlefield with the map controls.\n\n⚔️ **From Army code to tabletop**\nPaste your Infinity Army code into the Army Spawner, choose your colors and spawn your faction’s transport case. Deploy the army from the case without searching for each miniature individually.\n\nThe growing 3D collection includes faction-specific paint schemes, scenic bases and weapon variants where available. Combat group colors help you track orders. Facing marks, Zone of Control indicators and hover details make it easier to check the board during play. Eligible profiles also support Camouflage and Hidden Deployment states.\n\n🔄 **Keep your table current**\nThe Workshop’s automatic updates bring new maps, miniatures and fixes to your setup without repeated installer downloads.\n\n🎮 [Subscribe to Lobo’s Infinity Maps on Steam Workshop](https://steamcommunity.com/sharedfiles/filedetails/?id=3719263238)\n\nSee you on the battlefield!\n\n**BlessedBe & Lobo**"]
  const recent=await dst.messages.fetch({limit:100})
  if(recent.some(m=>messages.some(t=>m.content.includes(t.split('\n')[0].slice(4,29))))) return console.log('Other23 duplicate')
  const src=await g.channels.fetch('855561217280442441')
  const post=await src.messages.fetch('1585362805094354994')
  if(post.attachments.size!==8||!post.content.includes('Explore the Lobo Workshop')) throw Error('source')
  let source=post
  try {
    const ch=await g.channels.fetch('855717884785590302')
    const posts=await ch.messages.fetch({around:'1585331803634540715',limit:50})
    const ref=posts.find(m=>m.author.username==='.blessedbe' && !m.author.bot && m.content.trim()==='This was a test ^')
    const dm=await ref.author.createDM()
    const matches=await dm.messages.fetch({limit:30})
    const preview=matches.find(m=>m.author.id===client.user.id&&m.content.includes('Explore the Lobo Workshop')&&m.attachments.size===8)
    if(preview) source=preview
  } catch {console.log('Other23 using General images')}
  console.log('Other23 source',source===post?'general':'preview')
  const files=[]
  for(const a of source.attachments.values()){
    if(!a.url.startsWith('https://cdn.discordapp.com/attachments/')) throw Error('image')
    const r=await fetch(a.url)
    if(!r.ok) throw Error('cdn')
    const attachment=Buffer.from(await r.arrayBuffer())
    console.log('Other23 image',files.length,attachment.length,a.size,a.contentType,r.headers.get('content-type'))
    const hex=attachment.subarray(0,12).toString('hex')
    const ext=hex.startsWith('89504e47')?'png':hex.startsWith('ffd8ff')?'jpg':hex.endsWith('57454250')?'webp':null
    if(!ext || attachment.length<1000) throw Error('invalid image '+hex)
    files.push({attachment,name:'Workshop-'+(files.length+1)+'.'+ext})
  }
  for(const [i,content] of messages.entries()){
    if(content.includes('@')) throw Error('mention')
    const m=await dst.send({content,flags:4096,allowedMentions:{parse:[],users:[],roles:[],repliedUser:false},nonce:'igl-other-261223-'+i,enforceNonce:true,files:i===2?files:[]})
    const v=await dst.messages.fetch({message:m.id,force:true})
    console.log('Other23 sent',i+1,v.id,v.attachments.size,v.flags.bitfield,v.mentions.everyone,v.mentions.users.size,v.mentions.roles.size)
    if(!(v.flags.bitfield&4096)||v.content!==content||v.attachments.size!==(i===2?8:0)) throw Error('verify')
  }
}

import { createBotInventoryHandler, inventoryAtStartup } from './bot-inventory.mjs'
import { predict } from './llr/private.mjs'
import { createPlayerRatings } from './player-ratings.mjs'
import { createKillInteractionHandler } from './kill-command.mjs'
import { createAuroraRegistrationService } from './aurora-registration-command.mjs'
import { createTop40Notifications } from './top40-notifications.mjs'
import { createListExchangeService, createListExchangeReportSource } from './list-exchange.mjs'
import { AURORA_DISCORD_GUILD_ID } from '../shared/aurora-registration.mjs'
import { createDetailInteractionHandler } from './response-details.mjs'
import { createGroupedCommandHandler, createHelpInteractionHandler, ensureGroupedCommands, retireLegacySlashCommands } from './grouped-commands.mjs'
import { installFeedbackCapture, createBotFeedbackHandler, reportableResponse } from './bot-feedback.mjs'
import { loadMobilityCatalog } from './mobility-catalog-store.mjs'
// Railway production deployment: matchup command release 2026-09-21

import { Client, Events, GatewayIntentBits } from 'discord.js'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createInfListInteractionHandler } from './inf-list-command.mjs'
import { createBuildListAutocompleteHandler, createBuildListInteractionHandler } from './build-list-command.mjs'
import { createRandomListAutocompleteHandler, createRandomListInteractionHandler } from './random-list-command.mjs'
import { createMissionInteractionHandler, ensureMissionCommand } from './mission-command.mjs'
import { createInfIdInteractionHandler } from './inf-id-command.mjs'
import { createRulesInteractionHandler, ensureRulesCommand } from './rules-command.mjs'
import { createAroCounterAutocompleteHandler, createAroVsInteractionHandler } from './aro-vs-command.mjs'
import { createWorkbenchInteractionHandler } from './matchup-interactive.mjs'
import { createMatchupAutocompleteHandler, createMatchupInteractionHandler } from './matchup-command.mjs'
import {
  createMatchmakingAutocompleteHandler,
  createMatchmakingInteractionHandler,
  startMatchmakingScheduler,
} from './matchmaking-command.mjs'
import { startRulesResourceWatcher } from './rules-resource-watcher.mjs'
import { WORKSHOP_MAP_SOURCE } from './workshop-map-catalog.mjs'
import { loadGunfighterBenchmarkCatalog } from './gunfighter-catalog-store.mjs'
import { loadAroBenchmarkCatalog } from './aro-catalog-store.mjs'
import { loadCloseCombatCatalog } from './close-combat-catalog-store.mjs'

export const BOT_NAME = "Lobo's Little Helper"
export const DISCORD_TOKEN_ENV = 'DISCORD_BOT_TOKEN'
export const REQUIRED_INTENTS = Object.freeze([
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.MessageContent,
])

export function mapAnnouncementMarker(item) {
  return `tts-map:${String(item?.id || '').trim()}:${String(item?.contentSignature || '').slice(0, 16)}`
}

export function workshopAnnouncementMarker(item) {
  return `steam-workshop:${String(item?.id || '').trim()}:${Number(item?.updatedAt)}`
}

async function recentBotMessages(channel, botUserId) {
  try {
    const recent = await channel.messages.fetch({ limit: 100 })
    return [...recent.values()].filter((message) => message.author?.id === botUserId)
  } catch {
    throw new Error('Announcement history could not be checked; map/workshop posts are deferred to avoid duplicates.')
  }
}

export async function filterUnannouncedMapChanges(channel, mapChanges = [], botUserId = '') {
  if (!mapChanges.length) return []
  const messages = await recentBotMessages(channel, botUserId)
  return mapChanges.filter(({ item }) => {
    const marker = mapAnnouncementMarker(item)
    return !messages.some((message) => String(message.content || '').includes(marker))
  })
}

export async function filterUnannouncedWorkshopChanges(channel, workshops = [], botUserId = '') {
  if (!workshops.length) return []
  const messages = await recentBotMessages(channel, botUserId)
  return workshops.filter((item) => {
    const marker = workshopAnnouncementMarker(item)
    return !messages.some((message) => String(message.content || '').includes(marker))
  })
}

export function formatMapAnnouncement({ item, kind = 'added' }) {
  const createdAt = Math.floor(Date.parse(item.createdAt) / 1000)
  if (item.source === WORKSHOP_MAP_SOURCE) {
    const headline = kind === 'updated' ? 'Lobo Workshop Map Updated' : 'New Lobo Workshop Map'
    const timing = Number.isFinite(createdAt) ? ` · Workshop updated <t:${createdAt}:R>` : ''
    const preview = item.previewUrl ? ` · [Workshop preview](${item.previewUrl})` : ''
    return [
      `**${headline}**`,
      `## [${item.name}](${item.pageUrl})`,
      `${Number(item.objectCount || 0).toLocaleString('en-US')} table objects${timing}`,
      `[Open Lobo's Infinity Maps workshop](${item.pageUrl})${preview}`,
      `-# ${mapAnnouncementMarker(item)}`,
    ].join('\n')
  }
  const headline = kind === 'updated' ? 'Infinity TTS Map Updated' : 'New Infinity TTS Map'
  const timing = Number.isFinite(createdAt) ? ` · added <t:${createdAt}:R>` : ''
  const preview = item.images?.[0] ? ` · [Preview image](${item.images[0]})` : ''
  const imageCount = Number(item.images?.length || 0)
  return [
    `**${headline}**`,
    `## [${item.name}](${item.pageUrl})`,
    `${imageCount} preview image${imageCount === 1 ? '' : 's'}${timing}`,
    `[Download TTS JSON](${item.jsonUrl})${preview}`,
    `-# ${mapAnnouncementMarker(item)}`,
  ].join('\n')
}

export function formatWorkshopAnnouncement(item) {
  const updatedAt = Number(item.updatedAt)
  return [
    '**Infinity TTS Workshop Updated**',
    `## [${item.title}](${item.url})`,
    `Published update <t:${updatedAt}:R>`,
    `-# ${workshopAnnouncementMarker(item)}`,
  ].join('\n')
}

export function createLobosLittleHelper() {
  const client = new Client({ intents: REQUIRED_INTENTS })
  client.setMaxListeners(24)
  const auroraRegistration = createAuroraRegistrationService()
  client.auroraRegistration = auroraRegistration
  client.top40Notifications = createTop40Notifications({ registeredPlayers: () => auroraRegistration.registeredPlayers() })
  client.playerRatings = createPlayerRatings({
    validationReport: () => client.listExchange.validationReport(),
    linkedPlayers: async () => [...await client.top40Notifications.linkedPlayers(AURORA_DISCORD_GUILD_ID), ...await auroraRegistration.registeredPlayers()],
    campaignGames: () => auroraRegistration.ratingGames(),
  })
  client.on(Events.InteractionCreate, client.playerRatings.handler)
  client.listExchange = createListExchangeService({
    predict: (players, at) => predict(players, client.playerRatings.validationContext(), at),
    validationContext: () => client.playerRatings.validationContext(),
    reports: createListExchangeReportSource({ campaignReports: codes => auroraRegistration.listExchangeReports(codes) }),
    linkedPlayers: guildId => client.playerRatings.confirmedExchangePlayers(guildId),
  })
  client.on(Events.InteractionCreate, client.top40Notifications.handler)
  client.on(Events.InteractionCreate, auroraRegistration.handler)
  const handleInfList = createInfListInteractionHandler()
  const handleBuildList = createBuildListInteractionHandler()
  const handleBuildListAutocomplete = createBuildListAutocompleteHandler()
  const handleRandomList = createRandomListInteractionHandler()
  const handleRandomListAutocomplete = createRandomListAutocompleteHandler()
  const handleMission = createMissionInteractionHandler()
  const handleInfId = createInfIdInteractionHandler()
  const handleRules = createRulesInteractionHandler()
  const handleAroVs = createAroVsInteractionHandler()
  const handleAroCounterAutocomplete = createAroCounterAutocompleteHandler()
  const handleMatchup = createMatchupInteractionHandler()
  const handleMatchupAutocomplete = createMatchupAutocompleteHandler()
  const handleMatchmaking = createMatchmakingInteractionHandler()
  const handleMatchmakingAutocomplete = createMatchmakingAutocompleteHandler()
  const handleFeedback = createBotFeedbackHandler()
  const handleBotInventory = createBotInventoryHandler()
  const handleGrouped = createGroupedCommandHandler({ handlers: {
    'inf-list': handleInfList, 'build-list': handleBuildList, 'random-list': handleRandomList, 'inf-id': handleInfId, 'list-game': client.listExchange.handler,
    'matchup': handleMatchup, 'aro-counter': handleAroVs, 'availability': handleMatchmaking, 'find-game': handleMatchmaking, 'bot-reports': handleFeedback, 'bot-inventory': handleBotInventory,
  }, autocompleteHandlers: {
    'build-list': handleBuildListAutocomplete, 'random-list': handleRandomListAutocomplete,
    'matchup': handleMatchupAutocomplete, 'aro-counter': handleAroCounterAutocomplete,
    'availability': handleMatchmakingAutocomplete, 'find-game': handleMatchmakingAutocomplete,
  } })
  client.on(Events.InteractionCreate, createDetailInteractionHandler({ handlers: {
    'inf-list': handleInfList, 'inf-id': handleInfId, 'aro-counter': handleAroVs,
  }, report: reportableResponse }))
  client.on(Events.InteractionCreate, installFeedbackCapture)
  client.on(Events.InteractionCreate, handleFeedback)
  client.on(Events.InteractionCreate, interaction => interaction.isButton?.()
    ? client.listExchange.handler(interaction) : handleGrouped(interaction))
  client.on(Events.InteractionCreate, createHelpInteractionHandler())
  client.on(Events.InteractionCreate, createKillInteractionHandler())
  client.on(Events.InteractionCreate, handleInfList)
  client.on(Events.InteractionCreate, handleBuildList)
  client.on(Events.InteractionCreate, handleBuildListAutocomplete)
  client.on(Events.InteractionCreate, handleRandomList)
  client.on(Events.InteractionCreate, handleRandomListAutocomplete)
  client.on(Events.InteractionCreate, handleMission)
  client.on(Events.InteractionCreate, handleInfId)
  client.on(Events.InteractionCreate, handleRules)
  client.on(Events.InteractionCreate, handleAroVs)
  client.on(Events.InteractionCreate, handleAroCounterAutocomplete)
  client.on(Events.InteractionCreate, handleMatchup)
  client.on(Events.InteractionCreate, createWorkbenchInteractionHandler())
  client.on(Events.InteractionCreate, handleMatchupAutocomplete)
  client.on(Events.InteractionCreate, handleMatchmaking)
  client.on(Events.InteractionCreate, handleMatchmakingAutocomplete)
  client.on(Events.Error, () => {
    process.stderr.write(`${BOT_NAME} encountered a Discord client error.\n`)
  })
  return client
}

// Only reviewed, date-bounded jobs run here. No public command can supply content or targets.
async function postIglAnnouncement(client, { content, nonce, opens, expires }, now = Date.now()) {
  if (now < Date.parse(opens) || now >= Date.parse(expires)) return
  const channel = await client.channels.fetch('855717884785590302', { force: true })
  if (channel?.guildId !== '855561217280442438' || channel.type !== 5 || channel.name !== 'tournament-announcements')
    throw new Error('Unexpected IGL announcement destination')
  const me = await channel.guild.members.fetchMe({ force: true })
  const missing = channel.permissionsFor(me).missing(['ViewChannel','SendMessages','ReadMessageHistory','MentionEveryone'])
  if (missing.length) throw new Error('Missing permissions: ' + missing.join(', '))
  const recent = await channel.messages.fetch({ limit: 100 })
  if (!recent.size) throw new Error('Cannot verify announcement history')
  if (recent.some(m => m.content?.trim() === content.trim())) {
    console.log('IGL announcement already posted', nonce)
    return
  }
  if (recent.size === 100 && Math.min(...recent.map(m => m.createdTimestamp)) > Date.parse(opens))
    throw new Error('Incomplete IGL announcement history')
  const sent = await channel.send({ content, nonce, enforceNonce: true, allowedMentions: { parse: ['everyone'] } })
  console.log('IGL announcement result', nonce, sent.id, 'mentionEveryone=' + sent.mentions.everyone)
}

// Read-only snapshot for the Dec 23 IGL permission review. No message API calls.
async function auditIglPermissions(client) {
  const guild = await client.guilds.fetch('855561217280442438')
  await guild.roles.fetch()
  const me = await guild.members.fetchMe({force:true})
  const channels = await guild.channels.fetch()
  const report = []
  function record(c) {
    if (!c || c.type === 4) return
    const p = c.permissionsFor(me)
    const visible = !!p?.has('ViewChannel')
    const thread = c.isThread()
    const send = visible && p.has(thread ? 'SendMessagesInThreads' : 'SendMessages') &&
      (!thread || (!c.archived && (!c.locked || p.has('ManageThreads'))))
    report.push([c.type,visible ? c.name : null,send,send && p.has('MentionEveryone'), visible && p.has('ReadMessageHistory'),visible && p.has('MentionEveryone'),visible && p.has('SendMessagesInThreads')])
  }
  for (const c of channels.values()) record(c)
  try {
    const active = await guild.channels.fetchActiveThreads()
    for (const t of active.threads.values()) {
      if (t.type !== 12 || t.members.cache.has(me.id)) record(t)
    }
  } catch (err) { console.log('IGLperm23 threads unavailable',err.code) }
  const stamp = Date.now()
  for (let i=0;i<report.length;i+=5) console.log('IGLperm23',stamp,i,JSON.stringify(report.slice(i,i+5)))
  console.log('IGLperm23',stamp,'total',report.length)
}

function startIglAnnouncements(client) {
  if (process.env.RAILWAY_SERVICE_ID !== '04ce92d9-6ecb-4e5c-8b36-b778a0032ca7' ||
      process.env.RAILWAY_ENVIRONMENT_ID !== '6d1b97c9-7a62-4000-ba40-2bffe73656e8') return
  // The Dec 23 post was delivered. Avoid re-running it while auditing.
  if (Date.now() < Date.parse('2026-12-24T05:00:00Z')) {
    const deliver = () => deliverOther(client).catch(e=>console.error("Other23 error",e.code,e.message.slice(0,100)))
    if(client.isReady()) void deliver()
    else client.once(Events.ClientReady,deliver)
    const inspect = () => auditIglPermissions(client).catch(e => console.error('IGLperm23 failed', e.code, e.message))
    if (client.isReady()) void inspect()
    else client.once(Events.ClientReady, inspect)
    return
  }
  const run = () => postIglAnnouncement(client, {
    nonce: 'igl-202701-reg-20261223',
    opens: '2026-12-23T05:00:00Z', expires: '2026-12-24T05:00:00Z',
    content: `@everyone

🏆 **Infinity Global League — January 2027 Satellite**

We're already at **50 registered players** and there's still time to join us!

Kick off 2027 with six rounds of competitive Infinity against players from around the world, culminating in a championship final.

📅 **Registration closes:** January 10
⚔️ **Round 1 begins:** January 11
🎯 **First mission:** Battleground

Whether you're an experienced tournament veteran or looking to participate in your first international online event, we'd love to have you!

📝 [Register on CorvuSphere](https://sphere.corvusbelli.com/tournament/61fd4ac6-654d-45d5-b66d-2a1d6655df21)

Let's see how many players we can get before registration closes!`,
  }).catch(error => console.error('IGL announcement blocked:', error.message))
  if (client.isReady()) void run()
  else client.once(Events.ClientReady, run)
}

export async function startLobosLittleHelper({ token = process.env[DISCORD_TOKEN_ENV] } = {}) {
  if (!token) throw new Error(`${DISCORD_TOKEN_ENV} is required to connect ${BOT_NAME}.`)
  const gunfighterCatalog = await loadGunfighterBenchmarkCatalog()
  if (!gunfighterCatalog) throw new Error('The bundled gunfighter benchmark catalog could not be loaded.')
  const aroCatalog = await loadAroBenchmarkCatalog()
  if (!aroCatalog) throw new Error('The bundled ARO benchmark catalog could not be loaded.')
  const mobilityCatalog = await loadMobilityCatalog()
  const closeCombatCatalog = await loadCloseCombatCatalog()
  if (!closeCombatCatalog) throw new Error('The bundled close-combat benchmark catalog could not be loaded.')
  const client = createLobosLittleHelper()
  await client.login(token)
  startIglAnnouncements(client)
  try { await client.auroraRegistration.start(client) }
  catch (error) { process.stderr.write(`Aurora VII registration could not start: ${error.message}\n`) }
  try { await client.top40Notifications.start(client) }
  catch { process.stderr.write('Top 40 match notifications could not start; other bot commands remain available.\n') }
  await client.listExchange.start(client)
  try { await client.playerRatings.start(client) }
  catch (error) { process.stderr.write(`Player rating sync could not start: ${error.message}\n`) }
  try {
    const commands = await ensureMissionCommand(client)
    const rulesCommands = await ensureRulesCommand(client)
    const groupedCommands = await ensureGroupedCommands(client)
    const retired = await retireLegacySlashCommands(client)
    const guildIds = [...client.guilds.cache.keys()]
    process.stdout.write(`${BOT_NAME} ready: matchupWorkbench=2026-10-13 botUserId=${client.user.id} applicationId=${client.application.id} guildIds=${guildIds.join(',') || 'none'} messageCommandListeners=${client.listenerCount(Events.MessageCreate)} interactionListeners=${client.listenerCount(Events.InteractionCreate)} groupedCommands=${groupedCommands.map(command => `${command.guildId}:${command.name}:${command.id}`).join(',') || 'none'} missionCommands=${commands.map((command) => `${command.guildId}:${command.id}`).join(',') || 'none'} rulesCommands=${rulesCommands.map(command => `${command.guildId}:${command.id}`).join(',') || 'none'} retiredLegacyCommands=${retired.removed.join(',') || 'none'} publicCommands=${retired.remaining.map(({scope,names}) => `${scope}:${names.join('|')}`).join(',')} gunfighterBenchmark=${gunfighterCatalog.benchmarkVersion || 'unknown'} gunfighterCatalog=${gunfighterCatalog.fingerprint || 'unknown'} aroBenchmark=${aroCatalog.benchmarkVersion || 'unknown'} aroCatalog=${aroCatalog.fingerprint || 'unknown'} mobilityCatalog=${mobilityCatalog?.fingerprint || 'unavailable'} closeCombatBenchmark=${closeCombatCatalog.benchmarkVersion || 'unknown'} closeCombatCatalog=${closeCombatCatalog.fingerprint || 'unknown'}\n`)
  } catch {
    process.stderr.write(`${BOT_NAME} could not register slash commands.\n`)
  }
  void inventoryAtStartup(client)
  startRulesResourceWatcher({
    logger: console,
    onChange: async ({ changes }) => {
      const channelId = String(process.env.INFINITY_RESOURCES_CHANNEL_ID || '').trim()
      const channelName = String(process.env.INFINITY_RESOURCES_CHANNEL_NAME || 'tts-map-submissions').trim()
      const channel = channelId
        ? await client.channels.fetch(channelId)
        : [...client.channels.cache.values()].find((candidate) => candidate?.isTextBased?.() && candidate.name === channelName)
      if (!channel?.isTextBased?.()) throw new Error(`Infinity resources announcement channel was not found: ${channelId || `#${channelName}`}`)
      const mapChanges = [
        ...changes.added.map((item) => ({ kind: 'added', item })),
        ...changes.updated.map((item) => ({ kind: 'updated', item })),
        ...(changes.workshopMaps?.added || []).map((item) => ({ kind: 'added', item })),
        ...(changes.workshopMaps?.updated || []).map((item) => ({ kind: 'updated', item })),
      ]
      const unannouncedMaps = await filterUnannouncedMapChanges(channel, mapChanges, client.user.id)
      const changedWorkshopIds = new Set(mapChanges
        .map(({ item }) => String(item.workshopId || ''))
        .filter(Boolean))
      const genericWorkshopChanges = (changes.workshops || [])
        .filter((item) => !changedWorkshopIds.has(String(item.id)))
      const unannouncedWorkshops = await filterUnannouncedWorkshopChanges(channel, genericWorkshopChanges, client.user.id)
      for (const change of unannouncedMaps.slice(0, 10)) {
        await channel.send(formatMapAnnouncement(change))
      }
      for (const workshop of unannouncedWorkshops.slice(0, 10)) {
        await channel.send(formatWorkshopAnnouncement(workshop))
      }
    },
  })
  startMatchmakingScheduler(client, { logger: console })
  return client
}

async function run() {
  if (process.argv.includes('--dry-run')) {
    const client = createLobosLittleHelper()
    client.destroy()
    process.stdout.write(`${BOT_NAME}: ${INF_LIST_DESCRIPTION}\n`)
    return
  }
  await startLobosLittleHelper()
}

const INF_LIST_DESCRIPTION = 'ready for /help, /list, /combat, /play, /admin, /mission and /rules (not connected in dry-run mode)'

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await run()
}
