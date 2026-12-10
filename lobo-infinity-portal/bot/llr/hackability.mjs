// Army filters.chars identifies 24 as Non Hackable and 21 as Hackable.
export function isHackable(m) {
  const chars = m.armyChars || m.chars || []
  const labels = [...(m.skills || []), ...(m.equipment || [])]
  if (chars.includes(24) || labels.some(s => /^(?:non|not)[ -]*hackable$/i.test(s))) return false
  return chars.includes(21) || [3, 4, 5].includes(m.troopType)
    || labels.some(s => /^hackable$|^hacker\b|\bhacking device\b/i.test(s))
}
