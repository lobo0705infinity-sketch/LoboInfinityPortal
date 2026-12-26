-- Only clicking a player's physical button can start a full spawner download.
local rawRoot = "https://raw.githubusercontent.com/lobo0705infinity-sketch/LoboInfinityPortal/"
local assetRoot = "/lobo-infinity-portal/public/assets/maps/"
local manifestURL = rawRoot.."main"..assetRoot.."army-spawner-current/release.json"
local highWater=2026122304
local function validLength(r,index,response)
    local n=#response.text
    if n==r.sizes[index] then return true end
    local units=r.utf16Sizes
    if r.revision==2026122305 then units={5551344,5547523,5584712,5572751} end
    if r.revision==2026122304 then units={5539036,5535257,5572078,5560348} end
    if type(units)=="table" then return n==units[index] end
    local headers=response.headers or {}
    local bytes=tonumber(headers["Content-Length"] or headers["content-length"])
    return bytes==r.sizes[index] and n>0 and n<bytes and not headers["Content-Encoding"] and not headers["content-encoding"]
end
local side = self.hasTag("LoboArmyLauncherRed") and "Red" or "Blue"
local sign = side == "Blue" and 1 or -1
local position = {32.91*sign, 1.11, 1.85*sign}
local rotation = {0, side == "Blue" and 89.99 or 269.99, 0}
local scale = {5, 0.30, 6}
local sideTag = "LoboArmySpawner"..side
local leaseKey = "LoboArmyDownloadR6"
local idle = "Load Army Spawner"
local current, loadedGuid
local sharedCache, cacheTimer
local sharedKey = "LoboArmySharedPayloadR45"
local waterKey = "LoboArmyObservedReleaseR45"
local protocol = 45
local CACHE_SECONDS = 45
local ACTIVE_LIMIT = 300
local CONCURRENCY = 2
local sessionNonce = tostring({})
local serial = 0
LOBO_ARMY_LAUNCHER_REVISION = 45

local function say(color, message)
    printToColor(message, color, {0.77, 0.91, 1})
end

local function label(value)
    self.editButton({index=0, label=value})
end

local function existing(requiredRevision)
    local older
    local function inspect(o)
        if o and not o.isDestroyed() and not o.hasTag("LoboArmyLauncher") then
            local revision=tonumber(o.getVar("LOBO_ARMY_DATA_REVISION")) or 0
            if revision<100000000 then revision=revision*100 end
            if revision>=requiredRevision then return o end
            older=older or o
        end
    end
    for _,o in ipairs(getObjectsWithTag(sideTag) or {}) do
        local currentObject=inspect(o)
        if currentObject then return currentObject end
    end
    for _,o in ipairs(getObjects()) do
        if not o.isDestroyed() and o.type=="Block" and not o.hasTag("LoboArmyLauncher")
            and not o.hasTag("LoboArmySpawnerBlue") and not o.hasTag("LoboArmySpawnerRed")
            and (o.hasTag("LoboArmySpawner") or (o.getName() or ""):lower():find("infinity army spawner",1,true))
            and (o.getPosition().x>=0)==(side=="Blue") then
            local currentObject=inspect(o)
            if currentObject then return currentObject end
        end
    end
    return nil,older
end

local function reveal(o, color, recover)
    o.addTag(sideTag)
    loadedGuid = o.getGUID()
    if recover then
        if o.held_by_color and o.held_by_color~="" then
            label("Show Army Spawner")
            say(color, side.."'s Army Spawner is being held. Release it and click again to bring it back.")
            return
        end
        o.setVelocity({0,0,0})
        o.setAngularVelocity({0,0,0})
        o.setRotation(rotation)
        o.setScale(scale)
        o.setPosition(position)
    end
    label("Show Army Spawner")
    o.highlightOn(side=="Blue" and {0.18,0.72,1} or {1,0.3,0.22}, 3)
    local seat = Player[color]
    if seat and seat.pingTable then seat.pingTable(position) end
end

