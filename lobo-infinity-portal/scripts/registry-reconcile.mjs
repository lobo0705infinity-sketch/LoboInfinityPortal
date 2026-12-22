// Offline only. Never return or log a player's code.
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {ratingKey} from '../shared/portal-elo.mjs'
const names=['Kiratze','Sam','BTSherman','Nighthawkmk2','Cobraprime','Rattlernxt','tau24']
export function audit(registry,rosters){
 const normalize=rows=>rows.map(({key,code})=>({key:ratingKey(key),code:String(code||'').trim().toUpperCase()})).filter(x=>x.code)
 const rows=normalize(registry)
 return names.map(player=>{
  const key=ratingKey(player)
  const matches=rows.filter(x=>x.key===key)
  const sources=new Map()
  for(const {source,entries} of rosters){
   if(!source?.trim())throw Error('Missing roster source')
   for(const entry of normalize(entries).filter(r=>r.key===key)){
    if(!sources.has(source))sources.set(source,new Set())
    sources.get(source).add(entry.code)
   }
  }
  const values=new Set([...matches.map(r=>r.code),...[...sources.values()].flatMap(s=>[...s])])
  const conflict=values.size>1||matches.length>1||rows.some(x=>x.key!==key&&values.has(x.code))||
   rosters.some(r=>normalize(r.entries).some(x=>x.key!==key&&values.has(x.code)))
  const status=key==='tau24'?(matches.length?'Review hold':'Hold blank'):conflict?'Conflict':matches.length?'Registered':sources.size>=2?'Two sources, review':'Need independent evidence'
  return {player,status,sourceCount:sources.size}
 })
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const parse=async path=>JSON.parse(await readFile(path,'utf8'))
  const rows=await parse(join(process.env.RAILWAY_VOLUME_MOUNT_PATH,'private-player-codes.json'))
  console.table(audit(rows,process.argv[2]?await parse(process.argv[2]):[]))
 }catch{console.error('Cannot verify private inputs. No changes made.');process.exitCode=1}
}
