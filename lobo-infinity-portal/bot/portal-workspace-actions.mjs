// Browser adapters for LLH's existing engines and Discord command handlers.
// Identity and guild are supplied by the signed Portal session, never the body.
import { createMatchmakingInteractionHandler } from './matchmaking-command.mjs'
import { createBotFeedbackHandler } from './bot-feedback.mjs'
import { createBotInventoryHandler } from './bot-inventory.mjs'
import { getCurrentArmySource } from './build-list-command.mjs'
import { generateRandomArmyList } from './random-list-generator.mjs'
import { LIVE_ROSTER_UNIT_SLUGS } from './official-army-rosters.mjs'
import { decodeArmyCode, normalizeArmyCodeInput } from '../scripts/infinity-army-decode.mjs'
import { ttsDiscordAttachment } from './tts-2d-export.mjs'

export class WorkspaceError extends Error {}
const requireValue=(value,message)=>{if(!value)throw new WorkspaceError(message);return value}
const text=(v,max=300)=>typeof v==='string'&&v.length<=max?v.trim():''
const pick=(v,values,fallback)=>values.includes(v)?v:fallback
const userId=v=>typeof v==='string'&&/^\d{17,20}$/.test(v)
const maxRaw=2_800_000 // Stay below Vercel's 4.5 MB response limit after base64.
function fileResult(files=[]){
 let bytes=0
 const result=[]
 for(const file of files){
  const content=file.attachment
  if(!Buffer.isBuffer(content)||!/^[-._a-zA-Z0-9]+$/.test(file.name||'')||bytes+content.length>maxRaw)continue
  bytes+=content.length;result.push({name:file.name,data:content.toString('base64')})
 }
 return result
}
function collectResponse(payload,results){
 const object=typeof payload==='string'?{content:payload}:payload
 if(!object)return
 const files=fileResult(object.files)
 results.push({content:String(object.content||'')+((object.files?.length||0)>files.length?'\nSome files exceeded the Portal download limit; retrieve the full report in Discord.':''),files})
}
function interactionAdapter({client,guild,member,commandName,subcommand,fields={},users={},results}){
 const interaction={
  client,guild,guildId:guild.id,member,user:member.user,memberPermissions:member.permissions,commandName,
  isButton:()=>false,isChatInputCommand:()=>true,
  options:{
   getSubcommand:()=>subcommand,
   getString:(name)=>typeof fields[name]==='string'?fields[name]:null,
   getInteger:(name)=>Number.isInteger(fields[name])?fields[name]:null,
   getBoolean:(name)=>typeof fields[name]==='boolean'?fields[name]:null,
   getUser:(name)=>users[name]||null,
  },
  async deferReply(){interaction.deferred=true},
  async reply(payload){interaction.replied=true;collectResponse(payload,results)},
  async editReply(payload){interaction.replied=true;collectResponse(payload,results)},
  async followUp(payload){collectResponse(payload,results)},
 }
 return interaction
}
async function runInteraction(handler,params){
 const results=[]
 const handled=await handler(interactionAdapter({...params,results}))
 if(!handled||!results.length)throw new WorkspaceError('LLH did not return a result. Try again.')
 return {results}
}
const weekdays=['monday','tuesday','wednesday','thursday','friday','saturday','sunday','weekdays','weekends']
export async function workspaceAction({input,id,verified,client,guild},{matchmaking=createMatchmakingInteractionHandler(),feedback=createBotFeedbackHandler(),inventory=createBotInventoryHandler(),getMember=async id=>guild.members.fetch(id),getUser=async id=>client.users.fetch(id,{force:true}),getArmySource=getCurrentArmySource}={}){
 const {action}=input
 if(action==='workspace-mission'){
  const query=requireValue(text(input.query,120),'Enter a scenario name.')
  const {fetchMissionGeistCatalog,resolveMissionQuery}=await import('../scripts/missiongeist-scenarios.mjs')
  const {missions}=await fetchMissionGeistCatalog()
  const r=resolveMissionQuery(query,missions)
  const fields=m=>({name:m.name,source:m.sourceCollectionName,current:m.current,url:m.canonicalUrl})
  return {kind:r.kind,mission:r.mission?fields(r.mission):null,matches:(r.matches||[]).map(fields)}
 }
 if(action==='workspace-counters'){
  const target=requireValue(text(input.target,120),'Select an exact combat profile.')
  // No name/substring matching: the same exact IDs are selected in Combat Lab.
  if(!/^\d+(?::\d+){4}$/.test(target))throw new WorkspaceError('Select an exact combat profile.')
  const army=text(input.army,70)||null
  const range=pick(input.range,['all','16-32','16-24','24-32','32-40'],'all')
  const {rankArosAgainst}=await import('./aro-vs-command.mjs')
  const result=await rankArosAgainst({target,army,range,limit:10})
  return {target:result.target.name,army:result.army?.name||'All armies',range,results:result.results}
 }
 if(!verified||!id)throw new WorkspaceError('Sign in with a verified Portal account.')
 if(action==='workspace-random'){
  const faction=requireValue(text(input.faction,70),'Choose an army.')
  const source=await getArmySource(faction)
  const list=generateRandomArmyList({payload:source.payload,metadata:source.metadata,sectorialId:+source.faction.id,rosterSlugs:LIVE_ROSTER_UNIT_SLUGS.get(+source.faction.id),points:input.points,swc:input.swc})
  return {lists:[{code:list.code,url:list.url,title:list.faction+' · '+list.points+' pts · '+list.swc+' SWC',rows:list.profiles.map(p=>[p.combatGroup,p.label,p.points]).sort((a,b)=>a[0]-b[0]),teams:[]}]}
 }
 if(action==='workspace-tts'||action==='workspace-identify'){
  const code=requireValue(text(input.code,4000),'Paste your own Army code.')
  const normalized=normalizeArmyCodeInput(code),decoded=decodeArmyCode(normalized)
  if(action==='workspace-tts'){
   // Only the public sectorial ID is sent to official Army data; private code decoded locally.
   const source=await getArmySource(String(decoded.sectorialId))
   const result=ttsDiscordAttachment({armyCode:normalized,payload:source.payload,metadata:source.metadata})
   return {summary:result.text,files:fileResult(result.files)}
  }
  if(input.externalConsent!==true)throw new WorkspaceError('The identification service sends your list to Infinity Data. Confirm that before continuing.')
  const {generateInfId,cleanupInfId}=await import('./inf-id-service.mjs')
  let result
  try{
   result=await generateInfId({input:normalized,logger:{error(){/* Do not log submitted list context. */}}})
   const pdf=[{name:result.pdf.name,attachment:result.pdf.buffer}]
   const pages=result.pages.map(p=>({name:p.name,attachment:p.buffer}))
   const pdfFiles=fileResult(pdf)
   const files=pdfFiles.length?pdfFiles:fileResult(pages)
   if(!files.length)throw new WorkspaceError('The identification sheet exceeded the Portal download limit. Use the LLH Discord identification command.')
   return {summary:'Identification sheet generated.'+(result.missingImageCount?' '+result.missingImageCount+' images were unresolved.':'')+(files[0].name.endsWith('.pdf')?'':' PDF exceeded the limit; returning '+files.length+' of '+pages.length+' PNG pages. Use Discord for the complete sheet if needed.'),files}
  }finally{await cleanupInfId(result)}
 }
 const member=await getMember(id)
 if(!member||member.user?.bot||member.user?.id!==id)throw new WorkspaceError('Join the Lobo Discord and sign in with your verified account.')
 if(action.startsWith('workspace-admin-')){
  if(id!==(process.env.LLR_COMMISSIONER_ID||guild.ownerId))throw new WorkspaceError('Commissioner account required.')
  if(action==='workspace-admin-community-reviews')return {requests:await client.playerRatings.communityReviewRequests(id)}
  if(action==='workspace-admin-health'){
   const cache=await import('./rules-command.mjs')
   const stats=typeof cache.rulesCacheStats==='function'?await cache.rulesCacheStats():null
   return {ratings:client.playerRatings.publicSummary(),cache:stats||{available:false,reason:'Cache metrics will become available with the persistent-cache worker update.'},bot:'Connected',guild:guild.name}
  }
  if(action==='workspace-admin-inventory')return runInteraction(inventory,{client,guild,member,commandName:'bot-inventory',subcommand:'bots',fields:{refresh:input.refresh===true}})
  if(action==='workspace-admin-reports')return runInteraction(feedback,{client,guild,member,commandName:'bot-reports',subcommand:'reports'})
  if(action==='workspace-admin-ratings'){
   const subcommand=pick(input.mode,['status','sync','link'],'status')
   const account=subcommand==='link'?requireValue(text(input.account,20),'Enter a human Discord account ID.'):null
   if(account&&!userId(account))throw new WorkspaceError('Enter a valid Discord account ID.')
   const target=account?await getUser(account).catch(()=>null):null
   if(account&&(!target||target.bot||target.id!==account))throw new WorkspaceError('Choose a valid human Discord account.')
   const fields={player:text(input.player,100),meta_id:text(input.meta_id,100),repair_aurora_mention:input.repair_aurora_mention===true}
   if(subcommand==='link'&&(!fields.player||input.confirm!==true))throw new WorkspaceError('Confirm the exact player and account before linking.')
   return runInteraction(client.playerRatings.handler,{client,guild,member,commandName:'ratings',subcommand,fields,users:target?{account:target}:{}})
  }
  throw new WorkspaceError('Unknown Commissioner action.')
 }
 if(action==='workspace-availability'||action==='workspace-find-game'){
  const availability=action==='workspace-availability'
  const subcommand=availability?pick(input.mode,['show','set','clear'],null):pick(input.mode,['now','close'],null)
  if(!subcommand)throw new WorkspaceError('Choose a scheduling action.')
  const fields={
   weekday:pick(input.weekday,[...weekdays,...(subcommand==='clear'?['all']:[])],''),start:text(input.start,20),end:text(input.end,20),
   timezone:text(input.timezone,100),date:text(input.date,10),format:pick(input.format,['tts','in-person','either'],'tts'),
   points:Number.isInteger(input.points)&&input.points>=1&&input.points<=500?input.points:300,
   need:pick(input.need,['open','casual','learn','teach','league','tournament','competitive'],'open'),
   note:text(input.note),notify:'none','mention-me':input.mention===true,
  }
  if(subcommand==='now'&&input.confirm!==true)throw new WorkspaceError('Confirm posting your request to the Discord scheduling feed.')
  return runInteraction(matchmaking,{client,guild,member,commandName:availability?'availability':'find-game',subcommand,fields})
 }
 if(action==='workspace-exchange'){
  const subcommand=pick(input.mode,['status','create','join','cancel','resend'],null)
  if(!subcommand)throw new WorkspaceError('Choose a private list exchange action.')
  const fields={game:text(input.game,20),'army-code':text(input.code,4000),'game-name':text(input.title,100)}
  let target
  if(subcommand==='create'){
   const opponent=requireValue(text(input.opponent,20),'Enter your opponent’s Discord user ID.')
   if(!userId(opponent)||opponent===id)throw new WorkspaceError('Choose another human Discord member.')
   target=await getMember(opponent)
   if(!target||target.user.bot)throw new WorkspaceError('Choose another human Discord member.')
   requireValue(fields['game-name'],'Enter a game name.')
  }
  if(['create','join'].includes(subcommand))requireValue(fields['army-code'],'Paste your own Army code.')
  if(subcommand!=='status'&&input.confirm!==true)throw new WorkspaceError('Confirm this private list exchange action.')
  return runInteraction(client.listExchange.handler,{client,guild,member,commandName:'list-game',subcommand,fields,users:target?{opponent:target.user}:{}})
 }
 throw new WorkspaceError('Unknown Portal tool.')
}
