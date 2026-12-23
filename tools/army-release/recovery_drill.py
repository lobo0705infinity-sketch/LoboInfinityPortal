import release as r
import json,os
assert os.environ["GITHUB_REF"]=="refs/heads/army-guard-drill-3286299f2"
assert r.git("branch","--show-current")=="army-guard-drill-3286299f2"
old=json.loads(r.LIVE.read_bytes())
assert old['revision']==2026122306
base=r.download(old)
r.validate(old,base)
parts=r.recovery(old,base,2026122308)
assert parts[0].count(b'Guard test')==1
parts[0]=parts[0].replace(b'Guard test',b'Fault candidate')
folder='army-spawner-recovery-drill-2308'
expected=r.sha(b''.join(parts))
commit=r.save({r.ROOT/folder/f'army-spawner-{i}.txt':p for i,p in enumerate(parts,1)},'Stage branch-only failure candidate')
verify=r.verify_live
class InjectedFailure(Exception): pass
def fault(m):
    verify(m)
    if m['revision']==2026122308:
        assert r.APPROVED.read_bytes()==r.LIVE.read_bytes()
        print('FAILURE INJECTED AFTER ACTIVATION',r.git('rev-parse','HEAD'),flush=True)
        raise InjectedFailure()
r.verify_live=fault
try: r.promote(commit,folder,expected)
except InjectedFailure: pass
else: raise RuntimeError('fault never reached')
assert r.LIVE.read_bytes()==r.APPROVED.read_bytes()==r.LIVE.with_name('recovery.json').read_bytes()
final=json.loads(r.LIVE.read_bytes())
assert final['revision']==2026122309
assert r.recovery(final,r.download(final),old['revision'])==base
print('RECOVERED AND VERIFIED',r.git('rev-parse','HEAD'),final['payloadSha256'])
