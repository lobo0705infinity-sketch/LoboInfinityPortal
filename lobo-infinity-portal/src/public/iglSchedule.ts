export const rounds=[
  ['Battleground','Jan 11','20270111'],['Double Bind','Jan 21','20270121'],
  ['The Dig','Jan 31','20270131'],['Superiority','Feb 10','20270210'],
  ['Corporate Appropriation','Feb 20','20270220'],['Data Harvest','Mar 2','20270302'],
]
export const iglStarts=rounds.map(([mission,,date],index)=>({
 name:'IGL round '+(index+1)+' opens - '+mission,
 date:date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6)
}))
