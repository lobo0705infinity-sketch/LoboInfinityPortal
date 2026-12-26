import { useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import syntheticFixture from './season2-preview-fixture.json'
import { parseSeason2Preview, season2Parents } from './season2PreviewModel'
import { previewArrangeRequest, previewGoogleFormImport, previewPortalLeagueResult } from '../../shared/season2-preview-adapters.mjs'
import type { ParentId, PreviewFixture, PreviewOption, PreviewRound, Season2PreviewData, Subdivision } from './season2PreviewModel'
import './Season2Preview.css'

type Section = 'pairings' | 'missions' | 'standings' | 'rules' | 'roster'
const defaultData = parseSeason2Preview(syntheticFixture)
const labels: Record<Section,string> = {pairings:'Pairings', missions:'Missions & Maps', standings:'Standings', rules:'Rules', roster:'Roster'}
const groupLabel = (id:ParentId) => season2Parents.find(p=>p.id===id)?.label ?? id
const date = (value:string) => new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'))
const days = (r:PreviewRound) => date(r.start)+' – '+date(r.end)
const secureLink = (url:string) => url.startsWith('/') ? 'https://lobo-infinity-portal.vercel.app'+url : url

function OptionCard({option,kind,round}: {option: PreviewOption; kind: 'Mission'|'Map'; round:PreviewRound}) {
  const compatibility = option.missionIds ? round.missions.filter(m=>option.assignedMissionId===m.id).map(m=>m.name) : []
  return <article className="s2-option">
    <span className="s2-kicker">{kind}</span>
    <h3>{option.name}</h3>
    {compatibility.length>0 && <p>Compatible with {compatibility.join(' / ')}</p>}
    <a href={secureLink(option.url)} target="_blank" rel="noopener noreferrer">{kind==='Mission'?'Mission reference':'Map reference'} ↗</a>
  </article>
}

export default function Season2Preview() {
  const [data,setData] = useState<Season2PreviewData>(defaultData)
  const [isImported,setIsImported] = useState(false)
  const [error,setError] = useState('')
  const [status,setStatus] = useState('')
  const [section,setSection] = useState<Section>('pairings')
  const [division,setDivision] = useState<ParentId>('main')
  const [subdivision,setSubdivision] = useState<'all'|Subdivision>('all')
  const [roundNumber,setRoundNumber] = useState(1)
  const [demoPlayer,setDemoPlayer] = useState('')
  const [action,setAction] = useState<{kind:'arrange'|'report';fixture:PreviewFixture}|null>(null)
  const [mockMission,setMockMission] = useState('')
  const [mockMap,setMockMap] = useState('')
  const [mockError,setMockError] = useState('')
  const [reportSource,setReportSource] = useState<'portal'|'google-form'>('portal')
  const fileRef = useRef<HTMLInputElement>(null)
  const round = data.rounds.find(r=>r.number===roundNumber)!
  const players = useMemo(()=>new Map(data.players.map(p=>[p.id,p])),[data])
  const myPlayer = players.get(demoPlayer)
  const myMatch = myPlayer && data.fixtures.find(f=>f.roundId===round.id && [f.playerA,f.playerB].includes(demoPlayer))
  const groupPlayers = data.players.filter(p=>p.parent===division && (subdivision==='all'||p.subdivision===subdivision))
  const fixtures = data.fixtures.filter(f=>f.parent===division && f.roundId===round.id && (subdivision==='all'||f.subdivision===subdivision))
  const name = (id:string|null) => id===null?'':players.get(id)?.name??'Unknown player'
  const resetControls = () => {setDemoPlayer('');setAction(null);setStatus('');setDivision('main');setSubdivision('all');setRoundNumber(1);setSection('pairings')}
  async function importFile(e:ChangeEvent<HTMLInputElement>) {
    const file=e.target.files?.[0]
    if (!file) return
    e.target.value=''
    setError('')
    try {
      if(file.size>300000) throw new Error('Preview JSON exceeds the 300 KB limit.')
      const next=parseSeason2Preview(JSON.parse(await file.text()))
      setData(next);setIsImported(true);resetControls();setStatus('Draft opened locally. No file or name was uploaded.')
    } catch(e) {setError(e instanceof Error?e.message:'Could not read preview JSON.')}
  }
  function returnToSynthetic() {
    if(fileRef.current) fileRef.current.value=''
    setError('');setData(defaultData);setIsImported(false);resetControls();setStatus('Returned to synthetic examples.')
  }
  function chooseDemo(id:string) {
    setDemoPlayer(id);setAction(null);setStatus('')
    const p=players.get(id)
    if(p) {setDivision(p.parent);setSubdivision(p.subdivision);setSection('pairings')}
  }
  function chooseSection(next:Section) {setSection(next);setAction(null);setStatus('');window.scrollTo({top:0,behavior:'instant'})}
  function fixtureAction(kind:'arrange'|'report',fixture:PreviewFixture) {
    if (fixture.kind!=='match' || !demoPlayer || ![fixture.playerA,fixture.playerB].includes(demoPlayer)) return
    if(kind==='report' && data.rounds.some(r=>r.missions.length!==2||r.maps.length!==4)) return
    setAction({kind,fixture});setStatus('');setMockError('');setMockMission('');setMockMap('');setReportSource('portal')
  }
  function completeMock(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if(!action || ![action.fixture.playerA,action.fixture.playerB].includes(demoPlayer)) return
    const values = new FormData(e.currentTarget)
    const source=action.kind==='arrange'?'arrange':reportSource
    try {
      const request={eventId:data.eventId,drawVersion:data.drawVersion,fixtureId:action.fixture.id,roundId:action.fixture.roundId,player:demoPlayer,opponent:action.fixture.playerA===demoPlayer?action.fixture.playerB:action.fixture.playerA,...(source==='arrange'?{proposedDate:values.get('playDate')}:{playedDate:values.get('playDate'),mission:mockMission,mapSlug:mockMap})}
      const context={authorizedContext:true,testOnly:true,actorId:demoPlayer,authenticated:true,trustedFormTrigger:true,formIdentityVerified:true}
      const adapter=source==='arrange'?previewArrangeRequest:source==='portal'?previewPortalLeagueResult:previewGoogleFormImport
      const response=adapter(data,request,context)
      if (!response.accepted || response.writePerformed!==false) throw new Error('Unexpected simulator outcome.')
      setAction(null);setStatus('Simulation validated via '+(source==='google-form'?'Google Form test adapter':source==='portal'?'Portal reporting test adapter':'arrange test adapter')+'. No real result, game request, Discord message or rating change was sent.')
    } catch (e) {setMockError(e instanceof Error?e.message:'Mock validation failed.')} 
  }

  return <div className="s2-preview">
    <a className="s2-skip" href="#s2-main">Skip to content</a>
    <header className="s2-header">
      <div className="s2-header-inner">
        <div className="s2-brand"><span className="s2-brand-icon" aria-hidden="true">LI</span><span>LOBO INFINITY<small>Portal testing region</small></span></div>
        <span className="s2-test">TEST ONLY</span>
        <nav aria-label="Season 2 navigation">
          {(['pairings','missions','standings'] as const).map(s=><button key={s} type="button" aria-current={section===s?'page':undefined} onClick={()=>chooseSection(s)}>{labels[s]}</button>)}
        </nav>
        <div className="s2-crumb">Events <span>›</span> Lobo League Season 2 <span>›</span> <strong>{labels[section]}</strong></div>
      </div>
    </header>
    <main id="s2-main" className="s2-main">
      <div className="s2-hero">
        <div><p className="s2-kicker">January – March 2027</p><h1>Lobo League Season 2</h1><p>40 players · 4 divisions · 4 games per player · one bye over five rounds</p></div>
        <div className="s2-context"><button type="button" onClick={()=>chooseSection('rules')} aria-current={section==='rules'?'page':undefined}>Rules</button><button type="button" onClick={()=>chooseSection('roster')} aria-current={section==='roster'?'page':undefined}>Roster</button></div>
      </div>
      <aside className="s2-preview-banner" aria-label="Test data and local file">
        <div><strong>{isImported?'Local private draft':'Synthetic example draw'}</strong><p>{isImported?'Draft names are in this browser tab only and disappear on reload.':'Example players only. Open the private draft JSON separately to inspect your real draft.'} This preview cannot submit or publish anything.</p><small>Draw version: {data.drawVersion} · Seed: {data.seed}</small></div>
        <div className="s2-file-buttons"><button type="button" className="s2-primary" onClick={()=>fileRef.current?.click()}>Open draft JSON</button>
          <input type="file" accept=".json,application/json" onChange={importFile} ref={fileRef} hidden/>
          {isImported&&<button type="button" onClick={returnToSynthetic}>Clear local draft</button>}
        </div>
        {error&&<p role="alert" className="s2-error">{error}</p>}
      </aside>
      {status&&<div role="status" className="s2-status">{status}</div>}

      <div className="s2-section-nav">
        <div className="s2-controls">
          {section!=='rules'&&section!=='missions'&&<><label>Division<select aria-label="Division" value={division} onChange={e=>{setDivision(e.target.value as ParentId);setSubdivision('all');setAction(null)}}>{season2Parents.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          <label>Subdivision<select aria-label="Subdivision" value={subdivision} onChange={e=>{setSubdivision(e.target.value as 'all'|Subdivision);setAction(null)}}><option value="all">Both A & B</option><option value="A">Subdivision A</option><option value="B">Subdivision B</option></select></label></>}
          {(section==='pairings'||section==='missions')&&<label>Round<select aria-label="Round" value={roundNumber} onChange={e=>{setRoundNumber(Number(e.target.value));setAction(null);setStatus('')}}>{data.rounds.map(r=><option key={r.id} value={r.number}>Round {r.number} · {days(r)}</option>)}</select></label>}
        </div>
        {section==='pairings'&&<label className="s2-demo-select">My Match (mock player)<select aria-label="My Match (mock player)" value={demoPlayer} onChange={e=>chooseDemo(e.target.value)}><option value="">Public view — choose demo identity</option>{season2Parents.map(p=><optgroup key={p.id} label={p.label}>{data.players.filter(x=>x.parent===p.id).map(x=><option value={x.id} key={x.id}>{x.name} · {x.subdivision}</option>)}</optgroup>)}</select></label>}
      </div>

      {section==='pairings'&&<>
        {myMatch&&<section className="s2-my-match" aria-label="Demo My Match"><span className="s2-kicker">My Match · Mock identity</span><h2>{myPlayer.name}{myMatch.kind==='bye'?' — Bye':' vs '+name(myMatch.playerA===demoPlayer?myMatch.playerB:myMatch.playerA)}</h2><p>{groupLabel(myMatch.parent)} · Subdivision {myMatch.subdivision} · Round {round.number} · {days(round)}</p>{myMatch.kind==='match'&&data.rounds.some(r=>r.missions.length!==2||r.maps.length!==4)&&<p>Report simulation awaits all mission/map choices.</p>}{myMatch.kind==='bye'?<p>No match to arrange or report this round.</p>:<div className="s2-actions"><button className="s2-primary" type="button" onClick={()=>fixtureAction('arrange',myMatch)}>Preview arrange</button><button type="button" disabled={data.rounds.some(r=>r.missions.length!==2||r.maps.length!==4)} onClick={()=>fixtureAction('report',myMatch)}>Preview report</button></div>}</section>}
        {action&&<section className="s2-mock-action" aria-label="Local mock action"><span className="s2-kicker">Simulation only • no network</span><h2>{action.kind==='arrange'?'Arrange game':'Report result'} — preview</h2><p>{name(action.fixture.playerA)} vs {name(action.fixture.playerB)} · Round {round.number}</p>
          <form onSubmit={completeMock}>
            <label>{action.kind==='arrange'?'Example proposed date':'Example played date (original round or makeup)'}<input name="playDate" type="date" min={round.start} max="2027-03-31" required/></label>
            {action.kind==='report'&&<>
              <label>Simulated reporting channel<select aria-label="Simulated reporting channel" value={reportSource} onChange={e=>setReportSource(e.target.value as 'portal'|'google-form')}><option value="portal">Portal reporting</option><option value="google-form">Google Form reporting</option></select></label>
              <label>Mission<select required aria-label="Mission" value={mockMission} onChange={e=>{setMockMission(e.target.value);setMockMap('')}}><option value="">Choose mission</option>{round.missions.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
              <label>Compatible map<select required aria-label="Compatible map" value={mockMap} onChange={e=>setMockMap(e.target.value)}><option value="">Choose map</option>{round.maps.filter(m=>mockMission&&m.assignedMissionId===mockMission).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
              <div className="s2-score-fields"><label>{name(action.fixture.playerA)} · OP<input type="number" min="0" max="10" step="1" required/></label><label>{name(action.fixture.playerB)} · OP<input type="number" min="0" max="10" step="1" required/></label></div>
            </>}
            {mockError&&<p className="s2-error" role="alert">{mockError}</p>}
            <div className="s2-actions"><button type="submit" className="s2-primary">Simulate only</button><button type="button" onClick={()=>setAction(null)}>Cancel</button></div>
          </form></section>}
        <div className="s2-heading"><div><p className="s2-kicker">{groupLabel(division)}</p><h2>Round {round.number} pairings</h2><p>{days(round)} · {fixtures.filter(f=>f.kind==='match').length} matches · {fixtures.filter(f=>f.kind==='bye').length} byes</p></div><button type="button" onClick={()=>chooseSection('missions')}>View round missions & maps →</button></div>
        {(['A','B'] as const).filter(s=>subdivision==='all'||subdivision===s).map(s=><section key={s} className="s2-panel"><h3>Subdivision {s}</h3><ul className="s2-match-list">{fixtures.filter(f=>f.subdivision===s).sort((a,b)=>Number(a.kind==='bye')-Number(b.kind==='bye')).map(f=><li key={f.id} className={[f.kind==='bye'?'s2-bye':'',demoPlayer&&[f.playerA,f.playerB].includes(demoPlayer)?'s2-owned':''].join(' ')}><div><strong>{name(f.playerA)}</strong>{f.kind==='match'&&<><span className="s2-vs">vs</span><strong>{name(f.playerB)}</strong></>}</div><span className="s2-badge">{f.kind==='bye'?'Bye · no match':'Scheduled'}</span></li>)}</ul></section>)}
        <p className="s2-note">Makeup window: March 12 – 31. Rescheduled matches remain attached to their original round.</p>
      </>}

      {section==='missions'&&<><div className="s2-heading"><div><p className="s2-kicker">Shared by all four divisions</p><h2>Round {round.number} missions & maps</h2><p>{days(round)} · two distinct map choices per mission, the same for every subdivision.</p><p>Roll a die each: the higher roll chooses the mission; the lower roll chooses one of its two maps.</p></div></div>
        {round.missions.length===0?<section className="s2-panel"><h3>Assignments pending</h3><p>The round is reserved. Mission and map choices will appear when the draw data includes them.</p></section>:<section className="s2-pair-grid" aria-label="Round missions and maps">{round.missions.map((mission,i)=><div className="s2-option-pair" key={mission.id}><h3>Option {i+1}</h3><OptionCard kind="Mission" option={mission} round={round}/>{round.maps.filter(map=>map.assignedMissionId===mission.id).map(map=><OptionCard key={map.id} kind="Map" option={map} round={round}/>)}</div>)}</section>}
      </>}

      {section==='standings'&&<><div className="s2-heading"><div><p className="s2-kicker">{groupLabel(division)} · {subdivision==='all'?'Combined parent division':'Subdivision '+subdivision}</p><h2>Preseason standings</h2><p>No games have been played. Players are unranked; mock submissions do not change standings.</p></div></div>
      <section className="s2-panel s2-table-panel"><div className="s2-table-scroll" tabIndex={0} aria-label="Scrollable standings table"><table><caption className="s2-visually-hidden">Zero-game Season 2 draft standings</caption><thead><tr>{['Rank','Player','Group','Games','W','D','L','TP','OP','VP'].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{[...groupPlayers].sort((a,b)=>a.subdivision.localeCompare(b.subdivision)||a.name.localeCompare(b.name)).map(p=><tr key={p.id}><td>—</td><th scope="row">{p.name}</th><td>{p.subdivision}</td>{Array.from({length:7},(_,i)=><td key={i}>0</td>)}</tr>)}</tbody></table></div></section></>}

      {section==='roster'&&<><div className="s2-heading"><div><p className="s2-kicker">Draft roster · {groupLabel(division)}</p><h2>Subdivision members</h2><p>Each player belongs to exactly one subdivision.</p></div></div>{(['A','B'] as const).filter(s=>subdivision==='all'||subdivision===s).map(s=><section className="s2-panel" key={s}><h3>Subdivision {s}</h3><ul className="s2-roster">{groupPlayers.filter(p=>p.subdivision===s).map(p=><li key={p.id}>{p.name}</li>)}</ul></section>)}</>}

      {section==='rules'&&<><div className="s2-heading"><div><p className="s2-kicker">Draft format at a glance</p><h2>Season 2 rules</h2><p>This is the proposed competition format, not a published rulebook replacement.</p></div></div><section className="s2-panel"><ul className="s2-rules"><li>Four divisions of ten players, each split into two groups of five.</li><li>Four opponents within each subdivision; one bye across five rounds.</li><li>Players across all divisions use the same scheduled round options. Each round offers two missions and two compatible maps for each mission.</li><li>Both players roll a die: higher roll selects an eligible mission; lower roll selects one of the two compatible maps. Then follow the existing Classified Objective, list selection and Initiative rules.</li><li>80 games league-wide; 16 games and eight byes per round.</li><li>March 12–31 is for makeup games, not an additional competitive round.</li><li>Existing result requirements, Army Code entry, optional verified list exchange and privacy policies remain unchanged pending release.</li></ul><a href="https://lobo-infinity-portal.vercel.app/event/event-league-season-2/rules" target="_blank" rel="noopener noreferrer">Current live rulebook (existing format) ↗</a></section></>}
      <footer className="s2-footer">Private browser session · Test-only · No production writes or real identities used for authentication</footer>
    </main>
  </div>
}
