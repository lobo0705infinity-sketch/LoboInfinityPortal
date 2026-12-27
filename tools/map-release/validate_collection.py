"""Verify the complete reviewed R46 production collection. Never publish or run candidate Lua."""
from pathlib import Path
import argparse,json,re
from release import HERE,need,encode,digest,inspect_candidate,read,walk
from runtime import BROKER_UPGRADES
from mission_links import assignment
from lupa.lua52 import LuaRuntime

# The 146 R45 sources use nine authored broker variants. Pin the upgraded
# digest for each map instead of accepting another map's UI implementation.
# Eleven source objects contain pre-existing accented names and typography.
# Only those exact lines on the original object may use them. All outer
# JSON remains ASCII, including the escaped panel restore glyph.
R45_BROKER_MAPS = {
    "30425a84002869894f58f8053a4a01ea26b7848193228906dab52086ff732865": "482c74 60da7b e52cec e8137b",
    "370f80d4ba5ae8f2031b00d61365c51abb9db9786cad4f021598fa03577d96f7": "875542 c671f2 f5f01b fbe4d5",
    "54f4a589ec99eeae093b72ea146f07ca8b8c02ce9572f6839c34d840b7e08c6e": "11e0c6 426b0e e71c00",
    "67a8cd64da0f77601d87183718390824cac897abbb80e81355b2fecc70c8d286": "a1004e a10145 a10268 a102d6 fc2b01",
    "866f0546fe3706f379f591604e565a00a4b1e597e38d33c009eedb708888c53b": "03c892 100135 1002d9 100326 1005e4 1007ad 1008da 100993 100ca1 100e3e 100f50 100f89 1010b1 153002 1a5702 1a5706 1e880b 2e6431 3d6a97 3f4496 4a1c70 4ca224 54f342 6c414e 6cfe54 76ce69 7759f1 78b56c 7f40c5 810053 8100c6 810108 8101d2 810241 8102b2 810340 87b699 8a1c29 8d6ac8 90ccc0 95a9a6 988c34 9f9784 a4b5cf a7c0c1 a9ce56 a9f7d0 ab5e71 ab5e72 ab8020 ab9981 ac4d71 ac7000 af0667 b70cff bab149 bc0000 bc005f bc00b7 bc0117 bd0003 be7400 c17e07 c70503 c70512 c82745 ca7011 ca7100 d1b088 da7700 db5e04 dc9200 df2866 e4f706 e6e0ab e7195b e91ad9 eac001 eac002 f08001 f50418 fcbf0b ff1100",
    "a0c631d555d2f94c71709311fc97e060f39d7007b028e6d09cfbe51c0bd376c1": "26d55a 3960ef 5aee1f 6b3687 b44000 d73100 fa9e00",
    "b1835e8540ebd6d4d3f118eb3671fee7c4cb52b3377bb806a24025d5fcc32b07": "9ed000",
    "fb879a31cd1d751653a39c345b4d4eeda8ab97ead7aeb90d71b86c048a09e16e": "07a508 236caf 2baa68 401e32 41f84f 487169 4e9655 52658f 6201ec 688a5f 6c6fea 740fb4 818ba8 84d955 87c15b 88ba6c 90a405 9604da 9cddc2 a4b621 a4e0f0 aaadfb acc001 acc002 ad7001 ad7002 b821cb cb7100 d18e74 d1d70c d5bae0 d8e059 da38f7 df167e efb12f f5452f f65507 fa7d83 fc7f35",
}
R45_DIRECT = {
    ("bc0000","83e24d"): "fb879a31cd1d751653a39c345b4d4eeda8ab97ead7aeb90d71b86c048a09e16e",
    ("a7c0c1","08ff67"): "fb879a31cd1d751653a39c345b4d4eeda8ab97ead7aeb90d71b86c048a09e16e",
    ("1007ad","83e24d"): "fb879a31cd1d751653a39c345b4d4eeda8ab97ead7aeb90d71b86c048a09e16e",
    ("9ed000","cf32f1"): "6fd949281f3a39d63bfe6f2419a077b4c56b2ce002727ae45afc02d1a82f929a",
    ("100135","08ff67"): "fb879a31cd1d751653a39c345b4d4eeda8ab97ead7aeb90d71b86c048a09e16e",
}
LEGACY_LABEL_LINES = {
    "153002": "c1b71fa25fea42b1a8fb9bde59c7d703df95bd4f6d01e9310824ff667b972708",
    "3f4496": "fe967ea185da90281ae04e02dee87998f1dbf0dddc65884e91dda87a42b6cd1e",
    "4ca224": "0cfa31267176851bb6b99831c127679ea91693acb074dbccad3ad979b50fa8dc",
    "90ccc0": "0feba7e90d76db492e2d70c523ca3fd8c969507c6487e6c52b1a15955b955d1d",
    "ac4d71": "e98aa347266369938c0df126ad31f9531a51933b51aef08dbbb19734792e5b09",
    "af0667": "ee0c4ea4ad0f05917706a249d25d34884f3befa75c4f95e173126d4be71c75ae",
    "c17e07": "1df16412484ee1bb011c693056cf5328457e268f91de711da14080a99cef53c2",
    "da7700": "2247a34ba421f5d411e4c2378b514d1efad61c506bbdc033567ed4741c93c2ec",
    "eac001": "a90da5413d27135178bec180351c69dd012b4c79c09defed2577a41c24f4a88f",
    "eac002": "a90da5413d27135178bec180351c69dd012b4c79c09defed2577a41c24f4a88f",
    "f08001": "ac7f906c27136000256842f8e658f0f9ff182b3974baf04a12ecd7c3b6645d15",
}

