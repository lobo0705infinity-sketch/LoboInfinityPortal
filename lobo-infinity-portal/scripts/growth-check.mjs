import assert from 'node:assert/strict'
import { activity, traffic } from '../src/pages/growth.ts'
const now = Date.UTC(2026,11,18)
const games = [0, 6, 7, 13, 14, -1].map((age,i) => ({
  date: new Date(now-age*86400000).toISOString(), id:i+1,
  player1:'A', player2:['B','C','D','E','b','F'][i]
}))
assert.deepEqual(activity([...games, games[0]],7,now), {
  active:3,before:3,recent:2,prior:2,retained:1,first:1,returning:1,comparable:true,skipped:1,oldest:14
})
assert.equal(activity(games,30,now).comparable,false)
assert.equal(activity([],7,now).oldest,-1)
assert.deepEqual(traffic([{last7Days:14,last30Days:37,allTime:52}]),{week:14,month:37,total:52,daily:2,prior:1})
assert.equal(traffic([]).prior,0)
