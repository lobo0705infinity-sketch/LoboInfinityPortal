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
     destination('Report a game','Choose League, casual, Top 40, Aurora or IGL reporting.','/submit-game','submit'),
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
export function portalSection(path:string){
 // More specific routes win over a general prefix, such as Play's Aurora
 // reporting screen within the otherwise Events-owned Aurora campaign.
 const normal = path.split(/[?#]/,1)[0].replace(/\/$/,'')||'/'
 return portalSections.flatMap(s=>[hubPath(s.id),...s.matches].filter(p=>normal===p||normal.startsWith(p+'/')).map(p=>({section:s,length:p.length}))).sort((a,b)=>b.length-a.length)[0]?.section
}
