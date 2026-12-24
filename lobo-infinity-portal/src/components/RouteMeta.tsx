import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { describePublicSearchPage, publicDatasetForPath, SITE_ORIGIN } from '../../shared/public-search-content.mjs'
import { getPublicSnapshotDataset } from '../services/publicSnapshot'
import { portalSections, hubPath } from '../config/playerNavigation'

const previewImage = `${SITE_ORIGIN}/favicon.svg`
type EmbeddedSearchMeta = { pathname: string; title: string; description: string; canonicalPath: string; image?: string; imageAlt?: string }

function RouteMeta() {
  const location = useLocation()

  useEffect(() => {
    let active = true
    const embedded = document.getElementById('public-search-meta')
    let initialMeta: EmbeddedSearchMeta | null = null
    if (embedded?.textContent) {
      try {
        initialMeta = JSON.parse(embedded.textContent) as EmbeddedSearchMeta
      } catch {
        initialMeta = null
      }
    }
    const meta = initialMeta?.pathname === location.pathname
      ? initialMeta
      : getRouteMeta(location.pathname)

    applyMeta(meta, location.pathname)

    const dataset = publicDatasetForPath(location.pathname)
    if (dataset && location.pathname !== `/${dataset}` && location.pathname !== '/events') {
      getPublicSnapshotDataset<unknown[]>(dataset).then(items => {
        if (!active) return
        const updated = describePublicSearchPage(location.pathname, { [dataset]: items })
        if (updated) applyMeta(updated, location.pathname)
      }).catch(() => { /* Initial metadata stays available if the snapshot is offline. */ })
    }

    return () => { active = false }
  }, [location.pathname])

  return null
}

function applyMeta(meta: { title: string; description: string; canonicalPath?: string; image?: string; imageAlt?: string }, pathname: string) {
  document.title = meta.title
  setMetaTag('description', meta.description)
  setMetaTag('og:title', meta.title, 'property')
  setMetaTag('og:description', meta.description, 'property')
  setMetaTag('og:image', meta.image ? `${SITE_ORIGIN}${meta.image}` : previewImage, 'property')
  setMetaTag('og:url', `${SITE_ORIGIN}${meta.canonicalPath ?? pathname}`, 'property')
  setMetaTag('og:type', meta.image ? 'article' : 'website', 'property')
  if (meta.image) {
    setMetaTag('og:image:alt', meta.imageAlt || meta.title, 'property')
    setMetaTag('twitter:card', 'summary_large_image')
    setMetaTag('twitter:image', `${SITE_ORIGIN}${meta.image}`)
    setMetaTag('twitter:image:alt', meta.imageAlt || meta.title)
  } else {
    clearMetaTag('og:image:alt', 'property')
    clearMetaTag('twitter:card')
    clearMetaTag('twitter:image')
    clearMetaTag('twitter:image:alt')
  }
  setCanonical(`${SITE_ORIGIN}${meta.canonicalPath ?? pathname}`)
}

function getRouteMeta(pathname: string) {
  const hub=portalSections.find(section=>pathname===hubPath(section.id))
  if(hub)return {title:hub.title+' | Lobo Infinity Portal',description:hub.description,canonicalPath:pathname}
  const workspaceMeta:Record<string,[string,string]>={
    '/army-lab':['Army Lab','Analyze, build, randomize, stress-test, and export your own Infinity army lists.'],
    '/scouting':['Scouting','Prepare for opponents using published game history, public ratings and aggregate matchup practice.'],
    '/rules-missions':['Rules & Missions','Ask the Infinity rules desk and browse current scenario references.'],
    '/game-workspace':['Game Workspace','Schedule games and securely lock your own league list with a verified Portal account.'],
  }
  if(workspaceMeta[pathname])return {title:workspaceMeta[pathname][0]+' | Lobo Infinity Portal',description:workspaceMeta[pathname][1],canonicalPath:pathname}

  if (pathname === '/combat-lab') return { title: 'Combat Lab | Lobo Infinity Portal', description: 'Calculate exact Infinity N5 exchanges, stress-test your own roster, and prepare with public-data scouting.', canonicalPath: '/combat-lab' }
  if (pathname.startsWith('/campaign/aurora-vii')) return {
    title: 'Aurora VII — Race for the Gate | Lobo Infinity Portal',
    description: 'Explore the Aurora VII narrative campaign: twelve territories, current missions, public standings, terrain references, and released story chapters.',
    canonicalPath: pathname,
  }
  const publicPage = describePublicSearchPage(pathname)
  if (publicPage) return publicPage

  if (pathname.startsWith('/game/')) {
    return {
      title: 'Match Details | Lobo Infinity League',
      description: 'Open a permanent match report deep link.',
    }
  }

  if (pathname.startsWith('/player/') || pathname.startsWith('/players/')) {
    return {
      title: 'Player Profile | Lobo Infinity League',
      description: 'Open a portal player profile and career record.',
    }
  }

  if (pathname.startsWith('/career/')) {
    return {
      title: 'Player Career | Lobo Infinity League',
      description: 'Open a permanent player career deep link.',
    }
  }

  if (pathname.startsWith('/achievement/')) {
    return {
      title: 'Achievement | Lobo Infinity League',
      description: 'Open a league achievement deep link.',
    }
  }

  if (pathname.startsWith('/faction/') || pathname.startsWith('/factions/')) {
    return {
      title: 'Faction Profile | Lobo Infinity League',
      description: 'Open a faction performance profile.',
    }
  }

  if (pathname.startsWith('/mission/') || pathname.startsWith('/missions/')) {
    return {
      title: 'Mission Profile | Lobo Infinity League',
      description: 'Open a mission performance profile.',
    }
  }

  if (pathname === '/weekly-report') {
    return {
      title: 'Weekly League Report | Lobo Infinity League',
      description: 'Open current standings and weekly league signals.',
    }
  }

  return {
    title: 'Lobo Infinity League Portal',
    description: 'The Lobo Infinity League Operating System.',
  }
}

function setMetaTag(name: string, content: string, attribute = 'name') {
  let element = document.head.querySelector<HTMLMetaElement>(
    `meta[${attribute}="${name}"]`,
  )

  if (!element) {
    element = document.createElement('meta')
    element.setAttribute(attribute, name)
    document.head.appendChild(element)
  }

  element.content = content
}

function clearMetaTag(name: string, attribute = 'name') {
  document.head.querySelector(`meta[${attribute}="${name}"]`)?.remove()
}

function setCanonical(href: string) {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')

  if (!element) {
    element = document.createElement('link')
    element.rel = 'canonical'
    document.head.appendChild(element)
  }

  element.href = href
}

export default RouteMeta
