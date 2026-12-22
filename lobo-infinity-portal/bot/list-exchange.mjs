import { createHash, timingSafeEqual } from 'node:crypto'
import { join } from 'node:path'
import { ApplicationCommandOptionType as Type } from 'discord.js'
import { decodeArmyCode, normalizeArmyCodeInput } from '../scripts/infinity-army-decode.mjs'
import { createListExchangeStore, ExchangeError, exchangeCode, validExchangeCode } from './list-exchange-store.mjs'
import {classifyExchangeDeliveryError, DELIVERY_BATCH_LIMIT} from './list-exchange-retry.mjs'

const codeOption = { name: 'game', description: 'The LLH game code shared by the two players', type: Type.String, required: true, minLength: 20, maxLength: 20 }
export const LIST_GAME_COMMAND = {
  description: 'Privately commit lists for one game and exchange them after its accepted report',
  options: [
    { name: 'create', description: 'Save your list, create a game and DM your opponent an invitation code', type: Type.Subcommand, options: [
      { name: 'opponent', description: 'Your opponent’s Discord account', type: Type.User, required: true },
      { name: 'army-code', description: 'Your own full Infinity Army code or Army link', type: Type.String, required: true, maxLength: 4000 },
      { name: 'game-name', description: 'Identify this game, such as Top 40 W2 or Tuesday casual game', type: Type.String, required: true, maxLength: 100 },
    ] },
    { name: 'join', description: 'Join your invited game with its code and submit your own list; both lists then lock', type: Type.Subcommand, options: [codeOption,
      { name: 'army-code', description: 'Your own full Infinity Army code or Army link', type: Type.String, required: true, maxLength: 4000 },
    ] },
    { name: 'submit', description: 'Legacy games only: submit or replace your list before both players lock', type: Type.Subcommand, options: [codeOption,
      { name: 'player', description: 'Select your own Discord account; LLH uses its linked portal player name', type: Type.User, required: true },
      { name: 'army-code', description: 'Your full Infinity Army code or Army link', type: Type.String, required: true, maxLength: 4000 },
    ] },
    ...[
      ['ready', 'Legacy games only: confirm your list; both players being ready locks the lists'],
      ['status', 'Privately see a game or find pending invitations without a code'],
      ['resend', 'Resend an open game invitation to the selected opponent'],
      ['cancel', 'Cancel an unused exchange before the lists lock'],
    ].map(([name, description]) => ({ name, description, type: Type.Subcommand, options: [{ ...codeOption, required: name !== 'status' }] })),
  ],
}

const normalizedPlayerName = value => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US')
export function linkedExchangePlayerName(players, userId) {
  const matches = players.filter(player => player.userId === userId && normalizedPlayerName(player.name))
  const names = new Set(matches.map(player => normalizedPlayerName(player.name)))
  if (!names.size) throw new ExchangeError('Your Discord account is not linked to a portal player name. Ask Lobo to check your account link before submitting.')
  if (names.size !== 1 || players.some(player => player.userId !== userId && names.has(normalizedPlayerName(player.name)))) {
    throw new ExchangeError('Your Discord account has conflicting portal player links. Ask Lobo to correct the links before submitting.')
  }
  return matches[0].name.normalize('NFKC').trim()
}

export function normalizeExchangeArmyCode(input) {
  try {
    const code = decodeURIComponent(normalizeArmyCodeInput(input)).replace(/\s+/g, '')
    if (code.length > 4000 || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(code)) throw Error()
    const decoded = decodeArmyCode(code)
    if (!decoded.combatGroups?.some(group => group.members?.length)) throw Error()
    return code
  } catch { throw new ExchangeError('Enter a full, decodable Infinity Army code or Army link. List legality is still the players’ responsibility.') }
}

