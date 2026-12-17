import { applyTeamOpsToUnit, teamOpsUpgradeLabels } from './team-ops-upgrades.mjs'
import { canonicalMemberships, eligibleLevel2Teams } from './fireteam-list-eligibility.mjs'
import { lookupMobileGunfighter } from './mobile-gunfighter.mjs'
import { lookupMobility } from './mobility-lookup.mjs'
import { neurocineticsBurstBonus } from './combat-rules.mjs'
import { decodeArmyCode } from '../scripts/infinity-army-decode.mjs'
import { buildCanonicalDataset, resolveCanonicalWeaponRecords } from '../scripts/infinity-army-canonical-dataset.mjs'
import { resolveExactProfileGroup } from '../scripts/infinity-army-profile-resolution.mjs'

const categories = [
  ['gunfighters', 'Top Gunfighter Ratings'],
  ['closeCombat', 'Top Close Combat Ratings'],
  ['mobility', 'Top Mobility'],
  ['mobileGunfighters', 'Mobile Gunfighter · Non-linked'],
  ['mobileLinked', 'Mobile Gunfighter · Linked +1SD Potential'],
  ['apex', 'Apex Gunfighters'],
  ['competent', 'Competent Gunfighters'],
  ['apexCc', 'Apex Close Combat Fighters'],
  ['hacking', 'Hacking Network'],
  ['vision', 'Vision Control'],
  ['valuableAro', 'Valuable ARO Ratings'],
  ['disposableAro', 'Disposable ARO Ratings'],
  ['alternative', 'Alternative Attack Vectors'],
  ['defensive', 'Defensive Network'],
]
const emptyMessage = 'None detected in this submitted list'
const maxImageHeight = 7_500
const imageWidth = 1_440

