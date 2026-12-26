import type { PortalIconName } from '../components/PortalIcon'

export type Destination = { title:string; description:string; to:string; icon:PortalIconName }
export type Section = { id:string; title:string; description:string; icon:PortalIconName; primary:Destination; links:Destination[]; matches:string[] }
const destination = (title:string,description:string,to:string,icon:PortalIconName):Destination => ({title,description,to,icon})
// One destination has one navigation owner. The hub rows and dropdowns share
// this table, so they cannot drift into separate or conflicting menus.
export const portalSections:Section[] = [
 { id:'events',title:'Events',description:'Register for events, check dates, rounds, brackets and standings.',icon:'timeline',
   primary:destination('2027 event calendar','See dates and registration windows for the whole year.','/calendar','timeline'),
   links:[
     destination('Lobo League · Season 2','Registration, divisions, rounds and standings.','/event/event-league-season-2','standings'),
     destination('IGL · January','Registration, pairings, rounds and rankings.','/igl','standings'),
     destination('Aurora VII','Campaign registration, map, results and player guide.','/campaign/aurora-vii','maps'),
     destination('Top 40','Bracket, rules, games and published results.','/event/lobos-top-40','standings'),
     destination('All events and archives','Current and previous events, including team tournaments.','/events','timeline'),
   ],matches:['/calendar','/events','/event','/campaign','/igl','/standings','/schedule','/league-operations','/team-tournament'] },
 { id:'play',title:'Play',description:'Find opponents, arrange games, exchange lists and report results.',icon:'players',
   primary:destination('Find a game','Post a game request and find someone to play.','/game-workspace?tab=find-game','players'),
   links:[
     destination('Set your availability','Save when you are free to arrange a game.','/game-workspace?tab=availability','timeline'),
     destination('Private list exchange','Invite an opponent and lock your army lists.','/game-workspace?tab=exchange','army'),
     destination('Report a game','Choose the appropriate result-reporting flow. IGL uses CorvuSphere.','/submit-game','submit'),
   ],matches:['/game-workspace','/submit-game','/casual-result','/match-finder','/campaign/aurora-vii/submit'] },
 { id:'army-tools',title:'Army Tools',description:'Build better lists, compare profiles, study factions and prepare your army for TTS.',icon:'army',
   primary:destination('Army Lab','Analyze, build, randomize and export army lists.','/army-lab','army'),
   links:[
     destination('List stress test','Find gaps in your list and see what happens if you lose your best gunfighter.','/army-lab?tab=stress','analytics'),
     destination('Combat Lab','Compare exact profiles, matchups and ARO counters.','/combat-lab','compare'),
     destination('Army Intelligence','Explore factions, profiles, ratings and model usage.','/army-intelligence','analytics'),
     destination('Faction results','Browse recorded faction and sectorial results.','/factions','factions'),
     destination('Published army lists','Browse lists shared after games and events.','/army-lists','army'),
   ],matches:['/army-lab','/combat-lab','/army-intelligence','/intelligence','/army-lists','/factions','/faction'] },
 { id:'player-intelligence',title:'Player Intelligence',description:'Look up players, rankings, scouting, public game results and statistics.',icon:'analytics',
   primary:destination('Player rankings','Compare Portal Elo and InfinityTheMeta ratings.','/elo','hall'),
   links:[
     destination('Player directory','Find a player profile and public game history.','/players','players'),
     destination('Scouting','Explore players’ published faction history and matchup practice.','/scouting','search'),
     destination('Compare players','Look at head-to-head and rivalry results.','/compare','compare'),
     destination('Battle reports','Read published games and scores.','/games','rules'),
     destination('League statistics','See total games and the most active factions and missions.','/analytics','analytics'),
   ],matches:['/elo','/scouting','/players','/player','/games','/game','/compare','/rivalries','/analytics','/hall-of-fame','/dashboard'] },
 { id:'resources',title:'Resources',description:'Find rules, mission references, maps, guides and community help.',icon:'rules',
   primary:destination('Rules & Missions','Ask rules questions and find mission references.','/rules-missions','rules'),
   links:[
     destination('Mission directory & results','Find individual mission profiles, guides and documented results.','/missions','missions'),
     destination('TTS map library','Find Workshop maps by mission.','/maps','maps'),
     destination('League rulebook','Read the Portal league rules.','/rules','rules'),
     destination('Portal guide','Learn to use the Portal and its workflows.','/portal-guide','rules'),
     destination('Discord LLH command guide','Learn the Little Helper’s Discord commands.','/little-helper?view=guide','discord'),
     destination('Community','Find community resources and news.','/community','players'),
     destination('Streams','Browse published streams and recordings.','/streams','streams'),
   ],matches:['/rules-missions','/maps','/rules','/portal-guide','/little-helper','/community','/streams','/missions','/mission','/mission-results'] },
]
export const hubPath=(id:string)=>'/portal/'+id
const knownEventQueries:Record<string,{title:string;to:string}>={
 'event-league-season-2':{title:'Lobo League · Season 2',to:'/event/event-league-season-2'},
 'event-current-league':{title:'July League',to:'/event/event-current-league'},
 'event-august-2026-team-tournament':{title:'Team Tournament',to:'/event/event-august-2026-team-tournament'},
 'event-lobo-s-american-top-40':{title:'Top 40',to:'/event/lobos-top-40'},
}
export function portalSection(path:string){
 const [base,query]=path.split('?')
 if(['/rules','/standings','/schedule'].includes(base)&&Object.hasOwn(knownEventQueries,new URLSearchParams(query).get('eventId')??''))return portalSections[0]
 // More specific routes win over a general prefix, such as Play's Aurora
 // reporting screen within the otherwise Events-owned Aurora campaign.
 const normal = path.split(/[?#]/,1)[0].replace(/\/$/,'')||'/'
 return portalSections.flatMap(s=>[hubPath(s.id),...s.matches].filter(p=>normal===p||normal.startsWith(p+'/')).map(p=>({section:s,length:p.length}))).sort((a,b)=>b.length-a.length)[0]?.section
}

export type PortalCrumb = {label:string;to?:string}
const normalPath=(value:string)=>value.replace(/\/$/,'')||'/'
function decodeSegment(value:string){
 try{return decodeURIComponent(value)}catch{return value}
}
function readableSegment(value:string){
 return decodeSegment(value).replace(/^event-/,'').replace(/[-_]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase())
}
const legacyLabel:Record<string,string>={
 '/dashboard':'Community dashboard','/explore':'Explore','/menu':'Menu','/join':'Join Portal',
 '/schedule':'League schedule','/standings':'Standings','/league-operations':'All events and archives',
 '/team-tournament':'Team Tournament','/match-finder':'Find a game','/casual-result':'Report a game',
 '/intelligence':'Army Intelligence','/rivalries':'Compare players','/hall-of-fame':'League statistics',
 '/mission-results':'Mission directory & results','/little-helper':'Discord LLH command guide',
 '/game-workspace':'Set your availability','/army-lists/submit':'Submit army list',
}
const detailParents:Record<string,string>={
 '/player':'/players','/faction':'/factions','/mission':'/missions','/game':'/games',
}
// Build player wayfinding from the menu registry; never use a generic URL
// segment when a human menu label or known event title is available.
export function portalBreadcrumbs(pathname:string,search=''):PortalCrumb[]{
 const path=normalPath(pathname),section=portalSection(path+(search?(search.startsWith('?')?search:'?'+search):''))
 if(path==='/')return []
 if(!section)return [{label:'Home',to:'/'},{label:legacyLabel[path]??readableSegment(path.split('/').filter(Boolean).at(-1)??'Page')}]
 if(path===hubPath(section.id))return [{label:section.title}]
 const root:PortalCrumb={label:section.title,to:hubPath(section.id)}
 const entries=[section.primary,...section.links]
 const params=new URLSearchParams(search)
 const canonicalDetail=Object.entries(detailParents).find(([from])=>path.startsWith(from+'/'))
 const lookupPath=canonicalDetail?canonicalDetail[1]+path.slice(canonicalDetail[0].length):path
 if(path==='/campaign/aurora-vii/submit')return [root,{label:'Report a game',to:'/submit-game'},{label:'Aurora VII report'}]
 if(path==='/game-workspace'&&!params.has('tab'))return [root,{label:'Set your availability'}]
 if(path==='/calendar'&&params.get('event')){
  const calendarNames:Record<string,string>={league2:'Lobo League Season 2',igl1:'IGL — January',aurora:'Aurora VII',olympics:'Infinity Olympics',league3:'Lobo League Season 3',igl2:'IGL — July',league4:'Lobo League Season 4',roulette:'Army Roulette',top40:'Lobo Top 40'}
  const event=calendarNames[params.get('event')!.replace(/^roulette[123]$/,'roulette')]
  if(event)return [root,{label:'2027 event calendar',to:'/calendar'},{label:event}]
 }
 if(['/rules','/standings','/schedule'].includes(path)&&Object.hasOwn(knownEventQueries,params.get('eventId')??'')){
  const event=knownEventQueries[params.get('eventId')!]
  return [root,{label:event.title,to:event.to},{label:path==='/rules'?'Rules':path==='/standings'?'Standings':'Schedule'}]
 }
 if(path==='/army-lists/submit')return [root,{label:'Published army lists',to:'/army-lists'},{label:'Submit army list'}]
 const candidates=entries.map(item=>{
  const [base,query]=item.to.split('?')
  const required=new URLSearchParams(query||'')
  const queryMatch=Array.from(required.entries()).every(([key,value])=>params.get(key)===value)
  return {item,base,queryMatch,queryCount:Array.from(required).length}
 }).filter(item=>item.queryMatch&&(lookupPath===item.base||lookupPath.startsWith(item.base+'/')))
  .sort((a,b)=>b.base.length-a.base.length||b.queryCount-a.queryCount)
 const match=candidates[0]
 if(match){
  if(lookupPath===match.base)return [root,{label:match.item.title}]
  const tail=lookupPath.slice(match.base.length+1).split('/').filter(Boolean)
  let label:string
  if(match.base==='/games')label='Report #'+decodeSegment(tail.at(-1)??'')
  else if(['/players','/factions','/missions'].includes(match.base))label=decodeSegment(tail.join('/'))
  else if(tail.length===1)label=match.base==='/event/event-league-season-2'&&tail[0]==='rounds'?'Schedule':readableSegment(tail[0])
  else label=tail.map(readableSegment).join(' › ')
  return [root,{label:match.item.title,to:match.item.to},{label}]
 }
 if(path.startsWith('/event/')){
  const [, ,eventId,...tail]=path.split('/')
  const name=readableSegment(eventId)
  return tail.length?[root,{label:name,to:'/event/'+eventId},{label:tail.map(readableSegment).join(' › ')}]:[root,{label:name}]
 }
 return [root,{label:legacyLabel[path]??readableSegment(path.split('/').filter(Boolean).at(-1)??'Page')}]
}
