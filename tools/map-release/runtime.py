"""Only run candidate Lua in a read-only disposable runner, never in the publisher."""
from release import *
sys.path.insert(0,str(HERE.parents[1]/'tts-map-controls-standard'))
import test_standard
from projected_render import check_render
test_standard.check_render=check_render
from test_standard import validate_map
from lupa.lua52 import LuaRuntime
def test(k,b,baseline):
    o=inspect_candidate(k,b)
    def brokers(obj):
        return {json.loads(json.loads(t))['LuaScript'] for x in walk(obj)
                for t in re.findall(r'local loboLifeBrokerData=(".*")',x.get('LuaScript',''))}
    before=brokers(read(baseline))
    current=brokers(o)
    canonical=(HERE.parents[1]/'tts-map-controls-standard/standard-broker.lua').read_text()
    need(len(current)==1 and (current==before or current=={canonical}),k+' unexpected panel implementation')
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
    run(current(),sys.argv[1],read(sys.argv[2]))
