import assert from 'node:assert/strict'
import {portalSections,portalSection,portalBreadcrumbs,hubPath} from '../src/config/playerNavigation.ts'

assert.deepEqual(portalSections.map(s=>s.id),['events','play','army-tools','player-intelligence','resources'])
const destinations=new Set<string>()
for(const section of portalSections){
 assert.equal(portalSection(hubPath(section.id))?.id,section.id)
 for(const item of [section.primary,...section.links]){
  assert(!destinations.has(item.to),'Duplicate menu link: '+item.to)
  destinations.add(item.to)
  assert.equal(portalSection(item.to)?.id,section.id,item.to+' is assigned to the wrong menu')
  const [path,query]=item.to.split('?');const crumbs=portalBreadcrumbs(path,query||'')
  assert.equal(crumbs[0]?.label,section.title);assert.equal(crumbs.at(-1)?.label,item.title);assert(!crumbs.at(-1)?.to)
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

assert.deepEqual(portalBreadcrumbs('/combat-lab').map(c=>c.label),['Army Tools','Combat Lab'])
assert.deepEqual(portalBreadcrumbs('/event/event-league-season-2/rounds').map(c=>c.label),['Events','Lobo League · Season 2','Schedule'])
assert.deepEqual(portalBreadcrumbs('/game-workspace','?tab=exchange').map(c=>c.label),['Play','Private list exchange'])
assert.deepEqual(portalBreadcrumbs('/players/Lobo').map(c=>c.label),['Player Intelligence','Player directory','Lobo'])
assert.deepEqual(portalBreadcrumbs('/calendar','?event=league3').map(c=>c.label),['Events','2027 event calendar','Lobo League Season 3'])
assert.deepEqual(portalBreadcrumbs('/campaign/aurora-vii/submit').map(c=>c.label),['Play','Report a game','Aurora VII report'])
console.log('PASS: all 30 breadcrumbs match their category and menu title, including event and player detail routes')

assert.equal(portalSection('/rules?eventId=event-league-season-2')?.id,'events')
assert.deepEqual(portalBreadcrumbs('/rules','?eventId=event-league-season-2').map(c=>c.label),['Events','Lobo League · Season 2','Rules'])
assert.equal(portalSection('/rules')?.id,'resources')
