import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { access } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { chromium } from 'playwright'
import { printedPageForSource, RULES_MANIFEST_PATH } from './infinity-rules-service.mjs'

const sources = JSON.parse(readFileSync(RULES_MANIFEST_PATH)).sources
const pdfDirectory = resolve(import.meta.dirname, '../.tmp/rules-preview-pdfs')
const run = promisify(execFile)

function pdfTarget(citation) {
  const source = sources.find(item => item.id === citation.sourceId)
  if (!source || citation.version !== source.version) return
  const match = /^(?:(PDF|p\.)\s*)?(\d+)$/i.exec(String(citation.page))
  if (!match) return
  const raw = Number(match[2])
  const physical = match[1]?.toUpperCase() === 'PDF'
  const page = physical ? raw : raw - source.pageMapping.pdfOffset
  if (page < 1 || page > source.pageCount || (!physical && printedPageForSource(source, page) !== String(raw))) return
  return { source, page, label: physical ? 'PDF page ' + page : 'p. ' + raw }
}

async function pdfImage({ source, page, label }) {
  const path = resolve(pdfDirectory, source.sha256 + '.pdf')
  await access(path)
  const { stdout } = await run('pdftoppm', ['-f', String(page), '-l', String(page), '-singlefile',
    '-jpeg', '-jpegopt', 'quality=88', '-scale-to', '2000', path], { encoding: 'buffer', maxBuffer: 6_000_000, timeout: 12000 })
  return { attachment: stdout, name: source.id + '-page-' + page + '.jpg', description: source.title + ' ' + source.version + ', ' + label }
}

function wikiTarget(value) {
  if (!value || !URL.canParse(value)) return
  const url = new URL(value)
  if (url.origin === 'https://infinitythewiki.com' && !url.username && !url.password && !url.search
      && /^\/[\w%:().!+-]+$/.test(url.pathname) && !/^\/Special:/i.test(url.pathname)) return url
}

// Render the publisher's article text in a clean reading view. Network resources
// and scripts stay disabled inside Chromium. A missing section never falls back
// to an unrelated part of the same article.
async function wikiImage(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(9000), redirect: 'error' })
  if (!response.ok) throw new Error('Wiki HTTP ' + response.status)
  const html = await response.text()
  const browser = await chromium.launch({ timeout: 10000 })
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 1100 }, javaScriptEnabled: false, serviceWorkers: 'block' })
    await page.route('**/*', route => route.abort())
    await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 6000 })
    const heading = await page.evaluate(fragment => {
      const article = document.querySelector('#mw-content-text .mw-parser-output')
      const title = document.querySelector('#firstHeading')?.textContent.trim()
      if (!title || !article) return
      let start = article
      if (fragment) {
        const anchor = document.getElementById(fragment)
        if (!anchor || !article.contains(anchor)) return
        start = anchor.closest('h1,h2,h3,h4,h5,h6') || anchor
      }
      const main = document.createElement('main')
      const heading = document.createElement('h1')
      heading.textContent = title
      main.append(heading)
      if (start === article) main.append(article.cloneNode(true))
      else {
        main.append(start.cloneNode(true))
        for (let next = start.nextElementSibling; next; next = next.nextElementSibling) {
          if (/^H[1-6]$/.test(next.tagName) && next.tagName <= start.tagName) break
          main.append(next.cloneNode(true))
        }
      }
      main.querySelectorAll('script,style,link,iframe,object,img,nav,.toc,.mw-editsection,.n5-chapternav,.printfooter,.noprint').forEach(node => node.remove())
      const style = document.createElement('style')
      style.textContent = 'body{margin:0;background:white;color:#161616;font:20px/1.45 Arial,sans-serif}main{padding:25px 38px}h1{font-size:31px;margin:0 0 12px}h2,h3{margin:.5em 0}a{color:#204876}table{border-collapse:collapse}td,th{padding:4px}p,ul{margin:.5em 0}'
      document.head.replaceChildren(style)
      document.body.replaceChildren(main)
      return title
    }, decodeURIComponent(url.hash.slice(1)))
    if (!heading) throw new Error('Cited wiki article or anchor missing')
    const height = Math.min(1100, Math.ceil((await page.locator('main').boundingBox()).height))
    const attachment = await page.screenshot({ type: 'jpeg', quality: 90, clip: { x: 0, y: 0, width: 900, height }, timeout: 6000 })
    return { attachment, name: 'infinity-wiki.jpg', description: heading + (url.hash ? ' — ' + decodeURIComponent(url.hash.slice(1)) : '') + ' · Official Infinity Wiki excerpt' }
  } finally { await browser.close() }
}

export async function rulesPageImages(citations, { logger = console, renderWiki = wikiImage } = {}) {
  const files = []
  const seen = new Set()
  let firstWiki
  for (const citation of citations.slice(0, 8)) {
    firstWiki ??= wikiTarget(citation.url)
    const target = pdfTarget(citation)
    if (!target) continue
    const key = target.source.id + ':' + target.page
    if (seen.has(key)) continue
    seen.add(key)
    try { files.push(await pdfImage(target)) }
    catch (error) { logger.warn?.('Rule page unavailable:', key, error.code || error.message) }
    if (files.length === 3) break
  }
  if (!files.length && firstWiki) {
    try { files.push(await renderWiki(firstWiki)) }
    catch (error) { logger.warn?.('Wiki preview unavailable:', firstWiki.pathname, error.message) }
  }
  return files
}
