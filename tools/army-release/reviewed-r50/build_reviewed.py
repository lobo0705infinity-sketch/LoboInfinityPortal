"""Rebuild the exact reviewed R50 payload from pinned public R49 + reviewed delta.

No ref is ever created here. Default is local build. Explicit --upload-detached
uses authorized GH_TOKEN to upload only four blobs/tree/commit. The guarded
asset publisher remains the only route from detached commit to first public ref.
"""
import argparse,base64,gzip,hashlib,json,os,subprocess,sys,tempfile
from pathlib import Path
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent))
import release
from patch_zoc import patch
REPO='lobo0705infinity-sketch/LoboInfinityPortal'
APPROVED_SHA='059bcf8cfcf73a2f1314ee001294b29ed0b7aad18a601c5973cdf814e0bb23d7'
RECIPE=json.loads((HERE/'approved-recipe.json').read_text())
def need(ok,msg):
    if not ok:raise ValueError(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
def build(parts):
    base=RECIPE['oldManifest'];new=RECIPE['offlineCandidate']
    need(release.lengths(parts)=={k:base[k] for k in ['sizes','utf16Sizes','sha256','payloadSha256']},'base manifest cryptographic mismatch')
    raw=b''.join(parts);obj=json.loads(raw)
    doc=json.loads(gzip.decompress(base64.b64decode((HERE/'r50-marker-delta.json.gz.b64').read_bytes())))
    stage1=patch(obj['LuaScript'])
    need(sha(stage1.encode())==doc['baseScriptSHA256'],'ZoC stage script mismatch')
    lines=stage1.splitlines(keepends=True);last=len(lines)
    for i,j,text in reversed(doc['lineEdits']):
        need(type(i)==int and type(j)==int and 0<=i<=j<=last and type(text)==str,'invalid overlapping line edit')
        lines[i:j]=text.splitlines(keepends=True);last=i
    obj['LuaScript']=''.join(lines)
    need(sha(obj['LuaScript'].encode())==doc['targetScriptSHA256'],'reviewed combined script mismatch')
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
    commit=gh('POST',prefix+'commits',{'message':'Stage exact reviewed Army R50 payload detached [skip ci]','tree':tree,'parents':[]})['sha']
    check=gh('GET',prefix+'commits/'+commit)
    need(check['tree']['sha']==tree,'detached commit tree mismatch')
    actual=gh('GET',prefix+'trees/'+tree+'?recursive=1')
    need(not actual.get('truncated',True),'incomplete tree')
    blobs={r['path']:(r['mode'],r['sha'])for r in actual['tree'] if r['type']=='blob'}
    need(blobs=={r['path']:(r['mode'],r['sha'])for r in rows},'detached tree contains unexpected assets')
    print('Detached R50 commit:',commit,flush=True)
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
