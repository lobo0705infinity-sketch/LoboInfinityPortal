"""Publish a validated set of existing R40 maps in one catalog change."""
from pathlib import Path
import hashlib,json,re,sys,time,subprocess,os
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen
from urllib.parse import urlsplit
HERE=Path(__file__).resolve().parent
BRANCH='lobo-maps-production'
RAW='https://raw.githubusercontent.com/lobo0705infinity-sketch/LoboInfinityPortal/'
LIVE=Path('r40/catalog.json')
GOOD=Path('r40/approved.json')
PREV=Path('r40/previous.json')
def need(ok,msg):
    if not ok: raise ValueError(msg)
def digest(b): return hashlib.sha256(b).hexdigest()
def encode(o): return (json.dumps(o,ensure_ascii=False,separators=(',',':'))+'\n').encode()
def unique(items):
    d=dict(items)
    need(len(d)==len(items),'duplicate JSON key')
    return d
def read(b): return json.loads(b,object_pairs_hook=unique,parse_constant=lambda x:need(False,x))
def active_keys():
    keys=(HERE/'keys.txt').read_text().split()
    need(len(keys)==132 and keys==sorted(set(keys)) and
         all(re.fullmatch('[a-f0-9]{6}',k) for k in keys),'invalid active keys')
    need(not read((HERE/'retired-top40.json').read_bytes()).keys() & set(keys),
         'retired tournament map in active keys')
    return keys

def collection_keys(directory):
    # The immutable R46 fixture includes 14 retired SETs. Do not open them.
    keys=active_keys()
    present={p.stem for p in directory.glob('*.json')}
    retired=read((HERE/'retired-top40.json').read_bytes())
    need(present-retired.keys()==set(keys),'Map inventory mismatch')
    return keys

def read_spec(value):
    if not value.startswith('sha256:'):
        return read(value)
    # For large dispatches, verify the exact reviewed file at the workflow's
    # commit. Never treat input as a path, URL, or ref.
    raw=(HERE/'reviewed-r46-spec.json').read_bytes()
    need(value=='sha256:'+digest(raw),'reviewed checksum file mismatch')
    spec=read(raw)
    need(type(spec)==dict and sorted(spec)==(HERE/'keys.txt').read_text().split(),
         'incomplete reviewed catalog')
    need(sorted(spec)==active_keys(),'reviewed checksum inventory is not active')
    return spec
def sha(s): return isinstance(s,str) and re.fullmatch('[0-9a-f]{40}',s)
def guard():
    v=read(Path('lobo-infinity-portal/vercel.json').read_bytes())
    need(v['git']['deploymentEnabled'].get(BRANCH) is False and v['ignoreCommand']=='exit 0','missing deployment guard')
def catalog(raw):
    c=read(raw)
    need(type(c)==dict and sorted(c)==active_keys(),'unexpected map inventory')
    for k,m in c.items():
        need(not m['name'].casefold().startswith("set_lobo's top 40 "),k+' retired map label')
        need(sha(m['commit']) and re.fullmatch('[a-f0-9]{64}',m['sha256']) and m['name'].startswith('SET_'),k+' reference')
        for n,mx in [('revision',9999999999),('count',4000),('size',16000000)]:
            need(type(m[n])==int and 1<=m[n]<=mx,k+' '+n)
    return c
def download(path):
    for delay in (0,2,8):
        time.sleep(delay)
        try:
            with urlopen(RAW+path,timeout=30) as r:
                need(r.status==200,'HTTP status')
                return r.read(16000001)
        except Exception:
            if delay: print('Retry or failure',path,flush=True)
            if delay==8: raise
def walk(x):
    if isinstance(x,dict):
        yield x
        for a in x.values(): yield from walk(a)
    elif isinstance(x,list):
        for a in x: yield from walk(a)
def launcher_sources(allow_legacy=False):
    current=(HERE.parent/'army-release/launcher.lua').read_text().strip()
    allowed={current}
    if allow_legacy:
        # Old catalog-pinned R44 maps and rollback must remain readable after
        # canonical R45 activation. Never allow legacy in inspect_candidate().
        allowed.add((HERE.parent/'army-release/launcher-r44.lua').read_text().strip())
    return allowed
