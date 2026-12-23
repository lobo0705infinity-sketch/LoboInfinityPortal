import release as r
import os,json
branch='army-release-test-0d6d0064'
assert os.environ['GITHUB_REF']=='refs/heads/'+branch
assert r.git('branch','--show-current')==branch
initial=json.loads(r.LIVE.read_bytes())
r.verify_live(initial)
base=r.download(initial)
start=initial['revision']
def stage(delta):
    rev=start+delta
    folder='army-spawner-drill-'+str(rev)
    parts=r.recovery(initial,base,rev)
    commit=r.save({r.ROOT/folder/f'army-spawner-{i}.txt':p for i,p in enumerate(parts,1)},'Stage drill '+str(rev))
    return commit,folder,r.sha(b''.join(parts))
r.promote(*stage(1))
good=json.loads(r.LIVE.read_bytes())
assert good['revision']==start+1
print('PUBLISH PASS',r.git('rev-parse','HEAD'),flush=True)
verify=r.verify_live
class DrillFailure(Exception): pass
def fault(m):
    verify(m)
    if m['revision']==start+2:
        print('INJECT POSTFLIGHT FAILURE',r.git('rev-parse','HEAD'),flush=True)
        raise DrillFailure()
r.verify_live=fault
try: r.promote(*stage(2))
except DrillFailure: pass
else: raise RuntimeError('failure was not triggered')
final=json.loads(r.LIVE.read_bytes())
assert final['revision']==start+3
verify(final)
assert r.recovery(final,r.download(final),start)==base
print('RECOVERY PASS',r.git('rev-parse','HEAD'),flush=True)
