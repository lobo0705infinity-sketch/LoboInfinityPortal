import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {chromium} from 'playwright'

const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:false},logLevel:'error'})
await server.listen()
const origin='http://127.0.0.1:'+server.httpServer.address().port
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']})
const sample='Zw9taWxpdGFyeS1vcmRlcnMJIDIgc2VyYXBogSwBAQEACgAoAQMAAACF0QEDAAAAHgECAAAAIgEBAAAAIgEBAAAAg6cBAgAAAIY0AQEAAAATAQEAAAAmAQEAAAAmAQIAAA=='
const profile={id:'102:25:1:7:1',name:'Bagh-Mari fixture',armyId:102,army:'Acontecimento',loadout:'Sniper',bs:12,cc:14,wip:13,arm:2,bts:0,wounds:1,fireteamCapable:true}
const calls=[]
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}})
 let verified=true
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 // No real deployment, OAuth call, external Army decoder or Discord mutation.
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
 await page.route('**/api/llh',async route=>{
  const input=route.request().postDataJSON();calls.push(input)
  const outputs={
   status:{verified,signedIn:verified},choices:{factions:[{id:'102',name:'Fixture army'}],missions:['All Comers']},
   analyze:{summary:'Fixture analysis',sections:[['Tactics','Fixture tactics']]},
   'workspace-random':{lists:[{code:sample,url:'https://infinitytheuniverse.com/army/list/'+encodeURIComponent(sample),title:'Fixture random list',rows:[[1,'Fixture trooper',20]],teams:[]}]},
   'workspace-identify':{summary:'Fixture identification sheet',files:[{name:'fixture.pdf',data:Buffer.from('fixture').toString('base64')}]},
   'workspace-tts':{summary:'Fixture TTS',files:[{name:'fixture.json',data:Buffer.from('{}').toString('base64')}]},
   'workspace-mission':{kind:'resolved',mission:{name:'Supplies',source:'ITS18',url:'https://infinitygeist.com/fixture',current:true},matches:[]},
   rules:{title:'Fixture official reference',answer:'Fixture rules answer',sources:['https://infinitythewiki.com/']},
   'combat-catalog':{profiles:[profile],opponents:[],ranges:['0-8','8-16','16-24','32-40'],states:['normal'],datasetId:'fixture',rulesVersion:'fixture'},
   'combat-scout':{usage:{available:false,reason:'Fixture offline'},recommendations:[]},
   'workspace-counters':{target:profile.name,army:'Fixture army',range:'all',results:[{name:'Fixture counter',state:'unlinked',weapon:'Rifle',bands:[{range:'16-24',aroWeapon:'Rifle',reactiveWin:42,meaningfulEffect:17,survival:80}]}]},
   'workspace-availability':{results:[{content:'Availability saved',files:[]}]},
   'workspace-exchange':{results:[{content:'Fixture private list saved and locked. Game code: LLH-1234567890123456',files:[]}]}
  }
  if(input.action==='workspace-identify')assert.equal(input.externalConsent,true)
  if(input.action==='workspace-exchange')assert.equal(input.confirm,true)
  return route.fulfill(outputs[input.action]?{json:outputs[input.action]}:{status:400,json:{error:'Unexpected fixture action'}})
 })
 await page.goto(origin+'/army-lab');await page.getByRole('heading',{name:'Army Lab',exact:true}).waitFor({timeout:60000})
 await page.getByLabel('Infinity Army code').fill(sample)
 await page.getByRole('button',{name:'Analyze list',exact:true}).last().click()
 await page.getByText('Fixture analysis').waitFor()
 await page.getByRole('button',{name:'Random List',exact:true}).click()
 await page.getByRole('button',{name:'Generate random legal list'}).click()
 await page.getByRole('heading',{name:'Fixture random list'}).waitFor()
 await page.getByRole('button',{name:'ID Sheet'}).click()
 assert.ok(await page.getByRole('button',{name:'Generate identification sheet'}).isDisabled())
 await page.getByLabel(/I own this list/).check()
 await page.getByRole('button',{name:'Generate identification sheet'}).click()
 await page.getByRole('button',{name:'Download fixture.pdf'}).waitFor()
 await page.getByRole('button',{name:'TTS Export'}).click()
 await page.getByRole('button',{name:'Download TTS JSON'}).click()
 await page.getByRole('button',{name:'Download fixture.json'}).waitFor()
 await page.getByRole('link',{name:'Open Stress Test'}).click()
 await page.getByRole('heading',{name:'Army Lab · Stress test'}).waitFor()
 await page.goto(origin+'/combat-lab');await page.getByRole('button',{name:'ARO counters'}).click()
 await page.getByLabel('Enemy target exact profile').selectOption(profile.id)
 await page.getByRole('button',{name:'Find counters'}).click()
 await page.getByText(/Fixture counter/).first().waitFor()
 await page.goto(origin+'/scouting');await page.getByRole('heading',{name:'Scouting',exact:true}).waitFor()
 await page.getByLabel('Public Portal player').waitFor()
 await page.goto(origin+'/rules-missions');await page.getByLabel('Ask a rules question').fill('Can I use Alert?')
 await page.getByRole('button',{name:'Check rules'}).click();await page.getByText('Fixture rules answer').waitFor()
 await page.getByLabel('Scenario name').fill('Supplies');await page.getByRole('button',{name:'Find mission'}).click()
 await page.getByRole('link',{name:/Supplies · ITS18/}).waitFor()
 await page.goto(origin+'/game-workspace');await page.getByRole('heading',{name:'Game workspace'}).waitFor()
 await page.getByLabel('Action').selectOption('set')
 await page.getByRole('button',{name:'Save availability'}).click()
 await page.getByText('Availability saved').waitFor()
 await page.getByRole('button',{name:'Private list exchange'}).click()
 await page.getByLabel('Action').selectOption('join')
 await page.getByLabel(/LLH game code/).fill('LLH-1234567890123456')
 await page.getByLabel('Your own Infinity Army code').fill(sample)
 assert.ok(await page.getByRole('button',{name:'Join and lock lists'}).isDisabled())
 await page.getByLabel(/Confirm this private list exchange action/).check()
 await page.getByRole('button',{name:'Join and lock lists'}).click()
 await page.getByText(/Fixture private list saved and locked/).waitFor()
 assert.equal(await page.getByLabel('Your own Infinity Army code').inputValue(),'')
 assert.equal(await page.evaluate(code=>JSON.stringify(localStorage).includes(code),sample),false)
 for(const route of ['/army-lab','/army-lab?tab=stress','/combat-lab','/scouting','/rules-missions','/game-workspace']){
  await page.setViewportSize({width:390,height:844});await page.goto(origin+route);await page.locator('main h1').first().waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route+' overflows')
 }
 verified=false
 await page.goto(origin+'/game-workspace');await page.getByRole('button',{name:'Sign in with Discord'}).waitFor()
 assert.ok(await page.getByRole('button',{name:'Show availability'}).isDisabled())
 assert.deepEqual(errors,[])
 for(const action of ['analyze','workspace-random','workspace-identify','workspace-tts','workspace-counters','combat-scout','rules','workspace-mission','workspace-availability','workspace-exchange'])assert.ok(calls.some(c=>c.action===action),action)
 console.log('PASS - actual Portal routes desktop/mobile, Army Lab private actions, counter view, public scouting, rules/mission refs, availability and list-exchange confirmation, guest gate, no roster localStorage.')
}finally{await browser.close();await server.close()}
