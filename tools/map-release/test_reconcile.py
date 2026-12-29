"""Standalone test of the actual reconciliation Lua, including saved-table cases."""
from release import reconcile_source, HERE
import re
from lupa.lua52 import LuaRuntime
def run():
    lua=LuaRuntime()
    revision=int(re.search(r"(?m)^LOBO_ARMY_LAUNCHER_REVISION = (\d+)$",(HERE.parent/'army-release/launcher.lua').read_text())[1])
    lua.execute(r"""
    local now=100
    os.time=function()return now end
    local objects,vars,tables={}, {}, {}
    local nextid,spawns=0,0
    local fail=false
    Global={getVar=function(k)return vars[k]end,setVar=function(k,v)vars[k]=v end,
     getTable=function(k)return tables[k]end,setTable=function(k,v)tables[k]=v end}
    function getObjects()local out={} for _,o in pairs(objects)do out[#out+1]=o end return out end
    function getObjectFromGUID(k)return objects[k] end
    local function obj(id,tag,rev,state)
      local o={id=id,tag=tag,rev=rev,state=state or '',held_by_color='',dead=false}
      o.getGUID=function()return id end
      o.getName=function()return tag=='LoboInfinityOrderPanel' and 'Lobo Infinity Order Panel R'..rev or tag end
      o.getVar=function(k)return (k=='LOBO_ORDER_PANEL_REVISION' or k=='LOBO_ARMY_LAUNCHER_REVISION') and rev or nil end
      o.hasTag=function(k)return tag==k or (tag:find('LoboArmyLauncher',1,true)==1 and k=='LoboArmyLauncher') end
      o.isDestroyed=function()return o.dead end
      o.getData=function()return {LuaScriptState=o.state,Transform={posX=18},ColorDiffuse={r=.2}}end
      o.destruct=function()o.dead=true;objects[id]=nil end
      objects[id]=o;return o
    end
    function add(id,tag,rev,state)return obj(id,tag,rev,state)end
    local specs={p={'LoboInfinityOrderPanel',10},b={'LoboArmyLauncherBlue',CURRENT_REV},r={'LoboArmyLauncherRed',CURRENT_REV}}
    JSON={decode=function(s)return {source=s} end}
    function spawnObjectData(p)
      if fail then fail=false;return nil end
      spawns=spawns+1;nextid=nextid+1
      local s=specs[p.data.source]
      return obj('new'..nextid,s[1],s[2],p.data.LuaScriptState)
    end
    function spawnObjectJSON(p)return spawnObjectData({data={source=p.json}}) end
    function activate(id)
      local env=setmetatable({self={getGUID=function()return id end}, config={anchor='anchor'}},{__index=_G})
      return assert(load("local panel,blue,red='p','b','r';local toolsPlaced,nextToolCheck=false,0\n"..CODE.."\nreturn ensureTableTools",'test','t',env))()
    end
    function step(t)now=now+6;t()end
    function count(tag)local n=0 for _,o in pairs(objects)do if o.tag==tag then n=n+1 end end return n end
    function exact()assert(count(specs.p[1])==1 and count(specs.b[1])==1 and count(specs.r[1])==1)end
    function test()
       -- Clean table, repeated load, late duplicate, and overlap of two maps.
       local a=activate('map1');a();step(a);exact();assert(spawns==3)
       step(a);assert(spawns==3)
       local old=add('old','LoboArmyLauncherRed',PREVIOUS_REV);step(a);exact();assert(old.dead)
       local b=activate('map2');step(b);step(a);exact();assert(spawns==3)
       -- Existing save with older and current copies of every role, HUD owner wins.
       objects,vars,tables={}, {}, {}
       local p=add('p1',specs.p[1],10);add('p0',specs.p[1],10);vars.loboInfinityOrdersOwnerV1='p1'
       local oldp=add('p9',specs.p[1],9)
       local blue=add('blueCURRENT_REV',specs.b[1],CURRENT_REV);local bluePREVIOUS_REV=add('bluePREVIOUS_REV',specs.b[1],PREVIOUS_REV)
       local red=add('redCURRENT_REV',specs.r[1],CURRENT_REV);local redPREVIOUS_REV=add('redPREVIOUS_REV',specs.r[1],PREVIOUS_REV)
       local player=add('army','LoboArmySpawnerRed',2026122305)
       local held=add('held',specs.r[1],PREVIOUS_REV);held.held_by_color='Red'
       local c=activate('map3');step(c);assert(not held.dead and not redPREVIOUS_REV.dead)
       held.held_by_color='';tables.LoboArmyDownloadR6={owner='redPREVIOUS_REV',expires=now+10}
       step(c);assert(not redPREVIOUS_REV.dead);step(c);exact()
       assert(not p.dead and not blue.dead and not red.dead and not player.dead and oldp.dead and bluePREVIOUS_REV.dead and redPREVIOUS_REV.dead)
       -- Stale-only, failed first spawn, preservation of old state, retry.
       objects,vars,tables={}, {}, {}
       local stale=add('stale',specs.p[1],5,'panel-state')
       add('blue',specs.b[1],PREVIOUS_REV,'blue-state');add('red',specs.r[1],PREVIOUS_REV,'red-state')
       fail=true;local d=activate('map4');step(d);assert(not stale.dead)
       step(d);assert(not stale.dead);step(d);exact();assert(stale.dead)
       for _,o in pairs(objects)do if o.tag==specs.p[1]then assert(o.state=='panel-state' and o.rev==10)end end
    end
    """.replace("CURRENT_REV",str(revision)).replace("PREVIOUS_REV",str(revision-1)))
    lua.globals().CODE=reconcile_source()
    lua.globals().test()
if __name__=='__main__':
    run();print('Tool reconciliation clean/load/reload/duplicates/lease/retry PASS')

def test_replay_tools():
    import json
    from release import REPLAY81, replay_controller
    lua = LuaRuntime(register_eval=False,register_builtins=False)
    lua.globals().JSON = lua.table(decode=lambda s:lua.table_from(json.loads(s), recursive=True))
    lua.execute((REPLAY81/'test-room.lua').read_text())
    tools = ''.join(' local '+side+'=[==['+json.dumps(json.loads((REPLAY81/(side+'.json')).read_bytes()), ensure_ascii=True, separators=(',',':'))+']==]\n' for side in ('panel','blue','red'))
    src = tools+(REPLAY81/'reconcile.lua').read_text()
    lua.globals().CODE = src
    assert lua.globals().test()
    valid = 'LOBO_RECORD_MAP_ID81="8100c6"\n'+src
    assert replay_controller('8100c6',valid)
    for old,new in [('8100c6','aabbcc'),('LOBO_REC_PANEL_T81=true','LOBO_REC_PANEL_T81=false'),
                    ('local red=', 'local blue='),('local winners46={}', 'local winners46=nil'),
                    ('LOBO_REC_SEAT_T81=', 'LOBO_REC_SEAT_UNKNOWN=')]:
        assert old in valid
        try: replay_controller('8100c6', valid.replace(old,new,1))
        except ValueError: continue
        raise AssertionError('Unexpected acceptance of '+old)

if __name__=='__main__':
    test_replay_tools()
    print('T81 recording panel, seat pairing, saved state and drift checks PASS')