-- Only neutral, validated static payload is shared. Never cache army codes, settings
-- or the seat-specific JSON. Global table carries only small metadata, not payload.
local function owns(job)
    if current~=job then return false end
    local lease=Global.getTable(leaseKey) or {}
    return lease.owner==self.getGUID() and lease.id==job.id
end
local function lease(job,phase)
    if not owns(job) then return false end
    Global.setTable(leaseKey,{owner=self.getGUID(),id=job.id,expires=os.time()+95,
        protocol=protocol,phase=phase,revision=job.release and job.release.revision})
    return true
end
local function stopTimer(t) if t then Wait.stop(t) end end
local function stopJobTimers(job)
    stopTimer(job.timer); job.timer=nil
    for _,slot in pairs(job.inflight or {}) do stopTimer(slot.timer) end
    job.inflight={}
end
local function sameRelease(r,s)
    if type(r)~="table" or type(s)~="table" then return false end
    for _,k in ipairs({"revision","commit","directory","payloadSha256"}) do
        if r[k]~=s[k] then return false end
    end
    for _,k in ipairs({"sizes","utf16Sizes","sha256"}) do
        if type(r[k])~="table" or type(s[k])~="table" then return false end
        for i=1,4 do if r[k][i]~=s[k][i] then return false end end
    end
    return true
end
-- Reject older revisions across both seats; refuse a conflicting manifest at
-- the same revision. Metadata is small and contains no list data.
local function acceptRelease(r)
    local recent=Global.getTable(waterKey) or {}
    if type(recent.revision)=="number" then
        if r.revision<recent.revision or (r.revision==recent.revision and not sameRelease(r,recent)) then return false end
    end
    if r.revision<highWater then return false end
    highWater=r.revision
    Global.setTable(waterKey,r)
    return true
end
local function readRelease(text)
    if type(text)~="string" or #text>4096 then return nil end
    local ok,r=pcall(JSON.decode,text)
    if not ok or type(r)~="table" or type(r.revision)~="number"
        or r.revision%1~=0 or r.revision<highWater or r.revision>9999999999
        or type(r.commit)~="string" or #r.commit~=40 or not r.commit:match("^%x+$")
        or type(r.directory)~="string" or #r.directory>80 or not r.directory:match("^army%-spawner%-%w[%w%-]*$")
        or type(r.sizes)~="table" or #r.sizes~=4
        or type(r.utf16Sizes)~="table" or #r.utf16Sizes~=4
        or type(r.sha256)~="table" or #r.sha256~=4
        or type(r.payloadSha256)~="string" or #r.payloadSha256~=64 or not r.payloadSha256:match("^%x+$") then return nil end
    for i,size in ipairs(r.sizes) do
        local units=r.utf16Sizes[i]
        if type(size)~="number" or size%1~=0 or size<1 or size>8000000
            or type(units)~="number" or units%1~=0 or units<1 or units>size
            or type(r.sha256[i])~="string" or #r.sha256[i]~=64 or not r.sha256[i]:match("^%x+$") then return nil end
    end
    return r
