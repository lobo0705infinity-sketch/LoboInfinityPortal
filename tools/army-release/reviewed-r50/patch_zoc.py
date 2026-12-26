#!/usr/bin/env python3
"""R49 exact source patch. Test only; no network, no release updates."""
import json, re, sys, hashlib
from pathlib import Path

OLD_HELD = """    local held = {}
    local legacySaved = ''"""
NEW_HELD = """    local held = {}
    -- A missed release must never permanently disable ZoC. Repeated Down
    -- callbacks keep the burst suppressed until a quiet interval.
    local ZOC_QUIET = 0.65
    local diag = {}
    local function stats(color)
        local key = color or 'unknown'
        if not diag[key] then
            diag[key] = {down=0,up=0,hover=0,miss=0,burst=0,recovered=0,
                toggle=0,named=0,legacyError=0,toggleError=0,last='none'}
        end
        return diag[key]
    end
    local legacySaved = ''"""

OLD_TOGGLE = """        enabled = not enabled
        remember()
        render(true)
    end

    function loboToggleZoC(parameters)
        toggle(parameters and parameters.color)
    end"""
NEW_TOGGLE = """        enabled = not enabled
        remember()
        render(true)
        return true
    end

    local function safeToggle(color, source)
        local d = stats(color)
        local ok, result = pcall(toggle, color)
        if not ok then
            d.toggleError = d.toggleError + 1
            d.last = 'toggle/render error: ' .. tostring(result):sub(1,160)
        elseif result then
            d.toggle = d.toggle + 1
            d.last = source .. (enabled and ' ON' or ' OFF')
        else
            d.last = 'unknown base size'
        end
        return ok and result
    end

    function loboToggleZoC(parameters)
        local color = parameters and parameters.color
        local d = stats(color)
        d.named = d.named + 1
        return safeToggle(color, 'named key')
    end

    function loboZoCDiagnostics(parameters)
        local color = parameters and parameters.color
        local d = stats(color)
        return {down=d.down,up=d.up,hover=d.hover,miss=d.miss,burst=d.burst,
            recovered=d.recovered,toggle=d.toggle,named=d.named,
            legacyError=d.legacyError,toggleError=d.toggleError,last=d.last,
            enabled=enabled}
    end

    local function showDiagnostics(color)
        local d = stats(color)
        broadcastToColor(string.format('ZoC QA | down %d up %d hover %d miss %d burst %d recovered %d toggle %d named %d errors %d/%d | %s',
            d.down,d.up,d.hover,d.miss,d.burst,d.recovered,d.toggle,d.named,
            d.legacyError,d.toggleError,d.last),color,{.7,.9,1})
    end"""

OLD_CONTEXT = """        self.addContextMenuItem('Toggle ZoC - inner edge is 8 inches (Numpad 0)', toggle)"""
NEW_CONTEXT = """        self.addContextMenuItem('Toggle ZoC - inner edge is 8 inches (Numpad 0)', function(color)
            safeToggle(color, 'context')
        end)
        self.addContextMenuItem('ZoC QA diagnostics', showDiagnostics)"""

OLD_CALLBACKS = """    function onScriptingButtonDown(index, color)
        if old.down then old.down(index, color) end
        if index ~= 10 or held[color] then return end
        local player = Player[color]
        if not player or player.getHoverObject() ~= self then return end
        held[color] = true
        toggle(color)
    end

    function onScriptingButtonUp(index, color)
        if old.up then old.up(index, color) end
        if index == 10 then held[color] = nil end
    end"""
