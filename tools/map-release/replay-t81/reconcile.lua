 -- LOBO_MAP_TOOL_RECONCILIATION=1
 local orderEpoch=nil
 -- Private map R46. Read the room once, then reconcile each role independently.
 local winners46={}
 local function classify46()
  local p,b,r="LoboInfinityOrderPanel","LoboArmyLauncherBlue","LoboArmyLauncherRed"
  local buckets={[p]={},[b]={},[r]={}}
  for _,o in ipairs(getObjects() or {}) do
   if not o.isDestroyed() then
    if o.hasTag(p) or ((o.getName() or ""):find("Lobo Infinity Order Panel R",1,true)==1
        and (tonumber(o.getVar("LOBO_ORDER_PANEL_REVISION")) or 0)>0) then
     table.insert(buckets[p],o)
    end
    local redRole=o.hasTag(r)
    if redRole then table.insert(buckets[r],o) end
    if o.hasTag(b) or (not redRole and o.hasTag("LoboArmyLauncher")) then
     table.insert(buckets[b],o)
    end
   end
  end
  return buckets
 end
 local function reconcileTool(tag,source,revisionKey,minimum,buckets)
  winners46[tag]=nil
  local objects={}
  local panelRole=tag=="LoboInfinityOrderPanel"
  local hudOwner=panelRole and Global.getVar("loboInfinityOrdersOwnerV1") or nil
  local lease=Global.getTable("LoboArmyDownloadR6") or {}
  for _,o in ipairs(buckets[tag]) do
   if not o.isDestroyed() then
    if not panelRole and lease.owner==o.getGUID() and (lease.expires or 0)>os.time() then return false end
    if o.held_by_color and o.held_by_color~="" then return false end
    local rev=tonumber(o.getVar(revisionKey) or 0) or 0
    if panelRole then
     if o.getVar("LOBO_REC_PANEL_T81")~=true then rev=-1 end
    elseif o.getVar("LOBO_REC_LAUNCHER_T81")~=true or o.getVar("LOBO_REC_SEAT_T81")~=(tag=="LoboArmyLauncherRed" and "Red" or "Blue") then rev=-1 end
    objects[#objects+1]={object=o,revision=rev}
   end
  end
  table.sort(objects,function(a,b)
   if a.revision~=b.revision then return a.revision>b.revision end
   local ag,bg=a.object.getGUID(),b.object.getGUID()
   if ag==hudOwner then return bg~=hudOwner end
   if bg==hudOwner then return false end
   return ag<bg
  end)
  local best=objects[1]
  -- Do not delete any existing tool until a replacement is successfully created.
  if not best or best.revision<minimum then
   local key="LoboToolPlacement6_"..tag
   local pending=Global.getTable(key) or {}
   if pending.expires and pending.expires>os.time() then return false end
   Global.setTable(key,{owner=self.getGUID(),expires=os.time()+5})
   local ok,replacement=pcall(function()
    if not best then return spawnObjectJSON({json=source}) end
    local data=JSON.decode(source)
    local current=best.object.getData()
    data.GUID=nil
    if not panelRole or (current.LuaScriptState or ""):find("asterionReplay",1,true) then
     data.LuaScriptState=current.LuaScriptState
    end
    if panelRole then data.Transform=current.Transform;data.ColorDiffuse=current.ColorDiffuse end
    return spawnObjectData({data=data})
   end)
   if not ok or not replacement then Global.setTable(key,{});return false end
   -- Wait for the replacement script to initialize before removing duplicates.
   return false
  end
  -- Ambiguous zero versions can be tools still loading. Wait out the placement lease.
  local pending=Global.getTable("LoboToolPlacement6_"..tag) or {}
  if pending.expires and pending.expires>os.time() then return false end
  for i=2,#objects do
   local o=objects[i].object
   if not o.isDestroyed() then o.destruct() end
  end
  winners46[tag]=best.object
  return true
 end

 local function ensureTableTools()
  local now=os.time()
  if now<nextToolCheck then
   if not toolsPlaced then return end
   local missing=false
   for _,o in pairs(winners46) do
    if o.isDestroyed() then missing=true;break end
   end
   if not missing then return end
  end
  nextToolCheck=now+5
  if not orderEpoch then
   orderEpoch=(tonumber(Global.getVar("LoboOrderMapSequenceV5") or 0) or 0)+1
   Global.setVar("LoboOrderMapSequenceV5",orderEpoch)
   Global.setTable("LoboActiveOrderMapV5",{epoch=orderEpoch,owner=self.getGUID(),anchor=config.anchor})
  end
  local active=Global.getTable("LoboActiveOrderMapV5") or {}
  if active.owner~=self.getGUID() then return end
  local buckets=classify46()
  local panelReady=reconcileTool("LoboInfinityOrderPanel",panel,"LOBO_ORDER_PANEL_REVISION",10,buckets)
  local blueReady=reconcileTool("LoboArmyLauncherBlue",blue,"LOBO_ARMY_LAUNCHER_REVISION",45,buckets)
  local redReady=reconcileTool("LoboArmyLauncherRed",red,"LOBO_ARMY_LAUNCHER_REVISION",45,buckets)
  toolsPlaced=panelReady and blueReady and redReady
 end