export function buildSubmittedProfiles({ armyCode, cards = [], officialPayloads = [], metadata = {}, canonicalDataset = null, expandComposite = false }) {
  const decoded = decodeArmyCode(armyCode)
  const units = officialPayloads.flatMap((payload) => payload?.units || [])
  const unitById = new Map(units.map((unit) => [Number(unit.id), unit]))
  const decodedMembers = decoded.combatGroups.flatMap((group) => group.members.map(member => ({ ...member, combatGroup: group.combatGroup })))
  const members = expandComposite ? decodedMembers.flatMap((member) => {
    if (Number(member.groupId) !== 0) return [member]
    const unit = unitById.get(Number(member.unitId))
    const parentOption = (unit?.options || []).find(option => Number(option.id) === Number(member.optionId))
    const includes = parentOption?.includes || []
    if (!includes.length) return [member]
    const cardName = cards.find(card => card.combinedId === member.combinedId)?.profileName
    const selectedGroup = resolveExactProfileGroup(unit, member, { profileName: cardName, allowAmbiguousLegacy: true })
    if (!selectedGroup) return [member]
    const selectedOption = includes.find(item => Number(item.group) === Number(selectedGroup.id) && Number(item.option) === Number(member.optionId))
    if (!selectedOption) return [member]
    return [member, ...includes.flatMap(item => {
      const quantity = Math.max(0, (Number(item.q) || 1) - Number(item === selectedOption))
      if (!quantity) return []
      const group = (unit.profileGroups || []).find(candidate => Number(candidate.id) === Number(item.group))
      if (group?.profiles?.length !== 1 || !(group.options || []).some(option => Number(option.id) === Number(item.option))) return []
      const child = {
        ...member,
        groupId: Number(item.group),
        optionId: Number(item.option),
        combinedId: `${decoded.sectorialId}-${member.unitId}-${item.group}-${item.option}-${group.profiles[0].id}`,
        compositeComponent: true,
      }
      return Array.from({ length: quantity }, () => child)
    })]
  }) : decodedMembers
  const cardQueues = new Map()
  for (const card of cards) {
    const queue = cardQueues.get(card.combinedId) || []
    queue.push(card)
    cardQueues.set(card.combinedId, queue)
  }
  const dataset = canonicalDataset || buildCanonicalDataset({ metadata, payloads: officialPayloads })
  const names = {
    equipment: new Map((metadata.equips || []).map((item) => [Number(item.id), item.name])),
    skills: new Map((metadata.skills || []).map((item) => [Number(item.id), item.name])),
    extras: new Map((dataset?.metadata?.extras || []).map((item) => [Number(item.id), item.name])),
  }
  const fireteamMembershipsByUnitId = canonicalFireteamMembershipsByUnitId(officialPayloads)

  return members.map((member, rosterPosition) => {
    const card = member.compositeComponent ? {} : cardQueues.get(member.combinedId)?.shift() || {}
    const sourceUnit = unitById.get(Number(member.unitId))
    const payload = officialPayloads.find(p => p.units?.some(u => Number(u.id) === Number(member.unitId)))
    const unit = applyTeamOpsToUnit(sourceUnit, member, metadata, payload)
    const group = resolveExactProfileGroup(unit, member, { profileName: card.profileName })
    const option = group?.options?.find((item) => Number(item.id) === Number(member.optionId))
    const profileId = Number(member.combinedId.split('-').at(-1))
    const base = group?.profiles?.find((item) => Number(item.id) === profileId) || group?.profiles?.[0]
    let fireteamMemberships = filterCanonicalFireteamMembershipsForProfile(
      fireteamMembershipsByUnitId.get(Number(member.unitId)) || [],
      [option?.name, card.profileName, base?.name, group?.isc],
    )
    const skills = mergeNamedRefs(base?.skills, option?.skills, names.skills, card.skills, names.extras)
    if (skills.some(s => /^Peripheral(?:\s*\(|$)/i.test(s))) fireteamMemberships = []
    const equipmentRefs = [...(unit?.equip || unit?.equipment || []), ...(group?.equip || group?.equipment || []), ...(base?.equip || base?.equipment || []), ...(option?.equip || option?.equipment || [])]
    const equipmentIds = new Set(equipmentRefs.map(ref => Number(ref.id)))
    const verifiedEquipment = base && option && names.equipment.size && equipmentRefs.every((ref) => names.equipment.has(Number(ref.id)))
    const equipment = verifiedEquipment
      ? mergeNamedRefs(equipmentRefs, [], names.equipment, [], names.extras)
      : mergeNamedRefs(base?.equip, option?.equip, names.equipment, card.equipment, names.extras)
    const weaponRefs = [...(base?.weapons || []), ...(option?.weapons || [])]
    const weapons = dedupeWeapons(resolveCanonicalWeaponRecords(dataset, weaponRefs, { expandAmbiguousModes: true }).map((weapon) => ({
      burst: weapon.burstStatus === 'canonical' ? finiteNumber(weapon.burst) : null,
      burstStatus: weapon.burstStatus,
      mode: weapon.mode || '',
      name: weapon.name || '',
      sourceDatasetId: weapon.sourceDatasetId,
      type: weapon.type || '',
      modifiers: weapon.modifiers || [],
    })))
    // Infinity-Data can expose inherited weapons that are absent from the selected
    // option's official weapon references. Recover those weapons only through an
    // exact canonical name match; otherwise retain the name with unverified Burst.
    for (const name of (base && option ? [] : card.weapons || [])) {
      const existingIndex = weapons.findIndex((weapon) => sameToken(weaponDisplay(weapon), name) || sameToken(weapon.name, name))
      const recovered = resolveCanonicalCardWeapon(dataset, name)
      if (existingIndex < 0) weapons.push(recovered || { burst: null, mode: '', name, type: '' })
      else if (weapons[existingIndex].burst === null && recovered) weapons[existingIndex] = { ...recovered, modifiers: weapons[existingIndex].modifiers || recovered.modifiers }
    }
    return {
      rosterPosition: rosterPosition + 1,
      modifiers: member.modifiers || [],
      teamOpsUpgrades: teamOpsUpgradeLabels(member.modifiers, metadata, payload),
      upgradeSignature: JSON.stringify(member.modifiers || []),
      groupId: Number(group?.id ?? member.groupId),
      optionId: Number(member.optionId),
      profileId,
      combatGroup: member.combatGroup,
      bs: finiteNumber(base?.bs ?? card.bs),
      cc: finiteNumber(base?.cc ?? card.cc),
      combinedId: member.combinedId,
      equipment,
      hackingPrograms: (metadata.hack || []).filter(program => (program.devices || []).some(id => equipmentIds.has(Number(id)))).map(program => program.name),
      fireteamMemberships,
      fireteamTeams: unique(fireteamMemberships.map((item) => item.team)),
      linkability: officialPayloads.length ? (fireteamMemberships.length ? 'verified-linkable' : 'verified-not-linkable') : 'unavailable',
      profileName: option?.name || card.profileName || group?.isc || unit?.isc || unit?.name || 'Profile unavailable',
      ph: finiteNumber(base?.ph),
      wip: finiteNumber(base?.wip),
      arm: finiteNumber(base?.arm),
      bts: finiteNumber(base?.bts),
      mov: base?.move?.map(x => x / 2.5),
      points: finiteNumber(option?.points ?? card.points),
      skills,
      structure: base?.str === true,
      troopClassification: Number.isInteger(Number(group?.category)) ? Number(group.category) : null,
      armyChars: (base?.chars || []).map(Number),
      troopType: Number.isInteger(Number(base?.type)) ? Number(base.type) : null,
      unitId: Number(member.unitId),
      unitName: (member.compositeComponent ? group?.isc : null) || unit?.isc || unit?.name || card.unitName || card.profileName || 'Unit unavailable',
      vita: base?.str === false,
      weapons,
    }
  })
}

export function classifyTacticalBrief(profiles, army = {}, gunfighterRatings = [], aroRatings = [], closeCombatRatings = [], mobilityCatalog = null, mobileCatalog = null) {
  const aggregated = aggregateExactProfiles(profiles).map(profile => ({ ...profile, mobility: profile.upgradedMobility || lookupMobility(mobilityCatalog, profile.combinedId) }))
  const eligibleFireteams = eligibleLevel2Teams(profiles)
  const result = Object.fromEntries(categories.map(([key]) => [key, []]))
  result.gunfighters = mergeGunfighterRatings(aggregated, gunfighterRatings)
  result.closeCombat = mergeCloseCombatRatings(aggregated, closeCombatRatings)
  result.mobility = aggregated.filter(profile => profile.mobility?.status === 'rated').sort((a, b) => b.mobility.score - a.mobility.score || profileSort(a, b)).slice(0, 6)
  for (const [key, state] of [['mobileGunfighters', 'normal'], ['mobileLinked', 'fireteam']]) {
    result[key] = mobileCatalog ? aggregated.map(profile => ({ ...profile, mobileRating: profile.upgradedMobile ? profile.upgradedMobile[state] : lookupMobileGunfighter(mobileCatalog, profile.combinedId, state) })).filter(profile => profile.mobileRating && (state === 'normal' || (profile.fireteamTeams || []).some(team => eligibleFireteams.get(profile.combinedId)?.has(team)))).sort((a, b) => b.mobileRating.score - a.mobileRating.score || profileSort(a, b)).slice(0, 4) : []
  }
  for (const profile of aggregated) {
    const enhancements = preferredMatches(profile.skills, [gunfighterMimetismToken, gunfighterMsvToken, bsAttackMinusThreeToken, albedoToken])
    const parsedBurstBonus = bsAttackBurstBonus(profile.skills)
    const burstBonus = parsedBurstBonus
    const nativeSdBonus = bsAttackSdBonus(profile.skills)
    const qualifyingFireteams = (profile.fireteamTeams || []).filter((team) => eligibleFireteams.get(profile.combinedId)?.has(team))
    const fireteamSdBonus = qualifyingFireteams.length ? 1 : 0
    const hasNeurocinetics = neurocineticsBurstBonus(profile.skills) !== null
    const activeWeapons = profile.weapons.map((weapon) => {
      let burst = weapon.burst
      if (burst !== null) burst = hasNeurocinetics && isRangedWeapon(weapon) ? 1 : burst + burstBonus + weaponBurstBonus(weapon)
      return { ...weapon, baseBurst: weapon.burst, burst }
    })
    const effectiveWeapons = activeWeapons.map((weapon) => ({ ...weapon, burst: weapon.burst === null ? null : weapon.burst + nativeSdBonus + fireteamSdBonus + weaponSdBonus(weapon) }))
    const apexWeapons = effectiveWeapons.filter((weapon) => apexGunfighterWeaponToken(weaponDisplay(weapon)) && isRangedWeapon(weapon) && (weapon.burst >= 5 || (profile.bs >= 14 && weapon.burst >= 4) || (profile.bs === 13 && weapon.burst >= 4 && enhancements.length)))
    if (apexWeapons.length) result.apex.push({ ...profile, badges: enhancements, qualifyingWeapons: apexWeapons })
    const competentCandidates = effectiveWeapons.map((weapon) => ({ ...weapon, activeBurst: activeWeapons.find((candidate) => sameToken(weaponDisplay(candidate), weaponDisplay(weapon)))?.burst ?? weapon.burst, nativeSdBonus, weaponSdBonus: weaponSdBonus(weapon), fireteamSdBonus }))
    const standardCompetentWeapons = competentCandidates.filter((weapon) => weapon.burst >= 4 && competentGunfighterWeaponToken(weaponDisplay(weapon)) && isRangedWeapon(weapon))
    const hrlCompetentWeapons = competentCandidates.filter((weapon) => weapon.burst >= 3 && heavyRocketLauncherToken(weaponDisplay(weapon)) && isRangedWeapon(weapon))
    const portableAutocannonEnhancements = preferredMatches(profile.skills, [gunfighterMimetismToken, bsAttackMinusThreeToken])
    const portableAutocannonWeapons = competentCandidates.filter((weapon) => portableAutocannonToken(weaponDisplay(weapon)) && weapon.nativeSdBonus + weapon.weaponSdBonus + weapon.fireteamSdBonus >= 1 && isRangedWeapon(weapon))
    const competentWeapons = dedupeWeapons([...(profile.bs === 12 || profile.bs === 13 ? standardCompetentWeapons : []), ...(profile.bs >= 12 ? hrlCompetentWeapons : []), ...(portableAutocannonEnhancements.length ? portableAutocannonWeapons : [])])
    if (!apexWeapons.length && competentWeapons.length) result.competent.push({ ...profile, badges: unique([...portableAutocannonEnhancements, ...(parsedBurstBonus ? preferredMatches(profile.skills, [bsAttackBurstToken]) : []), ...(nativeSdBonus ? preferredMatches(profile.skills, [bsAttackSdToken]) : []), ...competentWeapons.filter((weapon) => weapon.weaponSdBonus).map((weapon) => `${weaponDisplay(weapon)} (+${weapon.weaponSdBonus}SD)`), ...(fireteamSdBonus ? ['Fireteam (+1SD)'] : [])]), qualifyingFireteams, qualifyingWeapons: competentWeapons })
    const closeCombatBadges = preferredMatches(profile.skills, [martialArtsToken, naturalBornWarriorToken, berserkPlusThreeToken, ccAttackBurstToken])
    if (profile.cc >= 22 && closeCombatBadges.length) result.apexCc.push({ ...profile, badges: closeCombatBadges })

    const hackerTypes = unique([
      ...exactMatches(profile.skills, [hackerToken]),
      ...exactMatches(profile.equipment, [hackingDeviceToken]),
    ])
    const delivery = exactMatches([...profile.weapons.map(weaponDisplay), ...profile.equipment], [pitcherToken, fastPandaToken, deployableRepeaterToken, repeaterToken])
    if (hackerTypes.length || delivery.length) result.hacking.push({ ...profile, badges: [...hackerTypes, ...delivery], hackerTypes, delivery })
    const visionControl = preferredMatches([...profile.weapons.map(weaponDisplay), ...profile.equipment, ...profile.skills], [smokeGrenadeToken, smokeGrenadeLauncherToken, discoballerToken, pherowareMirrorballToken, eclipseToken])
    if (visionControl.length) result.vision.push({ ...profile, badges: visionControl })

    if (Number.isFinite(profile.points) && hasAroAction(profile)) {
      const aroEntry = { ...profile, badges: [], qualifyingWeapons: profile.weapons.filter(isRangedWeapon), qualifyingFireteams }
      if (profile.points >= 15) result.valuableAro.push(aroEntry)
      else if (profile.points <= 14) result.disposableAro.push(aroEntry)
    }

    const deployments = preferredMatches(profile.skills, [parachutistToken, combatJumpToken, hiddenDeploymentToken, impersonationToken])
    if (deployments.length && !excludedAlternativeAttackVector(profile.unitName)) result.alternative.push({ ...profile, badges: deployments })

    const defenses = preferredMatches(profile.skills, [camouflageToken, decoyToken, minelayerToken])
    if (defenses.length) {
      const deployables = minelayerAssociated(profile.weapons, profile.equipment)
      result.defensive.push({ ...profile, badges: defenses, deployables })
    }
  }
  attachAroRatings(result, aroRatings)
  result.valuableAro = result.valuableAro.filter(entry => hasQualifyingAroRating(entry)).sort((a, b) => bestAroRating(b) - bestAroRating(a) || linkRank(a) - linkRank(b) || profileSort(a, b)).slice(0, 3)
  result.disposableAro = result.disposableAro.filter(entry => hasQualifyingAroRating(entry)).sort((a, b) => bestAroRating(b) - bestAroRating(a) || linkRank(a) - linkRank(b) || profileSort(a, b)).slice(0, 3)
  result.apex.sort((a, b) => b.badges.length - a.badges.length || b.bs - a.bs || profileSort(a, b))
  for (const key of ['competent', 'apexCc', 'hacking', 'vision', 'alternative', 'defensive']) result[key].sort(profileSort)
  if (result.gunfighters.length) {
    result.apex = []
    result.competent = []
  }
  if (result.closeCombat.length) result.apexCc = []
  addMultiRoleMetadata(result)
  return {
    army: { faction: army.faction || '', listName: army.listName || '', sectorial: army.sectorial || '' },
    gunfighterBenchmark: { available: result.gunfighters.length > 0, fingerprint: army.gunfighterCatalogFingerprint || null },
    closeCombatBenchmark: { available: result.closeCombat.length > 0, fingerprint: army.closeCombatCatalogFingerprint || null },
    aroBenchmark: { available: aroRatings.some((rating) => rating?.status === 'matched'), fingerprint: army.aroCatalogFingerprint || null },
    mobileGunfighterBenchmark: { requested: Boolean(mobileCatalog), fingerprint: mobileCatalog?.fingerprint || null },
    mobilityBenchmark: { available: result.mobility.length > 0, fingerprint: mobilityCatalog?.fingerprint || null },
    categories: result,
    networkSummary: {
      deployableRepeaterCarriers: countQuantity(result.hacking.filter((item) => item.delivery.some(deployableRepeaterToken))),
      fastPandaCarriers: countQuantity(result.hacking.filter((item) => item.delivery.some(fastPandaToken))),
      hackers: countQuantity(result.hacking.filter((item) => item.hackerTypes.length)),
      pitcherCarriers: countQuantity(result.hacking.filter((item) => item.delivery.some(pitcherToken))),
      repeaterCarriers: countQuantity(result.hacking.filter((item) => item.delivery.some(repeaterToken))),
    },
  }
}

function excludedAlternativeAttackVector(unitName) {
  return /^(?:netrods?|imetrons?)(?:\s|$)/.test(normalized(unitName))
}

export async function renderTacticalBrief({ analysis, browser }) {
  const page = await browser.newPage({ deviceScaleFactor: 1, viewport: { width: imageWidth, height: 1_600 } })
  try {
    const categoryBlocks = categories
      .filter(([key]) => {
        if (key === 'mobility') return false
        if (['mobileGunfighters', 'mobileLinked'].includes(key) && !analysis.mobileGunfighterBenchmark?.requested) return false
        if (analysis.gunfighterBenchmark?.available ? ['apex', 'competent'].includes(key) : key === 'gunfighters') return false
        if (analysis.closeCombatBenchmark?.available ? key === 'apexCc' : key === 'closeCombat') return false
        return true
      })
      .map(([key, title]) => ({ key, title, entries: analysis.categories[key] }))
    const measured = await measureBlocks(page, analysis, categoryBlocks)
    const pages = paginateBlocks(measured, maxImageHeight - 250, measured.length > 1 && categoryBlocks.some(block => block.entries?.length) ? 2 : 1)
    const results = []
    for (let index = 0; index < pages.length; index += 1) {
      await page.setContent(markup(analysis, pages[index], index, pages.length), { waitUntil: 'load' })
      await page.evaluate(async () => document.fonts?.ready)
      const root = page.locator('.brief')
      const imageBuffer = await root.screenshot({ animations: 'disabled', timeout: 30_000, type: 'png' })
      results.push({ imageBuffer, width: imageBuffer.readUInt32BE(16), height: imageBuffer.readUInt32BE(20) })
    }
    return results
  } finally { await page.close() }
}

async function measureBlocks(page, analysis, blocks) {
  await page.setContent(markup(analysis, blocks, 0, 1), { waitUntil: 'load' })
  return await page.locator('.category').evaluateAll((nodes, source) => nodes.map((node, index) => ({ ...source[index], height: Math.ceil(node.getBoundingClientRect().height) + 18 })), blocks)
}

function paginateBlocks(blocks, availableHeight, minimumPages = 1) {
  if (minimumPages >= 2 && blocks.length > 1) {
    const heights = blocks.map((block) => block.height)
    const total = heights.reduce((sum, height) => sum + height, 0)
    let used = 0
    let best = null
    for (let index = 1; index < blocks.length; index += 1) {
      used += heights[index - 1]
      const remaining = total - used
      if (used > availableHeight || remaining > availableHeight) continue
      const difference = Math.abs(used - remaining)
      if (!best || difference < best.difference) best = { index, difference }
    }
    if (best) return [blocks.slice(0, best.index), blocks.slice(best.index)]
  }
  const pages = [[]]
  let used = 0
  for (const block of blocks) {
    if (used && used + block.height > availableHeight) { pages.push([]); used = 0 }
    pages.at(-1).push(block)
    used += block.height
  }
  return pages
}

function markup(analysis, blocks, pageIndex, pageCount) {
  const subtitle = [analysis.army.sectorial || analysis.army.faction, analysis.army.listName].filter(Boolean).map(escapeHtml).join(' · ')
  return `<!doctype html><html><head><meta charset="utf-8"><style>${styles()}</style></head><body><main class="brief"><header><div class="brand">LOBO'S LITTLE HELPER</div><h1>TACTICAL INTELLIGENCE BRIEF</h1><h2>OBSERVED CAPABILITIES — SUBMITTED LIST</h2><p>${subtitle}</p><p class="role-note">Profiles may appear in multiple sections when they perform multiple tactical roles. Quantities represent models in the submitted list.</p></header><div class="categories">${blocks.map((block) => categoryMarkup(block, analysis)).join('')}</div>${pageCount > 1 ? `<footer>PAGE ${pageIndex + 1} OF ${pageCount}</footer>` : ''}</main></body></html>`
}

function categoryMarkup({ key, title, entries }, analysis) {
  const summary = ['mobileGunfighters', 'mobileLinked'].includes(key) ? `<div class="summary">85% anchored Gunfighter + 15% raw Mobility · Gunfighter 50 = 100 · not a win probability${key === 'mobileLinked' ? ' · requires an active legal Fireteam' : ''}</div>` : key === 'mobility' ? '<div class="summary">0–100 movement index · independent of combat ratings · legal paths and landings assumed</div>' : key === 'hacking' ? `<div class="summary"><b>NETWORK:</b> ${analysis.networkSummary.hackers} Hackers · ${analysis.networkSummary.pitcherCarriers} Pitcher · ${analysis.networkSummary.fastPandaCarriers} FastPanda · ${analysis.networkSummary.deployableRepeaterCarriers} Deployable Repeater · ${analysis.networkSummary.repeaterCarriers} Repeater</div>` : ''
  const content = entries.length ? `<div class="grid"${['gunfighters', 'closeCombat'].includes(key) ? ' style="grid-template-columns:1fr 1fr"' : ''}>${entries.map((entry, index) => entryMarkup(key, entry, index)).join('')}</div>` : `<div class="empty">${emptyMessage}</div>`
  const fullWidth = analysis.gunfighterBenchmark?.available || analysis.closeCombatBenchmark?.available ? ' style="grid-column:1/-1"' : ''
  return `<section class="category category-${escapeHtml(key)}"${fullWidth}><h3><span>${escapeHtml(title)}</span><small>${entries.length} exact profile${entries.length === 1 ? '' : 's'}</small></h3>${summary}${content}</section>`
}

function entryMarkup(key, entry, index = 0) {
  if (['mobileGunfighters', 'mobileLinked'].includes(key)) return mobileGunfighterMarkup(entry, index)
  if (key === 'mobility') return mobilityEntryMarkup(entry, index)
  if (key === 'gunfighters') return gunfighterEntryMarkup(entry, index)
  if (key === 'closeCombat') return closeCombatEntryMarkup(entry, index)
  if (key.endsWith('Aro') && (entry.nonLinked || entry.fireteamLinked)) return aroEntryMarkup(entry, index)
  let detail = ''
  if (['apex', 'competent', 'valuableAro', 'disposableAro'].includes(key)) detail = `${key.endsWith('Aro') ? `${value(entry.points)} pts · ` : ''}BS ${value(entry.bs)} · ${entry.qualifyingWeapons.map((weapon) => [escapeHtml(weaponDisplay(weapon)), formatBurst(weapon)].filter(Boolean).join(' · ')).join(' · ')}`
  if (key === 'apexCc') detail = `CC ${value(entry.cc)}`
  if (key === 'hacking') detail = [...entry.hackerTypes, ...entry.delivery].map(escapeHtml).join(' · ')
  if (key === 'alternative') detail = `PRIMARY: ${escapeHtml(primaryWeapon(entry.weapons) || 'Unavailable')}`
  if (key === 'defensive' && entry.deployables.length) detail = `DEPLOYABLE: ${entry.deployables.map(escapeHtml).join(' · ')}`
  const fireteam = key.endsWith('Aro') ? `<span class="badge fireteam">${entry.linkability === 'verified-linkable' ? 'VERIFIED LINKABLE' : entry.linkability === 'unavailable' ? 'LINKABILITY UNAVAILABLE' : 'NOT LINKABLE IN CANONICAL CHART'}</span>` : ''
  const secondary = detail || loadoutDetail(entry)
  const multiRole = entry.roles?.length > 1 ? `<span class="badge multi-role">MULTI-ROLE</span>` : ''
  const otherRoles = entry.roles?.filter((role) => role !== key) || []
  return `<article><div class="entry-head"><div><h4>${escapeHtml(entry.unitName)}</h4><p>${escapeHtml(entry.profileName)}</p></div><strong>×${entry.quantity}</strong></div>${secondary ? `<div class="detail">${secondary}</div>` : ''}<div class="badges">${multiRole}${entry.badges.map((badge) => `<span class="badge">${escapeHtml(badge)}</span>`).join('')}${fireteam}</div>${otherRoles.length ? `<div class="also">Also classified as: ${otherRoles.map((role) => escapeHtml(categories.find(([candidate]) => candidate === role)?.[1] || role)).join(' · ')}</div>` : ''}</article>`
}

function upgradeMarkup(entry) {
  return entry.teamOpsUpgrades?.length ? `<div class="weapon-line"><span>TEAM-OPS UPGRADE</span>${entry.teamOpsUpgrades.map(escapeHtml).join(' · ')}</div>` : ''
}

function aroEntryMarkup(entry, index) {
  const states = [
    entry.nonLinked ? { label: 'NON-LINKED', ...entry.nonLinked } : null,
    entry.fireteamLinked ? { label: 'LINKED +1SD', ...entry.fireteamLinked } : null,
  ].filter(Boolean)
  const best = [...states].sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0))[0] || {}
  const weapons = unique(states.flatMap((state) => (state.weaponsUsed || []).map((weapon) => weapon.weapon).filter(Boolean))).slice(0, 3)
  const rows = states.map((state) => `<div class="rating-row"><span class="rating-state">${state.label}</span><div class="rating-metrics"><b>${escapeHtml(state.grade || '—')}</b><strong>${formatRating(state.rating)}</strong><small>${formatPercentile(state.percentile)}</small></div></div>`).join('')
  return `<article class="gunfighter-card aro-rating-card"><div class="gunfighter-rank">#${index + 1}</div><div class="entry-head"><div><h4>${escapeHtml(entry.unitName)}</h4><p>${escapeHtml(entry.profileName)} · ${value(entry.points)} pts · ×${entry.quantity}</p></div><div class="grade grade-${escapeHtml(String(best.grade || 'na').toLowerCase())}"><span>GRADE</span>${escapeHtml(best.grade || '—')}</div></div><div class="weapon-line"><span>ARO WEAPON${weapons.length === 1 ? '' : 'S'}</span>${weapons.length ? weapons.map(escapeHtml).join(' · ') : 'Dodge/no-effect response selected most often'}</div>${upgradeMarkup(entry)}<div class="rating-table">${rows}</div></article>`
}

