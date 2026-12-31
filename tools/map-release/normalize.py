"""Normalize only map transport and the three shared table tools."""
from release import *
ROLES={'LoboInfinityOrderPanel','LoboArmyLauncherBlue','LoboArmyLauncherRed','LoboArmyLauncher'}
BOOTSTRAP = re.compile(r'(?m)^ local toolsPlaced=false\n.*?^ local function place\(tag.*?^  toolsPlaced=panelReady and blueReady and redReady\n end\n',re.S)
EMBED=re.compile(r'(?m)^ local (panel|blue|red)=\[==\[(.*)\]==\]$')
def expected_panel(): return read((HERE/'order-panel-r10.json').read_bytes())
def canonical_tail(): return reconcile_source()
def role(o): return bool(set(o.get('Tags',[])) & ROLES)
def normalize(k,b):
    try:
        inspect_candidate(k,b)
        return b
    except (ValueError,NameError):
        pass
    o=inspect(k,b)
    # Transport-only pass is lossless in decoded JSON.
    transport=(json.dumps(o,ensure_ascii=True,separators=(',',':'))+'\n').encode()
    need(read(transport)==o,k+' transport changed data')
    # Remove redundant, map-scoped physical tools only, with exact Stage line removal.
    stale=[x for x in o['ContainedObjects'] if role(x)]
    need(len(stale)==sum(role(x) for x in walk(o)),k+' nested tool; review')
    for x in stale:
        need('LoboTableTool' in x['Tags'] and 'NoSave' in x['Tags'],k+' unrelated object')
        gid=x['GUID']
        need(not any(gid in y.get('LuaScript','') for y in walk(o) if y is not o and y is not x),k+' tool has a dependent script')
        o['LuaScript'],n=re.subn(r'(?m)^--'+gid+r',[^\r\n]*\r?\n','',o['LuaScript'])
        need(n==1,k+' Stage marker')
        o['ContainedObjects'].remove(x)
    owners=[x for x in walk(o) if 'LOBO_STANDARD_VERSION=1' in x.get('LuaScript','')]
    owner,=owners
    s=owner['LuaScript']
    # Both the historical place() bootstrap and the R45 reconciliation block
    # end before map-specific controls, including Neon Shogunate's traffic menu.
    m=BOOTSTRAP.search(s) or re.search(
        r'(?ms)^ local toolsPlaced=false\n.*?^ -- LOBO_MAP_TOOL_RECONCILIATION=1\n.*?^  toolsPlaced=panelReady and blueReady and redReady\n end\n',s)
    need(m is not None,k+' unknown old bootstrap')
    entries=dict(EMBED.findall(m[0]))
    need(set(entries)=={'panel','blue','red'},k+' embedded tools')
    entries['panel']=json.dumps(expected_panel(),ensure_ascii=True,separators=(',',':'))
    for n in ('blue','red'):
        data=read(entries[n])
        need(data['LuaScript'].strip() in launcher_sources(True),k+' unknown launcher')
        data['LuaScript']=(HERE.parent/'army-release/launcher.lua').read_text()
        entries[n]=json.dumps(data,ensure_ascii=True,separators=(',',':'))
    prefix=' local toolsPlaced=false\n local nextToolCheck=0\n'
    replacement=prefix+''.join(' local '+n+'=[==['+entries[n]+']==]\n' for n in ('panel','blue','red'))+canonical_tail()
    s=s[:m.start()]+replacement+s[m.end():]
    old_check='if not toolsPlaced and deployed() then ensureTableTools() end'
    if old_check not in s:old_check='if deployed() then ensureTableTools() end'
    mount=(HERE/'mount-r46.lua').read_text()
    if mount not in s:
        start=' local function mount()\n  if not deployed()or not loboLifeToken'
        end='  local children={}'
        need(s.count(start)==1 and s.count(old_check)==1,k+' unexpected tool check')
        pos=s.index(start)
        s=s[:pos]+mount+s[s.index(end,pos):]
        s=s.replace(old_check,'mount()').replace('  Wait.time(mount,1,-1)\n','')
    owner['LuaScript']=s
    # First Ruin's existing broker lacks the exact drag revision its owner requires.
    # Restore the checked-in standard, only for this proven compatibility mismatch.
    if k=='fc2b01':
        for x in walk(o):
            def fix_broker(m):
                data=read(read(m[1]))
                if 'LOBO_UI_DRAG_REVISION=1' not in data['LuaScript']:
                    data['LuaScript']=(HERE.parents[1]/'tts-map-controls-standard/standard-broker.lua').read_text()
                return 'local loboLifeBrokerData='+json.dumps(json.dumps(data,ensure_ascii=True,separators=(',',':')),ensure_ascii=True)
            if x.get('LuaScript'): x['LuaScript']=re.sub(r'local loboLifeBrokerData=(".*")',fix_broker,x['LuaScript'])
    if k=='810108':
        for x in walk(o):
            script=x.get('LuaScript','')
            if 'local function loboLifeGetBroker()' not in script: continue
            old="broker.getVar('LOBO_UI_STANDARD_REVISION')~='lobo-standard-20261125-missionlinks'"
            new="broker.getVar('LOBO_UI_STANDARD_REVISION')~='lobo-its18-controls-r2'"
            if old in script:
                # The embedded broker already uses ITS18 R2; eliminate a perpetual self-replacement.
                data=read(read(re.search(r'local loboLifeBrokerData=(".*")',script)[1]))
                need("LOBO_UI_STANDARD_REVISION='lobo-its18-controls-r2'" in data['LuaScript'],k+' broker identity')
                x['LuaScript']=script.replace(old,new)
    result=(json.dumps(o,ensure_ascii=True,separators=(',',':'))+'\n').encode()
    inspect_candidate(k,result)
    return result
if __name__=='__main__':
    inp,out=map(Path,sys.argv[1:3]);out.mkdir(parents=True,exist_ok=True)
    active=set(active_keys())
    retired=read((HERE/'retired-top40.json').read_bytes())
    need(not any((out/(k+'.json')).exists() for k in retired),'use a clean output directory')
    for p in sorted(inp.glob('*.json')):
        if p.stem in retired:continue
        need(p.stem in active,'unknown map '+p.stem)
        b=normalize(p.stem,p.read_bytes())
        (out/p.name).write_bytes(b)
    print('Normalized',len(list(out.glob('*.json'))),'map files')
