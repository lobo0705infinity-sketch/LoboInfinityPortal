"""Offline Git and HTTP simulation. Supply a verified release.json and part1..4."""
import release as r
import sys, tempfile, json
from pathlib import Path
from unittest.mock import patch
src=Path(sys.argv[1])
old=json.loads((src/'release.json').read_bytes())
parts=[(src/f'part{i}').read_bytes() for i in range(1,5)]
future=r.recovery(old,parts,old['revision']+1)
def exercise(fault):
    with tempfile.TemporaryDirectory() as td:
        live=Path(td)/'release.json'
        live.write_bytes(r.encode(old))
        approved=Path(td)/'approved.json'
        approved.write_bytes(live.read_bytes())
        data={old['commit']:parts,'a'*40:future.copy()}
        if fault=='truncated': data['a'*40][0]=future[0][:-1]
        if fault=='corrupt': data['a'*40][0]=b'!'+future[0][1:]
        writes=[]
        def get(path):
            if path.startswith(('main/','refs/heads/main/')):
                return r.encode(old) if fault=='stale-cache' else live.read_bytes()
            if path.startswith('c'*40+'/'):
                if fault=='postflight' and len(writes)==2: return r.encode(old)
                return live.read_bytes()
            return data[path[:40]][int(path[-5])-1]
        def push(files,msg):
            writes.append(msg)
            if live not in files: data['b'*40]=list(files.values())
            else:
                assert files[live]==files[approved]
                live.write_bytes(files[live]); approved.write_bytes(files[approved])
            return 'b'*40
        with patch.multiple(r,LIVE=live,APPROVED=approved,ROOT=Path(td),retrieve=get,save=push,git=lambda *args: "c"*40):
            try: r.promote('a'*40,'army-spawner-simulation',r.sha(b''.join(future)))
            except ValueError:
                if fault=='postflight':
                    assert len(writes)==3 and json.loads(live.read_bytes())['revision']==old['revision']+2
                else: assert fault in ('corrupt','truncated') and not writes
            else: assert fault in ('normal','stale-cache') and len(writes)==2 and json.loads(live.read_bytes())['commit']=='a'*40
        print('PASS',fault)
for scenario in ['normal','stale-cache','truncated','corrupt','postflight']: exercise(scenario)
