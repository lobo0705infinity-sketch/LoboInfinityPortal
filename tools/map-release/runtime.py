"""Only run candidate Lua in a read-only disposable runner, never in the publisher."""
from release import *
sys.path.insert(0,str(HERE.parents[1]/'tts-map-controls-standard'))
import test_standard
from projected_render import check_render
test_standard.check_render=check_render
from test_standard import validate_map
from lupa.lua52 import LuaRuntime
# Pin each approved R45 broker to its exact R46 equivalent. Existing maps can
# retain their broker or use the canonical standard. Do not allow cross-map swaps.
BROKER_UPGRADES = {
    "30425a84002869894f58f8053a4a01ea26b7848193228906dab52086ff732865": "51dd0f2617b5a9f8627a477aa39710c43668e80f3238e2e7f58ddc4839996185",
    "370f80d4ba5ae8f2031b00d61365c51abb9db9786cad4f021598fa03577d96f7": "11812b771e087700d643198ae2c1406ace49934ef86825ce3275f8336d9dd271",
    "54f4a589ec99eeae093b72ea146f07ca8b8c02ce9572f6839c34d840b7e08c6e": "49478462918c7510f803f7ba88bb954047c01a4218b7e5f68e08a60005fad4a7",
    "67a8cd64da0f77601d87183718390824cac897abbb80e81355b2fecc70c8d286": "eca9f4e6c061fcc3098e50e6d619dd5dc6280dd0bb2e1f0118c23b98e423cafc",
    "6fd949281f3a39d63bfe6f2419a077b4c56b2ce002727ae45afc02d1a82f929a": "e2b0cdb4822aee43302712268049cbac048b39a751e53c5ca74ba3ac5738b65b",
    "866f0546fe3706f379f591604e565a00a4b1e597e38d33c009eedb708888c53b": "546ae235d640bdb36bb9508a2eff821b2aeb9b84f71a5355078a8374a65b49b2",
    "a0c631d555d2f94c71709311fc97e060f39d7007b028e6d09cfbe51c0bd376c1": "b7a3aad571940ca877bb0bf6c7daf9a1339d6116afa4c42bfbd09fc1f628c976",
    "b1835e8540ebd6d4d3f118eb3671fee7c4cb52b3377bb806a24025d5fcc32b07": "a5b54e576cce0a6ec34f6c51e552eefb47076d76ce8046a75ddddedda1e458c1",
    "fb879a31cd1d751653a39c345b4d4eeda8ab97ead7aeb90d71b86c048a09e16e": "1f8b5991f0eb0561138f3ba802b0e7348d2d958fee5837e0f7acfef806b39025",
}
def test(k,b,baseline):
    o=inspect_candidate(k,b)
    def brokers(obj):
        return {json.loads(json.loads(t))['LuaScript'] for x in walk(obj)
                for t in re.findall(r'local loboLifeBrokerData=(".*")',x.get('LuaScript',''))}
    before=brokers(read(baseline))
    current=brokers(o)
    canonical=(HERE.parents[1]/'tts-map-controls-standard/standard-broker.lua').read_text()
    reviewed = len(current)==1 and len(before)==1 and (
        BROKER_UPGRADES.get(digest(next(iter(before)).encode())) == digest(next(iter(current)).encode()))
    need(len(current)==1 and (current==before or current=={canonical} or reviewed),k+' unexpected panel implementation')
    lua=LuaRuntime()
    compile_lua=lua.eval('function(s) assert(load(s)) end')
    for x in walk(o):
        s=x.get('LuaScript')
        if not s:continue
        compile_lua(s)
        if 'local function ensureTableTools' not in s:continue
        for side,data in re.findall(r'local (panel|blue|red)=\[==\[(.*)\]==\]',s):
            compile_lua(read(data)['LuaScript'])
    validate_map(o)
    print('CONTROL PASS',k,flush=True)
def run(c,commit,spec):
    from test_reconcile import run as reconcile_tests
    reconcile_tests()
    new,_=plan(c,commit,spec)
    for k in sorted(spec):test(k,get(k,new[k]),get(k,c[k]))
if __name__=='__main__':
    run(current(),sys.argv[1],read_spec(sys.argv[2]))