const clean = value => String(value || '').replace(/[\u0000-\u001f<>@`*_]/g, ' ').trim()
const armyLink = code => `https://infinitytheuniverse.com/army/list/${encodeURIComponent(code)}`
function fullListPayload(code) {
  return {
    text: code.length <= 1000 ? armyLink(code) : 'The full Army code is attached. Import it in Infinity Army.',
    files: [{ attachment: Buffer.from(code), name: 'opponent-army-code.txt' }],
  }
}
export function exchangeStatusMessage(game) {
  const lines = [
    `**Private list exchange · ${clean(game.title)}**`,
    `Game code: \`${game.code}\` · **${game.status}**`,
    `Your list: ${game.own.armyCode ? 'submitted' : 'missing'} · ${game.own.ready ? 'ready' : 'not ready'}`,
    `Opponent’s list: ${game.opponent.submitted ? 'submitted' : 'missing'} · ${game.opponent.ready ? 'ready' : 'not ready'}`,
  ]
  if (game.own.name) lines.push(`Your portal player: **${clean(game.own.name)}**`)
  if (game.status === 'open') lines.push(game.workflow === 'invite'
    ? 'Waiting for the invited opponent to use `/list game join` with this code and their own Army code. Joining locks both lists automatically; no ready command is needed.'
    : 'Both players use `/list game submit`, then `/list game ready`. Replacing either list resets both ready confirmations.')
  if (game.status === 'locked') lines.push('Lists are locked. Enter this code in the portal’s **LLH game code** field when reporting this game. Both lists stay private until the accepted report matches.')
  const list = game.status === 'released' ? fullListPayload(game.opponent.armyCode) : null
  if (list) lines.push(`Report: ${clean(game.reportId)}`, `**${clean(game.opponent.name)}’s full list:** ${list.text}`, `DM delivery: ${game.delivery}. You can always retrieve the list here.`)
  const receipt = game.notifications?.invite
  if (receipt) lines.push(`Invitation DM to <@${receipt.recipientId}>: **${receipt.status === 'sent' ? 'accepted by Discord (unread status unknown)' : receipt.status === 'failed' ? 'failed' : 'delivery unconfirmed'}**` +
    (receipt.sentAt ? ` · <t:${Math.floor(receipt.sentAt / 1000)}:f> · Message ID: \`${receipt.messageId}\`` : ''))
  if (game.issue) lines.push(game.issue)
  return { content: lines.join('\n'), files: list?.files || [], allowedMentions: { parse: [] }, components:
    game.workflow === 'invite' && game.status === 'open' && game.own.id === game.creatorId
      ? [{ type: 1, components: [{ type: 2, style: 2, label: 'Resend invitation', custom_id: `llh-invite-resend:${game.code}` }] }] : [] }
}

// Read only receipts for currently locked codes; the endpoint never returns
// army lists and authenticates with the existing background-worker credential.
export function createListExchangeReportSource({
  apiUrl = process.env.LIST_EXCHANGE_API_URL || process.env.VITE_API_URL,
  workerToken = process.env.ARMY_INTELLIGENCE_WORKER_TOKEN,
  fetchObject = fetch,
  campaignReports = async () => [],
} = {}) {
  return {
    configured: Boolean(apiUrl && workerToken),
    async load(codes) {
      if (!apiUrl || !workerToken) throw Error('Private list exchange report verification is not configured.')
      const reports = []
      for (let offset = 0; offset < codes.length; offset += 50) {
        const batch = codes.slice(offset, offset + 50)
        const response = await fetchObject(apiUrl, { method: 'POST', redirect: 'follow',
          body: new URLSearchParams({ action: 'getListExchangeReports', workerToken, codes: JSON.stringify(batch) }),
          signal: AbortSignal.timeout(20_000) })
        const payload = await response.json()
        if (!response.ok || payload.success !== true || !Array.isArray(payload.reports)) throw Error('Private list exchange report verification is unavailable.')
        reports.push(...payload.reports, ...await campaignReports(batch))
      }
      return reports
    },
  }
}

// Before retrying a send, cover the whole history since the first attempt.
// An unavailable/incomplete history defers delivery rather than duplicating it.
export async function findExchangeDelivery(channel, marker, botId, since) {
  let before
  for (let page = 0; page < 25; page++) {
    const messages = [...(await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) })).values()]
    const found = messages.find(message => message.author?.id === botId && String(message.content || '').includes(marker))
    if (found) return found.id
    if (messages.length < 100 || messages.some(message => message.createdTimestamp < since - 5000)) return null
    const next = messages.at(-1)?.id
    if (!next || next === before) throw Error('Private list delivery history is incomplete.')
    before = next
  }
  throw Error('Private list delivery history is incomplete.')
}

