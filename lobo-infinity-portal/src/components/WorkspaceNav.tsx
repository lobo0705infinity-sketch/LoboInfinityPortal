import {Link,useLocation} from 'react-router-dom'
import '../pages/PortalWorkspace.css'
export default function WorkspaceNav(){
 const {pathname}=useLocation()
 return <nav className="workspace-nav" aria-label="Player tools">{[['Army Lab','/army-lab'],['Combat Lab','/combat-lab'],['Scouting','/scouting'],['Rules & Missions','/rules-missions'],['Game workspace','/game-workspace']].map(([label,to])=><Link key={to} to={to} aria-current={pathname===to?'page':undefined}>{label}</Link>)}</nav>
}
