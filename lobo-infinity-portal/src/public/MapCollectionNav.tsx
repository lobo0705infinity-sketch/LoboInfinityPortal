import { Link } from 'react-router-dom'
import collection from '../../shared/workshop-r27.json'
export default function MapCollectionNav({ aurora = false }: { aurora?: boolean }) {
  return <nav className="lobo-map-section-nav" aria-label="Map collections">
    <Link aria-current={!aurora ? 'page' : undefined} to="/maps">ITS18 <span>{collection.filter(bag => bag.mission).length} setups</span></Link>
    <Link aria-current={aurora ? 'page' : undefined} to="/maps/aurora-vii">Aurora VII <span>24 locations + public terrain</span></Link>
  </nav>
}
