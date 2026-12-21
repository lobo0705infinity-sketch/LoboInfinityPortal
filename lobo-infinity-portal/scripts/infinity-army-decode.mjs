#!/usr/bin/env node

/*
 * Standalone Infinity Army list decoder.
 *
 * Army-code byte parsing is ported from twonirwana/Infinity-Data:
 * https://github.com/twonirwana/Infinity-Data
 *
 * Infinity-Data is MIT licensed.
 * Copyright (c) 2020 Oliver Matthews.
 * See docs/third-party/Infinity-Data-MIT-NOTICE.md.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ARMY_INTELLIGENCE_PIPELINE_VERSION } from './army-intelligence-snapshot-schema.mjs'

const portalRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const defaultOutputDir = resolve(portalRoot, '.tmp', 'army-decode')
const infinityDataBaseUrl =
  process.env.INFINITY_DATA_BASE_URL || 'https://infinity.2nirwana.de/cards'
export const ARMY_INTELLIGENCE_DECODER_VERSION = 'army-intelligence-decoder-v5'

const parentFactionBySectorialSlug = new Map([
  ['operations', 'ALEPH'],
  ['tartary', 'Ariadna'],
])

export async function decodeArmyListToFiles({
  input,
  jsonPath,
  csvPath,
  outputDir = defaultOutputDir,
  signal,
} = {}) {
  const list = await decodeArmyList({ input, signal })
  const csv = toCsv(list)

  const safeName = slugify(list.listName || list.sectorial || 'army-list')
  const codeHash = createHash('sha256').update(list.armyCode).digest('hex').slice(0, 12)
  const finalJsonPath = resolve(jsonPath || outputDir, jsonPath ? '' : `${safeName}-${codeHash}.json`)
  const finalCsvPath = resolve(csvPath || outputDir, csvPath ? '' : `${safeName}-${codeHash}.csv`)

  await mkdir(dirname(finalJsonPath), { recursive: true })
  await mkdir(dirname(finalCsvPath), { recursive: true })
  await writeFile(finalJsonPath, `${JSON.stringify(list, null, 2)}\n`, 'utf8')
  await writeFile(finalCsvPath, csv, 'utf8')

  return {
    csvPath: finalCsvPath,
    jsonPath: finalJsonPath,
    list,
  }
}

export async function decodeArmyList({ input, signal } = {}) {
  if (!input) {
    throw new Error('Missing required --input value.')
  }

  let armyCode = normalizeArmyCodeInput(input)
  let codeData
  try {
    codeData = decodeArmyCode(armyCode)
  } catch (error) {
    const repaired = repairAppendedScoreSuffix(armyCode)
    if (!repaired) {
      throw new Error('Invalid Army Code: malformed or contaminated source value.', { cause: error })
    }
    armyCode = repaired.armyCode
    codeData = repaired.codeData
  }
  const html = await fetchInfinityDataOverview(armyCode, signal)
  const resolved = parseInfinityDataOverview(html)
  return buildStructuredList(armyCode, codeData, resolved)
}

export function repairAppendedScoreSuffix(armyCode) {
  // Form submissions sometimes paste the literal label "list" onto a complete code.
  // Never scan arbitrary text or truncate a code that already parses.
  if (armyCode.endsWith('list')) {
    try { decodeArmyCode(armyCode); return null } catch { /* incomplete frame */ }
    const candidate = armyCode.slice(0, -4)
    try {
      const base64 = decodeURIComponent(candidate)
      if (Buffer.from(base64,'base64').toString('base64') !== base64) return null
      const codeData = decodeArmyCode(candidate)
      if (!codeData.sectorialId || !codeData.sectorialSlug || !codeData.maxPoints ||
          !codeData.combatGroups.length || codeData.combatGroups.some(g => !g.members.length)) return null
      return {armyCode:candidate, codeData, suffix:'list'}
    } catch { return null }
  }
  if (!/\d$/.test(armyCode)) return null
  const repairs = []
  for (let count = 1; count <= Math.min(6, armyCode.length); count += 1) {
    const suffix = armyCode.slice(-count)
    if (!/^\d+$/.test(suffix)) break
    const candidate = armyCode.slice(0, -count)
    try {
      repairs.push({ armyCode: candidate, codeData: decodeArmyCode(candidate), suffix })
    } catch {
      // Keep looking for the unique structurally complete Army Code prefix.
    }
  }
  // Text fields commonly append a numeric game score directly to the code.
  // Prefer the longest numeric suffix whose removal yields a complete payload;
  // shorter removals can decode to the same bytes because Node tolerates a
  // dangling Base64 character.
  return repairs.at(-1) || null
}

