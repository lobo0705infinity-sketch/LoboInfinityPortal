import {parentPort,workerData} from 'node:worker_threads'
import {evaluate} from './score.mjs'
const results=[]
for(const code of workerData.codes){
 try{results.push(await evaluate(code,workerData.details))}
 catch(e){results.push({issue:['format','profile','roster','group','custom','complexity','incomplete'].includes(e.message)?e.message:'decode'})}
}
parentPort.postMessage(results)
