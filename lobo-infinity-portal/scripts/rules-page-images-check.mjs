import assert from 'node:assert/strict'
import { rulesPageImages } from '../bot/rules-page-images.mjs'
import { createRulesInteractionHandler, retrieveRulesReference } from '../bot/rules-command.mjs'

const logger = { info() {}, warn() {} }
const result = await retrieveRulesReference({
  question: 'Can BS Attack (Shock) with an E/Mitter kill a trooper already in No Wound Incapacitation?',
  deepSeek() { throw new Error('Expected an approved answer') },
})
const citations = result.deepSeek.sources
assert.equal(citations[0].sourceId, 'infinity-rules-n5.3')
const pdfs = await rulesPageImages([citations[0], ...citations], { logger })
assert.deepEqual(pdfs.map(file => file.name), [65, 75, 175].map(n => 'infinity-rules-n5.3-page-' + n + '.jpg'))
for (const file of pdfs) {
  assert.equal(file.attachment.readUInt16BE(0), 0xffd8)
  assert.ok(file.attachment.length < 6_000_000)
}
const faq = { sourceId: 'infinity-faq-n5-v0.1', version: '0.1', page: 'p. 1' }
const [faqPage] = await rulesPageImages([faq])
assert.equal(faqPage.name, 'infinity-faq-n5-v0.1-page-2.jpg')
assert.match(faqPage.description, /p\. 1$/)
assert.deepEqual(await rulesPageImages([{ ...faq, page: 'p. 0' }, { ...faq, page: 'p. 5' }, { ...faq, version: '2' }]), [])
let wikiCalls = 0
const wiki = { url: 'https://infinitythewiki.com/Drop_Bears#FAQs' }
const wikiOptions = { logger, renderWiki: async url => { wikiCalls++; assert.equal(url.href, wiki.url); return faqPage } }
assert.deepEqual(await rulesPageImages([{ url: 'https://example.com/Foo' }, wiki], wikiOptions), [faqPage])
assert.equal(wikiCalls, 1)
assert.deepEqual(await rulesPageImages([{ url: 'https://infinitythewiki.com.example.com/Foo' }], wikiOptions), [])

async function deliver(pageImages, { rejectImages = false, limit, slow = false } = {}) {
  const calls = []
  const interaction = {
    commandName: 'rules', isChatInputCommand: () => true, options: { getString: () => result.question },
    attachmentSizeLimit: limit,
    async deferReply() { this.deferred = true; calls.push(['defer']) },
    async reply(body) { calls.push(['reply', body]) },
    async editReply(body) {
      calls.push(['edit', body])
      if (rejectImages && body.files) throw new Error('Missing Attach Files')
    },
  }
  const retrieve = async () => {
    if (slow) await new Promise(resolve => setTimeout(resolve, 15))
    return result
  }
  await createRulesInteractionHandler({ retrieve, quickReplyMs: 1, logger, pageImages })(interaction)
  return calls
}
for (const slow of [false, true]) {
  const calls = await deliver(async () => pdfs, { slow })
  assert.deepEqual(calls.map(([kind]) => kind), slow ? ['defer', 'edit', 'edit'] : ['reply', 'edit'])
  const original = calls.at(-2)[1]
  const enhanced = calls.at(-1)[1]
  assert.deepEqual(original.embeds[0], enhanced.embeds[0])
  assert.ok(original.embeds[0].fields.some(field => field.name === 'OFFICIAL SOURCES'))
  assert.deepEqual(enhanced.embeds.slice(1).map(x => x.image.url), pdfs.map(x => 'attachment://' + x.name))
  assert.equal(enhanced.files.length, 3)
}
assert.equal((await deliver(async () => pdfs, { limit: 10 })).length, 1)
assert.equal((await deliver(async () => { throw new Error('PDF unavailable') })).length, 1)
assert.equal((await deliver(async () => pdfs, { rejectImages: true })).length, 2)
console.log('Verified rulebook and FAQ images, citation deduplication, wiki selection and Discord reply/edit fallback.')
