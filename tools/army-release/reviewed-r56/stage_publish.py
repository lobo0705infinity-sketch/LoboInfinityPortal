"""Stage the exact approved virtual tabletop marker payload and publish through the normal Army gate."""
import json, os, pathlib, subprocess, sys, tempfile
sys.path.insert(0, 'tools/army-release')
import release
HERE=pathlib.Path(__file__).resolve().parent
BASE=json.loads((HERE/'baseline.json').read_bytes())
EXPECTED=json.loads((HERE/'expected.json').read_bytes())
BRANCH='assets/army-r56-mine-camo-2026122706'
def run(*args, env=None, input_bytes=None):
    return subprocess.check_output(args,env=env,input=input_bytes).decode().strip()
def need(ok,msg):
    if not ok: raise ValueError(msg)
def main():
    directory=pathlib.Path(sys.argv[1])
    parts=[(directory/f'army-spawner-{i}.txt').read_bytes() for i in range(1,5)]
    need(release.lengths(parts)=={k:EXPECTED[k] for k in ['sizes','utf16Sizes','sha256','payloadSha256']},'candidate differs from exact reviewed bytes')
    need(json.loads(release.LIVE.read_bytes())==json.loads(release.APPROVED.read_bytes())==BASE,'active baseline changed; stop')
    release.verify_pointer(BASE)
    release.validate(EXPECTED,parts)
    ref='refs/heads/'+BRANCH
    probe=subprocess.run(['git','ls-remote','--exit-code','origin',ref],capture_output=True)
    need(probe.returncode==2,'staging ref exists or check unavailable; do not repoint it')
    with tempfile.TemporaryDirectory(prefix='army-r56-index-') as tmp:
        env=dict(os.environ,GIT_INDEX_FILE=str(pathlib.Path(tmp)/'index'))
        run('git','read-tree','--empty',env=env)
        for i,part in enumerate(parts,1):
            blob=run('git','hash-object','-w','--stdin',input_bytes=part)
            path=str(release.ROOT/EXPECTED['directory']/f'army-spawner-{i}.txt')
            run('git','update-index','--add','--cacheinfo','100644,'+blob+','+path,env=env)
        tree=run('git','write-tree',env=env)
        detached=run('git','commit-tree',tree,'-m','Stage exact reviewed Army R56 mine markers detached [skip ci]')
    plan=json.loads(run('python3','tools/asset-release/stage_new_asset_ref.py',detached,BRANCH,'--prepare-local'))
    need(plan['asset_count']==4 and plan['source']==detached and plan['branch']==BRANCH,'guard plan mismatch')
    guarded=plan['commit']
    print('Exact guarded R56 asset commit:',guarded,flush=True)
    probe=subprocess.run(['git','ls-remote','--exit-code','origin',ref],capture_output=True)
    need(probe.returncode==2,'staging ref appeared, stop')
    subprocess.run(['git','push','origin',guarded+':'+ref],check=True)
    need(run('git','ls-remote','--exit-code','origin',ref).split()[0]==guarded,'guarded ref readback failed')
    live=release.candidate(guarded,EXPECTED['directory'])
    need(live['payloadSha256']==EXPECTED['payloadSha256'],'public staged bytes differ')
    # Current publisher stages forward recovery, promotes and verifies both seats.
    release.promote(guarded,EXPECTED['directory'],EXPECTED['payloadSha256'])
if __name__=='__main__':main()
