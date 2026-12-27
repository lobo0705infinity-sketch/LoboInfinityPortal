import json, re, pathlib, sys, collections
sys.path.insert(0,'tools/army-release'); import release
raw=b''.join(pathlib.Path(f'candidate/army-spawner-{i}.txt').read_bytes() for i in range(1,5))
s=json.loads(raw)['LuaScript']
def one(p): 
    m=re.search(p,s,re.S); assert m,p; return m[1]
def block(a,b): return s[s.index(a):s.index(b,s.index(a))]
def literal(v):
    if isinstance(v,str):
        for n in range(1,21):
            eq='='*n
            if ']'+eq+']' not in v:return '['+eq+'['+v+']'+eq+']'
        raise ValueError('long literal')
    if v is None:return 'nil'
    if isinstance(v,bool):return str(v).lower()
    if isinstance(v,(float,int)):return str(v)
    if isinstance(v,list):return '{'+','.join(literal(x) for x in v)+'}'
    return '{'+','.join('[ '+literal(k)+' ]='+literal(x) for k,x in v.items())+'}'
rows={int(k):json.loads(v) for k,v in re.findall(r'(?m)^DEPLOYABLE_MODELS\[(\d+)\] = \[==\[(.*)\]==\]$',s)}
assert len(rows)==16
names={1,2,4,5,7,8,9,11,13,14,15,16}
assert sum('Camouflage' in st['Nickname'] for i in names for st in rows[i].get('States',{}).values())==14
# Same active templates, including a standalone PARA mine built from the existing alternate.
para=dict(rows[14]['States']['3']); para['States']={'2':rows[14]['States']['4']}; rows[17]=para; names.add(17)
maps=dict(re.findall(r'MINELAYER_LOADOUTS\["([^"]+)"\]\s*=\s*\{count=\d+,\s*model=(\d+)\}',s));assert len(maps)==602
assert sum(int(v) in names for v in maps.values())==460
spec={n:json.loads(one(r'local '+n+r'=JSON.decode\(\[====\[(.*?)\]====\]\)')) for n in ['markerSpec','markerTexture','markerDecal']}
sil=json.loads(one(r'(?m)^  \["2"\] = \[\[(.*?)\]\],'))
lua=block('local function deepCopy(value)','-- Standardize rules geometry')+block('local function bareName(nickname)','-- Everything that decides what an object looks like')
lua+='\nlocal Paint={installCircleMarker=function(o,mm) o.LuaScript="TEST-CIRCLE:"..mm end}\n'
lua+='local SILHOUETTE_TEMPLATES={["2"]="S2"};local silhouette='+literal(sil)+'\nlocal JSON={decode=function(key) assert(key=="S2");return deepCopy(silhouette) end}\n'
for k,v in spec.items():lua+='local '+k+'='+literal(v)+'\n'
lua+=block('local function markerName(k,size,mod)','local function markerSignature')+block('local function markerBuild(kind,size,mod,tint,source)','local function markerSorted')
lua+='local rows={'+','.join('['+str(k)+']='+literal(v) for k,v in rows.items())+'};\n'
lua+=r'''
local function eq(a,b)
 if type(a)~=type(b) then return false end
 if type(a)~="table" then return a==b end
 for k,v in pairs(a) do if not eq(v,b[k]) then return false end end
 for k,v in pairs(b) do if not eq(v,a[k]) then return false end end
 return true
end
local total,changed,nontarget=0,0,0
for i,template in pairs(rows) do
 for _,tint in ipairs({{r=1,g=0,b=0},{r=0,g=0,b=1},{r=.4,g=.9,b=.6},{r=1,g=1,b=1}}) do
  local a=deepCopy(template);a.ColorDiffuse=deepCopy(tint)
  for _,st in pairs(a.States or {}) do st.ColorDiffuse=deepCopy(tint) end
  local before=deepCopy(a)
  local expected=markerBuild("C",2,-3,tint,nil)
  local result=Paint.ensureMineMarkers56(a)
  assert(result==a,"must mutate original object")
  for k,v in pairs(a) do if k~="States" then assert(eq(v,before[k]),"revealed root changed") end end
  for k,v in pairs(before.States or {}) do
   if v.Nickname:match("^Camouflage") then
    local st=a.States[k]
    assert(eq(st,expected),"mine and canonical troop camo are not identical")
    assert(st.Description=="" and st.GMNotes=="" and st.LuaScriptState=="","mine identity leak")
    assert(st.AttachedDecals and #st.AttachedDecals==1,"missing round camo decal")
    assert(st.CustomMesh.DiffuseURL==markerTexture["-3"] and st.Nickname=="Camouflage (-3) S2")
    changed=changed+1
   else assert(eq(v,a.States[k]),"non-camo alternate changed");nontarget=nontarget+1 end
  end
  for k in pairs(a.States or {}) do assert(before.States[k],"unexpected state slot") end
  total=total+1
 end
end
local troop={Nickname="Example Mine-layer trooper",States={["2"]=deepCopy(rows[1].States["2"])}}
local snapshot=deepCopy(troop);Paint.ensureMineMarkers56(troop);assert(eq(troop,snapshot),"ordinary troop state changed")
assert(total==68 and changed==60)
print("PASS "..total.." template/tint combinations; "..changed.." exact CAMO states identical; "..nontarget.." other states preserved; ordinary troop unchanged.")
'''
# Make sure the actual case capture calls this function before privacy/R55 and after decode.
capture=block(' local function capture(t)',' local function publishHD()')
assert capture.index('JSON.decode(t.json)')<capture.index('Paint.ensureMineMarkers56(a)')<capture.index('mark(a)')<capture.index('Paint.idle55(a)')
release.lua(lua)
print('All 602 distinct loadout mappings unchanged; 460 mine-producing mappings use shared capture; 14 embedded CAMO states and one derived standalone PARA exercised.',flush=True)
