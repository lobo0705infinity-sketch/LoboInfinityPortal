import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { createPortalRegistration, PORTAL_ORIGIN } from '../bot/aurora-portal-registration.mjs'
import { confirmedPlayer } from '../bot/portal-profile.mjs'

const id = '123456789012345678'
const record = { userId: id, confirmedAt: '2026-12-21', playerName: 'Jake' }
let links = { jake: record }
let time = 1000
const options = {
  clientId: id, secret: 'fixture', enabled: true, now: () => time,
  profile: account => confirmedPlayer(account, links, [{ player:'Jake' }], name => name.toLowerCase()),
  fetchObject: async url => Response.json(url.endsWith('/token')
    ? { access_token:'test-token', scope:'identify' } : { id, username:'Impersonated display name' })
}
const handle = createPortalRegistration(options)
async function request(action, cookie = '', origin = PORTAL_ORIGIN, handler = handle) {
  const req = Readable.from(['{}'])
  req.url = '/aurora-vii/portal?action=' + action
  req.method = ['signin','signout'].includes(action) ? 'POST' : 'GET'
  req.headers = { cookie, origin, 'content-type': 'application/json' }
  const headers = {}
  const result = { headers }
  await handler(req, { setHeader(k,v){headers[k]=v}, writeHead(status,h){result.status=status; Object.assign(headers,h)}, end(body){result.data=JSON.parse(body||'{}')} })
  return result
}
assert.equal((await request('profile','','',createPortalRegistration({...options, enabled:false}))).status,404)
assert.equal((await request('signin','','https://example.org')).status,403)
async function login() {
  const start = await request('signin')
  const url = new URL(start.data.authorizeUrl)
  assert.equal(url.searchParams.get('scope'),'identify')
  const state = url.searchParams.get('state')
  const callback = 'callback&code=test&state=' + state
  const bound = 'aurora_state=' + state
  assert.match((await request(callback)).headers.location,/expired/)
  const result = await request(callback,bound)
  assert.equal(result.headers.location, PORTAL_ORIGIN+'/?signup=verified')
  assert.match((await request(callback,bound)).headers.location,/expired/)
  const set = result.headers['set-cookie'][1]
  assert.match(set,/HttpOnly; Secure; SameSite=Lax/)
  return set.split(';')[0]
}
const cookie = await login()
const me = async c => (await request('profile',c)).data
assert.deepEqual(await me(cookie), {ready:true,signedIn:true,player:'Jake',expires:3601000})
assert.equal(handle.session({headers:{cookie}}),null)
assert.equal((await me(cookie+'x')).signedIn,undefined)
links.other = record
assert.equal((await me(cookie)).player,null)
links = {}
assert.equal((await me(cookie)).player,null)
assert.equal((await request('signout',cookie,'https://example.org')).status,403)
assert.equal((await me(cookie)).signedIn,true)
await request('signout',cookie)
assert.equal((await me(cookie)).signedIn,undefined)
const second = await login()
time += 3600000
assert.equal((await me(second)).signedIn,undefined)
console.log('PASS Portal sign-in, ID binding, conflicting and removed links, isolated sessions, logout, expiry')
