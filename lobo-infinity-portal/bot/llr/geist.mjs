// Heuristic deployment credit, not a distance or a legality check.
export const edition='Geist S18 · 2026-12-10'
export function stagingLimit(name){
 if(name.startsWith('double bind '))return .5
 if(name==='crossing lines')return 0
 if(name==='critical intervention')return .75 // both roles during search
 return ['b pong','corporate appropriation','critical intervention attack','double bind','neutralization'].includes(name)?.5:1
}
