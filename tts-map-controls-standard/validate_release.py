"""Reject drift from the canonical Map Controls standard before release."""
from pathlib import Path
import argparse,json,re,hashlib,zipfile
from patch_maps import bags,walk,ROOT
from lupa.lua52 import LuaRuntime
from mission_links import assignment
from upgrade_mission_links import META, LINK, REVISION

def validate(path,checksums=None):
 if path.is_dir():
  # Modern Workshop releases consist of raw, catalog-keyed Bags, not a save.
  # Require the exact reviewed checksum set and the current control contract.
  if checksums is None:raise ValueError('A production map directory requires --checksums')
  import sys
  sys.path.insert(0,str(ROOT.parent/'tools/map-release'))
  from validate_collection import validate as validate_collection
  from release import read
  result=validate_collection(path,read(checksums.read_bytes()))
  result['passed']=True
  print(json.dumps(result));return result
 if checksums is not None:raise ValueError('--checksums requires a production map directory')
 from army_sideboards import check as check_sideboards
 from table_tools import LOADER, MOUNT, CALL
 if path.suffix=='.zip':
  with zipfile.ZipFile(path)as z:
   entry=next(n for n in z.namelist()if n.endswith('Workshop-Save.json'))
   data=json.loads(z.read(entry))
 else:data=json.loads(path.read_text())
 maps=list(bags(data));assert maps,'No map setups found'
 canonical=(ROOT/'standard-broker.lua').read_text();scripts=set();brokers=0
 # Header-only compatibility: untouched maps retain the approved literal LOBO heading.
 # Both complete renderer versions are exact; all other panel drift still fails.
 legacy_brokers={
  '67a8cd64da0f77601d87183718390824cac897abbb80e81355b2fecc70c8d286',  # Pre-R46 canonical renderer for historical saves.
  '4c3c6b63dbb3e91f0a1134d0d1c043e8a11207e2b5d898697115d47e70567138',  # Weather-enabled drawer before process steam support.
  '7ceda3e3a8469a0c3c3215741dd8c9bdaa5a48ffe7e9f01f915acfdd295ec746',  # Classic panel, with map name.
  '6fd949281f3a39d63bfe6f2419a077b4c56b2ce002727ae45afc02d1a82f929a',  # Classic panel, with LOBO header.
  'fb879a31cd1d751653a39c345b4d4eeda8ab97ead7aeb90d71b86c048a09e16e',  # Original draggable panel.
 }
 for b in maps:
  owners=[o for o in walk(b)if 'LOBO_STANDARD_VERSION=1'in o.get('LuaScript','')]
  assert len(owners)==1,(b['GUID'],'missing or duplicate standard owner')
  for o in walk(b):
   s=o.get('LuaScript','')
   if not s:continue
   if o is not b:assert s.isascii(),(b['GUID'],o['GUID'],'non-ASCII map object script')
   scripts.add(s)
   match=re.search(r'local loboLifeBrokerData=(".*")',s)
   if match:
    embedded=json.loads(json.loads(match[1]))['LuaScript']
    assert embedded==canonical or hashlib.sha256(embedded.encode()).hexdigest() in legacy_brokers,(b['GUID'],o['GUID'],'panel drift')
    brokers+=1
  owner=owners[0]['LuaScript']
  if 'local function ensureButton(side,source)' in owner:
   assert check_sideboards({'ObjectStates':[b]}) == 1 and 'LoboInfinityOrderPanel' in owner
  else:
   assert LOADER in owner,(b['GUID'],'missing table tool bootstrap')
  assert MOUNT+CALL in owner,(b['GUID'],'missing order panel or Army Spawner bootstrap')
  info=json.loads(json.loads(META.search(owner)[1]))
  assert (info.get('missionGeistId'),info.get('missionUrl'))==assignment(b,info.get('mission','')),(b['GUID'],'wrong MissionGeist destination')
  assert info['revision']==REVISION and LINK in owner and 'local function missionPanel()' not in owner,(b['GUID'],'mission handler drift')
  for fn in ['loboRotateMap180','loboStandardClear','loboStandardGrid','loboStandardMissionOpen','loboZonePickColor','loboStandardInvoke']:
   assert 'function '+fn+'('in owner,(b['GUID'],fn)
 compiler=LuaRuntime().eval('function(s) local fn,err=load(s); return fn~=nil,err end')
 for s in scripts:
  ok,error=compiler(s);assert ok,error
 result={'passed':True,'maps':len(maps),'embedded_canonical_brokers':brokers,'unique_scripts_compiled':len(scripts),'canonical_sha256':hashlib.sha256(canonical.encode()).hexdigest()}
 print(json.dumps(result));return result
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('path',nargs='?',type=Path,default=ROOT/'output/Workshop-Save.json');p.add_argument('--report',type=Path);p.add_argument('--checksums',type=Path);a=p.parse_args();r=validate(a.path,a.checksums)
 if a.report:a.report.write_text(json.dumps(r,indent=2))