NEW_CALLBACKS = """    function onScriptingButtonDown(index, color)
        if index ~= 10 then
            if old.down then old.down(index, color) end
            return
        end
        local d = stats(color)
        d.down = d.down + 1
        if old.down then
            local ok = pcall(old.down, index, color)
            if not ok then d.legacyError = d.legacyError + 1 end
        end
        local player = Player[color]
        local ok, hovered = pcall(function()
            return player and player.getHoverObject()
        end)
        if not ok or hovered ~= self then
            d.miss = d.miss + 1
            d.last = ok and 'not hovered' or 'hover error'
            return
        end
        d.hover = d.hover + 1
        local now = Time.time
        local previous = held[color]
        held[color] = now
        if previous ~= nil and now >= previous and now - previous < ZOC_QUIET then
            d.burst = d.burst + 1
            d.last = 'repeat suppressed'
            return
        end
        if previous ~= nil then d.recovered = d.recovered + 1 end
        safeToggle(color, 'Numpad 0')
    end

    function onScriptingButtonUp(index, color)
        if index ~= 10 then
            if old.up then old.up(index, color) end
            return
        end
        -- Release our latch even if an unrelated inherited handler errors.
        held[color] = nil
        local d = stats(color)
        d.up = d.up + 1
        if old.up then
            local ok = pcall(old.up, index, color)
            if not ok then d.legacyError = d.legacyError + 1 end
        end
    end"""

OLD_SAVE = """            __loboCircle8Original = raw})"""
NEW_SAVE = """            __loboCircle8Original = raw, __loboZoCQA = diag})"""

OLD_PROVIDER = """    local function dispatch(held, flag, method, color, hovered, isKeyUp)
        if isKeyUp then held[color] = nil; return end
        if held[color] then return end
        held[color] = true
        if hovered and not hovered.isDestroyed() and hovered.getVar(flag) == true then
            hovered.call(method, {color = color})
        end
    end"""
NEW_PROVIDER = """    local function dispatch(held, flag, method, color, hovered, isKeyUp)
        if isKeyUp then held[color] = nil; return end
        if not hovered or hovered.isDestroyed() or hovered.getVar(flag) ~= true then return end
        local now = Time.time
        local previous = held[color]
        held[color] = now
        if previous ~= nil and now >= previous and now - previous < 0.65 then return end
        hovered.call(method, {color = color})
    end"""

def esc(s):
    return json.dumps(s,ensure_ascii=False)[1:-1]

def patch(script,embedded=True):
    expected=430 if embedded else 1
    for old,new in [(OLD_HELD,NEW_HELD),(OLD_TOGGLE,NEW_TOGGLE),
                    (OLD_CONTEXT+"\n",NEW_CONTEXT+"\n"),(OLD_CALLBACKS,NEW_CALLBACKS),(OLD_SAVE+"\n",NEW_SAVE+"\n")]:
        raw,escaped=script.count(old),script.count(esc(old))
        assert raw+escaped==expected,(raw,escaped,old[:50])
        script=script.replace(old,new).replace(esc(old),esc(new))
    if embedded:
        assert script.count(OLD_PROVIDER)==1
        script=script.replace(OLD_PROVIDER,NEW_PROVIDER)
    return script

def patch_global(s):
    for key,flag,method in [('held','LOBO_ZOC_MODEL','loboToggleZoC'),
                           ('colorHeld','LOBO_ZOC_RAINBOW','loboCycleZoCColor')]:
        old=f"""  if {key}[color]then return end
  {key}[color]=true
  if hovered and not hovered.isDestroyed() and hovered.getVar('{flag}')==true then
   hovered.call('{method}',{{color=color}})
  end"""
        new=f"""  if not hovered or hovered.isDestroyed() or hovered.getVar('{flag}')~=true then return end
  local now=Time.time
  local previous={key}[color]
  {key}[color]=now
  if previous~=nil and now>=previous and now-previous<0.65 then return end
  hovered.call('{method}',{{color=color}})"""
        assert s.count(old)==1
        s=s.replace(old,new)
    return s

if __name__=="__main__":
    src=Path(sys.argv[1]); dst=Path(sys.argv[2]); raw=src.read_bytes()
    assert hashlib.sha256(raw).hexdigest()=="c0c4cdcacc6b1c646f1a91b3ae575d9e15a78af86d61049339bb22c7d80221b4"
    j=json.loads(raw)
    j['LuaScript']=patch(j['LuaScript'])
    j["Nickname"]="Infinity Army Spawner | R49 ZoC TEST"
    j["Description"]+="\nTEST ONLY: ZoC dropped-release recovery and diagnostic counters."
    dst.write_text(json.dumps(j,ensure_ascii=True,separators=(',',':')))
    print('Patched 430 exact raw/escaped wrappers including the installed-template route; 1 provider.')
