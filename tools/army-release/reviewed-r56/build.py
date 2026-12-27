import hashlib,json,re,sys,pathlib,collections
sys.path.insert(0,'tools/army-release')
import release
m=json.load(open('baseline.json')); sourceparts=[pathlib.Path(f'part{i}').read_bytes() for i in range(1,5)]
assert release.lengths(sourceparts)=={k:m[k] for k in ['sizes','utf16Sizes','sha256','payloadSha256']}
old=json.loads(b''.join(sourceparts)); s=old['LuaScript']; patch=pathlib.Path('mine56.lua').read_text()
anchor='local function markerSorted(states)'; capture='  local a=type(t.json)=="table" and t.json or JSON.decode(t.json)\n  local id=key..\'-\'..(#parts+1)'
assert s.count(anchor)==s.count(capture)==1
new=s.replace(anchor,patch+anchor,1).replace(capture,capture.replace('\n  local id','\n  Paint.ensureMineMarkers56(a)\n  local id'),1)
assert new.count('LOBO_ARMY_DATA_REVISION = 2026122704')==1
new=new.replace('LOBO_ARMY_DATA_REVISION = 2026122704','LOBO_ARMY_DATA_REVISION = 2026122706',1)
obj=dict(old);obj['LuaScript']=new;obj['Nickname']='Infinity Army Spawner | R56 | 2026122706'
raw=json.dumps(obj,separators=(',',':'),ensure_ascii=False).encode();check=json.loads(raw)
assert all(old[k]==check[k] for k in old if k not in ('Nickname','LuaScript'))
assert new.replace(patch,'',1).replace('  Paint.ensureMineMarkers56(a)\n','',1).replace('LOBO_ARMY_DATA_REVISION = 2026122706','LOBO_ARMY_DATA_REVISION = 2026122704',1)==s
# Split only at UTF8 codepoint boundaries, keep four balanced parts under 8 MB.
bs=[0]
for i in range(1,4):
 n=len(raw)*i//4
 while (raw[n]&0xc0)==0x80:n+=1
 bs.append(n)
bs.append(len(raw));parts=[raw[a:b] for a,b in zip(bs,bs[1:])]
meta={'commit':'0'*40,'directory':'army-spawner-20261227-r56-mine-camo','revision':2026122706,**release.lengths(parts)}
pathlib.Path('candidate').mkdir(exist_ok=True)
for i,b in enumerate(parts,1):pathlib.Path(f'candidate/army-spawner-{i}.txt').write_bytes(b)
pathlib.Path('candidate/release.json').write_text(json.dumps(meta,separators=(',',':'))+'\n')
print(json.dumps(meta,indent=2),flush=True)
release.validate(meta,parts)
