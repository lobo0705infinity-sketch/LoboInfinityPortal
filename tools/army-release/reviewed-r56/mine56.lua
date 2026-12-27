-- R56: mine concealment is a public S2 CAMO marker, never a mine-specific skin.
local mineNames56={["ap mine"]=true,["shock mine"]=true,["e/m mine"]=true,
 ["cybermine"]=true,["cyber mine"]=true,["monofilament mine"]=true,
 ["viral mine"]=true,["para mine"]=true}
function Paint.ensureMineMarkers56(a)
 if not mineNames56[bareName(a.Nickname or ""):lower()] then return a end
 for id,st in pairs(a.States or {}) do
  local kind=markerType(st)
  if kind=="C" then
   -- Same geometry, diffuse, round decal and ZoC setup as a troop with Mimetism -3.
   -- Do not copy mine-specific description, choice information, script or decals.
   a.States[id]=markerBuild("C",2,-3,st.ColorDiffuse or a.ColorDiffuse,nil)
  end
 end
 return a
end
