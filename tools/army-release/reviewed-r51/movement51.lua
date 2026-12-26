local function movement51(piece)
    local s=piece.LuaScript or ""
    local start=s:find("local function release()",1,true)
    local carryAt=s:find("local function carry(k,v)",1,true)
    local restoreAt=s:find("local function restore(",1,true)
    local tail=s:find("local lastPosition, lastRotation, lastScale",1,true)
    if start and carryAt and restoreAt and tail and start<carryAt and carryAt<restoreAt and restoreAt<tail and s:find("local figures=JSON.decode(",1,true) and s:find("loboPartReady2",1,true) then
     local m=[============[
local mode47="B"
T47_MODE=mode47
local serial47,ready47,repairs47=0,false,0
local drops47,joins47,leaves47,created47,duplicates47=0,0,0,0,0
local function held47()
 return self.held_by_color and self.held_by_color~=""
end
local function ok47(v) return v and not v.isDestroyed() end
local function own47(k,v)
 if not alive or self.isDestroyed() then v.destruct() return end
 if ok47(live[k]) and live[k]~=v then duplicates47=duplicates47+1 v.destruct() return end
 PLACE47
 live[k]=v
end
local function fix47()
 local bag={}
 for i,a in ipairs(self.getAttachments() or {})do
  for k,d in ipairs(figures)do
   if (a.name==d.Nickname or a.nickname==d.Nickname) and not bag[k] then bag[k]=a.index break end
  end
 end
 return bag
end
local function release47()
 local bag=fix47()
 local list={}
 for k,i in pairs(bag)do list[#list+1]={k,i} end
 table.sort(list,function(a,b)return a[2]>b[2]end)
 for _,a in ipairs(list)do
  local v=self.removeAttachment(a[2])
  if v then leaves47=leaves47+1 own47(a[1],v) end
 end
end
local function join47(k,v)
 if not ok47(v) then return end
 if mode47=="A" then
  mutePart(v)
  live[k]=nil
  self.addAttachment(v)
 else carry(k,v) end
 joins47=joins47+1
end
local function restore(fresh)
 if not alive or self.isDestroyed() then return end
 local attached=fix47()
 if not fresh then
  local guid=self.getGUID()
  for _,v in ipairs(getAllObjects()) do
   if ok47(v) and v.getGMNotes()==guid then
    for k,d in ipairs(figures)do
     if v.getName()==d.Nickname then
      if attached[k]~=nil then duplicates47=duplicates47+1 v.destruct()
      elseif live[k]~=v then own47(k,v) end
      break
     end
    end
   end
  end
 end
 for k,d in ipairs(figures)do
  if attached[k]==nil and not pending[k] then
   if ok47(live[k]) then
    if mode47=="A" or (mode47=="C" and held47()) then join47(k,live[k]) end
   else
    pending[k]=true
    d.GMNotes=self.getGUID()
    local p=self.getPosition()
    created47=created47+1
    spawnObjectData({data=d,position={p.x,p.y,p.z},rotation=self.getRotation(),scale=self.getScale(),sound=false,callback_function=function(v)
     pending[k]=nil
     if not alive or self.isDestroyed() then v.destruct() return end
     if fix47()[k]~=nil then duplicates47=duplicates47+1 v.destruct() return end
     own47(k,v)
     if live[k]==v and (mode47=="A" or (mode47=="C" and held47())) then join47(k,v) end
    end})
   end
  end
 end
end
local function check47(ticket)
 if not alive or self.isDestroyed() or serial47~=ticket or held47() then return end
 local attached=fix47()
 for k in ipairs(figures)do
  if attached[k]==nil and not pending[k] and not ok47(live[k]) then
   repairs47=repairs47+1 restore(false) return
  end
 end
end
local priorLoad=onLoad
function onLoad(saved)
 if priorLoad then priorLoad(saved) end
 self.addContextMenuItem("R51".." | Movement report",function(c)
  local n,j,p=0,0,0
  for k,v in pairs(live)do if ok47(v) then n=n+1 end end
  for _ in pairs(fix47())do j=j+1 end
  for _ in pairs(pending)do p=p+1 end
  printToColor(string.format("R51 / motion %s | %s | drops %d | attached %d + separate %d / %d | pending %d | joins %d | detaches %d | spawns incl. setup %d | repairs %d | duplicates removed %d",mode47,self.getName(),drops47,j,n,#figures,p,joins47,leaves47,created47,repairs47,duplicates47),c)
 end,false)
 local attempt=0
 local function start47()
  if not alive or self.isDestroyed() or ready47 then return end
  attempt=attempt+1
  if held47() or (not self.resting and attempt<20) then Wait.frames(start47,3) return end
  if mode47~="A" then release47() end
  ready47=true
  restore(LOBO_FRESH33)
  LOBO_FRESH33=nil
 end
 Wait.frames(start47,3)
end
local priorPickup=onPickUp
function onPickUp(color)
 serial47=serial47+1
 if priorPickup then priorPickup(color) end
 if mode47=="C" then
  for k=1,#figures do if ok47(live[k]) then join47(k,live[k]) end end
 end
end
local priorDrop=onDrop
function onDrop(color)
 if priorDrop then priorDrop(color) end
 drops47=drops47+1
 serial47=serial47+1
 if not ready47 then return end
 local ticket=serial47
 if mode47=="C" then
  local function settle47()
   if not alive or self.isDestroyed() or serial47~=ticket or held47() then return end
   release47()
   Wait.frames(function()check47(ticket)end,12)
  end
  Wait.frames(settle47,10+(tonumber(self.getGUID():sub(-2),16) or 0)%7)
 elseif mode47=="B" then
  for k=1,#figures do
   if not ok47(live[k]) and not pending[k] then Wait.frames(function()check47(ticket)end,18) break end
  end
 end
end
]============]
     m=m:gsub("PLACE47",s:find("local function place(k,v)",1,true) and "place(k,v)" or "place(v)")
     local suffix=s:sub(tail)
     if "B"=="B" then
      local guard="if not alive or self.held_by_color or not next(live) then return end"
      local x,y=suffix:find(guard,1,true)
      if not x then error("T47-B unexpected movement script") end
      suffix=suffix:sub(1,x-1).."if not alive or not next(live) then return end"..suffix:sub(y+1)
     end
     piece.LuaScript=s:sub(1,start-1)..s:sub(carryAt,restoreAt-1)..m..suffix
    end
    for _,sub in pairs(piece.States or {})do movement51(sub) end
   end