export function normalizeArmyCodeInput(input) {
  const trimmed = String(input).trim()

  try {
    const url = new URL(trimmed)
    for (const key of ['armyData', 'armyCode', 'code', 'list']) {
      const value = url.searchParams.get(key)
      if (value) {
        return value.trim()
      }
    }

    const candidates = url.pathname
      .split('/')
      .map((part) => part.trim())
      .filter(Boolean)
      .reverse()

    const pathCode = candidates.find((part) => /%3D|=|[A-Za-z0-9_-]{24,}/.test(part))
    if (pathCode) {
      return pathCode
    }
  } catch {
    // Raw army codes are not URLs.
  }

  return trimmed
}

export function decodeArmyCode(input) {
  const armyCode = decodeURIComponent(input)
  const bytes = Buffer.from(armyCode, 'base64')
  let offset = 0

  function readVli() {
    const value = bytes.readInt8(offset)
    if (value < 0) {
      const result = bytes.readUInt16BE(offset) & ~(1 << 15)
      offset += 2
      return result
    }
    offset += 1
    return value
  }

  function readString() {
    const length = readVli()
    const value = bytes.subarray(offset, offset + length).toString('utf8')
    offset += length
    return value
  }

  function nextBytesAre(expected) {
    if (offset + expected.length > bytes.length) return false
    return expected.every((value, index) => bytes[offset + index] === value)
  }

  function parseMemberModifiers(hasFollowingMember) {
    if (nextBytesAre([0, 1])) {
      offset += 2
      const modifierCount = readVli()
      const modifiers = []

      for (let index = 0; index < modifierCount; index += 1) {
        modifiers.push(readString())
      }

      return modifiers
    }

    const zeroOnlyFraming = hasFollowingMember ? [0, 0, 0] : [0, 0]
    if (nextBytesAre(zeroOnlyFraming)) {
      offset += 2
      return []
    }

    if (nextBytesAre([0])) {
      offset += 1
      return []
    }

    throw new Error(`Unsupported Army code member framing at byte ${offset}.`)
  }

  const sectorialId = readVli()
  const sectorialSlug = readString()
  const armyNameLength = bytes.readUInt8(offset)
  offset += 1
  const armyName = bytes.subarray(offset, offset + armyNameLength).toString('utf8')
  offset += armyNameLength
  const maxPoints = readVli()
  const combatGroupCount = readVli()
  // Member IDs can be nonzero. Determine optional fields once per export,
  // never from the zeros around a single member (which may be the next ID).
  const start = offset
  const flag = () => {
    const value = bytes.readUInt8(offset++)
    if (value > 1) throw Error('Invalid Army presence flag')
    return value
  }
  for (const version of [3, 2, 1]) {
    offset = start
    try {
      const groups = []
      for (let i = 0; i < combatGroupCount; i++) {
        const combatGroupId = readVli()
        const versionSwitch = version >= 2 ? flag() : 0
        const reinforcement = versionSwitch ? flag() : null
        const size = readVli()
        const members = []
        let fillerZero = null
        for (let j = 0; j < size; j++) {
          const memberId = readVli()
          if (versionSwitch && j === 0) fillerZero = memberId
          const unitId = readVli(), groupId = readVli(), optionId = readVli()
          if (!unitId || !optionId || flag()) throw Error('Unsupported member or custom Spec-Ops entry')
          const modifiers = []
          if (version === 3 && flag()) {
            const count = readVli()
            for (let k = 0; k < count; k++) {
              const raw = readString()
              JSON.parse(raw)
              modifiers.push(raw)
            }
          }
          members.push({ combinedId: `${sectorialId}-${unitId}-${groupId}-${optionId}-1`, groupId, modifiers, optionId, unitId })
        }
        groups.push({ combatGroup: i + 1, combatGroupId, fillerZero, members, reinforcement, versionSwitch })
      }
      if (offset === bytes.length) return {
        byteLength: bytes.length, combatGroupCount, combatGroups: groups,
        listName: armyName, maxPoints, sectorialId, sectorialSlug,
      }
    } catch {
      // Retry the entire buffer under the preceding schema.
    }
  }
  // Retain support for older mixed exports and their existing diagnostics.
  offset = start
  const combatGroups = []

  for (let index = 0; index < combatGroupCount; index += 1) {
    const combatGroupId = readVli()
    const versionSwitch = readVli()
    const reinforcement = versionSwitch === 1 ? readVli() : null
    const size = readVli()
    const fillerZero = versionSwitch === 1 ? readVli() : null
    const members = []

    for (let memberIndex = 0; memberIndex < size; memberIndex += 1) {
      if (versionSwitch === 0) {
        readVli()
      }
      const unitId = readVli()
      const groupId = readVli()
      const optionId = readVli()
      const hasFollowingMember = memberIndex < size - 1 && versionSwitch === 1
      const modifiers = parseMemberModifiers(hasFollowingMember)

      members.push({
        combinedId: `${sectorialId}-${unitId}-${groupId}-${optionId}-1`,
        groupId,
        modifiers,
        optionId,
        unitId,
      })

      if (hasFollowingMember) {
        readVli()
      }
    }

    combatGroups.push({
      combatGroup: index + 1,
      combatGroupId,
      fillerZero,
      members,
      reinforcement,
      versionSwitch,
    })
  }

  if (offset !== bytes.length) {
    throw new Error(`Army code decode ended at byte ${offset}, expected ${bytes.length}.`)
  }

  return {
    byteLength: bytes.length,
    combatGroupCount,
    combatGroups,
    listName: armyName,
    maxPoints,
    sectorialId,
    sectorialSlug,
  }
}

