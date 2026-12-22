import assert from 'node:assert/strict'
import {listEconomy, prioritizeEconomy} from '../bot/build-list-generator.mjs'

const roster = (troopers, orders, rating) => ({ economy:{troopers,orders},rating })
const rank = (xs, points=300) => prioritizeEconomy(xs,points,x=>Math.round(x.rating*100),500)
const short = roster(12,16,99), full = roster(13,14,91), target = roster(14,15,86)
assert.deepEqual(rank([short,full,target]),[target,full])
assert.deepEqual(rank([short,full,roster(14,15,85.99)])[0],full)
assert.deepEqual(rank([short,roster(11,17,97)]),[short])
assert.deepEqual(rank([short,full],200),[short,full])
assert.deepEqual(rank([target,roster(15,18,85)])[0],target)
assert.deepEqual(listEconomy([
 {regular:true,lieutenantOrders:2,strategos:1},
 {baseOrders:2,tacticalOrders:1,nco:true},
 {irregular:true,impetuousWarband:true},
 {regular:true}, // shared order
 {} // peripheral
],4),{troopers:4,orders:7})
console.log('Build List economy checks passed')
