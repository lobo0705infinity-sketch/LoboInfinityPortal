 local nextUI46,lastToken46=0,nil
 local function mount()
  if not deployed() then return end
  ensureTableTools()
  if not loboLifeToken or not loboLifeAlive() then return end
  local now=os.time()
  if lastToken46==loboLifeToken and now<nextUI46 then return end
  lastToken46=loboLifeToken
  nextUI46=0
  local roots=UI.getXmlTable()or{}
  local id='loboMission_'..self.getGUID()..'_standard'
  for _,n in ipairs(roots)do
   if n.attributes and n.attributes.id==id then nextUI46=now+8;return end
  end