end
local suffix='"LoboArmySpawner"]}'
local function validParts(r,parts)
    if type(parts)~="table" or #parts~=4 then return false end
    for i=1,4 do
        if type(parts[i])~="string" or not validLength(r,i,{text=parts[i]}) then return false end
    end
    if parts[4]:sub(-#suffix)~=suffix then return false end
    local marker="LOBO_ARMY_DATA_REVISION = "..string.format("%.0f",r.revision)..'\\n'
    -- A revision marker crossing a part boundary must not be rejected.
    for i=1,4 do
        if parts[i]:find(marker,1,true) then return true end
        if i<4 and (parts[i]:sub(-#marker)..parts[i+1]:sub(1,#marker)):find(marker,1,true) then return true end
    end
    return false
end
local function clearCache(id)
    if sharedCache and (not id or sharedCache.id==id) then
        local meta=Global.getTable(sharedKey) or {}
        if meta.owner==self.getGUID() and meta.id==sharedCache.id then
            Global.setTable(sharedKey,{})
        end
        sharedCache=nil
        stopTimer(cacheTimer);cacheTimer=nil
    end
end
local function cacheExpires(id,seconds)
    if not sharedCache or sharedCache.id~=id then return end
    stopTimer(cacheTimer)
    local expires=os.time()+seconds
    sharedCache.expires=expires
    Global.setTable(sharedKey,{owner=self.getGUID(),id=id,release=sharedCache.release,expires=expires})
    cacheTimer=Wait.time(function() clearCache(id) end,seconds)
end
function loboDropArmySharedPayload(args)
    if type(args)=="table" and type(args.id)=="string" then clearCache(args.id) end
end
function loboGetArmySharedPayload(args)
    local c=sharedCache
    if type(args)~="table" or not c or c.id~=args.id
        or c.expires<=os.time() or not sameRelease(c.release,args.release) then return nil end
    -- TTS copies the return value across object Lua VMs. The owner never mutates
    -- its neutral parts; receiver copies the array and only adds its own tag.
    return {id=c.id,release=c.release,parts={c.parts[1],c.parts[2],c.parts[3],c.parts[4]}}
end
function loboArmyLeaseAlive(args)
    return type(args)=="table" and current~=nil and current.id==args.id and owns(current)
end
local function ownerCall(owner,method,args)
    if owner==self.getGUID() then
        if method=="loboGetArmySharedPayload" then return true,loboGetArmySharedPayload(args) end
        if method=="loboDropArmySharedPayload" then return true,loboDropArmySharedPayload(args) end
        if method=="loboArmyLeaseAlive" then return true,loboArmyLeaseAlive(args) end
    end
    local o=getObjectFromGUID(owner)
    if not o or o.isDestroyed() then return false,nil end
    return pcall(function() return o.call(method,args) end)
end
local function cachePayload(job)
    if not owns(job) or not validParts(job.release,job.parts) then return false end
    local previous=Global.getTable(sharedKey) or {}
    if previous.owner and previous.id then
        ownerCall(previous.owner,"loboDropArmySharedPayload",{id=previous.id})
    end
    clearCache()
    sharedCache={id=job.id,release=job.release,parts={job.parts[1],job.parts[2],job.parts[3],job.parts[4]}}
    -- Keep bytes while the first engine object opens, even on a slow PC;
    -- shorten to a 45-second reuse window on success/cancellation.
    cacheExpires(job.id,90+CACHE_SECONDS)
    return true
end
local function invalidateShared(r)
    local meta=Global.getTable(sharedKey) or {}
    if meta.owner and meta.id and sameRelease(meta.release,r) then
        ownerCall(meta.owner,"loboDropArmySharedPayload",{id=meta.id})
    end
end
local function readCache(meta,r)
    if type(meta)~="table" or type(meta.owner)~="string" or type(meta.id)~="string"
        or type(meta.expires)~="number" or meta.expires<=os.time() or not sameRelease(meta.release,r)
        or r.revision<highWater then return nil end
    local ok,c=ownerCall(meta.owner,"loboGetArmySharedPayload",{id=meta.id,release=r})
    if not ok or type(c)~="table" or c.id~=meta.id
        or not sameRelease(c.release,r) or not validParts(r,c.parts) then return nil end
    return {c.parts[1],c.parts[2],c.parts[3],c.parts[4]}
end
local function finish(job,object,message,recover)
    if current~=job then return end
    if owns(job) then Global.setTable(leaseKey,{}) end
    stopJobTimers(job)
    cacheExpires(job.id,CACHE_SECONDS)
    current=nil
    job.parts=nil
    if object then
        reveal(object,job.color,recover)
        say(job.color,object.getName().." is ready.")
    else label(idle) end
    if message then say(job.color,message) end
end
local retryLatest, startWhenFree, unpackSpawner, pump
local function cancel(job,message)
    if current~=job then return end
    if job.pending and not job.pending.isDestroyed() then job.pending.destruct() end
    job.pending=nil
    finish(job,nil,message or "Army Spawner loading cancelled.")
end
local function opening(job)
    if not owns(job) then return end
    if not validParts(job.release,job.parts) then return retryLatest(job,"Invalid Army Spawner data.") end
    stopJobTimers(job)
    lease(job,"opening")
    label("Opening spawner")
    job.timer=Wait.time(function()
        if not owns(job) then return end
        -- Do not accept an object whose real readiness callback never fired.
        if job.pending and not job.pending.isDestroyed() then job.pending.destruct() end
        job.pending=nil
        invalidateShared(job.release)
        retryLatest(job,"Army Spawner did not finish opening.")
    end,90)
    Wait.frames(function() if owns(job) then unpackSpawner(job) end end,2)
end
unpackSpawner=function(job)
    if not owns(job) then return end
    local already,older=existing(job.release.revision)
    if already then return finish(job,already,nil,true) end
    -- Copy only this seat's fourth chunk. Never modify shared neutral parts.
    local last=job.parts[4]
    local save=table.concat({job.parts[1],job.parts[2],job.parts[3],
        last:sub(1,-#suffix-1)..'"LoboArmySpawner","'..sideTag..'"]}'})
    job.parts=nil
    if older then
        if older.held_by_color and older.held_by_color~="" then
            return finish(job,nil,"Release the spawner and click again to update it.")
        end
        for _,button in ipairs(older.getButtons() or {}) do
            if button.label=="Spawning..." then return finish(job,nil,"Wait for this army to finish spawning, then click again.") end
        end
        local ok,data=pcall(JSON.decode,save)
        if not ok or type(data)~="table" then
            invalidateShared(job.release);return retryLatest(job,"Could not decode Army Spawner data.")
        end
        local savedOK,state=pcall(function() return older.call("onSave") end)
        if not savedOK then return finish(job,nil,"Could not read existing spawner settings.") end
        if type(state)=="string" then data.LuaScriptState=state end
        save=JSON.encode(data)
    end
    local attempt=job.generation
    local ok,spawned=pcall(spawnObjectJSON,{
        json=save,position=position,rotation=rotation,scale=scale,
        callback_function=function(ready)
            if not owns(job) or attempt~=job.generation then
                if ready and ready.getGUID()~=job.completedGuid and not ready.isDestroyed() then ready.destruct() end
                return
            end
            if not ready then invalidateShared(job.release);return retryLatest(job,"TTS returned no Army Spawner.") end
            job.pending=nil
            if older and not older.isDestroyed() then
                if older.held_by_color and older.held_by_color~="" then
                    ready.destruct();return finish(job,nil,"Release the existing spawner and retry.")
                end
                for _,b in ipairs(older.getButtons() or {}) do
                    if b.label=="Spawning..." then ready.destruct();return finish(job,nil,"Wait for the army to finish spawning and retry.") end
                end
                older.destruct()
            end
            job.completedGuid=ready.getGUID()
            finish(job,ready)
        end
    })
    if current~=job or attempt~=job.generation then return end
    if ok and spawned then job.pending=spawned
    else invalidateShared(job.release);retryLatest(job,"TTS could not open the Army Spawner.") end
end
retryLatest=function(job,message)
    if current~=job then return end
    stopJobTimers(job)
    job.generation=job.generation+1
    job.retries=job.retries+1
    job.parts={};job.release=nil;job.join=nil;job.attempts={};job.fetching=false;job.checking=false;job.pending=nil
    if owns(job) then Global.setTable(leaseKey,{}) end
    if job.retries>2 or os.time()-job.started>ACTIVE_LIMIT then
        finish(job,nil,side.." Army Spawner error. "..(message or "Latest release unavailable.").." Click to retry.")
        label("Error - retry");return
    end
    say(job.color,(message or "Latest release unavailable.").." Retrying latest release ("..job.retries.."/2).")
    label("Error - retry "..job.retries.."/2")
    job.timer=Wait.time(function() startWhenFree(job) end,job.retries*2)
end
local function failedPart(job,index,slot,why)
    if not owns(job) or job.inflight[index]~=slot then return end
    stopTimer(slot.timer);job.inflight[index]=nil
    if (job.attempts[index] or 0)>=3 or os.time()-job.started>ACTIVE_LIMIT then
        return retryLatest(job,"Army Spawner part "..index.." failed: "..why)
    end
    say(job.color,"Retrying Army Spawner part "..index..".")
    -- Retry only the missing part, retaining completed immutable parts.
    local generation=job.generation
    job.inflight[index]={backoff=true}
    local holder=job.inflight[index]
    holder.timer=Wait.time(function()
        if owns(job) and generation==job.generation and job.inflight[index]==holder then
            job.inflight[index]=nil;pump(job)
        end
    end,job.attempts[index]*2)
end
local function requestPart(job,index)
    if not owns(job) then return end
    job.attempts[index]=(job.attempts[index] or 0)+1
    local slot={};job.inflight[index]=slot
    lease(job,"fetching")
    local gen=job.generation
    local timeout=30+15*(job.attempts[index]-1)
    slot.timer=Wait.time(function() failedPart(job,index,slot,"timeout") end,timeout)
    local ok=pcall(WebRequest.get,job.base..index..".txt",function(response)
        if not owns(job) or gen~=job.generation or job.inflight[index]~=slot then return end
        if not response or response.is_error or response.response_code~=200 or type(response.text)~="string"
            or not validLength(job.release,index,response) then
            return failedPart(job,index,slot,"invalid or incomplete response")
        end
        stopTimer(slot.timer);job.inflight[index]=nil
        job.parts[index]=response.text
        lease(job,"fetching")
        pump(job)
    end)
    if not ok then failedPart(job,index,slot,"request could not start") end
end
pump=function(job)
    if not owns(job) or job.pumping then return end
    job.pumping=true
    local count,active=0,0
    for i=1,4 do
        if job.parts[i] then count=count+1 end
        if job.inflight[i] then active=active+1 end
    end
    if count==4 then
        job.pumping=false
        if not validParts(job.release,job.parts) then return retryLatest(job,"Incorrect spawner revision or data suffix.") end
        if not cachePayload(job) then return retryLatest(job,"Could not validate shared spawner data.") end
        return opening(job)
    end
    label("Loading "..count.."/4")
    for i=1,4 do
        if active>=CONCURRENCY or not owns(job) then break end
        if not job.parts[i] and not job.inflight[i] then
            requestPart(job,i)
            active=0
            for j=1,4 do if job.inflight[j] then active=active+1 end end
        end
    end
    job.pumping=false
    if not owns(job) then return end
    -- Synchronous transport stubs can complete within requestPart.
    if job.parts[1] and job.parts[2] and job.parts[3] and job.parts[4] then pump(job) end
end
local function selectRelease(job,received,checkId)
    if not owns(job) or not job.checking or checkId~=job.checkId then return end
    job.checking=false;stopTimer(job.timer);job.timer=nil
    if not received then return retryLatest(job,"Latest manifest unavailable or invalid.") end
    if not acceptRelease(received) then return retryLatest(job,"Refusing a stale or conflicting Army Spawner revision.") end
    job.release=received
    job.base=rawRoot..received.commit..assetRoot..received.directory.."/army-spawner-"
    local ready=existing(received.revision)
    if ready then return finish(job,ready,nil,true) end
    -- A separate click must check the latest manifest before using cached bytes.
    local meta=Global.getTable(sharedKey) or {}
    local cached=readCache(meta,received)
    if cached then
        job.parts=cached
        say(job.color,"Using validated Army Spawner payload already on this table.")
        return opening(job)
    end
    -- Invalidate obsolete bytes only after an accepted newer manifest.
    if meta.owner and meta.id and not sameRelease(meta.release,received) then
        ownerCall(meta.owner,"loboDropArmySharedPayload",{id=meta.id})
    end
    job.parts={};job.inflight={};job.attempts={}
    pump(job)
end
local function acquire(job)
    Global.setTable(leaseKey,{owner=self.getGUID(),id=job.id,expires=os.time()+95,protocol=protocol,phase="checking"})
end
startWhenFree=function(job)
    if current~=job then return end
    job.timer=nil
    if os.time()-job.started>ACTIVE_LIMIT then return cancel(job,"Army Spawner timed out. Click to retry.") end
    local cached=Global.getTable(sharedKey) or {}
    local l=Global.getTable(leaseKey) or {}
    local busy=l.expires and l.expires>os.time() and l.owner and getObjectFromGUID(l.owner)
    if busy and l.protocol==protocol then
        local ok,alive=ownerCall(l.owner,"loboArmyLeaseAlive",{id=l.id})
        if ok and alive==false then busy=false end
    end
    if busy then
        if l.protocol==protocol then job.join={owner=l.owner,id=l.id} end
        label("In queue")
        job.timer=Wait.time(function() startWhenFree(job) end,0.6)
        return
    end
    acquire(job)
    -- Joining the exact in-flight check shares its manifest snapshot only. A
    -- later independent click always requests a fresh manifest.
    if job.join and cached.owner==job.join.owner and cached.id==job.join.id
        and type(cached.release)=="table" and cached.release.revision>=highWater then
        local parts=readCache(cached,cached.release)
        if parts and acceptRelease(cached.release) then
            job.release=cached.release;job.parts=parts
            say(job.color,"Using shared Army Spawner download.")
            return opening(job)
        end
    end
    job.join=nil
    job.checking=true;job.checkId=job.checkId+1
    local ticket=job.checkId
    label("Checking spawner")
    -- The old six-second timeout rejected legitimate slower responses.
    job.timer=Wait.time(function() selectRelease(job,nil,ticket) end,18+12*job.retries)
    local ok=pcall(WebRequest.get,manifestURL.."?check="..os.time().."-"..ticket.."-"..job.serial,function(response)
        if not owns(job) or ticket~=job.checkId or not job.checking then return end
        local manifest
        if response and not response.is_error and response.response_code==200 then manifest=readRelease(response.text) end
        selectRelease(job,manifest,ticket)
    end)
    if not ok then selectRelease(job,nil,ticket) end
end
function loboLoadArmySpawner(_,color)
    if current then say(color,side.."'s Army Spawner is already loading. Right-click to cancel.");return end
    serial=serial+1
    current={id=self.getGUID()..":"..sessionNonce..":"..serial,serial=serial,color=color,parts={},inflight={},attempts={},
        generation=1,retries=0,checkId=0,started=os.time()}
    startWhenFree(current)
end
function loboCancelArmySpawner(color)
    if current and current.color==color then cancel(current) end
end
function onSave() return tostring(highWater) end
function onLoad(saved)
    local previous=tonumber(saved)
    if previous and previous>highWater and previous<=9999999999 then highWater=previous end
    -- Never persist shared payloads or stale lease ownership through a game reload.
    local meta=Global.getTable(sharedKey) or {}
    if meta.owner==self.getGUID() then Global.setTable(sharedKey,{}) end
    local l=Global.getTable(leaseKey) or {}
    if l.owner==self.getGUID() then Global.setTable(leaseKey,{}) end
    self.clearButtons()
    self.createButton({click_function="loboLoadArmySpawner",function_owner=self,label=idle,
        position={0,0.55,0},width=1140,height=335,font_size=98,scale={0.39,1,0.90},
        color=side=="Blue" and {0.10,0.27,0.34} or {0.47,0.12,0.34},font_color={1,1,1},
        tooltip="Check the current Army release and load or show "..side.."'s spawner."})
    if self.addContextMenuItem then self.addContextMenuItem("Cancel Army Spawner load",loboCancelArmySpawner,false) end
end
function onObjectDestroy(o)
    if loadedGuid and o.getGUID()==loadedGuid then loadedGuid=nil;label(idle) end
end
function onDestroy()
    if current then cancel(current) end
    clearCache()
end
