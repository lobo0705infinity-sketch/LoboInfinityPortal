"""Validate pinned public parts, exercise both seats, promote with a forward recovery."""
import ctypes as C, json, hashlib, os, re, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from concurrent.futures import ThreadPoolExecutor
HERE=Path(__file__).resolve().parent
ROOT=Path('lobo-infinity-portal/public/assets/maps')
LIVE=ROOT/'army-spawner-current/release.json'
APPROVED=Path('tools/army-release/approved.json')
RAW='https://raw.githubusercontent.com/lobo0705infinity-sketch/LoboInfinityPortal/'
def require(ok,msg):
    if not ok: raise ValueError(msg)
def encode(m): return (json.dumps(m,separators=(',',':'))+'\n').encode()
def sha(b): return hashlib.sha256(b).hexdigest()
def lengths(parts):
    return dict(sizes=list(map(len,parts)),utf16Sizes=[len(p.decode().encode('utf-16-le'))//2 for p in parts],
                sha256=list(map(sha,parts)),payloadSha256=sha(b''.join(parts)))
def paths(commit,directory):
    require(re.fullmatch('[0-9a-f]{40}',commit) and re.fullmatch('army-spawner-[A-Za-z0-9][A-Za-z0-9-]{0,66}',directory),'invalid payload location')
    return [f'{commit}/{ROOT}/{directory}/army-spawner-{i}.txt' for i in range(1,5)]
def retrieve(path):
    for delay in [0,3,10]:
        time.sleep(delay)
        try:
            with urlopen(RAW+path,timeout=22) as r:
                require(r.status==200,'HTTP error')
                return r.read(8000001)
        except Exception:
            if delay==10: raise
def download(m):
    with ThreadPoolExecutor(4) as pool:
        return list(pool.map(retrieve,paths(m['commit'],m['directory'])))
def lua(src,execute=True):
    lib=C.CDLL('liblua5.4.so.0')
    lib.luaL_newstate.restype=C.c_void_p
    lib.lua_tolstring.restype=C.c_char_p
    L=C.c_void_p(lib.luaL_newstate())
    try:
        lib.luaL_openlibs(L)
        if lib.luaL_loadstring(L,src.encode()) or (execute and lib.lua_pcallk(L,0,0,0,0,None)):
            raise RuntimeError(lib.lua_tolstring(L,-1,None).decode())
    finally: lib.lua_close(L)
# Derive the TTS hover label from the pinned release path and the Lua revision.
def display_name(directory, revision):
    match = re.fullmatch(r'army-spawner-([0-9]{8})-r([1-9][0-9]*)(?:-[a-zA-Z0-9-]+)?', directory)
    require(match and match[1] == str(revision)[:8], 'expected army-spawner-YYYYMMDD-rNN matching revision date')
    return f'Infinity Army Spawner | R{match[2]} | {revision}'

def check_display(m,obj):
    expected = display_name(m['directory'],m['revision'])
    require(obj.get('Nickname') == expected, 'incorrect TTS display name, expected '+expected)

def validate(m,parts,*,existing=False):
    paths(m['commit'],m['directory'])
    rev=m['revision']
    require(type(rev)==int and 2026122305<=rev<=9999999999 and len(encode(m))<=4096,'invalid revision or manifest')
    require(len(parts)==4 and all(0<len(p)<=8000000 for p in parts),'part limit')
    for k,v in lengths(parts).items(): require(m.get(k)==v,'mismatch '+k)
    data=b''.join(parts)
    obj=json.loads(data)
    marker='LOBO_ARMY_DATA_REVISION = '+str(rev)
    require(data.endswith(b'"LoboArmySpawner"]}') and data.count(marker.encode()+b'\\n')==1 and
            re.findall(r'(?m)^LOBO_ARMY_DATA_REVISION = (\d+)$',obj['LuaScript'])==[str(rev)],'spawner revision or tags')
    # Permit only the exact already-published pre-migration bytes as a rollback source.
    if not (existing and rev==2026122701 and m['payloadSha256']=='166f7802eba5417599d542cd01c32a6441784f7a4ad2afcaac6289950ffd89b4'):
        check_display(m,obj)
    lua(obj['LuaScript'],False)
    with tempfile.TemporaryDirectory() as td:
        d=Path(td)
        for i,p in enumerate(parts,1): (d/f'part{i}').write_bytes(p)
        # Preserve the exact R44 offline fixture for already-installed Workshop
        # tables; run current R45 single-flight / async launcher tests as well.
        (d/'launcher.lua').write_bytes((HERE/'launcher-r44.lua').read_bytes())
        for f in ['test.lua','dual-seat-test.lua']: (d/f).write_bytes((HERE/f).read_bytes())
        (d/'launcher-r45.lua').write_bytes((HERE/'launcher.lua').read_bytes())
        (d/'release.json').write_bytes(encode(m))
        fields={k:m[k] for k in ['revision','directory','commit','sizes','utf16Sizes','sha256','payloadSha256']}
        (d/'release.lua').write_text('return {'+','.join(k+'='+json.dumps(v).replace('[','{').replace(']','}') for k,v in fields.items())+'}')
        for seat in ['Red','Blue']:
            for mode in ['short','full']:
                lua(f'assert(loadfile({json.dumps(td+"/test.lua")}))({json.dumps(td)},"{seat}","{mode}")')
            expected=data[:-2]+b',"LoboArmySpawner'+seat.encode()+b'"]}'
            require((d/'result').read_bytes()==expected,'wrong seat payload')
        for scenario in ['concurrent','slow-manifest','partial-retry','cache-hit','revision','settings','wrong-suffix','wrong-revision']:
            lua(f'assert(loadfile({json.dumps(td+"/dual-seat-test.lua")}))({json.dumps(td+"/launcher-r45.lua")},{json.dumps(scenario)},{json.dumps(td)})')
    print('Verified pinned bytes, revision, Lua, exact R44 Red/Blue plus R45 dual-seat cache/retry/fault gates for',rev,flush=True)
def candidate(commit,directory):
    m=dict(commit=commit,directory=directory)
    parts=download(m)
    m.update(lengths(parts))
    m['revision']=int(re.search(rb'LOBO_ARMY_DATA_REVISION = (\d+)\\n',b''.join(parts))[1])
    validate(m,parts)
    return m
def git(*args):
    return subprocess.check_output(['git',*args],text=True).strip()
def save(files,message):
    for path,b in files.items():
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(b)
    git('add','--sparse','-f','--',*map(str,files))
    git('-c','lobo.armyPublisher=true','commit','-m',message+' [skip ci]')
    git('push','origin','HEAD:refs/heads/main')
    return git('rev-parse','HEAD')
def verify_pointer(m):
    # Resolve main through Git, then read immutable content, never a cached branch URL.
    head=git('ls-remote','--exit-code','origin','refs/heads/main').split()[0]
    require(re.fullmatch('[0-9a-f]{40}',head),'invalid main commit')
    require(json.loads(retrieve(head+'/'+str(LIVE)))==m,'published Git manifest mismatch')
    print('Verified remote manifest',head,m['revision'],flush=True)
def verify_live(m):
    verify_pointer(m)
    validate(m,download(m),existing=True)
    for alias in ['main','refs/heads/main']:
        try:
            actual=json.loads(retrieve(alias+'/'+str(LIVE)+'?check='+str(time.time_ns())))
            if actual!=m:
                print('::warning::Public manifest propagation pending for',alias,
                      'observed',actual.get('revision'),'expected',m['revision'],flush=True)
            else:
                print('Public manifest verified',alias,m['revision'],flush=True)
        except Exception as e:
            print('::warning::Public manifest check unavailable for',alias,str(e),flush=True)
def recovery_directory(old,revision):
    display_name(old['directory'],old['revision'])
    number=old['directory'].split('-')[3][1:]
    return f'army-spawner-{str(revision)[:8]}-r{number}-recovery-{revision}'

def recovery(old,parts,revision):
    before=('LOBO_ARMY_DATA_REVISION = '+str(old['revision'])).encode()
    after=('LOBO_ARMY_DATA_REVISION = '+str(revision)).encode()
    raw=b''.join(parts)
    require(raw.count(before)==1 and len(before)==len(after),'cannot safely relabel recovery')
    previous=json.dumps(json.loads(raw)['Nickname']).encode()
    label=json.dumps(display_name(recovery_directory(old,revision),revision)).encode()
    require(raw.count(previous)==1,'ambiguous recovery name')
    data=raw.replace(before,after).replace(previous,label)
    offsets=[0]
    for p in parts: offsets.append(offsets[-1]+len(p))
    offsets[-1]=len(data)
    updated=[data[l:r] for l,r in zip(offsets,offsets[1:])]
    return updated
def promote(commit,directory,expected):
    require(LIVE.read_bytes()==APPROVED.read_bytes(),'manifest differs from validated release')
    old=json.loads(LIVE.read_bytes())
    parts=download(old)
    validate(old,parts,existing=True)
    new=candidate(commit,directory)
    require(new["payloadSha256"]==expected,"candidate differs from source SHA-256")
    require(old['revision']<new['revision']<9999999999,'revision must increase with room for recovery')
    verify_pointer(old)
    # Prepare and verify a recovery before exposing the candidate. No active pointer change yet.
    rev=new['revision']+1
    backup=recovery(old,parts,rev)
    folder=recovery_directory(old,rev)+'-'+commit[:10]
    files={ROOT/folder/f'army-spawner-{i}.txt':b for i,b in enumerate(backup,1)}
    require(not any(p.exists() for p in files),'recovery folder already exists')
    pinned=save(files,'Stage verified Army recovery '+str(rev))
    fallback=candidate(pinned,folder)
    require(fallback['revision']==rev and fallback['payloadSha256']==sha(b''.join(backup)),'bad recovery')
    previous=LIVE.with_name('previous.json')
    rescue=LIVE.with_name('recovery.json')
    save({LIVE:encode(new),APPROVED:encode(new),previous:encode(old),rescue:encode(fallback)},'Activate Army '+str(new['revision']))
    try:
        verify_live(new)
    except Exception:
        print('Postflight failed. Restoring prior spawner at',rev,flush=True)
        save({LIVE:encode(fallback),APPROVED:encode(fallback)},'Recover previous Army spawner at '+str(rev))
        verify_live(fallback)
        raise
if __name__=='__main__':
    if sys.argv[1:]==['verify']: verify_live(json.loads(LIVE.read_bytes()))
    elif len(sys.argv)==5 and sys.argv[1]=='publish': promote(*sys.argv[2:])
    else: raise SystemExit('expected verify or publish COMMIT DIRECTORY SHA256')
