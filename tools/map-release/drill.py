from release import *
import release as r
import os
need(BRANCH.startswith('map-guard-drill-') and os.environ['GITHUB_REF']=='refs/heads/'+BRANCH,'isolation')
base=current()
keys=['8100c6','be7400']
def stage(label):
    files={}
    for k in keys:
        o=read(get(k,base[k]))
        o['Description']=label+' '+k
        files[Path('r40')/(k+'.json')]=encode(o)
    for path,data in files.items():path.write_bytes(data)
    git('add',*files)
    git('commit','-m',label+' [skip ci]')
    git('push','origin','HEAD:refs/heads/'+BRANCH)
    return git('rev-parse','HEAD'),{p.stem:digest(b) for p,b in files.items()}
first,spec=stage('Test accepted batch')
try:plan(base,first,dict(spec,be7400='0'*64))
except ValueError as e:need('source mismatch' in str(e),'unexpected test failure')
else:raise RuntimeError('bad checksum accepted')
print('PASS rejection')
promote(first,spec)
good=current()
assert all(good[k]==base[k] for k in base if k not in keys)
print('PASS accepted',first)
second,spec2=stage('Test rollback batch')
real=r.verify
class Fault(Exception):pass
def fault(h,c,selected):
    real(h,c,selected)
    if c[keys[0]]['commit']==second:raise Fault()
r.verify=fault
try:promote(second,spec2)
except Fault:pass
else:raise RuntimeError('fault not reached')
final=current()
for k in base:
    assert final[k]==(dict(good[k],revision=good[k]['revision']+2) if k in keys else base[k])
print('PASS recovered two and preserved 144',flush=True)
