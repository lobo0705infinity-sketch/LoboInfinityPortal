"""Check the public Geist English data without executing remote scripts."""
import json,sys,re,hashlib,subprocess
from pathlib import Path
source='https://infinitygeist.com/mission/s18_provisioning'
html=Path(sys.argv[1]).read_text() if len(sys.argv)>1 else subprocess.check_output(['curl','-fsSL','--max-time','45',source]).decode()
file=Path(__file__).with_name('geist-s18-20261210.json')
seen={}
for m in re.finditer(r'\{\s*"id":\s*"s18_',html):
 try:d=json.JSONDecoder().raw_decode(html[m.start():])[0]
 except ValueError:continue
 if not d.get('objectives') or d['id']=='s18_resilience_operations' or d['id'] in seen:continue
 seen[d['id']]={'name':d['name'],'objectives':[a['pts'] for a in d['objectives']],'classified':d.get('classifiedCount',0),'sha256':hashlib.sha256(json.dumps(d,sort_keys=True).encode()).hexdigest()}
assert len(seen)==20 and seen['s18_provisioning']['name']=='Provisioning'
baseline=json.loads(file.read_text())
changes=[k for k in set(seen)|set(baseline) if seen.get(k)!=baseline.get(k)]
if changes:sys.exit('Review changed Geist missions: '+str(changes))
print('20 Geist missions verified, including objective conditions, skills and deployment')
