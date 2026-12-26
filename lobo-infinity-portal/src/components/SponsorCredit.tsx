import { useLocation } from 'react-router-dom'
const BIG_CHECK_STORE_URL = 'https://www.bigcheckstore.com/'

function SponsorCredit({ placement }: { placement: 'sidebar' | 'mobile-menu' | 'event' }) {
  const {pathname,search}=useLocation()
  if(!/^\/event\/event-current-league(?:\/|$)/.test(pathname) && new URLSearchParams(search).get('eventId')!=='event-current-league')return null
  return (
    <aside
      aria-label="Summer 2026 season sponsor"
      className={`sponsor-credit sponsor-credit--${placement}`}
    >
      <span>Summer 2026 season sponsor</span>
      <span>Sponsored by</span>
      <a
        href={BIG_CHECK_STORE_URL}
        rel="noopener noreferrer sponsored"
        target="_blank"
      >
        Big Check Store <span aria-hidden="true">↗</span>
      </a>
    </aside>
  )
}

export { BIG_CHECK_STORE_URL }
export default SponsorCredit
