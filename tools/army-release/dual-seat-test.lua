-- Deterministic independent Lua environments + copied Global metadata + async
-- transport/spawn scheduler. No actual TTS or network operations.
local launcherPath,scenario,fixtureDir=...
local baseline=launcherPath:find("baseline",1,true)~=nil
local function read(path)
 local f=assert(io.open(path,"rb"));local s=f:read("*a");f:close();return s
end
local function deep(v)
 if type(v)~="table" then return v end
 local r={};for k,x in pairs(v) do r[k]=deep(x) end;return r
end
local function buildRelease(rev,commit,parts)
 local sizes={};for i,p in ipairs(parts) do sizes[i]=#p end
 return {revision=rev,commit=commit,directory="army-spawner-QA-"..tostring(rev),sizes=sizes,utf16Sizes=deep(sizes),
  sha256={string.rep("a",64),string.rep("b",64),string.rep("c",64),string.rep("d",64)},payloadSha256=string.rep(commit:sub(1,1),64)}
end
local function small(rev,c)
 local p={'{"LuaScript":"LOBO_ARMY_DATA_REVISION = '..rev..'\\n',
  'static army data 2','static army data 3','","Tags":["LoboArmySpawner"]}'}
 return buildRelease(rev,string.rep(c,40),p),p
end
local r1,p1=small(2026122601,"a");local r2,p2=small(2026122602,"b")
if fixtureDir then
 local meta=assert(loadfile(fixtureDir.."/release.lua"))()
 r1=meta
 p1={};for i=1,4 do p1[i]=read(fixtureDir.."/part"..i) end
 r2,p2=small(r1.revision+1,r1.commit==string.rep("b",40) and "c" or "b")
