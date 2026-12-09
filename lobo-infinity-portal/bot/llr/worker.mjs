import {parentPort,workerData} from 'node:worker_threads'
import {evaluate} from './score.mjs'
parentPort.postMessage(workerData.codes.map(code=>{
 try{return evaluate(code,workerData.details)}
 catch(e){return {issue:['format','profile','roster','group','custom','complexity','incomplete'].includes(e.message)?e.message:'decode'}}
}))
