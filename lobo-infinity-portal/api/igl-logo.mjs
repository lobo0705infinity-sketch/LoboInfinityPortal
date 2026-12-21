// Cache the public icon from the league's own invitation. No user data or bot credentials.
export default async function handler(req,res){
  try {
    const get=async url=>{
      const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(5000)})
      if(!response.ok)throw Error()
      return response
    }
    const {guild}=await (await get('https://discord.com/api/v10/invites/UwjDanmsDW')).json()
    if(guild?.name!=='Infinity Global League'||!/^\d{17,20}$/.test(guild.id)||!/^(a_)?[a-f0-9]{32}$/.test(guild.icon))throw Error()
    const image=await get('https://cdn.discordapp.com/icons/'+guild.id+'/'+guild.icon+'.png?size=512')
    if(!image.headers.get('content-type')?.startsWith('image/png'))throw Error()
    res.setHeader('Content-Type','image/png')
    res.setHeader('Cache-Control','public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800')
    res.end(Buffer.from(await image.arrayBuffer()))
  }catch{res.status(503).end()}
}
