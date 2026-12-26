import { UpcomingEvents } from './EventCalendar'
import { getDiscordCommunityLink } from '../config/communityLinks'
import { Link, useLocation } from 'react-router-dom'
import { useSettings } from '../contexts/SettingsContext'
import { useEffect, useRef, useState } from 'react'
import PortalIcon from '../components/PortalIcon'
import './PortalStart.css'
import './PortalNavigation.css'
import GlobalSearch from '../components/GlobalSearch'
import NotificationCenter from '../components/NotificationCenter'
import ProfileMenu from '../components/ProfileMenu'
import { useAuth } from '../auth/AuthContext'

import { portalSections, portalSection, portalBreadcrumbs, hubPath, type Section, type Destination } from '../config/playerNavigation'
export { portalSections, portalSection, hubPath } from '../config/playerNavigation'

function Brand(){return <Link className="review-brand" to="/" aria-label="Lobo Infinity Portal home"><svg aria-hidden="true" width="37" height="40" viewBox="0 0 40 44"><path d="M20 1 39 12V32L20 43 1 32V12Z" stroke="#6cc3e9" fill="#11263a"/><path d="M6 9 16 15 20 13 24 15 34 9 30 25 20 36 10 25Z" fill="#d8e6f0"/><path d="M10 17 18 22 20 30 22 22 30 17 25 27 20 33 15 27" fill="#14253b"/><path d="M11 18 18 22 14 23M29 18 22 22 26 23" fill="#ef544d"/></svg><span>LOBO<small>INFINITY PORTAL</small></span></Link>}
export function PortalBar({path}:{path:string}){
 const location=useLocation()
 const auth=useAuth()
 const [open,setOpen]=useState(false),[expanded,setExpanded]=useState<string|null>(null)
 const active=portalSection(path+location.search)
 const crumbs=portalBreadcrumbs(path,location.search)
 const headerRef=useRef<HTMLElement>(null)
 const closeAll=()=>{setExpanded(null);setOpen(false)}
 useEffect(()=>{setExpanded(null);setOpen(false)},[location.pathname,location.search])
 useEffect(()=>{
   const dismiss=(e:PointerEvent)=>{if(e.target instanceof Element&&!e.target.closest('.review-header')){setExpanded(null);setOpen(false)}}
   document.addEventListener('pointerdown',dismiss)
   return ()=>document.removeEventListener('pointerdown',dismiss)
 },[])
 useEffect(()=>{
   const header=headerRef.current
   if(!header)return
   const sync=()=>document.documentElement.style.setProperty('--review-sticky-height',Math.ceil(header.getBoundingClientRect().height)+'px')
   const observer=new ResizeObserver(sync)
   observer.observe(header);sync()
   return ()=>{observer.disconnect();document.documentElement.style.removeProperty('--review-sticky-height')}
 },[])
 const desktopMouse=(pointerType:string)=>pointerType==='mouse'&&window.matchMedia('(min-width:1061px)').matches
 return <header ref={headerRef} className={'review-header'+(path==='/'?' review-home-header':'')}>
   <div className="review-bar">
     <Brand/>
     <button type="button" className="review-menu-toggle" aria-label={open?'Close menu':'Open menu'} aria-expanded={open} aria-controls="review-primary-nav" onClick={()=>{setOpen(v=>!v);setExpanded(null)}}>{open?'Close ×':'Menu ☰'}</button>
     <nav id="review-primary-nav" className={'review-primary-nav'+(open?' is-open':'')} aria-label="Main navigation">
       {portalSections.map(s=><div className="review-nav-group" key={s.id}
          onPointerEnter={e=>{if(desktopMouse(e.pointerType)){const focusedMenu=document.activeElement?.closest('.review-submenu');if(!focusedMenu||focusedMenu.id==='review-menu-'+s.id)setExpanded(s.id)}}}
          onPointerLeave={e=>{if(desktopMouse(e.pointerType)&&!e.currentTarget.querySelector('.review-submenu')?.contains(document.activeElement))setExpanded(v=>v===s.id?null:v)}}
          onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setExpanded(v=>v===s.id?null:v)}}
          onKeyDown={e=>{if(e.key==='Escape'&&expanded===s.id){e.preventDefault();setExpanded(null);e.currentTarget.querySelector<HTMLButtonElement>('.review-nav-trigger')?.focus()}}}>
         <button type="button" className="review-nav-trigger" aria-expanded={expanded===s.id}
           aria-current={active?.id===s.id?(location.pathname===hubPath(s.id)?'page':'location'):undefined}
           aria-controls={'review-menu-'+s.id}
           onClick={e=>{if(e.detail>0&&window.matchMedia('(hover:hover) and (min-width:1061px)').matches)setExpanded(s.id);else setExpanded(v=>v===s.id?null:s.id)}}
           onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setExpanded(s.id);requestAnimationFrame(()=>document.getElementById('review-menu-'+s.id)?.querySelector('a')?.focus())}}}>
           {s.title}<span className="review-chevron" aria-hidden="true">⌄</span>
         </button>
         <div className="review-submenu" id={'review-menu-'+s.id} hidden={expanded!==s.id}>
           <Link className="review-overview" to={hubPath(s.id)} onClick={closeAll}>View all {s.title} →</Link>
           {[s.primary,...s.links].map(item=><Link key={item.to} to={item.to} onClick={closeAll} aria-current={location.pathname+location.search===item.to?'page':undefined}>{item.title}</Link>)}
         </div>
       </div>)}
       {!auth.authenticated&&<Link className="review-mobile-join" to="/join" onClick={closeAll}>Join Portal</Link>}
     </nav>
     <div className="review-utilities" aria-label="Portal utilities" onClick={closeAll}>
       <GlobalSearch mode="mobile"/>
       <NotificationCenter compact/>
       {auth.authenticated?<ProfileMenu mobile/>:<Link className="review-join" to="/join">Join Portal</Link>}
     </div>
   </div>
   {crumbs.length>1&&<nav className="review-context review-breadcrumbs" aria-label="Breadcrumb"><ol>{crumbs.map((crumb,index)=><li key={index}>{index>0&&<span className="review-crumb-divider" aria-hidden="true">›</span>}{crumb.to?<Link to={crumb.to} title={crumb.label}>{crumb.label}</Link>:<span aria-current="page" title={crumb.label}>{crumb.label}</span>}</li>)}</ol></nav>}
 </header>
}
function DestinationRow({item,featured=false}:{item:Destination;featured?:boolean}){return <Link className={'review-row'+(featured?' featured':'')} to={item.to}><span className="review-row-icon"><PortalIcon name={item.icon}/></span><span><strong>{item.title}</strong><small>{item.description}</small></span><span className="review-arrow" aria-hidden="true">→</span></Link>}
function ReviewFooter(){return <div className="review-foot"><Link to="/portal-guide">Portal guide</Link><Link to="/community">Community</Link><a href="https://ko-fi.com/lobo0705" target="_blank" rel="noreferrer">Support</a><Link to="/commissioner">Commissioner sign-in</Link></div>}
export function PortalStart(){
 return <main className="lp-start review-home">
   <div className="review-intro"><div><p className="review-eyebrow">LOBO INFINITY PORTAL</p><h1>Your next game starts here.</h1><p>Play Infinity, join events and improve your game. Everything you need is in five sections.</p></div></div>
   <UpcomingEvents />
   <section aria-labelledby="review-home-heading"><h2 id="review-home-heading">What would you like to do?</h2><div className="review-home-grid">
     {portalSections.filter(s=>s.id!=='events').map(s=><Link className="review-home-card" key={s.id} to={hubPath(s.id)}><span className="review-row-icon"><PortalIcon name={s.icon}/></span><span><strong>{s.title}</strong><small>{s.description}</small></span><span className="review-arrow" aria-hidden="true">→</span></Link>)}
   </div></section>
   <ReviewFooter/>
 </main>
}
export function PortalHub({section}:{section:Section}){
 const {settings}=useSettings(), discord=getDiscordCommunityLink(settings)
 return <main className="lp-start review-hub"><p className="review-eyebrow">LOBO INFINITY PORTAL</p><h1>{section.title}</h1><p className="review-lede">{section.description}</p>
   <div className="review-list"><DestinationRow item={section.primary} featured/>{section.links.map(item=><DestinationRow key={item.to} item={item}/>)}</div>
   {section.id==='resources'&&<div className="review-external"><a href="https://steamcommunity.com/sharedfiles/filedetails/?id=3719263238" target="_blank" rel="noreferrer">Steam Workshop ↗</a>{discord&&<a href={discord.url} target="_blank" rel="noreferrer">Community Discord ↗</a>}</div>}
 </main>
}