REPLAY81=HERE/'replay-t81'
def replay_controller(k,s):
    # Replay uses a single panel and two intentionally seat-specific R45
    # adapters. Validate the complete serialized tools as one exact set.
    if 'LOBO_RECORD_MAP_ID81' not in s:return False
    need(re.findall(r'(?m)^LOBO_RECORD_MAP_ID81="([0-9a-f]{6})"$',s)==[k],k+' replay map key')
    need(s.count((REPLAY81/'reconcile.lua').read_text())==1,k+' replay reconciliation drift')
    entries=re.findall(r'local (panel|blue|red)=\[==\[(.*)\]==\]',s)
    need(sorted(t for t,_ in entries)==['blue','panel','red'],k+' replay tool roles')
    for side,payload in entries:
        need(read(payload)==read((REPLAY81/(side+'.json')).read_bytes()),k+' replay tool drift '+side)
    need('M.start(savedMarkerState)' not in s and 'local M={data=' not in s,k+' duplicate marker listeners')
    return True
def inspect(k,b):
    need(0<len(b)<=16000000,k+' size')
    o=read(b)
    need(o['Name']=='Bag' and o['GUID']==k and o['Nickname'].startswith('SET_'),k+' bag')
    ids=[x['GUID'] for x in o['ContainedObjects']]
    need(0<len(ids)<=4000 and len(set(ids))==len(ids) and all(re.fullmatch('[a-f0-9]{6}',i) and '--'+i+',' in o['LuaScript'] for i in ids),k+' Stage alignment')
    need('onCollisionEnter' in o['LuaScript'] and b'file://' not in b.lower(),k+' Stage or local asset')
    scripts=[x['LuaScript'] for x in walk(o) if x.get('LuaScript')]
    owners=[s for s in scripts if 'LOBO_STANDARD_VERSION=1' in s]
    need(len(owners)==1,k+' control owners')
    s=owners[0]
    for token in ['checkTools()','Wait.time(checkTools,1,-1)','ensureTableTools()','loboLifeGetBroker','loboRotateMap180','loboStandardClear','loboStandardGrid','loboStandardMissionOpen','loboZonePickColor','loboStandardInvoke']:
        need(token in s,k+' missing '+token)
    embeds=re.findall(r'local (panel|blue|red)=\[==\[(.*)\]==\]',s)
    need(sorted(a for a,_ in embeds)==['blue','panel','red'],k+' tool count')
    replay=replay_controller(k,s)
    launcher_versions=set()
    for side,src in embeds:
        t=read(src)
        tag='LoboInfinityOrderPanel' if side=='panel' else 'LoboArmyLauncher'+side.title()
        need(tag in t['Tags'] and t['LuaScript'],k+' '+tag)
        if side!='panel':
            source=t['LuaScript'].strip()
            need((t['Transform']['posX']>0)==(side=='blue'),k+' launcher seat')
            if replay:
                need('LOBO_REC_SEAT_T81="'+side.title()+'"' in source,k+' replay side')
                launcher_versions.add('replay-t81')
            else:
                need(source in launcher_sources(True),k+' launcher drift')
                launcher_versions.add(source)
    need(len(launcher_versions)==1,k+' mixed launcher revisions')
    return o
def reconcile_source():
    launcher=(HERE.parent/'army-release/launcher.lua').read_text()
    rev=re.search(r"(?m)^LOBO_ARMY_LAUNCHER_REVISION = (\d+)$",launcher)[1]
    return (HERE/'reconcile-tools.lua').read_text().replace("__LAUNCHER_REVISION__",rev)
def inspect_candidate(k,b):
    o=inspect(k,b)
    need(b.isascii(),k+' transport must be ASCII-safe for existing MoonSharp wrappers')
    scripts=[x['LuaScript'] for x in walk(o) if 'LOBO_STANDARD_VERSION=1' in x.get('LuaScript','')]
    s,=scripts
    replay=replay_controller(k,s)
    if not replay:
        need(s.count(reconcile_source())==1,k+' tool reconciliation drift')
    need(s.count((HERE/'mount-r46.lua').read_text())==1,k+' noncanonical shared mount')
    need(s.count(" local function checkTools()\n   mount()\n  end\n  Wait.time(checkTools,1,-1)")==1 and
         'Wait.time(mount,1,-1)' not in s,k+' missing shared reconciliation watchdog')
    entries=dict(re.findall(r'local (panel|blue|red)=\[==\[(.*)\]==\]',s))
    if not replay:
        need(read(entries['panel'])==read((HERE/'order-panel-r10.json').read_bytes()),k+' stale order panel')
        for side in ('blue','red'):
            need(read(entries[side])['LuaScript'].strip() in launcher_sources(),k+' noncanonical candidate launcher '+side)
    for x in walk(o):
        need(not set(x.get('Tags',[])) & {'LoboInfinityOrderPanel','LoboArmyLauncherBlue','LoboArmyLauncherRed','LoboArmyLauncher'},k+' duplicate direct map tools')
    return o
