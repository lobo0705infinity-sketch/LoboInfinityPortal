import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { deliveryJobReport } from './delivery-jobs.mjs'
import { PermissionFlagsBits } from 'discord.js'

const directory = () => process.env.BOT_INVENTORY_PATH || '/data/bot-inventory'
const ongoing = new Map()
const sensitivePermissions = ['Administrator','ManageGuild','ManageRoles','ManageChannels','ManageWebhooks','BanMembers','KickMembers','ModerateMembers','MentionEveryone']
const primaryFunctions = ['Private Army analysis, best mission list plus qualifying distinct alternative (up to two), random armies, ID sheets and TTS exports','Rules, missions, profile matchups and ARO counters','Availability, game requests and scheduled reminders','Map and workshop update monitoring','Private help, detail views and incorrect-answer reports']
const values = collection => [...(collection?.values?.() || [])]
const isId = id => /^\d+$/.test(id)
const clean = value => String(value || '').replace(/[\r\n]/g,' ').slice(0,100)
const apiFailure = error => error?.code==='INVENTORY_BUDGET'?'Inventory time budget reached.':Number(error?.code)===50001?'Discord access is unavailable.':Number(error?.code)===50013||Number(error?.status)===403?'Missing Discord permission.':'Discord could not complete this inventory source.'
const memberRecord = (member, primaryId) => ({
  id: member.id || member.user.id, name: clean(member.displayName || member.user.username), username: clean(member.user.username),
  type: 'bot', membership: 'current', ownership: member.user.id === primaryId ? 'primary' : 'unverified',
  roles: values(member.roles?.cache).filter(role=>role.id!==member.guild?.id).map(role=>({id:role.id,name:clean(role.name)})),
  elevatedPermissions: sensitivePermissions.filter(name=>member.permissions?.has(PermissionFlagsBits[name])),
  ...(member.user.id===primaryId?{functions:primaryFunctions}:{}), observations:[],
})