export function createListExchangeService({
  predict, validationContext,
  store = createListExchangeStore(join(process.env.RAILWAY_VOLUME_MOUNT_PATH || '/data', 'llh-list-exchanges.json'), { predict }),
  reports = createListExchangeReportSource(), logger = console, workerToken = process.env.ARMY_INTELLIGENCE_WORKER_TOKEN,
  linkedPlayers = async () => [],
} = {}) {
  let client, timer, running
  async function tickInner() {
    const codes = await store.pending()
    if (codes.length) {
      try { await store.reconcile(await reports.load(codes)) }
      catch { logger.error?.('Private list exchange verification unavailable; unreleased lists remain private.') }
    }
    if (validationContext) {
      try { await store.validateResults(validationContext()) }
      catch { logger.error?.('Private validation refresh unavailable.') }
    }
    const outcome={sent:0,deferred:0,blocked:0}
    for (const delivery of await store.deliveries({limit:DELIVERY_BATCH_LIMIT})) {
      let attempt
      try {
        attempt=await store.attempt(delivery.code,delivery.userId)
        if(!attempt)continue
        const user=await client.users.fetch(delivery.userId)
        if(user.bot)throw Object.assign(Error('Player account unavailable'),{code:'ACCOUNT_UNAVAILABLE'})
        const channel=await user.createDM()
        const marker=`llh-list:${delivery.code}:${delivery.userId}`
        const previous=await findExchangeDelivery(channel,marker,client.user.id,attempt.firstAttemptAt)
        const list=fullListPayload(delivery.armyCode)
        const message=previous?{id:previous}:await channel.send({
          content:`**Your opponent’s list · ${clean(delivery.title)}**\n${clean(delivery.opponentName)}’s full list: ${list.text}\nGame report: ${clean(delivery.reportId)}\n-# ${marker}`,
          files:list.files,allowedMentions:{parse:[]},
          nonce:createHash('sha256').update(marker).digest('hex').slice(0,24),enforceNonce:true,
        })
        if(!message?.id)throw Error('Delivery receipt unavailable')
        await store.delivered(delivery.code,delivery.userId,message.id)
        outcome.sent++
      }catch(error){
        const reason=classifyExchangeDeliveryError(error)
        if(attempt)await store.deliveryFailed(delivery.code,delivery.userId,attempt.attemptId,reason).catch(()=>{})
        if(reason.permanent||reason.category==='dm-access-blocked')outcome.blocked++
        else outcome.deferred++
      }
    }
    if(outcome.sent||outcome.deferred||outcome.blocked)logger.info?.('Private list exchange DM batch: '+JSON.stringify(outcome)+'; released lists remain available with /list game status.')

  }
  const tick = () => {
    if (!running) running = tickInner().catch(() => logger.error?.('Private list exchange verification is unavailable; unreleased lists remain private.')).finally(() => { running = null })
    return running
  }
  const invitationText = (interaction, game) =>
    `<@${game.creatorId}> has created a game with you: **${clean(game.title)}**.\nGame code: \`${game.code}\`\nIn **${clean(interaction.guild.name || 'your shared server')}**, use \`/list game join game:${game.code} army-code:<your own Army code or link>\`.\nBoth lists lock when you join and stay private until the game result is reported and accepted.`
  async function notify(interaction, game, kind, content) {
    const receipt = await store.beginNotification(game.code, interaction.user.id, interaction.guildId, kind)
    let result
    try {
      const user = await interaction.client.users.fetch(receipt.recipientId)
      if (user.bot) throw Error('Player account is unavailable.')
      const channel = await user.createDM()
      const message = await channel.send({ content, allowedMentions: { parse: [] } })
      if (!message?.id) throw Error('Discord did not return a message receipt.')
      result = { status: 'sent', messageId: message.id, sentAt: message.createdTimestamp || Date.now() }
    } catch (error) {
      result = { status: 'failed', errorCode: String(error.code || 'DM_UNAVAILABLE').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) }
    }
    try { await store.finishNotification(game.code, interaction.user.id, interaction.guildId, kind, receipt.attemptId, result) }
    catch { logger.error?.('Private list exchange: notification receipt could not be saved.'); return false }
    return result.status === 'sent'
  }
  const invitationConfirmation = (sent, opponentId) => sent
    ? `Invitation sent by DM to <@${opponentId}>. Discord accepted the message; this does not confirm it was read. Ask them to check Message Requests or use /list game status without a code.`
    : `I could not DM your opponent <@${opponentId}> or confirm delivery. Give them the code below, or ask them to use /list game status without a code in this server. They can check their DM/privacy settings.`
  async function handler(interaction) {
    const resendButton = interaction.isButton?.() && /^llh-invite-resend:LLH-[A-F0-9]{16}$/.test(interaction.customId || '')
    if (!resendButton && (!interaction.isChatInputCommand?.() || interaction.commandName !== 'list-game')) return false
    await interaction.deferReply({ flags: 64 })
    const reply = payload => interaction.editReply(typeof payload === 'string' ? { content: payload, allowedMentions: { parse: [] } } : payload)
    try {
      if (!interaction.guildId) throw new ExchangeError('Use this command in the server where you arranged your game. Responses are private.')
      if (reports.configured === false) throw new ExchangeError('Private list exchanges are awaiting game-report verification setup. Please contact Lobo.')
      const command = resendButton ? 'resend' : interaction.options.getSubcommand(), userId = interaction.user.id, guildId = interaction.guildId
      let game, confirmation = ''
      if (command === 'create') {
        const opponent = interaction.options.getUser('opponent', true)
        const member = await interaction.guild.members.fetch(opponent.id)
        if (opponent.bot || member.user.bot) throw new ExchangeError('Choose another human player in this server.')
        const links=await linkedPlayers(guildId)
        const name=linkedExchangePlayerName(links,userId)
        if(userId===opponent.id)throw new ExchangeError('Choose another human Discord player.')
        linkedExchangePlayerName(links,opponent.id)
        const armyCode = normalizeExchangeArmyCode(interaction.options.getString('army-code', true))
        game = await store.create({ userId, opponentId: opponent.id, guildId, name, armyCode, title: interaction.options.getString('game-name', true) })
        const sent = await notify(interaction, game, 'invite', invitationText(interaction, game))
        game = await store.status(game.code, userId, guildId)
        confirmation = '**Game created.** Your list is saved. ' + invitationConfirmation(sent, opponent.id)
      } else {
        const code = exchangeCode(resendButton ? interaction.customId.slice('llh-invite-resend:'.length) : interaction.options.getString('game', command !== 'status'))
        if (command === 'status' && !code) {
          const invitations = await store.invitations(userId, guildId)
          const pages = invitations.map(game => `**${clean(game.title)}** · from <@${game.creatorId}> · \`${game.code}\``)
          const content = pages.length ? '**Your pending invitations**\n' + pages.join('\n') + '\nUse `/list game join` with a game code above and your own Army code.' : 'You have no pending invitations in this server. To check an existing game, include its game code.'
          for (let offset = 0; offset < content.length; offset += 1900) {
            const payload = { content: content.slice(offset, offset + 1900), allowedMentions: { parse: [] } }
            if (!offset) await reply(payload)
            else await interaction.followUp({ ...payload, flags: 64 })
          }
          return true
        }
        if (!validExchangeCode(code)) throw new ExchangeError('Enter the full LLH game code.')
        // Check ownership before decoding private inputs or changing any state.
        const current = await store.status(code, userId, guildId)
        if (command === 'resend') {
          if(current.status!=='open'||current.creatorId!==userId)throw new ExchangeError('Only the creator can resend an invitation for an open game.')
          const links=await linkedPlayers(guildId)
          const creatorName=linkedExchangePlayerName(links,userId)
          linkedExchangePlayerName(links,current.opponent.id)
          if(normalizedPlayerName(creatorName)!==normalizedPlayerName(current.own.name))throw new ExchangeError('The creator’s confirmed link changed. Cancel the open game and create a new one.')
          const sent = await notify(interaction, current, 'invite', invitationText(interaction, current))
          game = await store.status(code, userId, guildId)
          confirmation = invitationConfirmation(sent, game.opponent.id)
        } else if (command === 'join') {
          if (current.workflow !== 'invite' || current.creatorId === userId) throw new ExchangeError('Only the invited opponent can join this game. Use /list game status to check your game.')
          if (current.status !== 'open') throw new ExchangeError('This game is already submitted or closed. Use /list game status to check it.')
          const links=await linkedPlayers(guildId),name=linkedExchangePlayerName(links,userId)
          const creatorName=linkedExchangePlayerName(links,current.opponent.id)
          if(normalizedPlayerName(creatorName)!==normalizedPlayerName(current.opponent.name))throw new ExchangeError('The creator’s confirmed link changed. Ask them to cancel and create a new game.')
          game = await store.join(code, userId, guildId, name, normalizeExchangeArmyCode(interaction.options.getString('army-code', true)))
          const sent = await notify(interaction, game, 'joined',
            `<@${userId}> has submitted their list for **${clean(game.title)}**.\n**Game submitted. Both players are ready.** Both lists are saved and locked.\nGame code: \`${game.code}\`\nEnter this code when reporting the result. Lists remain private until the accepted report.`)
          confirmation = '**Game submitted.** Your list is saved. Both lists are locked and will be shared after the accepted game report.'
            + (sent ? ' Your opponent has been notified.' : ' I could not DM your opponent; let them know both players are ready. They can check `/list game status`.')
        }
        else if (command === 'submit') {
          const player = interaction.options.getUser('player', true)
          if (player.id !== userId || player.bot) throw new ExchangeError('Select your own Discord account. Each player must submit their own list.')
          const name = linkedExchangePlayerName(await linkedPlayers(guildId), userId)
          game = await store.submit(code, userId, guildId, name, normalizeExchangeArmyCode(interaction.options.getString('army-code', true)))
        }
        else if (command === 'ready') {
          if(current.workflow==='invite'||current.status!=='open')game=await store.ready(code,userId,guildId)
          else {
            const links=await linkedPlayers(guildId)
            const own=linkedExchangePlayerName(links,userId),other=linkedExchangePlayerName(links,current.opponent.id)
            if(normalizedPlayerName(own)!==normalizedPlayerName(current.own.name)||normalizedPlayerName(other)!==normalizedPlayerName(current.opponent.name))throw new ExchangeError('A confirmed account link changed or a list is missing. Both players must submit again before ready.')
            game=await store.ready(code,userId,guildId)
          }
        }
        else if (command === 'cancel') game = await store.cancel(code, userId, guildId)
        else if (command === 'status') { if(client)await tick(); game = await store.status(code, userId, guildId) }
        else throw new ExchangeError('Choose a list exchange action.')
      }
      const payload = exchangeStatusMessage(game)
      if (confirmation) payload.content = `${confirmation}\n\n${payload.content}`
      await reply(payload)
    } catch (error) {
      await reply(error instanceof ExchangeError ? error.message : 'Private list exchange is temporarily unavailable. Existing lists remain private; try again shortly.')
    }
    return true
  }
  return {
    handler, tick, validationReport: () => store.validationReport(),
    async resolveRequest(request, response) {
      response.setHeader('cache-control', 'no-store')
      const json = (status, value) => { response.writeHead(status); response.end(JSON.stringify(value)) }
      const expected = Buffer.from(String(workerToken || '')), supplied = Buffer.from(String(request.headers.authorization || '').replace(/^Bearer /, ''))
      if (!expected.length || supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) return json(401, { success: false, error: 'Background worker authentication is required.' })
      if (request.method !== 'POST') return json(405, { success: false, error: 'Use POST.' })
      try {
        let body = ''
        for await (const chunk of request) { body += chunk; if (Buffer.byteLength(body) > 2048) return json(413, { success: false, error: 'Request is too large.' }) }
        const input = JSON.parse(body)
        if (!Number.isFinite(input.submittedAt)) throw new ExchangeError('A valid game report timestamp is required.')
        const armyCodes = await store.resolveLocked(input.code, input.players, input.submittedAt)
        return json(200, { success: true, armyCodes })
      } catch (error) { return json(400, { success: false, error: error instanceof ExchangeError ? error.message : 'Private lists could not be verified.' }) }
    },
    async start(discordClient) { client = discordClient; await tick(); timer = setInterval(() => void tick(), 60_000); timer.unref() },
    stop() { clearInterval(timer) },
  }
}