async function fetchInfinityDataOverview(armyCode, signal) {
  const url = new URL(`${infinityDataBaseUrl.replace(/\/+$/, '')}/generate`)
  url.searchParams.set('armyData', normalizeArmyCodeForInfinityDataTransport(armyCode))
  url.searchParams.set('unit', 'inch')
  url.searchParams.set('style', 'a4_overview')
  url.searchParams.set('showEquipmentWeapons', 'on')
  url.searchParams.set('showSkillWeapon', 'on')

  const response = await fetch(url, {
    redirect: 'follow',
    signal,
    headers: {
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
  })

  const body = await response.text()
  if (!response.ok || !body.includes('Army List:')) {
    if (isDeterministicInvalidArmyCodeResponse(response.status, body)) {
      throw new Error('Invalid IDs in Army Code: Infinity-Data deterministically rejected an out-of-date unit option.')
    }
    throw new Error(`Infinity-Data decode failed with HTTP ${response.status}: ${body.slice(0, 180)}`)
  }

  return body
}

export function isDeterministicInvalidArmyCodeResponse(status, body) {
  const html = String(body || '')
  return Number(status) === 200 &&
    !html.includes('Army List:') &&
    /<title>\s*Errors in Army Code\s*<\/title>/i.test(html) &&
    /could not resolved\.\s*Most likely it is out of date\./i.test(html) &&
    /<t[hd][^>]*>[\s\S]*?\bID\b[\s\S]*?<\/t[hd]>[\s\S]*?<t[hd][^>]*>[\s\S]*?\bName\b[\s\S]*?<\/t[hd]>[\s\S]*?<t[hd][^>]*>[\s\S]*?\bError\b[\s\S]*?<\/t[hd]>/i.test(html) &&
    /<td[^>]*>\s*\d+-\d+-\d+\s*<\/td>[\s\S]*<td[^>]*>[\s\S]*<\/td>[\s\S]*<td[^>]*>\s*Unit option not found in sectorial\s*<\/td>/i.test(html)
}

export function normalizeArmyCodeForInfinityDataTransport(armyCode) {
  const decoded = decodeURIComponent(armyCode)
  const padding = decoded.match(/=+/)

  return padding
    ? decoded.slice(0, padding.index + padding[0].length)
    : decoded
}

function parseInfinityDataOverview(html) {
  const cards = []
  const cardPattern =
    /<div class="card" data-info="combinedId:([^"]+)">([\s\S]*?)(?=<div class="card" data-info=|<div class="card">\s*<div class="card-header">\s*<h2 class="card-header-title">Army List:|$)/g
  let cardMatch = cardPattern.exec(html)

  while (cardMatch) {
    const block = cardMatch[2]
    cards.push({
      combinedId: cardMatch[1],
      equipment: textContent(matchFirst(block, /<b>Equipment:<\/b>\s*<span>([\s\S]*?)<\/span>/)),
      group: Number(textContent(matchFirst(block, /<div class="unit-group-number">([\s\S]*?)<\/div>/))),
      icons: [...block.matchAll(/image\/(hackable|regular|irregular|impetuous|lieutenant|cube|cube-2)\.svg/g)].map(
        (match) => match[1],
      ),
      profile: textContent(matchFirst(block, /<h2 class="card-header-title">([\s\S]*?)<\/h2>/)),
      skills: textContent(matchFirst(block, /<b>Skills:<\/b>\s*<span>([\s\S]*?)<\/span>/)),
      structure: parseProfileStructure(block),
      troopType: textContent(matchFirst(block, /<div class="typ-and-category">\s*<div>([\s\S]*?)<\/div>/)),
      weapons: [...block.matchAll(/<td class="weapon-table-name-header">([\s\S]*?)<\/td>/g)].map((match) =>
        textContent(match[1]),
      ),
      wounds: parseProfileWounds(block),
    })
    cardMatch = cardPattern.exec(html)
  }

  const listBlock = html.slice(html.indexOf('Army List:'))
  const listHeader = textContent(matchFirst(listBlock, /<h2 class="card-header-title">Army List:\s*([\s\S]*?)<\/h2>/))
  const listRows = []
  const groupPattern =
    /<div class="army-group-title">Group:\s*(\d+)<\/div>([\s\S]*?)(?=<div class="army-group-title">|<div class="army-list-footer">)/g
  let groupMatch = groupPattern.exec(listBlock)

  while (groupMatch) {
    const combatGroup = Number(groupMatch[1])
    for (const rowMatch of groupMatch[2].matchAll(
      /<div class="army-list-row">\s*<div class="flex-grow">([\s\S]*?)<\/div>\s*<div>([\s\S]*?)<\/div>/g,
    )) {
      const cost = parseCost(textContent(rowMatch[2]))
      listRows.push({
        combatGroup,
        points: cost.points,
        swc: cost.swc,
        unit: textContent(rowMatch[1]),
      })
    }
    groupMatch = groupPattern.exec(listBlock)
  }

  return {
    cards,
    listHeader,
    listRows,
  }
}

