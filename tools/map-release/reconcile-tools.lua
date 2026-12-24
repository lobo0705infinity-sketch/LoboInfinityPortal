 -- LOBO_MAP_TOOL_RECONCILIATION=1
 local orderEpoch=nil
 local function reconcileTool(tag,source,revisionKey,minimum)
  local objects={}
  local panelRole=tag=="LoboInfinityOrderPanel"
  local hudOwner=panelRole and Global.getVar("loboInfinityOrdersOwnerV1") or nil
  local lease=Global.getTable("LoboArmyDownloadR6") or {}
  for _,o in ipairs(getObjects() or {}) do
   local name=o.getName() or ""
   -- Only the dedicated panel and launcher roles, never an actual Army Spawner.
   local matches=o.hasTag(tag)
   if panelRole and name:find("Lobo Infinity Order Panel R",1,true)==1
      and tonumber(o.getVar(revisionKey) or 0)>0 then matches=true end
   if tag=="LoboArmyLauncherBlue" and o.hasTag("LoboArmyLauncher")
      and not o.hasTag("LoboArmyLauncherRed") then matches=true end
   if matches and not o.isDestroyed() then
    if not panelRole and lease.owner==o.getGUID() and (lease.expires or 0)>os.time() then return false end
    if o.held_by_color and o.held_by_color~="" then return false end
    objects[#objects+1]={object=o,revision=tonumber(o.getVar(revisionKey) or 0) or 0}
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
    data.LuaScriptState=current.LuaScriptState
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
  return true
 end

 local function ensureTableTools()
  if os.time()<nextToolCheck then return end
  nextToolCheck=os.time()+5
  if not orderEpoch then
   orderEpoch=(tonumber(Global.getVar("LoboOrderMapSequenceV5") or 0) or 0)+1
   Global.setVar("LoboOrderMapSequenceV5",orderEpoch)
   Global.setTable("LoboActiveOrderMapV5",{epoch=orderEpoch,owner=self.getGUID(),anchor=config.anchor})
  end
  local active=Global.getTable("LoboActiveOrderMapV5") or {}
  if active.owner~=self.getGUID() then return end
  local panelReady=reconcileTool("LoboInfinityOrderPanel",panel,"LOBO_ORDER_PANEL_REVISION",9)
  local blueReady=reconcileTool("LoboArmyLauncherBlue",blue,"LOBO_ARMY_LAUNCHER_REVISION",__LAUNCHER_REVISION__)
  local redReady=reconcileTool("LoboArmyLauncherRed",red,"LOBO_ARMY_LAUNCHER_REVISION",__LAUNCHER_REVISION__)
  toolsPlaced=panelReady and blueReady and redReady
 end
