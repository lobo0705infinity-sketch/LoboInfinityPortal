"""Rebuild the exact reviewed R51 payload from pinned public R50 + reviewed movement helper.

No ref is ever created here. Default is local build. Explicit --upload-detached
uses authorized GH_TOKEN to upload only four blobs/tree/commit. The guarded
asset publisher remains the only route from detached commit to first public ref.
"""
import argparse,base64,gzip,hashlib,json,os,subprocess,sys,tempfile
from pathlib import Path
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent))
import release
REPO='lobo0705infinity-sketch/LoboInfinityPortal'
APPROVED_SHA='a34064b28b32dabcd834ddd9971c5cc0b3dd33e676ac41ee0c78c2851a654a5f'
RECIPE=json.loads((HERE/'approved-recipe.json').read_text())
def need(ok,msg):
    if not ok:raise ValueError(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
def build(parts):
    base=RECIPE['oldManifest'];new=RECIPE['offlineCandidate']
    need(release.lengths(parts)=={k:base[k] for k in ['sizes','utf16Sizes','sha256','payloadSha256']},'base manifest cryptographic mismatch')
    raw=b''.join(parts);obj=json.loads(raw)
    source=obj['LuaScript']
    need(sha(source.encode())==RECIPE['baseScriptSHA256'],'pinned R50 script mismatch')
    helper=(HERE/'movement51.lua').read_text().rstrip('\n')
    need(sha(helper.encode())==RECIPE['helperSHA256'],'approved movement helper mismatch')
    anchor='function Paint.appendHD(a,uid,key,primary)'
    before='  Paint.syncPrivacy(a)\n  if t.hdKey or t.position.combat then Paint.appendHD(a,uid,t.hdKey,t.hdPrimary) end'
    need(source.count(anchor)==source.count(before)==1,'exact reviewed insertion anchors missing')
    insertion='-- BEGIN R51 INDEPENDENT MOVEMENT ONLY\n'+helper+'\n-- END R51 INDEPENDENT MOVEMENT ONLY\n'
    test=source.replace(anchor,insertion+anchor,1).replace(before,before.replace('  Paint.syncPrivacy(a)\n','  Paint.syncPrivacy(a)\n  movement51(a)\n'),1)
    need(sha(test.encode())==RECIPE['approvedTestScriptSHA256'],'approved test script mismatch')
    obj['LuaScript']=test.replace('LOBO_ARMY_DATA_REVISION = 2026122601','LOBO_ARMY_DATA_REVISION = '+str(new['revision']))
    need(sha(obj['LuaScript'].encode())==RECIPE['releaseScriptSHA256'],'R51 release script mismatch')
    obj['Nickname']='Infinity Army Spawner | R51 Independent Movement'
    payload=json.dumps(obj,separators=(',',':'),ensure_ascii=False).encode()
    need(sha(payload)==APPROVED_SHA==new['payloadSha256'],'refusing unreviewed payload')
    offsets=[0]
    for size in new['sizes']:offsets.append(offsets[-1]+size)
    need(offsets[-1]==len(payload),'part lengths mismatch')
    out=[payload[a:b]for a,b in zip(offsets,offsets[1:])]
    need(release.lengths(out)=={k:new[k] for k in ['sizes','utf16Sizes','sha256','payloadSha256']},'candidate part manifest mismatch')
    release.validate(new,out)
    return out
def gh(method,endpoint,value=None):
    cmd=['gh','api','--method',method,endpoint]
    if value is not None:cmd+=['--input','-']
    result=subprocess.run(cmd,input=json.dumps(value) if value is not None else None,text=True,capture_output=True,timeout=150)
    if result.returncode:raise RuntimeError('GitHub '+method+' '+endpoint+' failed; no refs created')
    return json.loads(result.stdout)
def upload_detached(parts):
    # Only upload the authorized four blobs into a detached parentless tree.
    # No ref creation, manifest write, or application source in this function.
    prefix='repos/'+REPO+'/git/'
    directory=RECIPE['offlineCandidate']['directory']
    rows=[]
    for i,b in enumerate(parts,1):
        result=gh('POST',prefix+'blobs',{'content':base64.b64encode(b).decode(),'encoding':'base64'})
        expected=hashlib.sha1(b'blob '+str(len(b)).encode()+b'\x00'+b).hexdigest()
        need(result['sha']==expected,'remote blob SHA mismatch')
        rows.append({'path':str(release.ROOT/directory/f'army-spawner-{i}.txt'),'mode':'100644','type':'blob','sha':expected})
    tree=gh('POST',prefix+'trees',{'tree':rows})['sha']
    commit=gh('POST',prefix+'commits',{'message':'Stage exact reviewed Army R51 payload detached [skip ci]','tree':tree,'parents':[]})['sha']
    check=gh('GET',prefix+'commits/'+commit)
    need(check['tree']['sha']==tree,'detached commit tree mismatch')
    actual=gh('GET',prefix+'trees/'+tree+'?recursive=1')
    need(not actual.get('truncated',True),'incomplete tree')
    blobs={r['path']:(r['mode'],r['sha'])for r in actual['tree'] if r['type']=='blob'}
    need(blobs=={r['path']:(r['mode'],r['sha'])for r in rows},'detached tree contains unexpected assets')
    print('Detached R51 commit:',commit,flush=True)
    print('Next action: existing Guarded TTS asset branch publisher, commit='+commit+' branch='+RECIPE['branch']+' publish=false, then approved guarded publish.',flush=True)
    return commit
def main():
    a=argparse.ArgumentParser()
    a.add_argument('--output',type=Path,required=True)
    a.add_argument('--base-dir',type=Path,help='Local verified part1..4 only, for offline QA')
    a.add_argument('--upload-detached',action='store_true')
    a.add_argument('--reviewed-sha256')
    args=a.parse_args()
    if args.upload_detached:
        need(not args.base_dir,'upload requires live pinned source retrieval')
        need(args.reviewed_sha256==APPROVED_SHA and os.environ.get('GH_TOKEN'),'reviewed SHA and authorized GitHub token required')
        live=release.LIVE.read_bytes();approved=release.APPROVED.read_bytes()
        need(live==approved and json.loads(live)==RECIPE['oldManifest'],'active Army baseline changed; stop and re-review')
    parts=[(args.base_dir/f'part{i}').read_bytes()for i in range(1,5)] if args.base_dir else release.download(RECIPE['oldManifest'])
    out=build(parts)
    args.output.mkdir(parents=True,exist_ok=True)
    for i,b in enumerate(out,1):(args.output/f'army-spawner-{i}.txt').write_bytes(b)
    print('Exact approved SHA-256:',APPROVED_SHA,flush=True)
    if args.upload_detached:upload_detached(out)
if __name__=='__main__':main()
