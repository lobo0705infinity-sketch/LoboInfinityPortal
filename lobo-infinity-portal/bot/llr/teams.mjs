const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ')
const aliases=new Map([['shaveshii','shavesii'],['line kazaks','line kazak'],['moderators','moderator'],['optimates','optimate'],['rokots','rokot'],['yadu troops','yadu']])
const tag=s=>aliases.get(norm(s))||norm(s)
const bonuses=['Shared activation','BS Attack +1 SD','Discover +3 and Dodge +1','BS +1','Sixth Sense']
const sizes={DUO:[2],HARIS:[3],CORE:[3,4,5]}
export function blocked(m,models){
 if(m.peripheral||m.controller||models.some(x=>x.parent===m.id))return 'Peripheral or controller'
 if(m.skills.some(s=>/^(Infiltration|Parachutist|Combat Jump|Airborne Deployment)\b/i.test(s)))return 'Infiltration or airborne deployment'
 if(m.marker||m.deployedDecoy||m.isolated||m.nullState||m.suppressive||m.hiddenState)return 'Current state prevents membership'
 return ''
}
function label(r){return r.name??r.label.split('(')[0].trim()}
function tags(r,m){
 const tags=[tag(label(r).replace(/\bFTO(?:-\d+)?\b/ig,'')), 'unit:'+ (m.unitId??m.slug??norm(m.unitName))]
 for(const match of (r.comment??r.label??'').matchAll(/\(([^)]+)\)/g))for(const v of match[1].split(','))tags.push(tag(v))
 return [...new Set(tags.filter(Boolean))]
}
export function eligible(m,r){
 if(r.slug?m.slug!==r.slug:norm(m.chartName||m.unitName)!==norm(label(r)))return false
 const ft=(label(r)+' '+(r.comment||'')).match(/\bFTO(?:-(\d+))?\b/i)
 const option=m.unitName.match(/\bFTO(?:-(\d+))?\b/i)
 if(ft&&(!option||(ft[1]&&ft[1]!==option[1])))return false
 if(r.optionIds&&!r.optionIds.includes(m.optionId??Number(m.key?.split('.')[2])))return false
 if(m.slug==='kuang-shi')return /Monitor/i.test(label(r))===/Monitor/i.test(m.unitName)
 if(m.slug==='pilot-x-team'&&/RACERBOT/i.test(m.unitName))return false
 return !/CHERNOBOG PILOT/.test(m.unitName)
}
function describe(t,members){
 const counts=new Map()
 for(const m of members)for(const k of m.tags)counts.set(k,(counts.get(k)||0)+1)
 const level=Math.max(...counts.values()),masters=members.filter(x=>x.master)
 const cancelOnLoss=masters.filter(x=>x.master!==true&&members.some(y=>y!==x&&y.tags.includes(x.master))).map(x=>x.id)
 if(/Monitor leaves/i.test(t.note))cancelOnLoss.push(...members.filter(x=>/Monitor/i.test(x.name)).map(x=>x.id))
 const converted=masters.length?members.filter(x=>x.irregular).map(x=>x.id):[]
 return {...t,level,ids:members.map(x=>x.id),members,shared:[...counts].filter(([k,v])=>v===level&&!k.startsWith('unit:')&&v>1).map(([k])=>k),bonuses:bonuses.slice(0,level),converted,coherencyBonus:masters.length&&members.every(x=>x.reg)?2:0,cancelOnLoss:[...new Set(cancelOnLoss)]}
}
export function enumerate(models,chart,free=false){
 const wild=chart.teams.filter(t=>/^wildcards?$/i.test(t.name.trim())).flatMap(t=>t.units),out=[],seen=new Set()
 for(const t of chart.teams.filter(t=>t.type.length)){
 const note=[t.obs,...(t.notes||[])].filter(Boolean).join(' '),exempt=/does not count toward/i.test(note)
 const rows=t.units.concat(/no wildcards/i.test(note)?[]:wild)
 const pool=models.filter(m=>!blocked(m,models)).map(m=>[m,rows.filter(r=>eligible(m,r))]).filter(x=>x[1].length)
 function visit(start,picks){
 const n=picks.length,rs=picks.map(x=>x[1])
 if(n>=2&&rows.every(r=>rs.filter(x=>x===r).length>=(r.min||0))&&rs.some(r=>t.units.includes(r))&&(!t.units.some(r=>r.required)||rs.some(r=>t.units.includes(r)&&r.required))){
 for(const type of t.type)if(sizes[type]?.includes(n)&&(exempt||chart.spec[type]>0)){
 const members=picks.map(([m,r])=>{
 const master=m.skills.find(s=>/^FT Master\b/i.test(s)),suffix=master?.slice(9).replace(/[()]/g,'').trim()
 return {id:m.id,name:m.unitName,row:label(r),wildcard:!t.units.includes(r),tags:tags(r,m),reg:m.reg,irregular:m.orders.includes('IRREGULAR'),master:master?(suffix?tag(suffix):true):false,number2:m.has(/Number 2/i)}
 })
 const team=describe({name:t.name,type,note,exempt},members)
 const key=JSON.stringify([team.name,type,team.ids,members.map(m=>m.tags)])
 if(!seen.has(key)){out.push(team);seen.add(key)}
 }}
 if(n===5)return
 for(let i=start;i<pool.length;i++){
 const [m,choices]=pool[i]
 if(!free&&n&&picks[0][0].group!==m.group)continue
 for(const r of choices)if(rs.filter(x=>x===r).length<(r.max??5))visit(i+1,[...picks,[m,r]])
 }}
 visit(0,[])
 }
 return out
}
export function surviving(t,removed,leaderId=null){
 const left=t.members.filter(m=>!removed.includes(m.id))
 if(left.length<2||t.cancelOnLoss.some(id=>removed.includes(id)))return null
 if(t.ids.includes(leaderId)&&removed.includes(leaderId)&&!left.some(m=>m.number2))return null
 return describe({name:t.name,type:t.type,exempt:t.exempt,note:t.note,continuing:true},left)
}
export function configurations(teams,chart,apply){
 function solve(start,used,selected){
 apply(selected)
 for(let i=start;i<teams.length;i++){
 const t=teams[i]
 if((!t.exempt&&selected.filter(x=>!x.exempt&&x.type===t.type).length>=chart.spec[t.type])||t.ids.some(id=>used.has(id)))continue
 solve(i+1,new Set([...used,...t.ids]),[...selected,t])
 }}
 solve(0,new Set(),[])
}
// Preserve controller groups and keep a 10-order-generating-trooper limit.
export function regroup(ms,teams){
 const regular=m=>m.reg||teams.some(t=>t.converted.includes(m.id))
 const blocks=ms.map(m=>[m])
 function merge(ids){
 const parts=blocks.filter(b=>b.some(m=>ids.includes(m.id)))
 if(parts.length<2)return
 for(const b of parts.slice(1)){parts[0].push(...b);blocks.splice(blocks.indexOf(b),1)}
 }
 for(const t of teams)merge(t.ids)
 for(const m of ms)if(m.parent)merge([m.id,m.parent])
 let dp=new Map([['0/0',{size:0,reg:0,moves:[],group1:[]}]])
 for(const b of blocks){
 const next=new Map()
 for(const v of dp.values())for(const g of [1,2]){
 const size=v.size+(g===1?b.filter(m=>!m.peripheral).length:0),reg=v.reg+(g===1?b.filter(regular).length:0)
 if(size>10)continue
 const moves=v.moves.concat(b.filter(m=>m.group!==g).map(m=>m.id)),key=size+'/'+reg
 if(!next.has(key)||next.get(key).moves.length>moves.length)next.set(key,{size,reg,moves,group1:g===1?v.group1.concat(b.map(m=>m.id)):v.group1})
 }
 dp=next
 }
 const total=ms.filter(m=>!m.peripheral).length,R=ms.filter(regular).length
 return [...dp.values()].filter(v=>total-v.size<=10).sort((a,b)=>balance(b.reg,R-b.reg)-balance(a.reg,R-a.reg)||a.moves.length-b.moves.length)[0]
}
export function balance(a,b){return Math.min(2,Math.max(a,b)/4.5)+Math.min(1,Math.min(a,b)/4)}
