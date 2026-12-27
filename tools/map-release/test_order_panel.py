"""Exercise the exact canonical R10 panel in a simulated TTS room."""
from release import HERE, read, need
from lupa.lua52 import LuaRuntime

room='''
local pool,registry,dict={},{},{LoboActiveOrderMapV5={owner='mat',anchor='mat',epoch=1}}
local frames,timer,roots,values,attrs,metrics={},{},{},{},{},{maxReads=0,reads=0,snapshots=0}
local function piece(id,kind,name,x,z)
 local obj={guid=id,type=kind,name=name,is_face_down=false,qty=1,p={x=x or 0,y=0,z=z or 0},zones={}}
 obj.getGUID=function()return obj.guid end
 obj.getName=function()return obj.name end
 obj.isDestroyed=function()return obj.dead or false end
 obj.getPosition=function()return obj.p end
 obj.getZones=function()return obj.zones end
 obj.getCustomObject=function()return {image=obj.image} end
 obj.getQuantity=function()return obj.qty end
 obj.positionToLocal=function(p)return {x=p.x-obj.p.x,y=p.y,z=p.z-obj.p.z}end
 obj.hasTag=function(t)return obj.tag==t end
 obj.addTag=function(t)obj.tag=t end
 obj.clearButtons=function()end
 obj.createButton=function(button)obj.button=button end
 obj.getVar=function()return obj.rev end
 registry[id]=obj
 pool[#pool+1]=obj
 return obj
end
local function drain(n)
 for i=1,n do
  local todo=frames
  frames={}
  for _,it in ipairs(todo)do
   if it.delay>1 then it.delay=it.delay-1 table.insert(frames,it) else it.fn() end
  end
  metrics.maxReads=math.max(metrics.maxReads,metrics.reads)
  metrics.reads=0
 end
end
local function tick(n)
 for i=1,n do timer.fn() metrics.maxReads=math.max(metrics.maxReads,metrics.reads) metrics.reads=0 drain(25) end
end
function getObjects()
 local copy={}
 for _,p in ipairs(pool) do if not p.dead and not p.hidden then copy[#copy+1]=p end end
 return copy
end
function getObjectFromGUID(id) if registry[id] and not registry[id].dead then return registry[id] end end
Wait={frames=function(fn,n)table.insert(frames,{fn=fn,delay=n}) end,
 time=function(fn,t,rep)assert(t==0.4 and rep==-1)timer.fn=fn;return 'timer'end,
 stop=function()timer.fn=nil end}
Global={getTable=function(k)return dict[k]end,getVar=function(k)return dict[k]end,setVar=function(k,v)dict[k]=v end}
Turns={enable=false}
Player={}
UI={setXml=function(markup) assert(type(markup)=='string') end,getXmlTable=function()return roots end,getCustomAssets=function()return {} end,
 getValue=function(id)return values[id]end,
 setValue=function(id,v)values[id]=v end,
 setAttribute=function(id,k,v)attrs[id..k]=v end}
local self=piece('self','Block','panel')
piece('mat','Block','mat')
local red=piece('c89ab5','Tile','red tray',0,0)
local blue=piece('db24bf','Tile','blue tray',10,0)
local flag=piece('19419e','Tile','flag')
local token=piece('token','Token','[abcdef]Regular_-Order',.8,0)
local lt=piece('lt','Chip','LT Order',.02,-.494)
local other=piece('other','TileStack','Impetuous',-.8,0)
local b=piece('blue','Tile','Tactical Awareness Order',10.6,0)
local die=piece('die','Dice','regular',.5,0)
local faceDown=piece('spent','Token','Irregular',-.2,0)
faceDown.is_face_down=true
other.qty=3
for i=1,290 do piece('decor'..i,'Custom_Model','Irregular') end
'''

