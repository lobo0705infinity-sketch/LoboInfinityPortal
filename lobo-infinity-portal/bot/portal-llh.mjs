import {timingSafeEqual,createHash} from 'node:crypto'
import {webRuling} from './rules-desk.mjs'
import {AURORA_DISCORD_GUILD_ID} from '../shared/aurora-registration.mjs'

const limits=new Map(), alerts=new Map(), busy=new Set()
function take(key,max){
  const now=Date.now()
  if(limits.size>5000){
    for(const [k,v] of limits)if(v.until<=now)limits.delete(k)
    if(limits.size>5000)return false
  }
  if(!limits.has(key)||limits.get(key).until<=now)limits.set(key,{until:now+60000,count:0})
  return ++limits.get(key).count<=max
}
export function notifyMiss(client,guild,question,its,verified){
  const key=createHash('sha256').update(String(its)+question.toLowerCase().replace(/\s+/g,' ')).digest('hex')
  const now=Date.now()
  for(const [k,expiry] of alerts)if(expiry<=now)alerts.delete(k)
  if(alerts.has(key))return
  if(!take('dm',12)){console.warn('LLH notification limit reached');return}
  alerts.set(key,now+3600000)
  const recipient=process.env.LLR_COMMISSIONER_ID||guild.ownerId
  void client.users.send(recipient,{
    content:'**Portal rules · AI fallback** · '+(verified?'Verified player':'Guest · AI blocked')+(its?' · ITS included':' · Core rules')+'\n>>> '+question,
    allowedMentions:{parse:[]},flags:4
  }).catch(()=>{alerts.delete(key);console.warn('LLH commissioner DM failed')})
}
const errors={unavailable:'The scoring worker is busy. Try again shortly.',format:'Use a standard 300-point list.',group:'Check combat groups and remove reinforcements.',profile:'One or more profiles are unavailable for scoring.',custom:'These custom upgrades cannot be scored.',roster:'Check list legality in Infinity Army.',complexity:'This roster has too many fireteam combinations to score.',incomplete:'Use a complete 290–300 point list with one Lieutenant.'}
export async function serveLLH(req,res,session,client,guild){
  const send=(status,data)=>{res.writeHead(status);res.end(JSON.stringify(data))}
  const fail=(status,error)=>send(status,{error})
  const token=process.env.ARMY_INTELLIGENCE_WORKER_TOKEN?.trim()
  const auth=Buffer.from(req.headers.authorization||''), expected=Buffer.from('Bearer '+token)
  if(req.method!=='POST'||!token||auth.length!==expected.length||!timingSafeEqual(auth,expected))return fail(403,'Portal connection unavailable.')
  const slow=()=>fail(429,'Too many requests. Wait a minute and try again.')
  if(!take('ip:'+req.headers['x-helper-client'],35))return slow()
  let raw=''
  req.setEncoding('utf8')
  for await(const chunk of req){raw+=chunk;if(raw.length>8192)return fail(413,'Request too long.')}
  let input
  try{input=JSON.parse(raw)}catch{return fail(400,'Invalid request.')}
  if(!input||typeof input!=='object'||Array.isArray(input))return fail(400,'Invalid request.')
  const {action}=input
  const account=session(req), id=account?.id
  // Own canonical public identity only, never the account ID or another player.
  // Do not use isVerifiedPlayer's commissioner/owner shortcut here.
  if(action==='season2-my-identity'){
    if(!id)return send(200,{signedIn:false,verified:false})
    if(!take('season2-my-identity:'+id,12))return slow()
    try{
      const confirmed=await client.playerRatings.confirmedExchangePlayers(AURORA_DISCORD_GUILD_ID,{requireReady:true})
      const matches=confirmed.filter(player=>player.userId===id)
      if(matches.length!==1||typeof matches[0].playerName!=='string'||!matches[0].playerName.trim())return send(200,{signedIn:true,verified:false})
      return send(200,{signedIn:true,verified:true,player:matches[0].playerName})
    }catch{return fail(503,'Match sign-in is temporarily unavailable.')}
  }
  // Compare expected roster identities without granting access, changing links,
  // exposing other accounts, or relying on rating-role membership.
  if(action==='workspace-admin-profile-audit'){
    if(!id||id!==(process.env.LLR_COMMISSIONER_ID||guild.ownerId)||guild.id!==AURORA_DISCORD_GUILD_ID)return fail(403,'Commissioner account required.')
    if(!take('workspace-admin-profile-audit:'+id,4))return slow()
    try{
      const audit=await client.playerRatings.auditProfileLinks(id,input.players)
      const verified=audit.results.filter(p=>p.status==='verified').length
      return send(200,{summary:`${verified}/${audit.results.length} exact player/account links verified. Snapshot: ${audit.snapshotId||'unknown'}. No links changed.`,
        results:audit.results.map(p=>({content:[`${p.player}: ${p.status}`,...(Array.isArray(p.details)?p.details:[])].join('\n')}))})
    }catch(e){return e instanceof TypeError?fail(400,'Check the roster format and remove duplicate players/accounts.'):fail(503,'Profile verification is temporarily unavailable. No links changed.')}
  }
  const verified=!!id&&await client.playerRatings.isVerifiedPlayer(id)
  const enrolled=verified||!!id&&!!(await client.playerRatings.hasCommunityEnrollment?.(id))
  if(action==='status')return send(200,{verified,enrolled,signedIn:!!id})
  if(action==='community-status'){
    if(!id)return send(200,{status:'signed-out'})
    if(!take('community-status:'+id,12))return slow()
    try{return send(200,{...await client.playerRatings.communityStatus(id),displayName:account.displayName})}
    catch{return fail(503,'Registration is temporarily unavailable. Try again shortly.')}
  }
  if(action==='community-register'){
    if(!id)return fail(401,'Sign in with Discord before registering.')
    if(!take('community-register:'+id,3)||!take('community-register:global',25))return slow()
    try{
      const result=await client.playerRatings.communityRegister(id,input)
      return send(result.status==='invalid'?400:result.status==='unavailable'?503:200,
        result.status==='invalid'?{error:'Enter a valid ITS name and Corvus Belli player code.'}:result.status==='unavailable'?{error:'Registration is temporarily unavailable. Try again shortly.'}:{status:result.status})
    }catch{return fail(503,'Registration is temporarily unavailable. Try again shortly.')}
  }
  if(['combat-catalog','combat-import','combat-matchup','combat-stress','combat-scout'].includes(action)){
    // Public calculations are deterministic; list imports retain the existing
    // verified-player gate and are never persisted. Bound expensive jobs globally.
    if(action==='combat-stress'&&!enrolled)return fail(403,'Register your Discord account on the Portal to stress-test a list.')
    const expensive=['combat-matchup','combat-stress'].includes(action)
    const job=expensive?'combat:'+String(req.headers['x-helper-client']||'unknown'):null
    if(expensive&&(!take(action+job,action==='combat-stress'?3:12)||busy.has(job)||busy.size>=3))return slow()
    if(job)busy.add(job)
    try{
      const {combatLabAction,CombatLabInputError}=await import('./portal-combat-lab.mjs')
      try{return send(200,await combatLabAction(input))}
      catch(e){return fail(e instanceof CombatLabInputError?400:503,e instanceof CombatLabInputError?e.message:'Combat Lab is temporarily unavailable. Try again shortly.')}
    }finally{if(job)busy.delete(job)}
  }
  if(typeof action==='string'&&action.startsWith('workspace-')){
    const publicAction=['workspace-mission','workspace-counters'].includes(action)
    if(action.startsWith('workspace-admin-')&&id!==(process.env.LLR_COMMISSIONER_ID||guild.ownerId))return fail(403,'Commissioner account required.')
    const ownTools=['workspace-random','workspace-tts','workspace-identify'].includes(action)
    if(!publicAction&&!(ownTools?enrolled:verified))return fail(403,ownTools?'Register your Discord account on the Portal to continue.':'This tool requires a linked Portal player profile.')

    const job='workspace:'+String(id||req.headers['x-helper-client']||'unknown')
    if(!take(action+job,action==='workspace-counters'||action==='workspace-identify'||action==='workspace-random'?2:8)||busy.has(job)||busy.size>=3)return slow()
    busy.add(job)
    try {
      const {workspaceAction,WorkspaceError}=await import('./portal-workspace-actions.mjs')
      try{return send(200,await workspaceAction({input,id,verified:ownTools?enrolled:verified,client,guild}))}
      catch(e){return fail(e instanceof WorkspaceError?400:503,e instanceof WorkspaceError?e.message:'The Portal tool is temporarily unavailable. No private data has been returned.')}
    }finally{busy.delete(job)}
  }
  if(!enrolled&&action!=='rules')return fail(403,'Register your Discord account on the Portal to continue.')
  if(action==='choices')return send(200,await (await import('./build-list-command.mjs')).webChoices())
  if(!['rules','ai','analyze','build'].includes(action))return fail(400,'Unknown tool.')
  const text=(v,max)=>typeof v==='string'&&v.length<=max?v.trim():''
  const job=action==='rules'?null:id
  if(job&&(!take(action+id,action==='build'?3:8)||busy.has(job)||busy.size>=3))return slow()
  if(job)busy.add(job)
  try{
    if(action==='rules'||action==='ai'){
      const question=text(input.question,700),its=input.its!==false
      if(question.length<4)return fail(400,'Ask a rules question in 4–700 characters.')
      if(!take('rules',90))return slow()
      const {retrieveRulesReference}=await import('./rules-command.mjs')
      return send(200,await webRuling(retrieveRulesReference,{question,its,guild:guild.id,ai:enrolled&&action==='ai',
        notify:()=>notifyMiss(client,guild,question,its,enrolled)}))
    }
    if(action==='analyze'){
      const code=text(input.code,3000)
      if(!code)return fail(400,'Paste an Infinity Army code.')
      const {calculate}=await import('./llr/run.mjs')
      const [r]=await calculate([code],true)
      if(r.issue)return fail(r.issue==='unavailable'?503:422,errors[r.issue]||'Cannot read this Army code. Copy the full code from Army.')
      const sections=[['Tactics',r.panels.tactical],['Missions',r.panels.missions]]
      for(const {label,payload} of Object.values(r.views)){
        const lines=[payload.content]
        for(const e of payload.embeds||[])lines.push(e.title,e.description,...(e.fields||[]).flatMap(f=>[f.name,f.value]))
        sections.push([label,lines.filter(Boolean).join('\n')])
      }
      return send(200,{summary:r.summary.join('\n'),sections})
    }
    const {webChoices,generateListChoices}=await import('./build-list-command.mjs')
    const {factions,missions}=await webChoices()
    const {faction,mission,points,partialList='',mustInclude=''}=input
    if(!factions.some(f=>f.id===faction)||!missions.includes(mission)||![100,150,200,250,300,350,400].includes(points)||
      text(partialList,3000)!==partialList||text(mustInclude,180)!==mustInclude)return fail(400,'Check faction, mission and list requirements.')
    try{
      const {lists}=await generateListChoices({faction,mission,points,partialList,mustInclude})
      return send(200,{lists:lists.map(l=>({
        code:l.code,url:l.url,title:l.faction+' · '+l.points+' pts · '+l.swc+' SWC'+(l.economy?' · '+l.economy.troopers+' troopers · '+l.economy.orders+' orders incl. Lt':''),
        rating:l.rating,plan:l.missionSummary||l.missionPlan?.focus,
        rows:l.profiles.map(p=>[p.combatGroup,p.label,p.points]).sort((a,b)=>a[0]-b[0]),
        teams:l.fireteams.map(t=>t.type+' · Group '+t.combatGroup+' · '+t.members.join(' + '))
      }))})
    }catch(e){
      const {ListBuilderError}=await import('./build-list-generator.mjs')
      return fail(422,e instanceof ListBuilderError?e.message:'Build failed. Retry with fewer constraints or check Army availability.')
    }
  }finally{if(job)busy.delete(job)}
}
