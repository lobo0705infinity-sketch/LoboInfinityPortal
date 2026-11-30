import { resolveEventId } from '../config/eventBranding'
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  currentEventNavigation,
  eventNavigationOptions,
  getEventNavigationConfig,
} from '../config/eventNavigation'

const selectedEventStorageKey = 'lobo-selected-event-id'
let selectedEventSnapshot = ''
const selectedEventListeners = new Set<() => void>()

function readStoredEventId() {
  if (typeof window === 'undefined') {
    return ''
  }

  try {
    const stored = window.sessionStorage.getItem(selectedEventStorageKey)
    return stored === 'event-current-league' ? currentEventNavigation.id : stored || ''
  } catch {
    return ''
  }
}

function writeStoredEventId(eventId: string) {
  if (typeof window === 'undefined') {
    return
  }

  try {
    window.sessionStorage.setItem(selectedEventStorageKey, eventId)
  } catch {
    // Session storage is an enhancement; navigation still works without it.
  }
}

function readSelectedEventSnapshot() {
  if (!selectedEventSnapshot) {
    selectedEventSnapshot = resolveKnownEventId(readStoredEventId()) || currentEventNavigation.id
  }
  return selectedEventSnapshot
}

function subscribeToSelectedEvent(listener: () => void) {
  selectedEventListeners.add(listener)
  return () => selectedEventListeners.delete(listener)
}

function setSelectedEventSnapshot(eventId: string) {
  if (selectedEventSnapshot === eventId) return
  selectedEventSnapshot = eventId
  writeStoredEventId(eventId)
  selectedEventListeners.forEach((listener) => listener())
}

function getRouteEventId(pathname: string, search: string) {
  const queryEventId = new URLSearchParams(search).get('eventId')

  if (queryEventId) {
    return queryEventId
  }

  const eventMatch = pathname.match(/^\/event\/([^/?#]+)/)

  return eventMatch ? resolveEventId(decodeURIComponent(eventMatch[1])) || '' : ''
}

function resolveKnownEventId(eventId: string) {
  return getEventNavigationConfig(eventId)?.id || ''
}

export function useSelectedEventNavigation() {
  const location = useLocation()
  const navigate = useNavigate()
  const navigationHelperRef = useRef<Promise<typeof import('./eventWorkspaceNavigation')> | null>(null)
  const routeEventId = useMemo(
    () => resolveKnownEventId(getRouteEventId(location.pathname, location.search)),
    [location.pathname, location.search],
  )
  const storedEventId = useSyncExternalStore(
    subscribeToSelectedEvent,
    readSelectedEventSnapshot,
    () => currentEventNavigation.id,
  )

  useEffect(() => {
    if (!routeEventId) {
      return
    }

    setSelectedEventSnapshot(routeEventId)
  }, [routeEventId])

  const selectedEventId = storedEventId

  const selectedEvent =
    getEventNavigationConfig(selectedEventId) ?? currentEventNavigation

  function loadNavigationHelper() {
    navigationHelperRef.current ??= import('./eventWorkspaceNavigation')
    return navigationHelperRef.current
  }

  function selectEvent(eventId: string) {
    const knownEventId = resolveKnownEventId(eventId) || currentEventNavigation.id
    const targetEvent = getEventNavigationConfig(knownEventId) ?? currentEventNavigation

    if (targetEvent.id === selectedEvent.id) {
      return
    }

    setSelectedEventSnapshot(knownEventId)
    void loadNavigationHelper().then((helper) => {
      helper.startEventWorkspaceTransition(targetEvent)
      helper.rememberWorkspaceRoute(
        selectedEvent.id,
        location.pathname,
        location.search,
        location.hash,
      )
      navigate(helper.resolveEventWorkspacePath(
        targetEvent,
        location.pathname,
        location.search,
        location.hash,
      ))
    })
  }

  function prefetchEventNavigation() {
    void loadNavigationHelper().then((helper) => {
      eventNavigationOptions.forEach(helper.precomputeEventNavigation)
    })
  }

  return {
    eventOptions: eventNavigationOptions,
    prefetchEventNavigation,
    selectEvent,
    selectedEventId: selectedEvent.id,
  }
}