function mobileGunfighterMarkup(entry, index) {
  const r = entry.mobileRating
  return `<article><div class="entry-head"><div><h4>#${index + 1} ${escapeHtml(entry.unitName)}</h4><p>${escapeHtml(entry.profileName)}</p></div><strong>${r.score.toFixed(1)}<small>/100</small></strong></div><div class="detail">Gunfighter ${r.gunfighter.toFixed(2)} (${r.gunfighterNormalized.toFixed(1)}/100 anchored) · Mobility ${r.mobility.toFixed(1)}/100</div><div class="also">Percentiles (informational): Gunfighter ${r.gunfighterPercentile.toFixed(1)} · Mobility ${r.mobilityPercentile.toFixed(1)}</div>${upgradeMarkup(entry)}<p>×${entry.quantity}</p></article>`
}

function mobilityEntryMarkup(entry, index) {
  const m = entry.mobility
  const distances = [`MOV ${m.mov.join('–')}″`, `Travel ${m.travel}″`, m.jump !== null ? `Jump + action ${m.jump}″` : '', m.climb !== null ? `Climb + action ${m.climb}″` : ''].filter(Boolean)
  return `<article><div class="entry-head"><div><h4>#${index + 1} ${escapeHtml(entry.unitName)}</h4><p>${escapeHtml(entry.profileName)}${m.form ? ` · ${escapeHtml(m.form)}` : ''}</p></div><strong>${m.score.toFixed(1)}<small>/100</small></strong></div><div class="detail">${distances.map(escapeHtml).join(' · ')}</div>${upgradeMarkup(entry)}<p>×${entry.quantity}</p></article>`
}

