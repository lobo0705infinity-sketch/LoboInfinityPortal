import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/wght.css'
import '@fontsource/rajdhani/latin-500.css'
import '@fontsource/rajdhani/latin-700.css'
import '@fontsource/bebas-neue/latin-400.css'
import './index.css'

const root = createRoot(document.getElementById('root')!)

// The explicitly isolated test region never initializes Portal identity, live API,
// or analytics. Draft JSON remains in this tab. Normal Portal routes are unchanged.
if (/^\/season2-preview\/?$/.test(location.pathname)) {
  document.title = 'Season 2 | Test only | Lobo Infinity Portal'
  const robots = document.createElement('meta')
  robots.name = 'robots'
  robots.content = 'noindex, nofollow'
  document.head.appendChild(robots)
  void import('./public/Season2Preview').then(({ default: Preview }) => {
    root.render(<StrictMode><Preview /></StrictMode>)
  })
} else {
  void Promise.all([
    import('./App'),
    import('./services/deploymentRecovery'),
    import('./services/rumMetrics'),
  ]).then(([{ default: App }, recovery, metrics]) => {
    recovery.initializeDeploymentRecovery()
    metrics.initializePerformanceMonitoring()
    root.render(<StrictMode><App /></StrictMode>)
    initializeVisitorCounts()
  })
}

// Count visits on the public host only. Keep routes, player IDs and query
// parameters out of analytics, including on client-side navigation.
function initializeVisitorCounts() {
  if (!import.meta.env.PROD || location.hostname !== 'lobo-infinity-portal.vercel.app') return
  if (navigator.webdriver || /bot|crawl|spider|slurp|headless|lighthouse|facebookexternalhit|preview|monitoring|pagespeed|pingdom|uptimerobot|prerender/i.test(navigator.userAgent)) return

  const src = '/_vercel/insights/script.js'
  if (document.querySelector('script[src="' + src + '"]')) return
  const analytics = window as Window & {
    va?: (...args: unknown[]) => void
    vaq?: unknown[][]
  }
  analytics.va ??= (...args) => {
    analytics.vaq ??= []
    analytics.vaq.push(args)
  }
  analytics.va('beforeSend', (event: { type: string; url: string }) =>
    event.type === 'pageview' ? { ...event, url: location.origin + '/' } : null,
  )
  const script = document.createElement('script')
  script.src = src
  script.defer = true
  document.head.appendChild(script)
}

