export const season2Parents = [
  { id: 'main', label: 'Main Men' },
  { id: 'pga', label: 'Proving Grounds A' },
  { id: 'pgb', label: 'Proving Grounds B' },
  { id: 'pgc', label: 'Proving Grounds C' },
] as const
export type Season2ParentId = typeof season2Parents[number]['id']
export type Season2Subdivision = 'A' | 'B'
export type Season2Player = {id:string;name:string;parent:Season2ParentId;subdivision:Season2Subdivision}
export type Season2Option = {id:string;name:string;url:string;missionIds?:string[];assignedMissionId?:string}
export type Season2Round = {id:string;number:number;start:string;end:string;missions:Season2Option[];maps:Season2Option[]}
export type Season2Fixture = {id:string;roundId:string;parent:Season2ParentId;subdivision:Season2Subdivision;kind:'match'|'bye';playerA:string;playerB:string|null;status:'scheduled'|'completed'|'bye';resultId?:string|null}
export type Season2Draw = {schemaVersion:1;eventId:'event-league-season-2';drawVersion:string;seed?:string;label:string;players:Season2Player[];rounds:Season2Round[];fixtures:Season2Fixture[]}
export type Season2Standing = {id:string;name:string;parent:Season2ParentId;subdivision:Season2Subdivision;games:number;wins:number;draws:number;losses:number;tp:number;op:number;vp:number;rank:number|null;subdivisionRank:number|null}

export function season2OptionUrl(option:Season2Option, kind:'Mission'|'Map'): string|null {
 const url=option.url
 if(kind==='Mission'&&/^https:\/\/infinitygeist\.com\/mission\/s18_[a-z0-9_]+\/?$/.test(url))return url
 if(kind==='Map'&&/^https:\/\/lobo-infinity-portal\.vercel\.app\/maps\/[a-z0-9-]+\/?$/.test(url))return url
 return null
}
export function validateSeason2Projection(draw:Season2Draw, rows:Season2Standing[]|undefined):boolean {
 try {
 // Each of the eight subdivisions still has three slots per round. In the
 // expanded draw the ten C bye slots are now matches, five in each group.
 const expanded=draw.drawVersion==='season2-c12-v2'
 const playerCount=expanded?42:40, matchCount=expanded?90:80
 const groupSize=(parent:Season2ParentId)=>expanded&&parent==='pgc'?6:5
 if(draw.schemaVersion!==1||draw.eventId!=='event-league-season-2'||!draw.drawVersion||!Array.isArray(draw.players)||!Array.isArray(draw.rounds)||!Array.isArray(draw.fixtures)||draw.players.length!==playerCount||draw.rounds.length!==5||draw.fixtures.length!==120)return false
 if(!Array.isArray(rows)||rows.length!==playerCount)return false
 const windows=[['2027-01-01','2027-01-14'],['2027-01-15','2027-01-28'],['2027-01-29','2027-02-11'],['2027-02-12','2027-02-25'],['2027-02-26','2027-03-11']]
 if(new Set(draw.rounds.map(r=>r.id)).size!==5||new Set(draw.rounds.map(r=>r.number)).size!==5||draw.rounds.some(r=>!Number.isInteger(r.number)||r.number<1||r.number>5||r.start!==windows[r.number-1][0]||r.end!==windows[r.number-1][1]))return false
 const players=new Map(draw.players.map(p=>[p.id,p]))
 const ids=new Set(draw.fixtures.map(f=>f.id));if(ids.size!==120)return false
 const pairs=draw.fixtures.filter(f=>f.kind==='match').map(f=>[f.playerA,f.playerB].sort().join('|'))
 if(pairs.length!==matchCount||new Set(pairs).size!==matchCount||draw.fixtures.filter(f=>f.kind==='bye').length!==120-matchCount)return false
 const completedIds=draw.fixtures.filter(f=>f.kind==='match'&&f.status==='completed').map(f=>f.resultId);if(completedIds.some(id=>typeof id!=='string'||!/^\d+$/.test(id))||new Set(completedIds).size!==completedIds.length)return false
 for(const r of draw.rounds)for(const parent of season2Parents)for(const group of ['A','B']){
  const size=groupSize(parent.id)
  if(draw.players.filter(p=>p.parent===parent.id&&p.subdivision===group).length!==size)return false
  const fixtures=draw.fixtures.filter(f=>f.roundId===r.id&&f.parent===parent.id&&f.subdivision===group)
  if(fixtures.filter(f=>f.kind==='match').length!==Math.floor(size/2)||fixtures.filter(f=>f.kind==='bye').length!==size%2)return false
  const people=fixtures.flatMap(f=>f.playerB?[f.playerA,f.playerB]:[f.playerA]);if(new Set(people).size!==size)return false
 }
 if(players.size!==playerCount||new Set(rows.map(r=>r.id)).size!==playerCount)return false
 if(draw.rounds.some(r=>r.missions.length!==2||r.maps.length!==4||r.missions.some(m=>!season2OptionUrl(m,'Mission')||r.maps.filter(map=>map.assignedMissionId===m.id).length!==2)||r.maps.some(m=>!season2OptionUrl(m,'Map')||!m.assignedMissionId||!m.missionIds?.includes(m.assignedMissionId))))return false
 if(new Set(draw.rounds.flatMap(r=>r.missions.map(m=>m.id))).size!==10||new Set(draw.rounds.flatMap(r=>r.maps.map(m=>m.id))).size!==20)return false
 for(const f of draw.fixtures){
  const a=players.get(f.playerA),b=f.playerB&&players.get(f.playerB)
  if(!a||a.parent!==f.parent||a.subdivision!==f.subdivision||!draw.rounds.some(r=>r.id===f.roundId))return false
  if(f.kind==='match'&&(!b||b.id===a.id||b.parent!==f.parent||b.subdivision!==f.subdivision||!['scheduled','completed'].includes(f.status)))return false
  if(f.kind==='bye'&&(f.playerB!==null||f.status!=='bye'))return false
 }
 for(const p of draw.players){
  const size=groupSize(p.parent)
  const appearances=draw.fixtures.filter(f=>[f.playerA,f.playerB].includes(p.id))
  if(appearances.filter(f=>f.kind==='match').length!==size-1||appearances.filter(f=>f.kind==='bye').length!==size%2||new Set(appearances.map(f=>f.roundId)).size!==5)return false
  if(!season2Parents.some(parent=>parent.id===p.parent)||!['A','B'].includes(p.subdivision))return false
  const row=rows.find(r=>r.id===p.id)
  const completed=draw.fixtures.filter(f=>f.kind==='match'&&f.status==='completed'&&[f.playerA,f.playerB].includes(p.id)).length
  if(!row||row.name!==p.name||row.parent!==p.parent||row.subdivision!==p.subdivision||row.games!==completed||row.games!==row.wins+row.draws+row.losses||[row.games,row.wins,row.losses,row.draws,row.tp,row.op,row.vp].some(n=>!Number.isFinite(n)||n<0))return false
 }
 return true
 }catch{return false}
}