function buildStructuredList(armyCode, codeData, resolved) {
  const cardsById = new Map()
  for (const card of resolved.cards) {
    const entries = cardsById.get(card.combinedId) || []
    entries.push(card)
    cardsById.set(card.combinedId, entries)
  }

  const rowsByGroup = new Map()
  const rowsByGroupAndUnit = new Map()
  for (const row of resolved.listRows) {
    const groupRows = rowsByGroup.get(row.combatGroup) || []
    groupRows.push(row)
    rowsByGroup.set(row.combatGroup, groupRows)

    const key = `${row.combatGroup}:${row.unit}`
    const entries = rowsByGroupAndUnit.get(key) || []
    entries.push(row)
    rowsByGroupAndUnit.set(key, entries)
  }

  const entries = []
  const warnings = []
  for (const group of codeData.combatGroups) {
    for (const member of group.members) {
      const card = shift(cardsById.get(member.combinedId))
      const listRow =
        shift(rowsByGroup.get(group.combatGroup)) ||
        matchCostRowByNormalizedName(rowsByGroupAndUnit, group.combatGroup, card)
      const orderTypes = classifyOrders(card?.icons || [])
      const skills = card?.skills || ''
      const equipment = card?.equipment || ''

      if (!card || !listRow) {
        warnings.push({
          combatGroup: group.combatGroup,
          combinedId: member.combinedId,
          groupId: member.groupId,
          message: !card
            ? 'Decoded army entry did not resolve to an Infinity-Data card.'
            : 'Decoded army entry resolved to a card but did not match an Infinity-Data cost row.',
          optionId: member.optionId,
          profile: card?.profile || '',
          unitId: member.unitId,
        })
      }

      entries.push({
        combatGroup: group.combatGroup,
        combinedId: member.combinedId,
        chainOfCommand: hasExactSkillToken(skills, 'Chain of Command'),
        forwardObserver: hasExactSkillToken(skills, 'Forward Observer'),
        hacker: isHackerProfile(skills, equipment),
        lieutenant: /lieutenant/i.test(`${skills} ${(card?.icons || []).join(' ')}`),
        orderTypes,
        points: listRow?.points ?? 0,
        profile: card?.profile || listRow?.unit || '',
        equipment: splitProfileTokens(equipment),
        skills: splitSkillTokens(skills).map(normalizeSkillTokenForDisplay),
        specialist: /\bSpecialist Operative\b/i.test(skills),
        doctor: /\bDoctor\b/i.test(skills),
        engineer: /\bEngineer\b/i.test(skills),
        swc: listRow?.swc ?? 0,
        structure: card?.structure ?? null,
        troopType: normalizeTroopType(card?.troopType),
        unit: listRow?.unit || card?.profile || '',
        weapons: (card?.weapons || []).map(normalizeWeaponToken).filter(Boolean),
        wounds: card?.wounds ?? null,
      })
    }
  }

  const totals = entries.reduce(
    (accumulator, entry) => ({
      combatGroups: Math.max(accumulator.combatGroups, entry.combatGroup),
      points: accumulator.points + entry.points,
      swc: accumulator.swc + entry.swc,
    }),
    { combatGroups: 0, points: 0, swc: 0 },
  )

  const orderCounts = entries.reduce(
    (accumulator, entry) => {
      for (const order of entry.orderTypes) {
        accumulator[order] = (accumulator[order] || 0) + 1
      }
      return accumulator
    },
    { impetuous: 0, irregular: 0, lieutenant: 0, regular: 0 },
  )

  return {
    armyCode,
    combatGroups: codeData.combatGroups.map((group) => ({
      combatGroup: group.combatGroup,
      entries: entries.filter((entry) => entry.combatGroup === group.combatGroup),
    })),
    decoderVersion: ARMY_INTELLIGENCE_DECODER_VERSION,
    pipelineVersion: ARMY_INTELLIGENCE_PIPELINE_VERSION,
    faction: parentFactionBySectorialSlug.get(codeData.sectorialSlug) || codeData.sectorialSlug,
    incomplete: warnings.length > 0,
    listName: codeData.listName,
    orderCounts,
    sectorial: normalizeSectorialName(codeData.sectorialSlug),
    sectorialId: codeData.sectorialId,
    source: {
      decoder: 'twonirwana/Infinity-Data ArmyCodeLoader format port',
      resolver: infinityDataBaseUrl,
    },
    totals,
    warnings,
  }
}

