import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { calculatePortalElo as replayPortalElo, portalInactivity, portalRatingDate, campaignEloGames, ratingBand } from '../shared/portal-elo.mjs'
import { loadRatingSnapshot, loadMetaRatings, matchRatingMembers, syncRatingRoles, createPlayerRatings, ELO_COMMAND, eloCommandReply } from '../bot/player-ratings.mjs'
import { createTop40Store } from '../bot/top40-notifications.mjs'
import { createCampaignGameStore } from '../bot/aurora-game-store.mjs'
import { AURORA_DISCORD_GUILD_ID } from '../shared/aurora-registration.mjs'
const g = (id,winner='A',date='2026-01-01') => ({id,player1:'A',player2:'B',winner,date})
const calculatePortalElo = (games, options = { asOf: '2026-01-02' }) => replayPortalElo(games, options)
const first = calculatePortalElo([g(1)])
assert.equal(ELO_COMMAND.defaultMemberPermissions, undefined, 'Everyone can discover /elo')
const publicReply=eloCommandReply({projection:first,portalPlayer:'A',metaPlayer:{rating:1886.2},name:'@everyone'})
assert.match(publicReply.content,/1516/);assert.match(publicReply.content,/1886/);assert.doesNotMatch(publicReply.content,/@everyone/);assert.deepEqual(publicReply.allowedMentions.parse,[])
assert.equal(publicReply.components[0].components[0].url,'https://lobo-infinity-portal.vercel.app/elo')
assert.equal(first.leaderboard[0].elo,1516);assert.equal(first.leaderboard[1].elo,1484)
assert.equal(calculatePortalElo([g(1,'Draw')]).leaderboard[0].elo,1500)
assert.deepEqual(calculatePortalElo([g(2,'B'),g(1)]),calculatePortalElo([g(1),g(2,'B')]))
assert.deepEqual(calculatePortalElo([g(1),g(1)]),first)
assert.throws(()=>calculatePortalElo([g(1),g(1,'B')]),/Conflicting/)
assert.throws(()=>calculatePortalElo([g(1,'unknown')]),/Invalid/)
assert.throws(()=>calculatePortalElo([g(1,'A','2026-02-31')]),/Invalid/)
assert.throws(()=>calculatePortalElo([{...g(1),player2:'a'}]),/Invalid/)
assert.equal(calculatePortalElo([g(1,'B')]).leaderboard[0].player,'B')
assert.equal(calculatePortalElo([]).gameCount,0)
assert.equal(calculatePortalElo([g(1),g(2,'B')]).leaderboard.reduce((s,p)=>s+p.rating,0),3000)
const upset=calculatePortalElo([...Array.from({length:8},(_,i)=>g(i)),g(8,'B')]);assert.ok(upset.history.at(-1).change < -16)
assert.deepEqual([999,1000,1399,1400,1599,1600,2200].map(ratingBand),['Under 1000','1000–1199','1200–1399','1400–1599','1400–1599','1600–1799','2200+'])
const campaign={id:'c',date:'2026-01-02',playerA:{name:'A',id:'10000000000000001'},playerB:{name:'B',id:'10000000000000002'},opA:7,opB:1,status:'confirmed'}
assert.equal(calculatePortalElo([...first.history.map(h=>g(h.id)),...campaignEloGames([campaign])]).gameCount,2)
assert.equal(campaignEloGames(['awaiting_confirmation','rejected','correction_requested','awaiting_late_approval'].map(status=>({...campaign,status}))).length,0)
assert.equal(campaignEloGames([{...campaign,late:true}]).length,0)
assert.equal(campaignEloGames([{...campaign,duplicateOf:'x'}]).length,0)
assert.ok(!JSON.stringify(campaignEloGames([{...campaign,notes:'PRIVATE',photos:['private']}])).includes('PRIVATE'))
const response=data=>({ok:true,json:async()=>data})
await assert.rejects(loadRatingSnapshot(async url=>response(String(url).endsWith('current.json')?{snapshotId:'20261109T050305Z',basePath:'public-snapshots/20261109T050305Z/',sourceCutoff:'x'}:{snapshotId:'different',sourceCutoff:'x',data:[]})),/generations/)
await assert.rejects(loadMetaRatings(async()=>response({run:{run_id:'one'},total:2,rows:[{person_id:'a',name:'A',rating:1500},{person_id:'a',name:'B',rating:1600}]})),/incomplete/)
let calls=0
await assert.rejects(loadMetaRatings(async()=>response({run:{run_id:++calls===1?'one':'two'},total:2,rows:[{person_id:String(calls),name:'A',rating:1500}]})),/changed/)
const member=(id,name)=>({id,displayName:name,user:{username:name,globalName:name,bot:false},roles:{cache:new Map()}})
let a=member('10000000000000001','A'),b=member('10000000000000002','A')
assert.equal(matchRatingMembers([a,b],[{player:'A'}]).matches.size,0)
assert.equal(matchRatingMembers([a,b],[{player:'A'}],{a:{userId:a.id}}).matches.size,1)
assert.equal(matchRatingMembers([a],[{player:'A'},{player:'Other',displayName:'A'}]).matches.size,0)
assert.equal(matchRatingMembers([a],[{player:'AA'}]).matches.size,0)
const changes=[];const unrelated={id:'other',name:'Admin',permissions:{bitfield:8n},editable:true}
const old={id:'old',name:'Portal ELO 1400–1599',permissions:{bitfield:0n},editable:true,managed:false}
const roles=new Map([[old.id,old],[unrelated.id,unrelated]])
a.roles.cache=new Map([[old.id,old],[unrelated.id,unrelated]])
a.roles.add=async role=>{changes.push(['add',role.id]);a.roles.cache.set(role.id,role);return a}
a.roles.remove=async id=>{changes.push(['remove',id]);a.roles.cache.delete(id);return a}
const guild={members:{me:{permissions:{has:()=>true}}},roles:{fetch:async()=>roles,create:async input=>({...input,id:'new',editable:true,permissions:{bitfield:0n}})}}
const state={ratingRoles:{[old.name]:old.id}}
await syncRatingRoles(guild,[{member:a,source:'portal',rating:1700}],state,async()=>{})
assert.deepEqual(changes,[['add','new'],['remove','old']]);assert.ok(a.roles.cache.has('other'))
changes.length=0
await syncRatingRoles(guild,[{member:a,source:'portal',rating:1700}],state,async()=>{})
assert.deepEqual(changes,[])
await assert.rejects(syncRatingRoles({...guild,members:{me:{permissions:{has:()=>false}}}},[],state,async()=>{}),/Manage Roles/)
const dir=await mkdtemp(join(tmpdir(),'lobo-ratings-'))
try {
  const campaignStore=createCampaignGameStore(join(dir,'campaign.json'))
  assert.deepEqual(await campaignStore.ratingGames(),[])
  let failed=false, clock = new Date('2026-01-02T12:00:00Z')
  const fakeGuild={...guild,members:{me:{permissions:{has:()=>false}},list:async()=>new Map()},commands:{fetch:async()=>({find:()=>undefined}),create:async()=>{}}}
  const service=createPlayerRatings({now:()=>clock,store:createTop40Store(join(dir,'roles.json')),loadSnapshot:async()=>{if(failed)throw Error('offline');return {snapshotId:'x',sourceCutoff:'2026-01-01',games:[g(1)],players:[]}},loadMeta:async()=>{throw Error('offline')},logger:{info(){},error(){}}})
  await service.start({guilds:{cache:new Map([[AURORA_DISCORD_GUILD_ID,fakeGuild]])}});await service.tick()
  // Discord/API failure must not prevent a valid Portal calculation.
  assert.equal(service.publicProjection().gameCount,1)
  assert.equal(service.summary().status,'attention')
  let deferred, reply
  assert.equal(await service.handler({isChatInputCommand:()=>true,commandName:'elo',guildId:AURORA_DISCORD_GUILD_ID,user:{id:'10000000000000001',username:'A'},member:{displayName:'A'},options:{getUser:()=>null},deferReply:async value=>{deferred=value},editReply:async value=>{reply=value}}),true)
  assert.equal(deferred.ephemeral,true);assert.match(reply.content,/Portal top five/);assert.doesNotMatch(reply.content,/Manage Server is required/)
  clock = new Date('2026-02-01T12:00:00Z'); await service.tick()
  assert.ok(service.publicProjection().leaderboard[0].inactivity.amount > 0, 'Daily decay advances without a new snapshot or game')
  const dailyProjection = service.publicProjection()
  await service.tick(); assert.deepEqual(service.publicProjection(), dailyProjection, 'Repeated minute refresh does not compound daily deductions')
  clock = new Date('2026-06-30T12:00:00Z'); await service.tick()
  assert.equal(service.publicProjection().leaderboard[0].inactivity.inactive, true)
  failed=true;await service.tick();assert.throws(()=>service.publicProjection(),/unavailable/)
  service.stop()
} finally {await rm(dir,{recursive:true,force:true})}
// Approved policy boundaries: day 31 starts deductions; day 180 reaches the
// floor and marks every player inactive, including players below the floor.
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`)
for (const [date, expected, inactive] of [
  ['2026-01-31',1775,false], ['2026-02-01',1775-275/150,false],
  ['2026-03-02',1720,false], ['2026-04-01',1665,false],
  ['2026-05-01',1610,false], ['2026-05-31',1555,false],
  ['2026-06-29',1500+275/150,false], ['2026-06-30',1500,true], ['2027-01-01',1500,true],
]) {
  const idle = portalInactivity(1775, '2026-01-01', date)
  close(idle.rating, expected); assert.equal(idle.inactive, inactive)
}
assert.equal(portalInactivity(1400,'2026-01-01','2026-06-30').rating,1400)
assert.equal(portalInactivity(1400,'2026-01-01','2026-06-30').inactive,true)
assert.equal(portalInactivity(1500,'2026-01-01','2026-06-30').amount,0)
assert.equal(portalRatingDate(new Date('2026-02-01T04:59:59Z')),'2026-01-31')
assert.equal(portalRatingDate(new Date('2026-02-01T05:00:00Z')),'2026-02-01')
assert.equal(portalRatingDate(new Date('2026-07-01T03:59:59Z')),'2026-06-30')
assert.throws(()=>calculatePortalElo([],{asOf:'2026-02-31'}),/Invalid rating date/)
const idleBoard=calculatePortalElo([g(1)],{asOf:'2026-03-02'})
close(idleBoard.leaderboard.find(p=>p.player==='A').rating,1512.8)
assert.equal(idleBoard.gameCount,1); assert.equal(idleBoard.history.length,1)
assert.equal(idleBoard.leaderboard.find(p=>p.player==='A').lastChange,16, 'Decay is not a last-game result')
assert.equal(idleBoard.leaderboard.find(p=>p.player==='A').losses,0)
assert.equal(idleBoard.decayHistory.length,1)
const idleReply=eloCommandReply({projection:idleBoard,portalPlayer:'A',name:'A'})
assert.match(idleReply.content,/Inactivity decay/); assert.match(idleReply.content,/Active/)
const floorBoard=calculatePortalElo([g(1)],{asOf:'2026-06-30'})
assert.equal(floorBoard.leaderboard.find(p=>p.player==='A').rating,1500)
assert.ok(floorBoard.leaderboard.every(p=>p.inactivity.inactive))
assert.match(eloCommandReply({projection:floorBoard,portalPlayer:'A',name:'A'}).content,/Inactive/)
// Historical inactivity settles before a returning player's normal game.
const returned=calculatePortalElo([g(1),g(2,'A','2026-06-30')],{asOf:'2026-06-30'})
close(returned.history[1].player1Before,1500)
close(returned.history[1].player2Before,1484)
const expectedWin=32*(1-1/(1+10**((1484-1500)/400)))
close(returned.history[1].player1After,1500+expectedWin)
assert.ok(returned.leaderboard.every(p=>!p.inactivity.inactive && p.inactivity.inactiveDays===0))
assert.equal(returned.decayHistory.length,1)
assert.ok(returned.decayHistory[0].sequence < returned.history[1].sequence)
const graceAgain=calculatePortalElo([g(1),g(2,'A','2026-06-30')],{asOf:'2026-07-30'})
close(graceAgain.leaderboard.find(p=>p.player==='A').rating,1500+expectedWin)
const monthly=calculatePortalElo(Array.from({length:8},(_,i)=>g(i,'A',new Date(Date.UTC(2026,0,1+i*30)).toISOString().slice(0,10))),{asOf:'2026-07-30'})
assert.equal(monthly.decayHistory.length,0, 'One game every 30 days prevents decay')
assert.equal(monthly.leaderboard.find(p=>p.player==='A').totalDecay,0)
assert.deepEqual(calculatePortalElo([g(1),g(2,'A','2026-06-30')],{asOf:'2026-06-30'}),returned, 'Restart/replay cannot double deduct')
assert.equal(calculatePortalElo([g(1,'B')],{asOf:'2026-06-30'}).leaderboard.find(p=>p.player==='B').rating,1500, 'Corrected result replays decay for the right player')
assert.deepEqual(calculatePortalElo([g(1)],{asOf:'2026-06-30'}),floorBoard, 'Deleting a return game restores the original inactivity clock')
console.log('PASS approved decay: 30-day grace, daily linear deductions, 1500 floor at day 180, inactive status, return-game expectations, monthly play, corrections, deletion, Eastern calendar dates, replay and refresh idempotence.')
console.log('PASS player ratings: ELO outcomes, chronology, replay, corrections, deletion, campaign eligibility, source validation, identity ambiguity, permissions, role isolation/idempotence, and independent Portal availability.')

import {privateProfiles,matchProfiles} from '../bot/profile-directory.mjs'
{
 const folder=await mkdtemp(join(tmpdir(),'profile-check-'))
 try {
  let now=0
  const svc=privateProfiles(join(folder,'private.json'),()=>now,JSON.stringify([{key:'one',code:'B1234'}]))
  await svc.initialize()
  const players=[{player:'One'},{player:'Two'},{player:'Other',displayName:'Two'},{player:'Unknown'}]
  const links={one:{userId:'member'}}
  const records=matchProfiles(players,{rows:['One','Two'].map((name,i)=>({name,person_id:String(i),rating:1800.1}))})
  assert.equal(records.resolved.length,1)
  assert.equal(records.review.length,3)
  const run=(args)=>svc.run(args,players,links,'boss')
  assert.equal(svc.issue('outsider',false,links),undefined)
  const token=svc.issue('member',false,links)
  assert.equal(await run({action:'open',token,player:'Two'}),null)
  const open=await run({action:'open',token,player:'One'})
  assert.equal(open.code,'B1234')
  assert.equal(await run({action:'open',token,player:'One'}),null)
  assert.equal(await run({action:'save',token:open.session,player:'Two',code:'A1234'}),null)
  assert.ok((await run({action:'save',token:open.session,player:'One',code:'A1234'})).saved)
  await svc.initialize()
  const admin=()=>svc.issue('boss',true,links)
  const view=await run({action:'open',token:admin(),player:'One'})
  assert.equal(view.code,'A1234')
  const second=await run({action:'open',token:admin(),player:'Two'})
  assert.ok((await run({action:'save',token:second.session,player:'Two',code:'a1234'})).error)
  now=310000
  assert.equal(await run({action:'save',token:second.session,player:'Two',code:'A5432'}),null)
 }finally{await rm(folder,{recursive:true,force:true})}
}
console.log('PASS private code access, expiration, duplicates, exact identity collision checks')

// Form-confirmed aliases affect public ratings only, not verified Discord links.
{
  const portal=[{player:'Snakes / Lucas'},{player:'Dr Hareng'},{player:'Denandscott'},{player:'Dumbo'},{player:'Powerbottom'}]
  const snakes={name:'Snakes',person_id:'pin:fed6be1a-432f-58d5-8210-3aab5ce73e5e',rating:1478.35,provisional:true}
  const dr={name:'DrHareng',person_id:'pin:f3c9b9c3-899b-50e5-9ad8-052fdab2701b',rating:1734.01,provisional:false}
  const power={name:'Power Bottom',person_id:'other',rating:1617,provisional:true}
  const meta={rows:[snakes,dr,power]}
  const result=matchProfiles(portal,meta)
  assert.deepEqual(result.resolved,[{player:'Snakes / Lucas',rating:1478,provisional:true},{player:'Dr Hareng',rating:1734,provisional:false}])
  assert.equal(result.review.length,3)
  assert.equal(matchProfiles([...portal,{player:'Snakes'}],meta).resolved.some(p=>p.player==='Snakes / Lucas'),false)
  assert.equal(matchProfiles(portal,meta,{other:{metaId:dr.person_id}}).resolved.some(p=>p.player==='Dr Hareng'),false)
  assert.equal(matchProfiles(portal,{rows:[snakes,dr,{...dr,person_id:'duplicate'}]}).resolved.some(p=>p.player==='Dr Hareng'),false)
  assert.equal(matchProfiles(portal,{rows:[snakes,{...dr,name:'Different person'}]}).resolved.some(p=>p.player==='Dr Hareng'),false)
  assert.equal(matchProfiles(portal,{rows:[snakes,dr,{name:'Dr Hareng',person_id:'existing',rating:1599}]}).resolved.find(p=>p.player==='Dr Hareng').rating,1599)
  assert.equal(matchProfiles(portal,meta,{'dr hareng':{metaId:'other'}}).resolved.find(p=>p.player==='Dr Hareng').rating,1617)
  console.log('PASS form-confirmed ratings fallback: exact public rows, no collisions, explicit and ordinary matches win; unlisted/absent submissions remain unresolved.')
}

{
  const portal=[{player:'BigCatDragon'},{player:'Vision'}]
  const cat={name:'BigCatPiranha',person_id:'pin:5a2e1cef-03bf-514d-8516-d4f27f76239c',rating:1422.85,provisional:false}
  const vision={name:'pronouncedDead',person_id:'pin:d309e58b-b101-51e6-b8ef-a4deeff54841',rating:1390.93,provisional:false}
  const meta={rows:[cat,vision]}
  assert.deepEqual(matchProfiles(portal,meta).resolved,[{player:'BigCatDragon',rating:1423,provisional:false},{player:'Vision',rating:1391,provisional:false}])
  assert.equal(matchProfiles([...portal,{player:'BigCatPiranha'}],meta).resolved.some(p=>p.player==='BigCatDragon'),false)
  assert.equal(matchProfiles(portal,meta,{other:{metaId:vision.person_id}}).resolved.some(p=>p.player==='Vision'),false)
  assert.equal(matchProfiles(portal,{rows:[cat,vision,{...vision,person_id:'duplicate'}]}).resolved.some(p=>p.player==='Vision'),false)
  assert.equal(matchProfiles(portal,meta,{vision:{metaId:'absent'}}).resolved.some(p=>p.player==='Vision'),false)
  console.log('PASS second form batch: exact public matches only; existing linked IDs and duplicate names remain protected.')
}

{
  const portal=[{player:'EihaMagniese'},{player:'Sebastian (Ozymandias)'}]
  const eiha={name:'Eiha',person_id:'pin:a4ff46d2-43fb-5562-954d-d908464627f5',rating:1726.666,provisional:false}
  const ozy={name:'Ozymandias',person_id:'pin:751a3028-2f0e-57ea-97cc-3544b1873c22',rating:1384.119,provisional:false}
  const meta={rows:[eiha,ozy]}
  assert.deepEqual(matchProfiles(portal,meta).resolved,[{player:'EihaMagniese',rating:1727,provisional:false},{player:'Sebastian (Ozymandias)',rating:1384,provisional:false}])
  for(const [player,row,key] of [['EihaMagniese',eiha,'eihamagniese'],['Sebastian (Ozymandias)',ozy,'sebastian (ozymandias)']]){
    assert.ok(!matchProfiles([...portal,{player:row.name}],meta).resolved.some(p=>p.player===player))
    assert.ok(!matchProfiles(portal,meta,{other:{metaId:row.person_id}}).resolved.some(p=>p.player===player))
    assert.ok(!matchProfiles(portal,{rows:[...meta.rows,{...row,person_id:'duplicate'}]}).resolved.some(p=>p.player===player))
  }
  console.log('PASS third form batch: verified public aliases and collision guards.')
}

{
  const portal=[{player:'iliketacos'}]
  const tacos={name:'tacos',person_id:'pin:01bbb828-95d0-5b01-8832-10bf568e3047',rating:1666.52,provisional:false}
  const meta={rows:[tacos]}
  assert.deepEqual(matchProfiles(portal,meta).resolved,[{player:'iliketacos',rating:1667,provisional:false}])
  assert.equal(matchProfiles([...portal,{player:'tacos'}],meta).resolved.some(p=>p.player==='iliketacos'),false)
  assert.equal(matchProfiles(portal,meta,{other:{metaId:tacos.person_id}}).resolved.some(p=>p.player==='iliketacos'),false)
  assert.equal(matchProfiles(portal,{rows:[tacos,{...tacos,person_id:'duplicate'}]}).resolved.some(p=>p.player==='iliketacos'),false)
  assert.equal(matchProfiles(portal,meta,{'iliketacos':{metaId:'absent'}}).resolved.some(p=>p.player==='iliketacos'),false)
  const links={iliketacos:{userId:'123456789012345678',playerName:'iliketacos'}}
  const before=JSON.stringify(links)
  assert.equal(matchProfiles(portal,meta,links).resolved[0].rating,1667)
  assert.equal(JSON.stringify(links),before)
  console.log('PASS form-confirmed tacos rating: unique fallback, no private ownership changes.')
}

// Explicitly confirmed duplicate public Meta display name: do not grant an
// identity or select any other profile, even if the published directory changes.
{
  const player={player:'tau24'}
  const correct={name:'tau24',person_id:'pin:0213610d-0fa1-5beb-85d7-f34f57aa6ca8',rating:1728.2959926,provisional:false}
  const other={name:'tau24',person_id:'pin:e96fdffd-046b-5a35-a7b7-4fe616047c19',rating:1668.368826,provisional:false}
  const expected={player:'tau24',rating:1728,provisional:false}
  const all={rows:[correct,other]}
  assert.deepEqual(matchProfiles([player],all).resolved,[expected])
  assert.deepEqual(matchProfiles([player],{rows:[other,correct]}).resolved,[expected])
  assert.deepEqual(matchProfiles([player],{rows:[correct]}).resolved,[expected])
  assert.deepEqual(matchProfiles([player],{rows:[other]}).resolved,[])
  assert.deepEqual(matchProfiles([player],{rows:[{...correct,name:'renamed'},other]}).resolved,[])
  assert.deepEqual(matchProfiles([player],{rows:[correct,{...correct},other]}).resolved,[])
  assert.deepEqual(matchProfiles([player,{player:'TAU24'}],all).resolved,[])
  assert.deepEqual(matchProfiles([{player:'Other',displayName:'tau24'}],all).resolved,[])
  assert.deepEqual(matchProfiles([player,{player:'Other',displayName:'tau24'}],all).resolved,[])
  assert.deepEqual(matchProfiles([player],all,{other:{metaId:correct.person_id}}).resolved,[])
  assert.deepEqual(matchProfiles([player],all,{tau24:{metaId:other.person_id}}).resolved,[{player:'tau24',rating:1668,provisional:false}])
  assert.deepEqual(matchProfiles([player],all,{tau24:{metaId:'missing'}}).resolved,[])
  assert.deepEqual(matchProfiles([{...player,displayName:'Different'}],{rows:[...all.rows,{name:'Different',person_id:'another',rating:1900}]}).resolved,[])
  assert.equal(matchRatingMembers([member('10000000000000001','tau24'),member('10000000000000002','tau24')],[player]).matches.size,0)
  assert.deepEqual(calculatePortalElo([]).leaderboard,[],'Meta-only profile has no Portal ELO')
  assert.deepEqual(Object.keys(matchProfiles([player],all).resolved[0]),['player','rating','provisional'])
  console.log('PASS confirmed duplicate Meta display name: exact ID only, collision guards, directory drift, no Discord or Portal Elo grant.')
}

{
  const owner='123456789012345678', account='223456789012345678'
  const originalOwner=process.env.LLR_COMMISSIONER_ID
  process.env.LLR_COMMISSIONER_ID=owner
  let reg={name:`<@${account}>`,userId:account,faction:'pano',roleStatus:'assigned',registrationSource:'aurora'}
  let state={version:1,links:{'canonical player':{metaId:'preserved-pin'}},deliveries:{}}, writes=0, repairs=0, reply
  const service=createPlayerRatings({
    store:{read:async()=>structuredClone(state),write:async next=>{state=structuredClone(next);writes++}},
    loadSnapshot:async()=>({snapshotId:'fixture',sourceCutoff:'2026-01-01',games:[],players:[{player:'Canonical Player'}]}),
    loadMeta:async()=>({rows:[]}),linkedPlayers:async()=>[structuredClone(reg)],
    repairAuroraMention:async plan=>{assert.deepEqual(plan,{userId:account,expectedName:reg.name,name:'Canonical Player'});reg={...reg,name:plan.name};repairs++},
    logger:{info(){},error(){}}
  })
  const submit=(id,repair)=>service.handler({isChatInputCommand:()=>true,commandName:'ratings',guildId:AURORA_DISCORD_GUILD_ID,user:{id},memberPermissions:{has:()=>true},
    options:{getSubcommand:()=> 'link',getUser:()=>({id:account,bot:false}),getString:k=>k==='player'?'Canonical Player':'',getBoolean:k=>k==='repair_aurora_mention'&&repair},
    deferReply:async()=>{},editReply:async value=>{reply=value}})
  try{
    await submit(account,true);assert.equal(repairs,0);assert.equal(writes,0)
    await submit(owner,false);assert.equal(repairs,0);assert.equal(writes,0);assert.match(typeof reply==='string'?reply:reply?.content||'',/conflicts/)
    await submit(owner,true);assert.equal(repairs,1);assert.equal(writes,1)
    assert.equal(reg.name,'Canonical Player');assert.equal(reg.faction,'pano');assert.equal(reg.roleStatus,'assigned')
    assert.equal(state.links['canonical player'].userId,account);assert.equal(state.links['canonical player'].metaId,'preserved-pin')
  }finally{service.stop();if(originalOwner===undefined)delete process.env.LLR_COMMISSIONER_ID;else process.env.LLR_COMMISSIONER_ID=originalOwner}
  console.log('PASS actual Commissioner link handler: no unauthorized or unconfirmed repair, explicit exact-self-mention repair, unchanged faction and Meta pin.')
}
