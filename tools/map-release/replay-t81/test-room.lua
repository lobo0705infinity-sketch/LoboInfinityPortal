-- Disposable room. Actual map reconciliation and full embedded scripts are
-- loaded verbatim in separate TTS-like environments per spawned tool.
local objects,vars,tables={}, {}, {}
local now,spawnCount,serial=50,0,0
os.time=function()return now end
Global={getVar=function(k)return vars[k]end,setVar=function(k,v)vars[k]=v end,getTable=function(k)return tables[k]end,setTable=function(k,v)tables[k]=v end}
function getObjects()local list={} for _,o in pairs(objects)do list[#list+1]=o end return list end
function getObjectFromGUID(id)return objects[id]end
local roles={'LoboInfinityOrderPanel','LoboArmyLauncherBlue','LoboArmyLauncherRed'}
local function item(id,tags,props,data)
  local o={id=id,props=props,dead=false,held_by_color='',data=data}
  o.getGUID=function()return id end
  o.hasTag=function(k)for _,tag in ipairs(tags)do if k==tag then return true end end return false end
  o.getVar=function(k)return props[k]end
  o.getName=function()return data.Nickname or '' end
  o.getData=function()return data end
  o.isDestroyed=function()return o.dead end
  o.destruct=function()o.dead=true;objects[id]=nil end
  objects[id]=o;return o
end
local fail
function spawnObjectData(p)
  if fail then fail=false;return nil end
  spawnCount=spawnCount+1;serial=serial+1
  local data=p.data
  local props=setmetatable({},{__index=_G})
  props.self=item("new"..serial,data.Tags,props,data)
  local run=assert(load(data.LuaScript,"tool","t",props))
  run()
  return props.self
end
function spawnObjectJSON(p)return spawnObjectData({data=JSON.decode(p.json)})end
local function add(id,r,rev,state,isNew,wrong)
 local v={LOBO_ORDER_PANEL_REVISION=rev,LOBO_ARMY_LAUNCHER_REVISION=rev}
 if isNew then
  if r==1 then v.LOBO_REC_PANEL_T81=true
  else v.LOBO_REC_LAUNCHER_T81=true; v.LOBO_REC_SEAT_T81=(r==2)~=(wrong==true) and "Blue" or "Red" end
 end
 return item(id,{roles[r]},v,{LuaScriptState=state or '',Transform={posX=19},ColorDiffuse={r=.29}})
end
local function reset()
 objects,vars,tables,spawnCount={}, {}, {},0
end
local function activate(id)
 local env=setmetatable({self={getGUID=function()return id end},config={anchor=id}},{__index=_G})
 return assert(load("local toolsPlaced,nextToolCheck=false,0\n"..CODE.."\nreturn ensureTableTools","mat","t",env))()
end
local function step(fn,n)now=now+(n or 6);fn()end
local function exact()
 local o={}
 for i,tag in ipairs(roles)do
  for _,obj in ipairs(getObjects())do
   if obj.hasTag(tag)then assert(not o[i],"duplicate "..tag);o[i]=obj end
  end
  assert(o[i],"missing "..tag)
  if i==1 then
   assert(o[i].getVar("LOBO_ORDER_PANEL_REVISION")==10 and o[i].getVar("LOBO_REC_PANEL_T81")==true,"panel")
  else
   assert(o[i].getVar("LOBO_ARMY_LAUNCHER_REVISION")==45 and o[i].getVar("LOBO_REC_LAUNCHER_T81")==true and o[i].getVar("LOBO_REC_SEAT_T81")== (i==2 and "Blue" or "Red"),"launcher seat")
  end
 end
 return o
end
function test()
 reset()
 local a=activate('one')
 a();step(a);local three=exact();step(a);assert(spawnCount==3)
 local old=add("late",3,44);step(a);exact();assert(old.dead)
 local b=activate("two");step(b);step(a);exact();assert(spawnCount==3)
 assert(tables.LoboActiveOrderMapV5.owner=="two" and tables.LoboActiveOrderMapV5.epoch==2)
 three[3].destruct();step(b,1);step(b);exact();assert(spawnCount==4)
 reset()
 local p=add("p1",1,10,'',true);add("p0",1,10,'',true);vars.loboInfinityOrdersOwnerV1='p1'
 local oldp=add('p9',1,9)
 local blue=add('blue45',2,45,'',true);local blue44=add('blue44',2,44)
 local red=add('red45',3,45,'',true);local red44=add('red44',3,44)
 local army=item("troops",{"LoboArmySpawnerRed"},{},{})
 local held=add("held",3,44);held.held_by_color='Red'
 local c=activate('three');step(c);assert(not held.dead and not red44.dead)
 held.held_by_color='';tables.LoboArmyDownloadR6={owner='red44',expires=now+10}
 step(c);assert(not red44.dead);step(c);exact()
 assert(not p.dead and not blue.dead and not red.dead and not army.dead and oldp.dead and blue44.dead and red44.dead and spawnCount==0)
 reset()
 local film='{"asterionReplay":59,"count59":1}'
 local stale=add('stale',1,10,film)
 add('oldblue',2,45,'blue state');add('oldred',3,45,'red state')
 fail=true;local d=activate("four");step(d);assert(not stale.dead)
 step(d);assert(not stale.dead);step(d);local repl=exact()
 assert(stale.dead and repl[1].data.LuaScriptState==film and repl[1].data.Transform.posX==19 and repl[1].data.ColorDiffuse.r==.29)
 assert(repl[2].data.LuaScriptState=='blue state' and repl[3].data.LuaScriptState=='red state')
 assert(spawnCount==3)
 reset()
 add("np",1,10,'{"other":123}');add('badblue',2,45,nil,true,true);add('badred',3,45,nil,true,true)
 local e=activate("five");step(e);step(e);local corrected=exact()
 assert((corrected[1].data.LuaScriptState or '')=='' and spawnCount==3)
 return true
end
