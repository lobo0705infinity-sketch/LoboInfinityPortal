"""Only run candidate Lua in a read-only disposable runner, never in the publisher."""
from release import *
sys.path.insert(0,str(HERE.parents[1]/'tts-map-controls-standard'))
from test_standard import validate_map
from lupa.lua52 import LuaRuntime
def test(k,b,baseline):
    o=inspect(k,b)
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
        code=s[s.index('local function place(tag'):s.index('local function mount()')]
        lua.execute("""
        local seen={}
        local panel,blue,red='p','b','r'
        local toolsPlaced,nextToolCheck=false,0
        local config={anchor='m'}
        local self={getGUID=function()return 'm'end}
        local function none()return nil end
        Global={getVar=none,setVar=none,getTable=none,setTable=none}
        function getObjects()return {}end
        function getObjectsWithTag()return {}end
        function spawnObjectJSON(p)assert(not seen[p.json]);seen[p.json]=true;return {}end
        """+code+"""
        ensureTableTools();ensureTableTools()
        assert(seen.p and seen.b and seen.r and toolsPlaced)
        """)
    validate_map(o)
    print('CONTROL PASS',k,flush=True)
def run(c,commit,spec):
    new,_=plan(c,commit,spec)
    for k in sorted(spec):test(k,get(k,new[k]),get(k,c[k]))
if __name__=='__main__':
    run(current(),sys.argv[1],read(sys.argv[2]))