function gunfighterEntryMarkup(entry, index) {
  const states = [
    entry.nonLinked ? { label: 'NON-LINKED', ...entry.nonLinked } : null,
    entry.fireteamLinked ? { label: 'LINKED +1SD', ...entry.fireteamLinked } : null,
  ].filter(Boolean)
  const best = [...states].sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0))[0] || {}
  const weaponLabels = unique(states.flatMap((state) => (state.weaponsUsed || []).map((weapon) => weapon.weapon).filter(Boolean)))
  const visibleWeapons = weaponLabels.slice(0, 3)
  const overflow = weaponLabels.length - visibleWeapons.length
  const weapons = visibleWeapons.length
    ? `${visibleWeapons.map(escapeHtml).join(' · ')}${overflow > 0 ? ` · +${overflow} more` : ''}`
    : 'Weapon data unavailable'
  const rows = states.map((state) => `<div class="rating-row"><span class="rating-state">${state.label}</span><div class="rating-metrics"><b>${escapeHtml(state.grade || '—')}</b><strong>${formatRating(state.rating)}</strong><small>${formatPercentile(state.percentile)}</small></div></div>`).join('')
  const displayName = entry.profileName || entry.unitName
  const unitDetail = entry.profileName && normalized(entry.profileName) !== normalized(entry.unitName) ? `<p>${escapeHtml(entry.unitName)}</p>` : ''
  return `<article class="gunfighter-card"><div class="gunfighter-rank">#${index + 1}</div><div class="entry-head"><div><h4>${escapeHtml(displayName)}</h4>${unitDetail}</div><div class="grade grade-${escapeHtml(String(best.grade || 'na').toLowerCase())}"><span>GRADE</span>${escapeHtml(best.grade || '—')}</div></div><div class="weapon-line"><span>WEAPON${visibleWeapons.length === 1 ? '' : 'S'}</span>${weapons}</div>${upgradeMarkup(entry)}<div class="rating-table">${rows}</div>${entry.mobility?.status === 'rated' ? `<div class="weapon-line"><span>MOBILITY</span>${entry.mobility.score.toFixed(1)}/100 · MOV ${entry.mobility.mov.join('–')}″</div>` : ''}</article>`
}

