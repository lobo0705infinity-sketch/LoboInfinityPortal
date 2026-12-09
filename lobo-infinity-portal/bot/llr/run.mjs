import {Worker} from 'node:worker_threads'
let active=0
export async function calculate(codes,details=false){
 const unavailable=()=>codes.map(()=>({issue:'unavailable'}))
 if(active>=4)return unavailable()
 active++
 try{return await new Promise(resolve=>{
 const w=new Worker(new URL('worker.mjs',import.meta.url),{workerData:{codes,details},execArgv:[],resourceLimits:{maxOldGenerationSizeMb:256}})
 const finish=value=>{clearTimeout(timer);resolve(value);void w.terminate()}
 const timer=setTimeout(()=>finish(unavailable()),details?.mission ? 60000 : details?12000:7000)
 w.once('message',finish);w.once('error',()=>finish(unavailable()));w.once('exit',()=>{clearTimeout(timer);resolve(unavailable())})
 })}catch{return unavailable()}finally{active--}
}