def validate(directory,spec):
    keys=set((HERE/'keys.txt').read_text().split())
    need(len(keys)==146 and set(spec)==keys and {p.stem for p in directory.glob('*.json')}==keys,'Unexpected collection inventory')
    expected={k:BROKER_UPGRADES[h] for h,group in R45_BROKER_MAPS.items() for k in group.split()}
    need(expected.keys()==keys and set(BROKER_UPGRADES)==(set(R45_BROKER_MAPS)|set(R45_DIRECT.values())),'Incomplete broker inventory')
    standard=HERE.parents[1]/'tts-map-controls-standard'
    link=(standard/'mission-link.lua').read_text()
    need(digest((standard/'standard-broker.lua').read_bytes()) in expected.values(),'Canonical broker drift')
    lua=LuaRuntime()
    compiled=set()
    def check(source):
        if source and source not in compiled:
            lua.compile(source)
            compiled.add(source)
    total=0
    direct=set()
    for k in sorted(keys):
        raw=(directory/(k+'.json')).read_bytes()
        need(digest(raw)==spec[k],k+' reviewed checksum')
        bag=inspect_candidate(k,raw)
        labels=[]
        brokers=0
        for obj in walk(bag):
            s=obj.get('LuaScript','')
            if not s:continue
            check(s)
            if not s.isascii():
                labels.extend([obj.get('GUID'),line] for line in s.splitlines() if not line.isascii())
            if 'function loboUIFlush()' in s and 'local loboLifeBrokerData=' not in s:
                key=(k,obj.get('GUID'))
                need(key in R45_DIRECT and digest(s.encode())==BROKER_UPGRADES[R45_DIRECT[key]],k+' wrong standalone UI')
                direct.add(key)
            for encoded in re.findall(r'(?m)^local loboLifeBrokerData=(".*")$',s):
                broker=read(read(encoded))['LuaScript']
                need(digest(broker.encode())==expected[k],k+' wrong embedded UI')
                check(broker)
                brokers+=1
            if 'LOBO_STANDARD_VERSION=1' not in s:continue
            meta,=re.findall(r'(?m)^LOBO_STANDARD_META=JSON.decode\((".*")\)$',s)
            info=read(read(meta))
            need((info.get('missionGeistId'),info.get('missionUrl'))==assignment(bag,info.get('mission','')),k+' mission URL')
            need(info['revision'] in ('lobo-standard-20261125-missionlinks','lobo-its18-controls-r2') and
                 link in s and 'local function missionPanel()' not in s,k+' mission handler drift')
            for fn in ['loboRotateMap180','loboStandardClear','loboStandardGrid','loboStandardMissionOpen','loboZonePickColor','loboStandardInvoke']:
                need('function '+fn+'(' in s,k+' missing '+fn)
            for data in re.findall(r'local (?:panel|blue|red)=\[==\[(.*)\]==\]',s):
                check(read(data)['LuaScript'])
        need((digest(encode(labels)) if labels else None)==LEGACY_LABEL_LINES.get(k),k+' unreviewed Unicode')
        need(brokers>0,k+' no map UI broker')
        total+=brokers
    need(direct==R45_DIRECT.keys(),'Standalone broker inventory drift')
    return dict(maps=len(keys),launchers=2*len(keys),embedded=total,standalone=len(direct),
                variants=len(BROKER_UPGRADES),unique_scripts=len(compiled))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    parser.add_argument('--checksums',type=Path,required=True)
    args=parser.parse_args()
    print(json.dumps(validate(args.directory,read(args.checksums.read_bytes())),sort_keys=True))