export function closeCombatEntryMarkup(entry, index) {
  const primary = (entry.states || []).find((state) => state.id === 'normal') || { rating: entry.rating, grade: entry.grade, percentile: entry.percentile, weaponsUsed: [] }
  const weaponLabels = unique((primary.weaponsUsed || []).map((weapon) => weapon.weapon).filter(Boolean))
  const visibleWeapons = weaponLabels.slice(0, 3)
  const overflow = weaponLabels.length - visibleWeapons.length
  const weapons = visibleWeapons.length ? `${visibleWeapons.map(escapeHtml).join(' · ')}${overflow > 0 ? ` · +${overflow} more` : ''}` : 'Weapon data unavailable'
  const row = `<div class="rating-row"><span class="rating-state">NORMAL ACTIVE</span><div class="rating-metrics"><b>${escapeHtml(primary.grade || '—')}</b><strong>${formatRating(primary.rating)}</strong><small>${formatPercentile(primary.percentile)}</small></div></div>`
  const mobility = entry.mobility?.status === 'rated' ? `<div class="weapon-line"><span>MOBILITY</span>${entry.mobility.score.toFixed(1)}/100 · MOV ${entry.mobility.mov.join('–')}″</div>` : ''
  const displayName = entry.profileName || entry.unitName
  const unitDetail = entry.profileName && normalized(entry.profileName) !== normalized(entry.unitName) ? `<p>${escapeHtml(entry.unitName)}</p>` : ''
  return `<article class="gunfighter-card close-combat-rating-card"><div class="gunfighter-rank">#${index + 1}</div><div class="entry-head"><div><h4>${escapeHtml(displayName)}</h4>${unitDetail}</div><div class="grade grade-${escapeHtml(String(primary.grade || 'na').toLowerCase())}"><span>GRADE</span>${escapeHtml(primary.grade || '—')}</div></div><div class="weapon-line"><span>CC WEAPON${visibleWeapons.length === 1 ? '' : 'S'}</span>${weapons}</div>${upgradeMarkup(entry)}<div class="rating-table">${row}</div>${mobility}</article>`
}