function matchCostRowByNormalizedName(rowsByGroupAndUnit, combatGroup, card) {
  if (!card?.profile) {
    return null
  }

  const normalizedProfile = normalizeCostLookupName(card.profile)
  for (const [key, rows] of rowsByGroupAndUnit.entries()) {
    if (!key.startsWith(`${combatGroup}:`) || rows.length === 0) {
      continue
    }

    const unitName = key.slice(String(combatGroup).length + 1)
    const normalizedUnit = normalizeCostLookupName(unitName)
    if (
      normalizedProfile === normalizedUnit ||
      normalizedProfile.startsWith(normalizedUnit) ||
      normalizedUnit.startsWith(normalizedProfile)
    ) {
      return shift(rows)
    }
  }

  return null
}

function toCsv(list) {
  const rows = [
    [
      'faction',
      'sectorial',
      'listName',
      'combatGroup',
      'unit',
      'profile',
      'points',
      'swc',
      'structure',
      'troopType',
      'skills',
      'equipment',
      'weapons',
      'wounds',
      'orderTypes',
      'lieutenant',
      'hacker',
      'forwardObserver',
      'chainOfCommand',
      'specialist',
      'doctor',
      'engineer',
      'combinedId',
    ],
  ]

  for (const group of list.combatGroups) {
    for (const entry of group.entries) {
      rows.push([
        list.faction,
        list.sectorial,
        list.listName,
        entry.combatGroup,
        entry.unit,
        entry.profile,
        entry.points,
        entry.swc,
        entry.structure ?? '',
        entry.troopType,
        entry.skills.join('|'),
        entry.equipment.join('|'),
        entry.weapons.join('|'),
        entry.wounds ?? '',
        entry.orderTypes.join('|'),
        entry.lieutenant,
        entry.hacker,
        entry.forwardObserver,
        entry.chainOfCommand,
        entry.specialist,
        entry.doctor,
        entry.engineer,
        entry.combinedId,
      ])
    }
  }

  return `${rows.map((row) => row.map(csvCell).join(',')).join('\n')}\n`
}

function classifyOrders(icons) {
  const orders = []
  if (icons.includes('regular')) {
    orders.push('regular')
  }
  if (icons.includes('irregular')) {
    orders.push('irregular')
  }
  if (icons.includes('impetuous')) {
    orders.push('impetuous')
  }
  const lieutenantCount = icons.filter((icon) => icon === 'lieutenant').length
  for (let index = 0; index < lieutenantCount; index += 1) {
    orders.push('lieutenant')
  }
  return orders
}

