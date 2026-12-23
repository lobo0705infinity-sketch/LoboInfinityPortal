-- Execute the production launcher with synchronous transport and a simulated TTS seat.
local dir,seat,mode=...
local function noop() end
local lease,spawned,requests={},false,0
local manifest=dofile(dir..'/release.lua')
local function read(path)
 local f=assert(io.open(dir..'/'..path,'rb'))
 local s=f:read('a');f:close();return s
end
local raw=read('release.json')
JSON={decode=function(s)assert(s==raw);return manifest end}
Global={getTable=function()return lease end,setTable=function(_,t)lease=t end}
self={hasTag=function(t)return t=='LoboArmyLauncher'..seat end,getGUID=function()return 'abc123' end,editButton=noop,createButton=noop,clearButtons=noop}
Wait={frames=function(f)f()end,time=function()return 1 end,stop=noop}
Player={}
printToColor=noop
getObjects=function()return {}end
getObjectsWithTag=getObjects
local prefix='https://raw.githubusercontent.com/lobo0705infinity-sketch/LoboInfinityPortal/'
local root='/lobo-infinity-portal/public/assets/maps/'
WebRequest={get=function(url,cb)
 requests=requests+1
 if requests==1 then
  assert(url:find(prefix..'army-guard-drill-3286299f2'..root..'army-spawner-current/release.json?',1,true)==1)
  return cb({response_code=200,text=raw})
 end
 local i=requests-1
 assert(url==prefix..manifest.commit..root..manifest.directory..'/army-spawner-'..i..'.txt')
 local s=read('part'..i)
 if mode=='short' and i==1 then s=s:sub(1,math.floor(#s/2)) end
 cb({response_code=200,text=s})
end}
function spawnObjectJSON(p)
 assert(not spawned and requests==5)
 assert(p.position[1]*(seat=='Blue' and 1 or -1)>0)
 local f=assert(io.open(dir..'/result','wb'));f:write(p.json);f:close()
 spawned=true
 p.callback_function({addTag=noop,getGUID=self.getGUID,highlightOn=noop,getName=function()return 'Spawner'end})
 return {}
end
local f=assert(load(read("launcher.lua"):match("^(.-)local side =").." return validLength"))()
for i,n in ipairs(manifest.utf16Sizes) do
 local function sized(v)return {text=setmetatable({},{__len=function()return v end})}end
 assert(f(manifest,i,sized(n)) and f(manifest,i,sized(manifest.sizes[i])))
 assert(not f(manifest,i,sized(n-1)))
end
local loader=assert(loadfile(dir..'/launcher.lua'))
loader()
onLoad('')
loboLoadArmySpawner(nil,seat)
if mode=='short' then assert(not spawned and requests==2 and not lease.owner)
else assert(spawned and requests==5 and not lease.owner) end