function styles() { return `*{box-sizing:border-box}html,body{margin:0;background:#070b10;color:#eef2f6;font-family:Arial,sans-serif}.brief{width:${imageWidth}px;padding:48px 52px 38px;background:radial-gradient(circle at 90% 0,#263540 0,transparent 32%),#0b1117;border-top:12px solid #a7242b}header{padding:0 4px 30px;border-bottom:3px solid #53616d}.brand{color:#df3942;font-size:20px;font-weight:900;letter-spacing:5px}h1{margin:9px 0 2px;font-size:50px;line-height:1;letter-spacing:2px}header h2{margin:0;color:#aeb8c1;font-size:25px;letter-spacing:3px}header p{margin:12px 0 0;color:#dfe6eb;font-size:21px;font-weight:700}header .role-note{color:#aeb8c1;font-size:16px;font-weight:600}.categories{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:24px}.category{border:2px solid #53616d;background:#111a22;break-inside:avoid}.category:nth-child(1),.category:nth-child(2){grid-column:span 1}.category:nth-child(n+3){grid-column:1/-1}.category h3{display:flex;align-items:center;justify-content:space-between;margin:0;padding:13px 17px;background:#202c36;border-left:9px solid #c42e37;font-size:26px;letter-spacing:1px;text-transform:uppercase}.category h3 small{color:#aeb8c1;font-size:15px;letter-spacing:0}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:12px}.category:nth-child(-n+2) .grid{grid-template-columns:1fr}.summary{padding:10px 15px;background:#701a20;color:#fff;font-size:17px}.empty{padding:26px 18px;color:#9faab3;font-size:20px;font-style:italic}article{position:relative;min-width:0;padding:13px 15px;border:1px solid #40505d;border-left:6px solid #7f919f;background:#17222b}.entry-head{display:flex;gap:12px;justify-content:space-between}.entry-head div{min-width:0}h4{margin:0;color:#fff;font-size:21px;line-height:1.1;overflow-wrap:anywhere;text-transform:uppercase}.entry-head p{margin:4px 0 0;color:#b9c5cd;font-size:17px;line-height:1.2;overflow-wrap:anywhere}.entry-head strong{flex:none;color:#ef454f;font-size:24px}.detail{margin-top:9px;color:#fff;font-size:17px;font-weight:800;line-height:1.3;overflow-wrap:anywhere}.badges{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}.badge{padding:4px 8px;border:1px solid #8e9ba5;border-radius:3px;background:#263640;color:#e8edf0;font-size:14px;font-weight:800}.multi-role{border-color:#50c7df;background:#123f49}.fireteam{border-color:#db3942;background:#5e171c}.also{margin-top:8px;color:#9edbe7;font-size:14px;font-weight:700}.gunfighter-card{padding:16px 16px 14px 66px;border-left-color:#df3942;background:linear-gradient(135deg,#1a2832,#111a22)}.gunfighter-rank{position:absolute;left:14px;top:16px;color:#ef454f;font-size:29px;font-weight:950;letter-spacing:-1px}.gunfighter-card .entry-head{min-height:48px}.gunfighter-card .entry-head>div:first-child{padding-right:8px}.gunfighter-card .entry-head p{font-size:13px;color:#91a0aa}.grade{display:flex;flex:none;flex-direction:column;align-items:center;justify-content:center;min-width:60px;width:60px;height:56px;border:2px solid #48c8df;border-radius:4px;background:#0e3943;color:#fff;font-size:28px;font-weight:950;line-height:.8}.grade span{margin-bottom:5px;color:#aeeef8;font-size:10px;letter-spacing:1px}.grade-s{border-color:#f0c44f;background:#624a0b}.grade-a{border-color:#53d18c;background:#155036}.grade-b{border-color:#56bde8;background:#174963}.grade-c{border-color:#b8c35c;background:#464b1d}.grade-d,.grade-f{border-color:#d36a6f;background:#552025}.weapon-line{margin-top:11px;padding:7px 9px;background:#0d151b;color:#f2f5f7;font-size:14px;font-weight:800;line-height:1.25}.weapon-line span{margin-right:8px;color:#ef454f;font-size:11px;letter-spacing:1px}.rating-table{margin-top:8px;border-top:1px solid #40505d}.rating-row{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:39px;padding:7px 2px;border-bottom:1px solid #30404c}.rating-state{min-width:0;color:#b9c5cd;font-size:13px;font-weight:900;letter-spacing:.4px;white-space:nowrap}.rating-metrics{display:grid;grid-template-columns:28px 58px 104px;gap:8px;align-items:center;flex:none}.rating-metrics b{color:#75d7e7;text-align:center;font-size:17px}.rating-metrics strong{color:#fff;text-align:right;font-size:17px}.rating-metrics small{color:#9edbe7;text-align:right;font-size:11px;font-weight:800;white-space:nowrap}footer{padding-top:18px;text-align:right;color:#8e9aa4;font-size:14px;font-weight:800;letter-spacing:2px}` }

function aggregateExactProfiles(profiles) {
  const map = new Map()
  for (const profile of profiles) {
    const key = profile.combinedId ? `${profile.combinedId}|${profile.upgradeSignature || ""}|${loadoutSignature(profile)}` : loadoutSignature(profile)
    const existing = map.get(key)
    if (existing) existing.quantity += 1
    else map.set(key, { ...profile, quantity: 1 })
  }
  return [...map.values()]
}

function mergeGunfighterRatings(profiles, ratings) {
  return (ratings || []).filter((rating) => rating?.status === 'matched' && rating.normal != null).map((rating) => {
    const key = String(rating.key || '')
    const profile = profiles.find((candidate) => canonicalKeyFromCombinedId(candidate.combinedId) === key && (!rating.upgradeSignature || candidate.upgradeSignature === rating.upgradeSignature))
    return {
      ...(profile || { combinedId: key, unitName: rating.unitName || 'Profile unavailable', profileName: rating.profileName || '', quantity: 1, weapons: [], skills: [], equipment: [] }),
      badges: [],
      normal: rating.normal,
      nonLinked: rating.nonLinked || (rating.normal == null ? null : { rating: rating.normal, grade: null, percentile: null, weaponsUsed: [] }),
      fireteam: rating.fireteam,
      fireteamLinked: rating.fireteamLinked || (rating.fireteam == null ? null : { rating: rating.fireteam, grade: null, percentile: null, weaponsUsed: [] }),
    }
  })
}

function mergeCloseCombatRatings(profiles, ratings) {
  return (ratings || []).filter((rating) => rating?.status === 'matched' && Number.isFinite(rating.rating)).map((rating) => {
    const profile = profiles.find((candidate) => closeCombatKeyFromCombinedId(candidate.combinedId) === String(rating.key || '') && (!rating.upgradeSignature || candidate.upgradeSignature === rating.upgradeSignature))
    return {
      ...(profile || { combinedId: rating.key, unitName: rating.unitName || 'Profile unavailable', profileName: rating.profileName || '', quantity: 1, weapons: [], skills: [], equipment: [] }),
      badges: [],
      rating: rating.rating,
      grade: rating.grade,
      percentile: rating.percentile,
      states: rating.states || [],
    }
  })
}

function attachAroRatings(result, ratings) {
  const byKey = new Map((ratings || []).filter((rating) => rating?.status === 'matched').map((rating) => [`${rating.key}|${rating.upgradeSignature || ""}`, rating]))
  for (const category of ['valuableAro', 'disposableAro']) for (const entry of result[category]) {
    const rating = byKey.get(`${canonicalKeyFromCombinedId(entry.combinedId)}|${entry.upgradeSignature || ""}`) || byKey.get(`${canonicalKeyFromCombinedId(entry.combinedId)}|`)
    if (!rating) continue
    entry.nonLinked = rating.nonLinked || null
    entry.fireteamLinked = rating.fireteamLinked || null
  }
}

function bestAroRating(entry) { return Math.max(Number(entry.nonLinked?.rating ?? -1), Number(entry.fireteamLinked?.rating ?? -1)) }
function hasQualifyingAroRating(entry) {
  return [entry.nonLinked, entry.fireteamLinked].some((state) => ['S', 'A', 'B'].includes(String(state?.grade || '').toUpperCase()))
}
function hasAroAction(profile) {
  return profile.weapons.some(weapon => isRangedWeapon(weapon) && normalized(weapon.name))
    || [...profile.skills, ...profile.equipment].some(value => /^(?:pheroware(?:\s+tactics)?|pt)(?:\s|$)/.test(normalized(value)))
}

function canonicalKeyFromCombinedId(value) {
  const parts = String(value || '').split('-').map(Number)
  return parts.length >= 5 && parts.slice(-5).every(Number.isInteger) ? parts.slice(-5).join(':') : ''
}

