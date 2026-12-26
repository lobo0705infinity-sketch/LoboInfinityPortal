import { Link, useLocation } from 'react-router-dom'
import PortalIcon, { type PortalIconName } from './PortalIcon'
import { useAuth } from '../auth/AuthContext'
import { preloadRoute } from '../services/routePreload'

type MobilePrimaryItem = {
  icon: PortalIconName
  label: string
  to: string
  matches: (pathname: string) => boolean
}

const mobilePrimaryItems: MobilePrimaryItem[] = [
  { icon: 'dashboard', label: 'Home', to: '/', matches: (path) => path === '/' || path === '/dashboard' },
  {
    icon: 'army', label: 'Army Tools', to: '/portal/army-tools',
    matches: (path) => ['/explore', '/portal-guide', '/little-helper', '/combat-lab', '/army-intelligence', '/intelligence', '/games', '/game', '/maps', '/players', '/player', '/compare', '/factions', '/faction', '/missions', '/mission', '/army-lists', '/streams', '/analytics'].some((route) => path === route || path.startsWith(`${route}/`)),
  },
  {
    icon: 'standings', label: 'Events', to: '/portal/events',
    matches: (path) => path === '/events' || path.startsWith('/event/') || path === '/standings' || path === '/schedule' || path === '/rules',
  },
  { icon: 'submit', label: 'Play', to: '/portal/play', matches: (path) => path === '/submit-game' },
]

function MobileBottomNavigation() {
  const { pathname } = useLocation()
  const auth = useAuth()
  const items = auth.authenticated && auth.isAtLeastRole('Commissioner')
    ? [...mobilePrimaryItems, { icon: 'dashboard' as const, label: 'Command Center', to: '/commissioner', matches: (path: string) => path.startsWith('/commissioner') }]
    : mobilePrimaryItems

  return (
    <nav className="mobile-bottom-navigation" aria-label="Primary mobile navigation">
      {items.map((item) => {
        const active = item.matches(pathname)
        return (
          <Link
            aria-current={active ? 'page' : undefined}
            className={active ? 'mobile-bottom-navigation-item active' : 'mobile-bottom-navigation-item'}
            key={item.to}
            onFocus={() => preloadRoute(item.to)}
            onPointerEnter={() => preloadRoute(item.to)}
            to={item.to}
          >
            <PortalIcon name={item.icon} />
            <span>{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}

export default MobileBottomNavigation
