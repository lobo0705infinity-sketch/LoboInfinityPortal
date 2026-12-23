import release as r
import json,os
assert os.environ["GITHUB_REF"]=="refs/heads/army-guard-drill-3286299f2"
assert r.git("branch","--show-current")=="army-guard-drill-3286299f2"
old=json.loads(r.LIVE.read_bytes())
assert old['revision']==2026122305
parts=r.download(old)
r.validate(old,parts)
updated=r.recovery(old,parts,2026122306)
label=b'Infinity Army Spawner | R43 Steeljaws'
assert updated[0].count(label)==1
updated[0]=updated[0].replace(label,label+" • Guard test".encode())
expected=r.sha(b''.join(updated))
folder="army-spawner-guard-valid-2306"
commit=r.save({r.ROOT/folder/f"army-spawner-{i}.txt":p for i,p in enumerate(updated,1)},"Stage isolated guard test candidate")
r.promote(commit,folder,expected)
assert r.APPROVED.read_bytes()==r.LIVE.read_bytes()
m=json.loads(r.LIVE.read_bytes())
assert m['revision']==2026122306 and m['payloadSha256']==expected
print("VALIDATED RELEASE",r.git('rev-parse','HEAD'),expected)