function closeCombatKeyFromCombinedId(value) {
  const parts = String(value || '').split('-').map(Number)
  return parts.length >= 5 && parts.slice(-4).every(Number.isInteger) ? parts.slice(-4).join(':') : ''
}

export function filterCanonicalFireteamMembershipsForProfile(memberships, profileNames = []) {
  const selectedNames = profileNames.map(normalized).filter(Boolean)
  return (memberships || []).filter((membership) => {
    const chartName = normalized(membership?.memberName)
    // The official chart can restrict an otherwise shared unit ID to its FTO
    // sibling. Never let that eligibility leak onto the non-FTO profile.
    if (/(?:^|\s)fto(?:\s|$)/.test(chartName))
      return selectedNames.some((name) => /(?:^|\s)fto(?:\s|$)/.test(name))
    return true
  })
}
function canonicalFireteamMembershipsByUnitId(payloads) {
  const result = new Map()
  for (const payload of payloads) for (const [id, rows] of canonicalMemberships(payload)) result.set(id, [...(result.get(id) || []), ...rows])
  return result
}
function mergeNamedRefs(base = [], option = [], lookup, fallback = [], extras = new Map()) {
  const official = [...base, ...option].map((ref) => {
    const name = lookup.get(Number(ref.id))
    if (!name) return null
    const modifiers = (Array.isArray(ref.extra) ? ref.extra : ref.extra == null ? [] : [ref.extra])
      .map((id) => extras.get(Number(id)))
      .filter(Boolean)
    return modifiers.length ? `${name} (${modifiers.join(', ')})` : name
  }).filter(Boolean)
  return unique(official.concat(fallback || []))
}
function exactMatches(values, predicates) { return unique(values.filter((value) => predicates.some((predicate) => predicate(value)))) }
function preferredMatches(values, predicates) { return predicates.flatMap((predicate) => { const matches = unique(values.filter(predicate)); return matches.length ? [matches.sort((a, b) => normalized(b).length - normalized(a).length)[0]] : [] }) }
function normalized(value) { return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[−–—-]/g, ' ').replace(/[^a-z0-9+]+/g, ' ').replace(/\s+/g, ' ').trim() }
function sameToken(a, b) { return normalized(a) === normalized(b) }
function mimetismToken(v) { return /^mimetism(?:\s+(?:l(?:evel\s*)?)?\d+)?$/.test(normalized(v)) }
function msvToken(v) { return /^(?:multispectral visor|msv)(?:\s+(?:l(?:evel\s*)?)?\d+)?$/.test(normalized(v)) }
function gunfighterMimetismToken(v) { return /^mimetism\s+(?:3|6)$/.test(normalized(v)) }
function gunfighterMsvToken(v) { return /^(?:multispectral visor|msv)\s+(?:l(?:evel\s*)?)?[123]$/.test(normalized(v)) }
function bsAttackMinusThreeToken(v) { return /^bs attack\s+3$/.test(normalized(v)) }
function albedoToken(v) { return /^albedo\s+(?:3|6)$/.test(normalized(v)) }
function bsAttackBurstToken(v) { return /^bs attack\s+(?:\+\s*)?(?:(\d+)\s*)?(?:b|burst)$/.test(normalized(v)) }
function bsAttackBurstBonus(skills) { for (const skill of skills || []) { const match = normalized(skill).match(/^bs attack\s+(?:\+\s*)?(?:(\d+)\s*)?(?:b|burst)$/); if (match) return Number(match[1] || 1) } return 0 }
function martialArtsToken(v) { return /^martial arts(?:\s+(?:l(?:evel\s*)?)?\d+)?$/.test(normalized(v)) }
function naturalBornWarriorToken(v) { return /^natural born warrior$/.test(normalized(v)) }
function berserkPlusThreeToken(v) { return /^berserk\s+\+?3$/.test(normalized(v)) }
function ccAttackBurstToken(v) { return /^cc attack\s+\+(?:(?:\d+\s*)?b|burst)$/.test(normalized(v)) }
function smokeGrenadeToken(v) { return /^smoke grenades?$/.test(normalized(v)) }
function smokeGrenadeLauncherToken(v) { return /^smoke grenade launchers?$/.test(normalized(v)) }
function discoballerToken(v) { return /^discoballer$/.test(normalized(v)) }
function pherowareMirrorballToken(v) { return /^(?:pheroware(?:\s+tactics)?|pt)\s+(?:mirroball|mirrorball)$/.test(normalized(v)) }
function eclipseToken(v) { return /^eclipse(?:\s+.*)?$/.test(normalized(v)) }
function pherowareToken(v) { return /^(?:pheroware(?:\s+tactics)?|pt)(?:\s+.*)?$/.test(normalized(v)) }
function apexGunfighterWeaponToken(v) { return /(?:^|\s)(?:marksman rifle|spitfire|red fury|heavy machine gun|hmg|hyper rapid magnetic cannon|hrmc|thunderbolt)(?:\s+(?:ap|burst|anti materiel|hit|blast) mode)?$/.test(normalized(v)) }
function competentGunfighterWeaponToken(v) { return apexGunfighterWeaponToken(v) || /(?:^|\s)rifle(?:\s+(?:ap|burst|anti materiel|hit|blast) mode)?$/.test(normalized(v)) }
function heavyRocketLauncherToken(v) { return /^heavy rocket launcher(?:\s+(?:burst|anti materiel|hit|blast) mode)?$/.test(normalized(v)) }
function portableAutocannonToken(v) { return /^portable autocannon(?:\s+(?:burst|anti materiel|hit|blast) mode)?$/.test(normalized(v)) }
function resolveCanonicalCardWeapon(dataset, cardName) {
  const token = normalized(cardName)
  const exactDisplay = (dataset?.metadata?.weapons || []).filter((weapon) => normalized(weaponDisplay(weapon)) === token && weapon.burstStatus === 'canonical')
  const exactName = (dataset?.metadata?.weapons || []).filter((weapon) => normalized(weapon.name) === token && weapon.burstStatus === 'canonical')
  const candidates = exactDisplay.length ? exactDisplay : exactName
  if (!candidates.length) return verifiedRulesCardWeapon(cardName)
  const selected = [...candidates].sort((a, b) => b.burst - a.burst || String(a.mode || '').localeCompare(String(b.mode || '')))[0]
  return { ...selected, modifiers: [], sourceDatasetId: dataset?.datasetId || null }
}
function verifiedRulesCardWeapon(cardName) {
  if (!sameToken(cardName, 'MULTI Rifle')) return null
  return { burst: 3, burstStatus: 'verified-rules', mode: 'AP Mode', modifiers: [], name: 'MULTI Rifle', type: 'WEAPON' }
}
function totalReactionToken(v) { return /^total reaction$/.test(normalized(v)) }
function bsAttackSdToken(v) { return /^bs attack\s+\+(?:\d+\s*)?sd$/.test(normalized(v)) }
function bsAttackSdBonus(skills) { for (const skill of skills || []) { const match = normalized(skill).match(/^bs attack\s+\+(?:(\d+)\s*)?sd$/); if (match) return Number(match[1] || 1) } return 0 }
function weaponSdBonus(weapon) { for (const modifier of weapon?.modifiers || []) { const match = normalized(modifier).match(/^\+(?:(\d+)\s*)?sd$/); if (match) return Number(match[1] || 1) } return 0 }
function weaponBurstBonus(weapon) { for (const modifier of weapon?.modifiers || []) { const match = normalized(modifier).match(/^\+(?:(\d+)\s*)?(?:b|burst)$/); if (match) return Number(match[1] || 1) } return 0 }
function isProxyMkIv(profile) { return [profile?.unitName, profile?.profileName].some((value) => /^proxy\s+mk\s+(?:iv|4)(?:\s|$)/.test(normalized(value))) }
function hackerToken(v) { return /^hacker$/.test(normalized(v)) }
function hackingDeviceToken(v) { return /^(?:(?:assault|defensive|evo|killer|plus|white|zero pain)\s+)?hacking device(?:\s+plus)?$/.test(normalized(v)) }
function pitcherToken(v) { return /^pitcher$/.test(normalized(v)) }
function fastPandaToken(v) { return /^fast\s*panda$/.test(normalized(v)) }
function deployableRepeaterToken(v) { return /^deployable\s+repeater$/.test(normalized(v)) }
function repeaterToken(v) { return /^repeater$/.test(normalized(v)) }
function parachutistToken(v) { return /^parachutist(?:\s+(?:l(?:evel\s*)?)?\+?\d+)?$/.test(normalized(v)) }
function combatJumpToken(v) { return /^combat jump(?:\s+(?:ph\s*)?\d+)?$/.test(normalized(v)) }
function hiddenDeploymentToken(v) { return /^hidden deployment$/.test(normalized(v)) }
function impersonationToken(v) { return /^impersonation(?:\s+\d+)?$/.test(normalized(v)) }
function camouflageToken(v) { return /^camouflage(?:\s+(?:l(?:evel\s*)?)?\d+)?$/.test(normalized(v)) }
function decoyToken(v) { return /^decoy(?:\s+\d+)?$/.test(normalized(v)) }
function minelayerToken(v) { return /^minelayer$/.test(normalized(v)) }
function aroWeaponToken(v) { return /^(?:(?:ap|viral|multi|plasma|k1)\s+)?sniper rifle(?:\s+(?:burst|anti materiel|hit|blast) mode)?$|^(?:missile launcher|portable autocannon|panzerfaust|flammenspeer|heavy rocket launcher|feuerbach|e mitter)(?:\s+(?:burst|anti materiel|hit|blast) mode)?$/.test(normalized(v)) }
function flashPulseToken(v) { return /^flash pulse$/.test(normalized(v)) }
function isRangedWeapon(w) { return normalized(w.type) !== 'cc' && !/\bcc weapon\b/.test(normalized(w.name)) }
function minelayerAssociated(weapons, equipment) { return unique([...weapons.map(weaponDisplay), ...equipment].filter((v) => /(?:^|\s)(?:mine|mines)(?:\s|$)|deployable/i.test(normalized(v)))) }
function primaryWeapon(weapons) { return weaponDisplay(weapons.find(isRangedWeapon) || weapons[0]) }
function weaponDisplay(w) { return [w?.name, w?.mode].filter(Boolean).join(' — ') }
function dedupeWeapons(weapons) { const seen = new Set(); return weapons.filter((weapon) => { const key = `${normalized(weaponDisplay(weapon))}:${weapon.burst ?? ''}:${(weapon.modifiers || []).map(normalized).sort().join(',')}`; if (seen.has(key)) return false; seen.add(key); return true }) }
function unique(values) { return [...new Set(values)] }
function finiteNumber(v) { const n = Number(v); return Number.isFinite(n) ? n : null }
function countQuantity(items) { return items.reduce((sum, item) => sum + item.quantity, 0) }
function profileSort(a, b) { return a.unitName.localeCompare(b.unitName) || a.profileName.localeCompare(b.profileName) }
function linkRank(v) { return v.linkability === 'verified-linkable' ? 0 : v.linkability === 'unavailable' ? 2 : 1 }
function value(v) { return Number.isFinite(v) ? v : 'Unavailable' }
function formatRating(value) { return Number.isFinite(value) ? Number(value).toFixed(2) : 'Unavailable' }
function formatPercentile(value) {
  if (!Number.isFinite(value)) return 'Percentile unavailable'
  const rounded = Math.round(Number(value))
  const remainder = rounded % 100
  const suffix = remainder >= 11 && remainder <= 13 ? 'th' : rounded % 10 === 1 ? 'st' : rounded % 10 === 2 ? 'nd' : rounded % 10 === 3 ? 'rd' : 'th'
  return `${rounded}${suffix} percentile`
}
function formatBurst(weapon) {
  const raw = weapon?.burst
  const burst = raw === null || raw === undefined || raw === '' ? null : finiteNumber(raw)
  if (burst !== null) {
    const sdBonus = Number(weapon?.nativeSdBonus || 0) + Number(weapon?.weaponSdBonus || 0) + Number(weapon?.fireteamSdBonus || 0)
    const activeBurst = finiteNumber(weapon?.activeBurst)
    if (sdBonus && activeBurst !== null) {
      const activeLabel = weapon?.baseBurst !== null && weapon?.baseBurst !== undefined && weapon.baseBurst !== activeBurst ? `B${activeBurst} (base B${weapon.baseBurst} + BS Attack)` : `B${activeBurst}`
      return `${activeLabel} +${sdBonus}SD (${burst} dice)`
    }
    return weapon?.baseBurst !== null && weapon?.baseBurst !== undefined && weapon.baseBurst !== burst ? `B${burst} (base B${weapon.baseBurst} + BS Attack)` : `B${burst}`
  }
  if (weapon?.burstStatus === 'not-applicable') return ''
  if (weapon?.burstStatus === 'ambiguous') return 'Burst ambiguous'
  return 'Burst unavailable'
}
function loadoutSignature(profile) {
  return JSON.stringify({ bs: finiteNumber(profile.bs), points: finiteNumber(profile.points), skills: [...(profile.skills || [])].map(normalized).sort(), equipment: [...(profile.equipment || [])].map(normalized).sort(), weapons: [...(profile.weapons || [])].map((weapon) => [normalized(weapon.name), normalized(weapon.mode), weapon.burst ?? null, weapon.burstStatus || '', ...(weapon.modifiers || []).map(normalized).sort()]).sort(), linkability: profile.linkability || 'unavailable', fireteamTeams: [...(profile.fireteamTeams || [])].sort() })
}
function addMultiRoleMetadata(result) {
  const memberships = new Map()
  for (const [key] of categories.filter(([id]) => !['mobility', 'mobileGunfighters', 'mobileLinked'].includes(id))) for (const profile of result[key]) {
    const id = `${profile.combinedId}|${profile.upgradeSignature || ""}|${loadoutSignature(profile)}`
    const roles = memberships.get(id) || []
    roles.push(key)
    memberships.set(id, roles)
  }
  for (const [key] of categories) result[key] = result[key].map((profile) => ({ ...profile, roles: memberships.get(`${profile.combinedId}|${profile.upgradeSignature || ""}|${loadoutSignature(profile)}`) || [key] }))
}
function loadoutDetail(entry) {
  const parts = unique([...(entry.weapons || []).map(weaponDisplay), ...(entry.skills || []), ...(entry.equipment || [])].filter(Boolean))
  return parts.length ? parts.slice(0, 4).map(escapeHtml).join(' · ') : ''
}
function escapeHtml(v) { return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]) }

export { emptyMessage as TACTICAL_EMPTY_MESSAGE, formatBurst, aggregateExactProfiles, loadoutDetail }
