import {readFile,stat} from 'node:fs/promises'
import {normalizeExport,syncReviewedExport} from '../bot/igl-sync.mjs'
const args=process.argv.slice(2)
const usage='node scripts/igl-sync-reviewed.mjs --source PATH --registry PATH [--apply]'
const arg=key=>{const i=args.indexOf(key);return i>=0?args[i+1]:''}
try{
  if(!arg('--source')||!arg('--registry')||args.length!==(args.includes('--apply')?5:4))throw Error('Usage: '+usage)
  const read=async path=>{const s=await stat(path);if(!s.isFile()||s.size>4*1024*1024)throw Error('Unusable source');return JSON.parse(await readFile(path,'utf8'))}
  const [source,registry]=await Promise.all([read(arg('--source')),read(arg('--registry'))])
  const apply=args.includes('--apply')
  const root=process.env.RAILWAY_VOLUME_MOUNT_PATH
  if(apply&&!root)throw Error('Private volume not configured')
  const result=apply?await syncReviewedExport(root,source,registry):{...normalizeExport(source,registry).counts,changed:false,dryRun:true}
  console.log(JSON.stringify(result))
}catch{console.error('IGL import refused; existing snapshot was not intentionally changed. Check source, registry, time, and private volume. '+usage);process.exitCode=1}
