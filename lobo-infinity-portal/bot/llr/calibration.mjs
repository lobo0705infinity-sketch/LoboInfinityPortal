import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
// Fixed 7.6 reference. Sorted hundredths per metric, equal credit for ties.
const reference=JSON.parse(gunzipSync(Buffer.from(readFileSync(new URL('./reference.b64',import.meta.url),'utf8'),'base64')))
export const population=reference.Capability.length
export const hundredths=x=>Math.round(x*100+1e-8)/100
export function percentile(name,raw){
 const a=reference[name],v=Math.round(raw*100+1e-8)
 if(!Array.isArray(a)||a.length!==population||!Number.isFinite(v))throw Error('Missing calibration for '+name)
 function bound(upper){
  let lo=0,hi=a.length
  while(lo<hi){
   const mid=(lo+hi)>>>1
   if(a[mid]<v||(upper&&a[mid]===v))lo=mid+1
   else hi=mid
  }
  return lo
 }
 return hundredths(50*(bound(false)+bound(true))/a.length)
}
export const standing=rating=>'Global top '+Math.max(1,Math.ceil(100-rating))+'%'
export const capabilityLine=raw=>'🔷 **Capability '+raw.toFixed(2)+'/100 · '+standing(percentile('Capability',raw))+'**'