order_test='''
onLoad()
drain(30)
assert(mapEpoch==1 and lastValues.title=='RED TURN')
assert(lastValues.r1_regular=='1' and lastValues.r2_impetuous=='3' and lastValues.centerLT=='1 LT in center' and lastValues.count=='5 orders left')
assert(dict.loboInfinityOrdersOwnerV1=='self')
local before=metrics.snapshots
tick(150)
local idle=metrics.snapshots-before
assert(idle<90,idle)
assert(metrics.maxReads<=16,metrics.maxReads)
local maxBatch=metrics.maxReads
-- Local minimize remains per player even while the other seat modifies orders.
loboCloseOrders({color='Red'})
assert(attrs[ROOT..'_Redactive']=='false' and attrs[ROOT..'_Blueactive']=='true' and attrs[ROOT..'_Red_minactive']=='true')
orderPanelLabel(nil,'Red')
assert(attrs[ROOT..'_Redactive']=='true')
-- Coalesce event bursts and reject hidden/face-down orders.
local zone={type='FogOfWar'}
token.zones={zone}
before=metrics.snapshots
for i=1,30 do onObjectEnterZone(zone,token) end
drain(1)
assert(metrics.snapshots==before+1 and lastValues.r1_regular=='0')
token.zones={} onObjectLeaveZone(zone,token) drain(1)
assert(lastValues.r1_regular=='1')
for _,kind in ipairs({'Hand','Fog','FogOfWar'})do
 token.zones={{type=kind}} onObjectDrop('Red',token) drain(1)
 assert(lastValues.r1_regular=='0')
end
token.zones={}
token.is_face_down=true onObjectRotate(token) drain(1)
assert(lastValues.r1_regular=='0')
token.is_face_down=false onObjectDrop('Red',token) drain(1)
assert(lastValues.r1_regular=='1')
before=metrics.snapshots
onObjectDrop('Blue',die) onObjectRotate(die) onObjectPickUp('Blue',die) drain(1)
assert(metrics.snapshots==before)
flag.is_face_down=true onObjectRotate(flag) drain(1)
assert(lastValues.title=='BLUE TURN' and lastValues.r1_tactical=='1' and lastValues.count=='1 order left')
flag.is_face_down=false onObjectRotate(flag) drain(1)
-- Keep a coherent live index during a rescan. An in-flight deletion or addition wins.
reindex()
onObjectEnterContainer(die,token)
token.hidden=true
local new=piece('new','Token','Irregular',0.1,0)
onObjectSpawn(new)
drain(30)
assert(lastValues.r1_regular=='0' and lastValues.r1_irregular=='1')
token.hidden=false onObjectLeaveContainer(die,token) drain(1)
assert(lastValues.r1_regular=='1')
new.dead=true onObjectDestroy(new) drain(1)
assert(lastValues.r1_irregular=='0')
local renamed=piece('renamed','Token','regular',-.5,0)
onObjectStateChange(renamed,'token')
token.dead=true
drain(1)
assert(lastValues.r1_regular=='0' and lastValues.r2_regular=='1')
renamed.p.x=15
tick(3)
assert(lastValues.r2_regular=='0')
local late=piece('late','Token','???',.2,0)
onObjectSpawn(late) late.name='LT Order'
tick(40)
assert(lastValues.r1_lieutenant=='1')
-- Reopen minimization on a new map. Keep ownership until superseded.
loboCloseOrders({color='Red'})
dict.LoboActiveOrderMapV5.epoch=2
tick(2)
assert(not closedSeats.Red and mapEpoch==2)
local newer=piece('newer','Block','panel')
newer.rev=11 newer.tag='LoboInfinityOrderPanel'
dict.loboInfinityOrdersOwnerV1='newer'
before=metrics.snapshots;tick(4)
assert(metrics.snapshots==before)
onDestroy()
assert(not timer and dict.loboInfinityOrdersOwnerV1=='newer')
return idle,maxBatch
'''

def run_order(lua,tests):
    lua=lua.replace('local function snapshot()','local function snapshot()\n    metrics.snapshots=metrics.snapshots+1')
    lua=lua.replace('local function readEntry(obj)','local function readEntry(obj)\n    metrics.reads=metrics.reads+1')
    lua=lua.replace('    local elements = {}','    store(roots)\n    local elements = {}')
    return LuaRuntime().execute(room+'\nlocal function store(r)roots=r end\n'+lua+'\n'+tests)


def run():
    panel=read((HERE/'order-panel-r10.json').read_bytes())['LuaScript']
    old=read((HERE/'order-panel-r9.json').read_bytes())['LuaScript']
    before, old_batch=run_order(old,'onLoad() drain(30) local before=metrics.snapshots tick(150) return metrics.snapshots-before,metrics.maxReads')
    after, batch=run_order(panel,order_test)
    need(after<before and batch<=16 and batch<old_batch,'Order panel idle workload regression')
    print('Order panel events, public-only counting, UI, recovery and idle workload PASS',before,after,old_batch,batch)
if __name__=='__main__':run()