def metadata(k,b,commit,rev):
    o=inspect(k,b)
    return dict(name=o['Nickname'],size=len(b),count=len(o['ContainedObjects']),sha256=digest(b),revision=rev,commit=commit)
def get(k,m):
    b=download(m['commit']+'/r40/'+k+'.json')
    need(metadata(k,b,m['commit'],m['revision'])==m,k+' pinned payload mismatch')
    return b
def parallel(keys,fn):
    with ThreadPoolExecutor(5) as pool: return dict(zip(keys,pool.map(fn,keys)))
def plan(old,commit,spec):
    need(sha(commit) and type(spec)==dict and spec and spec.keys()<=old.keys(),'invalid commit or requested maps')
    need(spec.keys()<=set(active_keys()),'retired or unknown map')
    def prepare(k):
        need(re.fullmatch('[a-f0-9]{64}',spec[k]) and spec[k]!=old[k]['sha256'],k+' source checksum or unchanged payload')
        b=download(commit+'/r40/'+k+'.json')
        need(digest(b)==spec[k],k+' source mismatch')
        inspect_candidate(k,b)
        entry=metadata(k,b,commit,old[k]['revision']+1)
        need(entry['name']==old[k]['name'],k+' unexpected mission or map rename')
        previous=get(k,old[k])
        if b'LOBO_RECORD_MAP_ID81' in previous:
            need(b'LOBO_RECORD_MAP_ID81' in b,k+' recording support would be removed')
        return entry
    changes=parallel(sorted(spec),prepare)
    new={**old,**changes}
    fallback={**old,**{k:dict(old[k],revision=new[k]['revision']+1) for k in changes}}
    for c in (new,fallback):catalog(encode(c))
    return new,fallback
def git(*args):return subprocess.check_output(['git',*args],text=True).strip()
def remote():return git('ls-remote','--exit-code','origin','refs/heads/'+BRANCH).split()[0]
def publish(c,prior,msg):
    guard()
    need(git('branch','--show-current')==BRANCH and remote()==git('rev-parse','HEAD'),'branch changed')
    need(not git('status','--porcelain','--untracked-files=no'),'dirty checkout')
    for p,data in [(LIVE,c),(GOOD,c),(PREV,prior)]:
        need(not p.is_symlink(),'unsafe catalog path')
        p.write_bytes(encode(data))
    git('add','--',LIVE,GOOD,PREV)
    git('commit','-m',msg+' [skip ci]')
    git('push','origin','HEAD:refs/heads/'+BRANCH)
    return git('rev-parse','HEAD')
def verify(head,c,keys):
    need(head==remote(),'branch moved')
    for path in (LIVE,GOOD):
        need(catalog(download(head+'/'+str(path)))==c,'immutable catalog mismatch')
    parallel(sorted(keys),lambda k:get(k,c[k]))
    print('Verified pinned catalogs and',len(keys),'map payloads',flush=True)
def propagation(c):
    try:
        if read(download(BRANCH+'/'+str(LIVE)+'?check='+str(time.time_ns())))!=c:
            print('::warning::Public map catalog cache is still updating')
    except Exception:print('::warning::Public catalog cache check unavailable')
def current():
    guard()
    need(LIVE.read_bytes()==GOOD.read_bytes(),'catalog differs from approval')
    return catalog(LIVE.read_bytes())
def promote(commit,spec):
    old=current()
    new,rollback=plan(old,commit,spec)
    head=publish(new,old,'Activate validated R40 maps '+str(len(spec)))
    try:verify(head,new,spec)
    except Exception:
        print('Restoring prior map payloads',flush=True)
        recovery=publish(rollback,old,'Recover prior R40 maps')
        verify(recovery,rollback,spec)
        propagation(rollback)
        raise
    propagation(new)
if __name__=='__main__':
    if sys.argv[1]=='audit':
        c=current()
        verify(git('rev-parse','HEAD'),c,c)
        propagation(c)
    elif sys.argv[1]=='publish':promote(sys.argv[2],read_spec(sys.argv[3]))
    else:raise SystemExit(2)