end
local releases={[r1.commit]=p1,[r2.commit]=p2}
local badParts
if scenario=="wrong-revision" then
 local bad,count=table.concat(p1):gsub("LOBO_ARMY_DATA_REVISION = "..r1.revision,"LOBO_ARMY_DATA_REVISION = "..r2.revision)
 assert(count==1,"fixture must contain one revision marker")
 badParts={};local pos=1
 for i,p in ipairs(p1) do badParts[i]=bad:sub(pos,pos+#p-1);pos=pos+#p end
end
local currentRelease=r1
local tables,objects,envs={}, {}, {}
local requests,spawns,events,labels,notices={}, {}, {}, {}, {}
local now,nextId,inflight,maxInFlight,completed=0,0,0,0,0
local waiting={}
local function schedule(fn,delay)
 nextId=nextId+1;events[nextId]={id=nextId,t=now+(delay or 0),fn=fn}
 return nextId
end
local function step(untilTime)
 local nextE
 for _,e in pairs(events) do
  if e.t<=untilTime and (not nextE or e.t<nextE.t or (e.t==nextE.t and e.id<nextE.id)) then nextE=e end
 end
 if not nextE then now=untilTime;return false end
 events[nextE.id]=nil;now=nextE.t;nextE.fn();return true
end
local function run(untilTime)
 local n=0
 while step(untilTime) do n=n+1;if n>20000 then error("event runaway") end end
end
local function log(s) notices[#notices+1]=s end
local function obj(guid,tags,env)
 local o={type="Block",tags=tags or {},dead=false,held_by_color=nil}
 function o.hasTag(tag)return o.tags[tag] or false end
 function o.addTag(tag)o.tags[tag]=true end
 function o.getGUID()return guid end
 function o.isDestroyed()return o.dead end
 function o.getName()return "Army Spawner"end
 function o.getVar(k)return env and env[k] or o[k] end
 function o.getPosition()return {x=o.x or 1} end
 function o.getButtons()return o.buttons or {} end
 function o.call(k,args) if env then return assert(env[k],k)(args) elseif k=="onSave" then return o.saved end end
 function o.destruct()o.dead=true;objects[guid]=nil end
 function o.highlightOn()end;function o.setVelocity()end;function o.setAngularVelocity()end
 function o.setRotation()end;function o.setScale()end;function o.setPosition()end
 objects[guid]=o;return o
end
local manifestBodies={}
local function makeSeat(seat,saved,skipLoad,forcedPath)
 local guid="launcher-"..seat
 local e={};setmetatable(e,{__index=_G});e._G=e
 local o=obj(guid,{["LoboArmyLauncher"..seat]=true,LoboArmyLauncher=true},e)
 e.self=o
 function o.createButton(b)labels[seat]=b.label end
 function o.editButton(b)labels[seat]=b.label end
 function o.clearButtons()end
 function o.addContextMenuItem(n,f)o.context=f end
 e.os=setmetatable({time=function()return 100000+math.floor(now)end},{__index=os})
 e.Global={getTable=function(k)return deep(tables[k])end,setTable=function(k,v)tables[k]=deep(v)end}
 e.Wait={time=function(f,t)return schedule(f,t)end,frames=function(f,n)return schedule(f,(n or 1)/60)end,stop=function(id)events[id]=nil end}
 e.Player={}; e.printToColor=function(m)log(m)end;e.print=function(m)log(m)end
 e.getObjectFromGUID=function(id)return objects[id]end
 e.getObjects=function()local a={};for _,v in pairs(objects) do a[#a+1]=v end;return a end
 e.getObjectsWithTag=function(t)local a={};for _,v in pairs(objects)do if v.hasTag(t)then a[#a+1]=v end end;return a end
 e.JSON={decode=function(s)
  if manifestBodies[s] then return deep(manifestBodies[s]) end
  -- Simulate preserving existing seat settings; raw data capture remains exact
  -- in no-older cases.
  if s:find("LOBO_ARMY_DATA_REVISION",1,true) then return {__raw=s,LuaScriptState=""} end
  error("invalid JSON")
 end,encode=function(t)
  assert(t.__raw,"unexpected encoding")
  return t.__raw.."|private-settings="..t.LuaScriptState
 end}
 local function spawn(p)
  local tag="LoboArmySpawner"..seat
  local data=p.json
  local rev=assert(tonumber(data:match("LOBO_ARMY_DATA_REVISION = (%d+)")))
  local R=rev==r1.revision and r1 or rev==r2.revision and r2 or error("wrong revision "..rev)
  local neutral=table.concat(releases[R.commit])
  local expected=neutral:sub(1,-3)..',"'..tag..'"]}'
  local settings=data:match("|private%-settings=(.*)$")
  if settings then data=data:sub(1,#data-#("|private-settings="..settings)) end
  assert(data==expected,"seat output mutated")
  assert((p.position[1]>0)==(seat=="Blue"),"wrong side placement")
  local guid="spawn-"..seat.."-"..tostring(#spawns+1)
  local ready=obj(guid,{[tag]=true,LoboArmySpawner=true},nil);ready.LOBO_ARMY_DATA_REVISION=rev;ready.x=p.position[1]
  ready.saved=settings or ""
  local row={seat=seat,revision=rev,time=now,object=ready,settings=settings};spawns[#spawns+1]=row
  local delay=1
  if scenario=="late-spawn" and #spawns==1 then delay=100 end
  if scenario=="slow-spawn" and #spawns==1 then delay=65 end
  schedule(function()p.callback_function(ready);row.callback=now;completed=completed+1 end,delay)
  if scenario=="duplicate-callback" then schedule(function()p.callback_function(ready)end,delay+.1) end
  return ready
 end
 e.spawnObjectJSON=spawn
 e.WebRequest={get=function(url,cb)
  local n=tonumber(url:match("army%-spawner%-(%d+)%.txt$"))
  local row={seat=seat,index=n or 0,time=now,url=url};requests[#requests+1]=row
  local occurrence=0
  for _,q in ipairs(requests) do if q.index==row.index then occurrence=occurrence+1 end end
  local delay=n and 4 or 4
  local payload
  if n then
   local commit=url:match("LoboInfinityPortal/([0-9a-f]+)/")
   local parts=assert(releases[commit],"unexpected commit "..tostring(commit))
   payload=parts[n]
   inflight=inflight+1;maxInFlight=math.max(maxInFlight,inflight)
   if scenario=="partial-retry" and n==2 and occurrence==1 then payload=payload:sub(1,-2) end
   if scenario=="part-exhausted" and n==2 then payload=payload:sub(1,-2) end
   if scenario=="wrong-suffix" and n==4 then payload=payload:sub(1,-2).."!" end
   if scenario=="wrong-revision" then payload=badParts[n] end
   if scenario=="late-part" and n==1 and occurrence==1 then delay=40 end
   if scenario=="owner-destroy" and n==1 and occurrence==1 then delay=40 end
   if scenario=="cancel" and n==1 and occurrence==1 then delay=40 end
   if scenario=="corrupt-cache" and n==1 and occurrence==1 then delay=4 end
  else
   local m=deep(currentRelease)
   if scenario=="slow-manifest" and occurrence==1 then delay=14.5 end
   if scenario=="late-manifest" and occurrence==1 then delay=25 end
   if scenario=="bad-manifest" then m.payloadSha256=nil end
   if scenario=="bad-revision" then m.revision=2026122300 end
   if scenario=="conflict" and occurrence>=2 then m.payloadSha256=string.rep("c",64) end
   if scenario=="manifest-error" then schedule(function()cb({response_code=503,is_error=true})end,delay);return end
   payload="manifest-"..tostring(#requests);manifestBodies[payload]=m
  end
  schedule(function()
   if n then inflight=inflight-1 end
   row.done=now
   cb({response_code=200,text=payload})
  end,delay)
 end}
 local loader=assert(loadfile(forcedPath or launcherPath,"t",e));loader();envs[seat]=e
 if not skipLoad then e.onLoad(saved or "") end
 return e,o
end
local R,ro=makeSeat("Red",nil,nil,scenario=="mixed-old-first" and "baseline.lua" or nil);local B,bo=makeSeat("Blue",nil,nil,scenario=="mixed-new-first" and "baseline.lua" or nil)
local function click(e,c) e.loboLoadArmySpawner(nil,c) end
local function nreq(index)
 local n=0;for _,r in ipairs(requests) do if (index==nil and r.index~=0) or index==r.index then n=n+1 end end;return n
end
local function aliveSpawns(seat,rev)
 local n=0;for _,r in ipairs(spawns) do
  if not r.object.dead and (not seat or r.seat==seat) and (not rev or r.revision==rev) then n=n+1 end
 end;return n
end
click(R,"Red")
if scenario=="concurrent" or scenario=="slow-manifest" or scenario=="partial-retry" or scenario=="late-part" or scenario=="late-manifest" or scenario=="owner-destroy" or scenario=="cancel" or scenario=="late-spawn" or scenario=="slow-spawn" or scenario=="duplicate-callback" or scenario=="mixed-old-first" or scenario=="mixed-new-first" then
 schedule(function()click(B,"Blue")end,.1)
end
if scenario=="show-existing" then schedule(function()click(R,"Red")end,20) end
if scenario=="cache-hit" or scenario=="stale-manifest" or scenario=="conflict" or scenario=="revision" or scenario=="cache-expiry" or scenario=="reload" then
 schedule(function()
  if scenario=="revision" then currentRelease=r2 end
  if scenario=="stale-manifest" then currentRelease=r2;click(R,"Red");return end
  if scenario=="reload" then R.onDestroy();ro.destruct();R,ro=makeSeat("Red",R.onSave()) end
  click(B,"Blue")
 end,scenario=="cache-expiry" and 90 or 20)
end
if scenario=="stale-manifest" then schedule(function()currentRelease=r1;click(B,"Blue")end,40) end
if scenario=="owner-destroy" then schedule(function()R.onDestroy();ro.destruct()end,6) end
if scenario=="cancel" then schedule(function()
 if R.loboCancelArmySpawner then R.loboCancelArmySpawner("Blue");assert((tables.LoboArmyDownloadR6 or {}).owner==ro.getGUID());R.loboCancelArmySpawner("Red")end
 end,6) end
if scenario=="old-held" or scenario=="old-busy" or scenario=="settings" then
 local old=obj("older-red",{LoboArmySpawnerRed=true,LoboArmySpawner=true})
 old.LOBO_ARMY_DATA_REVISION=r1.revision-1;old.saved="Red private army code"
 if scenario=="old-held" then old.held_by_color="Red" end
 if scenario=="old-busy" then old.buttons={{label="Spawning..."}} end
end
if scenario=="held-during-open" or scenario=="busy-during-open" then
 local old=obj("older-red",{LoboArmySpawnerRed=true,LoboArmySpawner=true});old.LOBO_ARMY_DATA_REVISION=r1.revision-1;old.saved="Red private army code"
 schedule(function()if scenario=="held-during-open" then old.held_by_color="Red" else old.buttons={{label="Spawning..."}} end end,12.5)
end
if scenario=="stale-lease" then
 -- Inject a stale owner whose same GUID remains but local lease is gone; R45 must
 -- identify explicit nonownership and proceed rather than wait 95 seconds.
 tables.LoboArmyDownloadR6={owner=bo.getGUID(),id="stale",expires=100095,protocol=45}
 schedule(function()R.loboCancelArmySpawner("Red");click(R,"Red")end,0)
end
if scenario=="corrupt-cache" then schedule(function()
 local key="LoboArmySharedPayloadR45";local meta=tables[key]
 assert(meta and meta.release)
 meta.release.sha256[1]=string.rep("f",64)
 click(B,"Blue")
 end,20) end
run(340)
local lease=tables.LoboArmyDownloadR6 or {}
assert(not lease.owner,"lease did not release")
if scenario=="concurrent" then
 assert(aliveSpawns("Red")==1 and aliveSpawns("Blue")==1)
 assert(nreq(nil)==(baseline and 8 or 4))
 assert(nreq(0)==(baseline and 2 or 1))
 assert(maxInFlight<=(baseline and 1 or 2))
elseif scenario=="slow-manifest" then
 assert(aliveSpawns("Red")==1 and aliveSpawns("Blue")==1)
 if not baseline then assert(nreq(0)==1 and nreq(nil)==4) end
elseif scenario=="partial-retry" or scenario=="late-part" then
 assert(aliveSpawns("Red")==1 and aliveSpawns("Blue")==1)
 assert(nreq(nil)==5 and nreq(0)==1)
elseif scenario=="late-manifest" then
 assert(aliveSpawns("Red")==1 and aliveSpawns("Blue")==1)
 assert(nreq(0)==2 and nreq(nil)==4)
elseif scenario=="cache-hit" then
 assert(aliveSpawns("Red")==1 and aliveSpawns("Blue")==1)
 assert(nreq(0)==2 and nreq(nil)==4)
elseif scenario=="revision" then
 assert(aliveSpawns("Red",r1.revision)==1 and aliveSpawns("Blue",r2.revision)==1)
 assert(nreq(0)==2 and nreq(nil)==8)
elseif scenario=="stale-manifest" or scenario=="conflict" then
 assert(aliveSpawns("Blue")==0)
elseif scenario=="cache-expiry" or scenario=="reload" or scenario=="corrupt-cache" then
 assert(aliveSpawns("Blue")==1 and nreq(nil)==8)
elseif scenario=="wrong-suffix" or scenario=="wrong-revision" or scenario=="bad-manifest" or scenario=="bad-revision" or scenario=="manifest-error" then
 assert(#spawns==0)
elseif scenario=="owner-destroy" or scenario=="cancel" then
 assert(aliveSpawns("Red")==0 and aliveSpawns("Blue")==1)
elseif scenario=="late-spawn" then
 assert(aliveSpawns("Red")==1 and aliveSpawns("Blue")==1 and #spawns==3)
elseif scenario=="slow-spawn" or scenario=="duplicate-callback" then
 assert(aliveSpawns("Red")==1 and aliveSpawns("Blue")==1 and nreq(nil)==4 and nreq(0)==1)
elseif scenario=="mixed-old-first" or scenario=="mixed-new-first" then
 assert(aliveSpawns("Red")==1 and aliveSpawns("Blue")==1 and nreq(nil)==8)
elseif scenario=="show-existing" then
 assert(aliveSpawns("Red")==1 and #spawns==1 and nreq(nil)==4 and nreq(0)==2)
elseif scenario=="held-during-open" or scenario=="busy-during-open" then
 assert(#spawns==1 and spawns[1].object.dead and objects["older-red"] and not objects["older-red"].dead)
elseif scenario=="stale-lease" then
 assert(aliveSpawns("Red")==1)
elseif scenario=="part-exhausted" then
 assert(#spawns==0 and nreq(2)==9)
elseif scenario=="old-held" or scenario=="old-busy" then
 assert(#spawns==0 and objects["older-red"] and not objects["older-red"].dead)
elseif scenario=="settings" then
 assert(#spawns==1 and spawns[1].settings=="Red private army code" and not objects["older-red"])
else error("unknown scenario "..scenario) end
local lastReady=0;for _,x in ipairs(spawns) do if not x.object.dead and x.callback then lastReady=math.max(lastReady,x.callback) end end
local bytes=0
for _,q in ipairs(requests) do
 if q.index~=0 then
  local commit=q.url:match("LoboInfinityPortal/([0-9a-f]+)/");bytes=bytes+#releases[commit][q.index]
 end
end
print(string.format("PASS %s %s requests=%d manifests=%d parts=%d maxInFlight=%d bytes=%d lastReady=%.3f spawns=%d",launcherPath,scenario,#requests,nreq(0),nreq(nil),maxInFlight,bytes,lastReady,#spawns))