function isHackerProfile(skills, equipment) {
  return (
    hasExactSkillToken(skills, 'Hacker') ||
    splitSkillTokens(equipment).some((item) => isRecognizedHackerDevice(item))
  )
}

function isRecognizedHackerDevice(equipment) {
  const device = normalizeSkillToken(equipment)

  return (
    device === 'hacking device' ||
    device === 'hacking device plus' ||
    device === 'killer hacking device' ||
    device === 'evo hacking device'
  )
}

export function hasExactSkillToken(skills, expectedSkill) {
  const expected = normalizeSkillToken(expectedSkill)

  return splitSkillTokens(skills).some((skill) => normalizeSkillToken(skill) === expected)
}

function splitSkillTokens(skills) {
  return String(skills || '')
    .split(',')
    .map((skill) => skill.trim())
    .filter(Boolean)
}

function splitProfileTokens(value) {
  return String(value || '')
    .split(',')
    .map(normalizeProfileToken)
    .filter(Boolean)
}

function normalizeProfileToken(value) {
  return String(value || '')
    .replace(/[â€œâ€â€³]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeSkillToken(skill) {
  return String(skill || '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[“”″]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function normalizeWeaponToken(value) {
  return normalizeProfileToken(value).replace(/\s+\[[^\]]+\]$/, '')
}

function normalizeCostLookupName(value) {
  return normalizeProfileToken(value)
    .replace(/&(?:#0*39|apos);/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/\s+-\s+seed-embryo$/i, '')
    .replace(/[^a-z0-9]+/gi, '')
    .toLowerCase()
}

function normalizeSkillTokenForDisplay(skill) {
  return normalizeProfileToken(skill)
}

function normalizeTroopType(value) {
  return String(value || '').trim().toUpperCase()
}

function parseCost(value) {
  return {
    points: Number(value.match(/(\d+(?:\.\d+)?)\s*pts/i)?.[1] || 0),
    swc: Number(value.match(/(\d+(?:\.\d+)?)\s*swc/i)?.[1] || 0),
  }
}

function parseAttributeNumber(block, names) {
  const table = matchFirst(block, /<table class="attribut">([\s\S]*?)<\/table>/)
  if (!table) {
    return null
  }

  const headers = [...table.matchAll(/<th>([\s\S]*?)<\/th>/g)].map((match) => textContent(match[1]))
  const values = [...table.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((match) => textContent(match[1]))
  const normalizedNames = new Set(names.map((name) => normalizeSkillToken(name)))
  const index = headers.findIndex((header) => normalizedNames.has(normalizeSkillToken(header)))
  if (index < 0) {
    return null
  }

  const value = Number(values[index])
  return Number.isFinite(value) ? value : null
}

function parseProfileWounds(block) {
  const explicitWounds = parseAttributeNumber(block, ['W', 'Wounds', 'VITA'])
  if (explicitWounds !== null) {
    return explicitWounds
  }
  return null
}

function parseProfileStructure(block) {
  return parseAttributeNumber(block, ['STR', 'Structure'])
}

function normalizeSectorialName(slug) {
  if (slug === 'operations') {
    return 'Operations Subsection'
  }
  if (slug === 'tartary') {
    return 'Tartary Army Corps'
  }
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(' ')
}

function matchFirst(value, pattern) {
  return value.match(pattern)?.[1] || ''
}

function shift(values) {
  return values?.shift() || null
}

function textContent(value) {
  return String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function csvCell(value) {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    || 'army-list'
}

function readCliOptions(argv) {
  const options = {}
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--input') {
      options.input = argv[++index]
    } else if (arg === '--json') {
      options.jsonPath = argv[++index]
    } else if (arg === '--csv') {
      options.csvPath = argv[++index]
    } else if (arg === '--out-dir') {
      options.outputDir = argv[++index]
    } else if (!arg.startsWith('--') && !options.input) {
      options.input = arg
    }
  }
  return options
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const result = await decodeArmyListToFiles(readCliOptions(process.argv.slice(2)))
    console.log(JSON.stringify({
      csvPath: result.csvPath,
      jsonPath: result.jsonPath,
      points: result.list.totals.points,
      swc: result.list.totals.swc,
      combatGroups: result.list.totals.combatGroups,
    }, null, 2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}
