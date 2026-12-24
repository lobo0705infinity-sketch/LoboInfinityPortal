// NAVIGATION REVIEW ONLY. Do not merge this adapter into production.
// The preview uses the original public read-only datasets. It never sends list codes,
// credentials, reports, account changes or Discord actions through the UI.
import { CANONICAL_ARMY_REGISTRY } from '../config/armies'

const message = 'Navigation test only. Nothing was submitted. Use the live Portal for real actions.'
export function installNavigationReview() {
  const originalFetch = window.fetch.bind(window)
  const reply = (value:object, status=200) => Promise.resolve(new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}}))
  window.fetch = (input:RequestInfo|URL, init?:RequestInit) => {
    const req=input instanceof Request?input:null
    const method=(init?.method??req?.method??'GET').toUpperCase()
    const url=new URL(req?.url??String(input),location.origin)
    if(method==='GET'||method==='HEAD'){
      // Do not initiate authentication or privileged reads in this review.
      if(url.pathname==='/api/aurora-signup'&&url.searchParams.get('action')==='status')return reply({ready:true,account:null,registration:null})
      if(url.pathname.startsWith('/api/commissioner')||url.pathname==='/api/aurora-signup'&&url.searchParams.has('action')||url.searchParams.get('action')==='session')return reply({error:message},403)
      return originalFetch(input,init)
    }
    if(method==='POST'&&url.origin===location.origin&&url.pathname==='/api/llh'&&typeof init?.body==='string'){
      let action=''
      try { action=JSON.parse(init.body).action } catch { /* fall through to blocked */ }
      if(action==='status')return reply({verified:true,enrolled:true,signedIn:true,displayName:'Sample preview player'})
      if(action==='community-status')return reply({status:'signed-out'})
      if(action==='choices')return reply({factions:CANONICAL_ARMY_REGISTRY.map(a=>({id:a.id,name:a.name})),missions:['All Comers']})
      if(action==='combat-catalog')return reply({profiles:[],opponents:[],ranges:['0-8','8-16','16-24','24-32','32-48'],states:[],datasetId:'navigation-review',rulesVersion:'Navigation only — no calculations'})
      if(action==='combat-scout')return reply({usage:{available:false,reason:'Tournament benchmark calculations are disabled in test mode.'},recommendations:[]})
      if(action==='workspace-availability')return reply({summary:'Preview only: no availability was retrieved or saved.'})
    }
    return reply({error:message},403)
  }
  // Prevent native form POSTs and external registration, report or login destinations.
  document.addEventListener('submit',event=>{
    event.preventDefault()
    event.stopImmediatePropagation()
    window.alert(message)
  },true)
  document.addEventListener('click',event=>{
    const a=event.target instanceof Element?event.target.closest('a[href]'):null
    if(!(a instanceof HTMLAnchorElement))return
    const url=new URL(a.href,location.origin)
    const text=(a.textContent||'')+' '+(a.getAttribute('aria-label')||'')
    if(url.origin!==location.origin && (
      url.hostname==='forms.gle'||url.hostname==='docs.google.com'&&url.pathname.includes('/forms/')||
      url.hostname==='discord.com'&&url.pathname.includes('/oauth2')||
      url.hostname==='sphere.corvusbelli.com'&&/register|report|submit/i.test(text)||
      /^https?:$/.test(url.protocol)&&/register|submit (?:a )?(?:game|result)|report (?:a |your )?(?:game|match|result)/i.test(text)
    )){
      event.preventDefault();event.stopImmediatePropagation();window.alert(message)
    }
  },true)
  // Prevent analytics beacons in the test interface.
  try{if(typeof navigator.sendBeacon==='function')Object.defineProperty(navigator,'sendBeacon',{value:()=>false,configurable:true})}catch{ /* Preview still avoids installing analytics. */ }
}
