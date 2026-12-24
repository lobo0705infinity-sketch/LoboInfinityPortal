import assert from 'node:assert/strict'
import {portalSections,portalSection,hubPath} from '../src/config/playerNavigation.ts'

assert.deepEqual(portalSections.map(s=>s.id),['events','play','army-tools','player-intelligence','resources'])
const destinations=new Set<string>()
for(const section of portalSections){
 assert.equal(portalSection(hubPath(section.id))?.id,section.id)
 for(const item of [section.primary,...section.links]){
  assert(!destinations.has(item.to),'Duplicate menu link: '+item.to)
  destinations.add(item.to)
  assert.equal(portalSection(item.to)?.id,section.id,item.to+' is assigned to the wrong menu')
 }
}
for(const [path,id] of [
 ['/event/event-league-season-2/rounds','events'],
 ['/event/lobos-top-40/bracket','events'],
 ['/campaign/aurora-vii/submit','play'],
 ['/game-workspace?tab=exchange','play'],
 ['/factions/PanOceania','army-tools'],
 ['/army-lab?tab=stress','army-tools'],
 ['/players/Lobo','player-intelligence'],
 ['/scouting','player-intelligence'],
 ['/missions/Supplies','resources'],
 ['/little-helper?view=guide','resources']
]) assert.equal(portalSection(path)?.id,id,path)
assert(!portalSection('/join'))
assert(!portalSection('/commissioner'))
console.log('PASS: five categories; '+destinations.size+' unique, correctly owned menu destinations; deep links and event reporting ownership')
