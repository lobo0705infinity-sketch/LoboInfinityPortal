import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {chromium} from 'playwright'
import {combatLabAction} from '../bot/portal-combat-lab.mjs'
import {loadMatchupSource,calculateWorkbench,importedMatchup} from '../bot/matchup-workbench.mjs'

const source=await loadMatchupSource()
const original='https://infinitythecalculator.com/?mode=matchup&unitA=25&factionA=102&groupA=1&profileA=1&optionA=7&coverA=1&unitB=383&factionB=403&groupB=1&profileB=1&optionB=1&coverB=1&range=100'
const setup=importedMatchup(original,source)
const r=await calculateWorkbench({...setup,source})
const selected=r.bands.find(b=>b.range==='32-40').candidates.find(c=>c.ammo.includes('DA')&&c.aroType==='shoot')
const forced=await calculateWorkbench({...setup,source,settings:{...setup.settings,weapon:selected.id,aro:selected.aro}})
const code='Zw9taWxpdGFyeS1vcmRlcnMJIDIgc2VyYXBogSwBAQEACgAoAQMAAACF0QEDAAAAHgECAAAAIgEBAAAAIgEBAAAAg6cBAgAAAIY0AQEAAAATAQEAAAAmAQEAAAAmAQIAAA=='
const usage={available:true,source:'InfinityTheMeta',season:18,tier:300,asOf:'2026-12-22T00:00:00Z',data:[{faction:'Military Orders',games:42},{faction:'PanOceania',games:36}]}
const stamp='20261222T000000Z',cutoff='2026-12-22T00:00:00Z'
const player={player:'fixture',displayName:'Fixture Player',preferredArmy:'Military Orders',armyUsage:[{army:'Military Orders',parentFaction:'PanOceania',classification:'sectorial',games:8,mostRecentGameDate:'2026-12-21',mostRecentGameId:1,tiedForHighestUsage:true}]}
const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:false},logLevel:'error'})
await server.listen()
const port=server.httpServer.address().port
const executablePath=process.env.CHROMIUM_PATH
const browser=await chromium.launch({headless:true,executablePath,args:['--no-sandbox']})
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}})
  const errors=[],seen=[]
  page.on('pageerror',e=>errors.push(e.message))
  // Never contact production or third-party APIs in this browser regression.
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
  await page.route('**/api/llh',async route=>{
    const input=route.request().postDataJSON();seen.push(input.action)
    if(input.action==='status')return route.fulfill({json:{verified:true,signedIn:true}})
    if(input.action!=='combat-stress')assert.equal(input.code,undefined)
    try{return route.fulfill({json:await combatLabAction(input,{source,usageLoader:async()=>usage})})}
    catch(e){return route.fulfill({status:400,json:{error:e.message}})}
  })
  await page.route('**/api/player-ratings',route=>{assert.equal(route.request().method(),'GET');return route.fulfill({json:{version:1,leaderboard:[{player:'fixture',displayName:'Fixture Player',elo:1700,games:8,rank:1,provisional:false}],history:[],metaRatings:[{player:'fixture',rating:1740,provisional:false}]}})})
  await page.route('https://ecwefvuvauaqpary.public.blob.vercel-storage.com/**',route=>{
    const path=new URL(route.request().url()).pathname
    const pointer={schemaVersion:1,snapshotId:stamp,sourceCutoff:cutoff,basePath:`public-snapshots/${stamp}/`}
    const headers={'access-control-allow-origin':'*'}
    if(path.endsWith('/current.json'))return route.fulfill({headers,json:pointer})
    if(path.endsWith('/players.json'))return route.fulfill({headers,json:{...pointer,data:[player]}})
    if(path.endsWith('/january-2027-registration.json'))return route.fulfill({headers,status:404,json:{}})
    return route.fulfill({headers,json:{...pointer,data:[]}})
  })
  await page.goto(`http://127.0.0.1:${port}/combat-lab`,{waitUntil:'domcontentloaded',timeout:60000})
  await page.getByRole('heading',{name:'Combat Lab',exact:true}).waitFor({timeout:60000})
  await page.getByLabel('Import a Calculator share link').fill(original.replace('range=100','range=40'))
  await page.getByRole('button',{name:'Import conditions'}).click()
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('select')).some(s=>s.value==='8-16'))
  assert.equal(await page.getByLabel('Range band').inputValue(),'8-16')
  await page.getByRole('button',{name:'Calculate exact odds'}).click()
  await page.getByRole('heading',{name:'Exact exchange'}).waitFor({timeout:20000})
  const shortHref=await page.getByRole('link',{name:'Open selected exchange in Infinity the Calculator'}).getAttribute('href')
  assert.equal(new URL(shortHref).searchParams.get('range'),'40')
  await page.getByLabel('Import a Calculator share link').fill(shortHref)
  await page.getByRole('button',{name:'Import conditions'}).click()
  await page.waitForFunction(()=>!Array.from(document.querySelectorAll('[role="status"]')).some(x=>x.textContent.includes('Working on')))
  assert.equal(await page.getByLabel('Range band').inputValue(),'8-16')
  await page.getByLabel('Import a Calculator share link').fill(forced.calculator.url)
  await page.getByRole('button',{name:'Import conditions'}).click()
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('select')).some(s=>s.value==='32-40')&&Array.from(document.querySelectorAll('select')).filter(s=>s.value==='102:25:1:7:1'||s.value==='403:383:1:1:1').length===2)
  await page.getByRole('button',{name:'Calculate exact odds'}).click()
  await page.getByRole('heading',{name:'Exact exchange'}).waitFor({timeout:20000})
  assert.match(await page.locator('.combat-result').innerText(),/51\.7%/)
  assert.match(await page.locator('.combat-result').innerText(),/18\.1%/)
  assert.match(await page.locator('.combat-result').innerText(),/81\.2%/)
  const href=await page.getByRole('link',{name:'Open selected exchange in Infinity the Calculator'}).getAttribute('href')
  assert.equal(new URL(href).searchParams.get('weaponA'),new URL(forced.calculator.url).searchParams.get('weaponA'))
  assert.equal(new URL(href).searchParams.get('range'),'100')
  await page.getByLabel('Import a Calculator share link').fill(href)
  await page.getByRole('button',{name:'Import conditions'}).click()
  await page.waitForFunction(()=>!Array.from(document.querySelectorAll('[role="status"]')).some(x=>x.textContent.includes('Working on')))
  assert.equal(await page.getByLabel('Range band').inputValue(),'32-40')
  await page.getByRole('button',{name:'Calculate exact odds'}).click()
  await page.getByRole('heading',{name:'Exact exchange'}).waitFor({timeout:20000})
  assert.match(await page.locator('.combat-result').innerText(),/51\.7%/)
  await page.getByLabel('Legal ARO').selectOption('dodge')
  await page.waitForFunction(()=>document.querySelector('.combat-result h3')?.textContent.includes('dodge'))
  await page.getByRole('button',{name:'List stress test',exact:true}).click()
  await page.getByLabel('Infinity Army code').fill(code)
  await page.getByRole('button',{name:'Stress-test list'}).click()
  await page.getByRole('heading',{name:/Military Orders · 10 tested/}).waitFor({timeout:20000})
  assert.equal(await page.locator('.combat-result > .combat-scroll > table tbody tr').count(),7)
  assert.equal((await page.locator('.combat-result').innerText()).includes(code),false)
  await page.getByRole('button',{name:'Scouting',exact:true}).click()
  await page.getByLabel('Public Portal player').selectOption('fixture')
  await page.getByText(/Portal Elo: 1700/).waitFor({timeout:20000})
  await page.getByText(/42 ITS18 faction appearances/).waitFor()
  await page.getByRole('button',{name:'Test matchup'}).first().click()
  await page.getByRole('heading',{name:'Set up the exchange'}).waitFor()
  assert.notEqual(await page.getByLabel('Model 2 exact profile').inputValue(),'')
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1))
  await page.getByRole('button',{name:'List stress test',exact:true}).click()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1))
  assert.equal(await page.evaluate(c=>JSON.stringify(localStorage).includes(c),code),false)
  assert.deepEqual(errors,[])
  for(const action of ['combat-catalog','combat-import','combat-matchup','combat-stress','combat-scout'])assert.ok(seen.includes(action))
  console.log('PASS - actual /combat-lab route, desktop import/odds/ARO/export, list stress, public scouting to matchup, mobile no horizontal overflow, no private code persistence.')
}finally{await browser.close();await server.close()}
