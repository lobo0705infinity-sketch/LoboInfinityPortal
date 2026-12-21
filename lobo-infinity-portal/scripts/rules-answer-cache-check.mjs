import assert from 'node:assert/strict'
import { createRulesAnswerCache } from '../bot/rules-answer-cache.mjs'
import { retrieveRulesReference } from '../bot/rules-command.mjs'

let calls = 0
const question = 'purple bananas orbit a quantum teapot'
const deepSeek = async ({ question }) => {
  calls++
  return { question, status: 'DEEPSEEK RULES ANSWER', deepSeek: { answer: 'test', sources: [{ id: 'E0001' }] } }
}
const ask = (q = question) => retrieveRulesReference({ question: q, deepSeek })
const [a, b] = await Promise.all([ask(), ask()])
assert.deepEqual(a, b)
a.deepSeek.answer = 'changed'
assert.equal((await ask()).deepSeek.answer, 'test')
assert.equal(calls, 1)
await ask(question + ' without LoF')
assert.equal(calls, 2)

let time = 0
const cache = createRulesAnswerCache({ limit: 1, ttlMs: 10, now: () => time })
const request = { question, corpus: {}, modelResolution: {} }
const index = {}
const run = (provider = deepSeek) => cache(request, index, provider)
calls = 0
await run(async () => ({ status: 'AI RULES ANSWER UNAVAILABLE', limitation: 'HTTP 402' }))
await assert.rejects(run(async () => { throw Error('timeout') }), /timeout/)
await run()
await run()
assert.equal(calls, 1)
time = 10
await run()
assert.equal(calls, 2)
await cache(request, {}, deepSeek)
await run()
assert.equal(calls, 4)
request.corpus = {}
await run()
request.modelResolution = { models: ['other'] }
await run()
assert.equal(calls, 6)
console.log('PASS: repeated and concurrent questions, isolation, errors, expiry, eviction, benchmark, corpus and model changes')
