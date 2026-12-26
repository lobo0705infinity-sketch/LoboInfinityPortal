"""Deterministically regenerate the 146 exact reviewed R45 map payloads. NO remote writes."""
from release import *
import argparse,base64,gzip,concurrent.futures
D=read(gzip.decompress(base64.b64decode((HERE/'reviewed-r45-deltas.b64').read_bytes())))
SPEC=read((HERE/'reviewed-r45-spec.json').read_bytes())
def path_parent(o,keys):
    for k in keys[:-1]:o=o[k]
    return o,keys[-1]
def apply_delta(o,ops):
    for d in ops:
        parent,k=path_parent(o,d['path'])
        old=parent[k]
        if d['kind']=='script':
            need(digest(old.encode())==d['old'],'script baseline mismatch')
            lines=old.splitlines(keepends=True)
            for i,j,insert in reversed(d['ops']):lines[i:j]=insert
            result=''.join(lines)
            need(digest(result.encode())==d['new'],'script reviewed delta mismatch')
            parent[k]=result
        else:
            need(old==d['old'],'scalar baseline mismatch')
            parent[k]=d['new']
def one(k,m,b):
    need(metadata(k,b,m['commit'],m['revision'])==m,k+' pinned baseline mismatch')
    x=read(b);apply_delta(x,D['maps'].get(k,[]))
    by_guid={z['GUID']:z for z in walk(x) if 'GUID'in z}
    for d in D['aliases']:
        if d['map_id']!=k:continue
        c=by_guid[d['guid']]['CustomMesh'];need(c[d['field']]==d['old_url'],k+' alias baseline mismatch')
        c[d['field']]=d['canonical_url']
    owners=[z for z in walk(x) if 'LOBO_STANDARD_VERSION=1'in z.get('LuaScript','')]
    need(len(owners)==1,k+' owner count');owner=owners[0];s=owner['LuaScript']
    old=(HERE.parent/'army-release/launcher-r44.lua').read_text()
    new=(HERE.parent/'army-release/launcher.lua').read_text()
    need(digest(new.encode())==D['launcher_sha'],'canonical launcher differs from reviewed source')
    for side in ('blue','red'):
        v=re.search(r'local '+side+r'=\[==\[(.*)\]==\]',s)[1];a=read(v)
        need(a['LuaScript'].strip()==old.strip(),k+' old launcher mismatch')
        a['LuaScript']=new;n=json.dumps(a,ensure_ascii=True,separators=(',',':'))
        before='local '+side+'=[==['+v+']==]';after='local '+side+'=[==['+n+']==]'
        need(s.count(before)==1,k+' launcher occurrence');s=s.replace(before,after,1)
    oldrec=(HERE/'reconcile-tools.lua').read_text().replace('__LAUNCHER_REVISION__','44');newrec=reconcile_source()
    need(s.count(oldrec)==1,k+' old tool reconciliation mismatch')
    owner['LuaScript']=s.replace(oldrec,newrec,1)
    result=(json.dumps(x,ensure_ascii=True,separators=(',',':'))+'\n').encode()
    inspect_candidate(k,result);need(digest(result)==SPEC[k],k+' regenerated candidate differs from reviewed bytes')
    return result
def verify_aliases():
    urls={}
    for d in D['aliases']:
        for u in (d['old_url'],d['canonical_url']):
            need(u.startswith(RAW) and re.fullmatch(r'[0-9a-f]{40}/[^?#]+',u[len(RAW):]),'immutable alias URL required')
            val=(d['sha'],int(d['bytes']));need(u not in urls or urls[u]==val,'conflicting alias metadata');urls[u]=val
    def check(it):
        u,(h,n)=it;b=download(u[len(RAW):])
        need(len(b)==n and digest(b)==h,'staged alias differs: '+u)
    parallel(sorted(urls.items()),check)
    print('Verified',len(urls),'immutable alias URLs',flush=True)
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--catalog-dir',type=Path,required=True);parser.add_argument('--out',type=Path,required=True);parser.add_argument('--local-baseline',type=Path);parser.add_argument('--verify-aliases',action='store_true');args=parser.parse_args()
    raw=(args.catalog_dir/'catalog.json').read_bytes();approved=(args.catalog_dir/'approved.json').read_bytes()
    need(raw==approved and digest(raw)==D['base_catalog_sha'],'Current catalog changed; stop and review, do not rebase automatically')
    cat=catalog(raw);need(set(cat)==set(SPEC),'reviewed inventory mismatch')
    if args.verify_aliases:verify_aliases()
    output=args.out/'r40';output.mkdir(parents=True,exist_ok=True)
    def prepare(k):
        m=cat[k];b=(args.local_baseline/f'{k}.json').read_bytes()if args.local_baseline else get(k,m)
        result=one(k,m,b);(output/f'{k}.json').write_bytes(result);return k
    parallel(sorted(cat),prepare)
    need(set(p.stem for p in output.glob('*.json'))==set(SPEC),'unexpected output inventory')
    print('ALL 146 EXACT REVIEWED SHA256 MATCH; NO REMOTE WRITES',flush=True)
if __name__=='__main__':main()