// This is a read-only inventory. Permissions and recent activity are evidence,
// not proof of a bot's hosting, owner, complete functions, or redundancy.
export async function collectBotInventory(guild, {primaryId=guild.client.user.id, now=()=>Date.now(), maxChannels=100, historyLimit=50, maxMemberPages=10, budgetMs=60000}={}) {
  maxChannels=Math.min(100,Math.max(0,Number.isFinite(maxChannels)?Math.floor(maxChannels):100))
  historyLimit=Math.min(50,Math.max(1,Number.isFinite(historyLimit)?Math.floor(historyLimit):50))
  maxMemberPages=Math.min(10,Math.max(0,Number.isFinite(maxMemberPages)?Math.floor(maxMemberPages):10))
  budgetMs=Math.min(60000,Math.max(1,Number.isFinite(budgetMs)?budgetMs:60000))
  const started=now(),bots=new Map(),webhooks=new Map(),checks=[]
  // No new reads start after the deadline. Already in-flight reads are
  // read-only, and timeouts do not retry or mutate Discord.
  async function bounded(read){
    const remaining=budgetMs-(now()-started)
    if(remaining<=0)throw Object.assign(Error('Inventory time budget reached.'),{code:'INVENTORY_BUDGET'})
    let timer
    try{return await Promise.race([Promise.resolve().then(read),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('Inventory time budget reached.'),{code:'INVENTORY_BUDGET'})),remaining)})])}
    finally{clearTimeout(timer)}
  }
  let memberListComplete=false
  const addMember=member=>{if(member.user?.bot)bots.set(member.user.id,memberRecord(member,primaryId))}
  values(guild.members?.cache).forEach(addMember)
  try {
    const roles=await bounded(()=>guild.roles.fetch())
    const ids=[...new Set(values(roles).map(role=>role.tags?.botId).filter(Boolean))]
    let rolesComplete=true
    for(const id of ids) {
      if(now()-started>budgetMs){rolesComplete=false;break}
      try{addMember(await bounded(()=>guild.members.fetch({user:id,force:true})))}
      catch(error){rolesComplete=false;checks.push({source:`managed bot role ${id}`,complete:false,reason:apiFailure(error)})}
    }
    checks.push({source:'managed bot roles',complete:rolesComplete,...(!rolesComplete?{reason:'Not every managed bot role could be verified.'}:{})})
  } catch(error){checks.push({source:'managed bot roles',complete:false,reason:apiFailure(error)})}
  // REST member listing uses the existing application's permissions. No new
  // Gateway intent is requested, and a denied list falls back to roles/history.
  try {
    let after
    for(let page=0;page<maxMemberPages;page++){
      if(now()-started>budgetMs)break
      const members=await bounded(()=>guild.members.list({limit:1000,after,cache:false}))
      values(members).forEach(addMember)
      if(members.size<1000){memberListComplete=true;break}
      const next=values(members).at(-1)?.id
      if(!next || next===after)break
      after=next
    }
    checks.push({source:'member list',complete:memberListComplete,...(!memberListComplete?{reason:'Member-page or time limit reached.'}:{})})
  }catch(error){checks.push({source:'member list',complete:false,reason:apiFailure(error)})}
  try {
    const hooks=await bounded(()=>guild.fetchWebhooks())
    for(const hook of values(hooks))webhooks.set(hook.id,{id:hook.id,name:clean(hook.name),type:'webhook',channelId:hook.channelId,ownerId:hook.owner?.id || null,applicationId:hook.applicationId || null,ownership:'unverified',observations:[]})
    checks.push({source:'webhooks',complete:true})
  }catch(error){checks.push({source:'webhooks',complete:false,reason:apiFailure(error)})}
  let channels=[],totalTextChannels=null,channelListComplete=false,channelIssue=''
  const textChannels=collection=>values(collection).filter(channel=>channel?.isTextBased?.()&&channel.messages)
  try{
    const fetched=await bounded(()=>guild.channels.fetch())
    if(!fetched||typeof fetched.values!=='function')throw Error('Missing channel list')
    channels=textChannels(fetched);totalTextChannels=channels.length;channelListComplete=true
    checks.push({source:'channel list',complete:true,totalTextChannels})
  }catch(error){
    channelIssue=apiFailure(error)
    channels=textChannels(guild.channels?.cache)
    checks.push({source:'channel list',complete:false,reason:channelIssue,cachedTextChannels:channels.length})
  }
  let deniedView=0,deniedHistory=0,unknownPermissions=0
  const eligible=channels.filter(channel=>{
    if(channel.viewable===false){deniedView++;return false}
    let permissions
    try{permissions=guild.members?.me?channel.permissionsFor?.(guild.members.me):null}catch{}
    if(!permissions){unknownPermissions++;return false}
    if(!permissions.has(PermissionFlagsBits.ViewChannel)){deniedView++;return false}
    if(!permissions.has(PermissionFlagsBits.ReadMessageHistory)){deniedHistory++;return false}
    return true
  })
  const selected=eligible.slice(0,maxChannels)
  let cursor=0,scanned=0,failed=0
  const scan=async()=>{while(cursor<selected.length && now()-started<=budgetMs){
    const channel=selected[cursor++]
    try {
      const messages=await bounded(()=>channel.messages.fetch({limit:historyLimit}))
      scanned++
      for(const message of values(messages)){
        if(!message.author?.bot && !message.webhookId)continue
        // Discord uses application webhooks for slash replies and follow-ups.
        // A verified bot member or application response is still that bot.
        const isApplicationReply=bots.get(message.author.id)?.membership==='current' || message.applicationId===message.author.id || Boolean(message.interactionMetadata)
        const isWebhook=Boolean(message.webhookId && !isApplicationReply)
        const map=isWebhook?webhooks:bots,id=isWebhook?message.webhookId:message.author.id
        let record=map.get(id)
        if(!record){record={id,name:clean(message.author.username),type:isWebhook?'webhook':'bot',...(isWebhook?{channelId:channel.id}:{membership:'observed in recent history',ownership:'unverified'}),observations:[]};map.set(id,record)}
        const timestamp=message.createdTimestamp || 0
        if(timestamp>(record.lastObservedAt || 0))record.lastObservedAt=timestamp
        let observed=record.observations.find(x=>x.channelId===channel.id)
        if(!observed){observed={channelId:channel.id,channelName:clean(channel.name),sampledMessages:0};record.observations.push(observed)}
        observed.sampledMessages++
      }
    }catch{failed++}
  }}
  await Promise.all([scan(),scan()])
  const complete=channelListComplete&&scanned===eligible.length&&failed===0&&eligible.length===totalTextChannels
  const reasons=[]
  if(!channelListComplete)reasons.push('Channel enumeration failed: '+channelIssue+' Only known cached channels could be sampled; total coverage is unknown.')
  if(deniedView||deniedHistory||unknownPermissions)reasons.push('Some channels lack verified View Channel or Read Message History permission.')
  if(selected.length<eligible.length||scanned+failed<selected.length)reasons.push('Channel-count or time budget reached.')
  if(failed)reasons.push('Some recent-message requests failed.')
  if(channelListComplete&&!totalTextChannels)reasons.push('No text channels were returned by the completed channel list.')
  reasons.push('Recent samples do not establish inactivity or all responsibilities. Threads and older history are excluded.')
  checks.push({source:'recent message sample',complete,channelListComplete,scannedChannels:scanned,totalTextChannels,readableChannels:eligible.length,failedChannels:failed,deniedView,deniedHistory,unknownPermissions,historyLimit,maxChannels,reason:reasons.join(' ')})

  const sorted=records=>values(records).sort((a,b)=>a.name.localeCompare(b.name))
  return {version:1,guildId:guild.id,guildName:clean(guild.name),at:new Date(now()).toISOString(),primaryBotId:primaryId,memberListComplete,bots:sorted(bots),webhooks:sorted(webhooks),checks,delivery:await deliveryJobReport(),
    production:{primaryService:'Railway / LoboInfinityPortal',repository:'lobo0705infinity-sketch/LoboInfinityPortal',portalAnnouncements:'Apps Script DiscordApi.gs webhook, delivered by the Automation Queue'},
    permissionRecommendation:'Inventory is read-only. For desired sample channels, grant only View Channel and Read Message History where necessary; inspect webhook metadata only if Manage Webhooks is already appropriately granted. No Administrator, broad role changes or bot retirement are required for this diagnostic.',
    decision:'Keep Lobo’s Little Helper as the primary bot. No other publisher is proven redundant by this inventory. Do not retire a bot based only on its name, permissions, or an empty recent-message sample.'}
}
export async function refreshBotInventory(guild,{dir=directory(),collect=collectBotInventory}={}) {
  if(!isId(guild.id))throw Error('Invalid guild ID')
  if(ongoing.has(guild.id))return ongoing.get(guild.id)
  const pending=(async()=>{
    const inventory=await collect(guild)
    await mkdir(dir,{recursive:true})
    await writeFile(join(dir,`${guild.id}.json`),JSON.stringify(inventory,null,2),{mode:0o600})
    return inventory
  })()
  ongoing.set(guild.id,pending)
  try{return await pending}finally{ongoing.delete(guild.id)}
}
export async function loadBotInventory(guildId,{dir=directory()}={}) {
  if(!isId(guildId))throw Error('Invalid guild ID')
  const inventory=JSON.parse(await readFile(join(dir,`${guildId}.json`),'utf8'))
  if(inventory.guildId!==guildId)throw Error('Inventory belongs to another server')
  if(inventory.version!==1 || !Number.isFinite(Date.parse(inventory.at)))throw Error('Invalid saved inventory')
  return inventory
}
export function inventoryResponse(inventory) {
  const names=inventory.bots.filter(x=>x.membership==='current').map(x=>clean(x.name)).join(', ') || 'No current bot members verified'
  const incomplete=inventory.checks.filter(x=>!x.complete).length
  const content=`**Bot inventory · ${clean(inventory.guildName)}**\nPrimary bot: **Lobo’s Little Helper**\nVerified current bots: ${names}\nObserved webhook publishers: ${inventory.webhooks.length}\n\n${incomplete?`${incomplete} inventory sources have limited coverage. `:''}The attached report separates bot accounts, webhook publishers, permissions, sampled activity, delivery jobs and schedules. It contains no message text, webhook tokens or webhook URLs. Permission gaps and unknown channel coverage are identified; do not grant Administrator for an inventory scan.\n\nUse \`/admin bots refresh:True\` to rescan. Other publishers need verified functions and ownership before retirement.`
  return {content:content.slice(0,1950),files:[{name:'bot-inventory.json',attachment:Buffer.from(JSON.stringify(inventory,null,2))}],allowedMentions:{parse:[]}}
}
export function createBotInventoryHandler({load=loadBotInventory,refresh=refreshBotInventory,logger=console,now=()=>Date.now()}={}) {
  return async interaction=>{
    if(!interaction.isChatInputCommand?.() || interaction.commandName!=='bot-inventory')return false
    if(!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)){
      await interaction.reply({content:'Server managers can review the bot inventory.',flags:64});return true
    }
    await interaction.deferReply({flags:64})
    try{
      let inventory
      if(!interaction.options.getBoolean('refresh')){try{inventory=await load(interaction.guildId)}catch{}}
      if(!inventory || now()-Date.parse(inventory.at)>3600000)inventory=await refresh(interaction.guild)
      await interaction.editReply(inventoryResponse(inventory))
    }catch(error){logger.error?.('Bot inventory failed:',error.message);await interaction.editReply({content:'The bot inventory could not be refreshed. Please try again.',allowedMentions:{parse:[]}})}
    return true
  }
}
export async function inventoryAtStartup(client,{refresh=refreshBotInventory,logger=console}={}) {
  for(const guild of client.guilds.cache.values()){
    try {
      const inventory=await refresh(guild)
      logger.info(`Bot delivery jobs: ${JSON.stringify(inventory.delivery)}`)
      // Never log webhook objects, raw messages or arbitrary upstream errors.
      logger.info(`Bot inventory: ${JSON.stringify({guildId:guild.id,bots:inventory.bots.map(({id,name,membership,elevatedPermissions})=>({id,name,membership,elevatedPermissions})),webhooks:inventory.webhooks.map(({id,name,channelId})=>({id,name,channelId})),memberListComplete:inventory.memberListComplete,checks:inventory.checks})}`)
    }catch{logger.error('Bot inventory could not be collected at startup.')}
  }
}
