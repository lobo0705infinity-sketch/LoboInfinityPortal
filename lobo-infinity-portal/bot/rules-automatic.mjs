// Read skill types from the rules corpus. A declaration and an effect can
// have different permissions, even when the player uses the same verb.
const normalize=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
const indices=new WeakMap()
function autoIndex(chunks){
  if(indices.has(chunks))return indices.get(chunks)
  const index=new Map()
  for(const chunk of chunks){
    if(chunk.sourceId!=='infinity-rules-n5.3')continue
    for(const match of chunk.text.matchAll(/^([A-Z][A-Z ()!0-9+/'’:-]+)\s*\n[ \t]*AUTOMATIC SKILL\b/gm)){
      const name=normalize(match[1])
      if(name.length<4)continue
      const old=index.get(name)
      if(!old||normalize(chunk.canonicalTerm)===name)index.set(name,chunk)
    }
  }
  indices.set(chunks,index)
  return index
}
const guidance='Classify the relevant skill or equipment by its actual rule. For an Automatic Skill, separate (1) declaring an Order skill or ARO, (2) announcing, choosing or applying the effect at its trigger. A list of permitted declarations only governs (1). Do not infer that a passive or optional effect is prohibited just because it is absent from that list. Independently test timing, trigger, explicit prohibitions, loss or cancellation of skills, state effects, and any action required to trigger it. Preserve restrictions on follow-up actions. Never assume all automatic effects are available.'
export function withAutomaticRules(corpus,question){
  if(!corpus?.chunks?.length||corpus.automaticContext)return corpus
  const q=' '+normalize(question).replace(/\bnwi\b/g,'no wound incapacitation').replace(/\bnbw\b/g,'natural born warrior')+' '
  const picked=[...autoIndex(corpus.chunks)].filter(([term])=>q.includes(' '+term+' '))
  const general=/\bautomatic skills?\b/i.test(question)
  if(!picked.length&&!general)return corpus
  const clause={sourceId:'infinity-rules-n5.3',scope:'core',headings:['Automatic Skills'],section:'Automatic Skills',
    exampleUrl:'https://infinitythewiki.com/Skills_and_Equipment_in_Infinity',
    text:'Automatic Skills require neither expenditure of an Order or ARO nor a roll to use. Check each skill for its own requirements and timing.'}
  const context={evidence:[clause,...picked.map(([,c])=>c)],names:picked.map(([name])=>name)}
  return {...corpus,automaticContext:context,chunks:corpus.chunks.concat(clause)}
}
export const automaticPolicy=guidance
export function automaticScope(context,question){
  if(!context)return ''
  const mixed=/\b(declare|declaraciones|declarar|aro|engaged|immobilized|only declare)\b/i.test(question)
  return '\n'+guidance+(mixed?' The player may say "declare" informally. Lead with whether the actual effect can be used if eligible. Explicitly explain both the practical outcome and whether an Order or ARO is declared. A bare denial about declaration leaves the question unanswered. Give the trigger, timing and remaining limitations in the visible answer.':'')
}
export function missesAutomaticEffect(context,question,result){
  if(!context||!/\b(declar\w+|engaged|immobili[sz]ed|aro)\b/i.test(question))return false
  const text=result?.answer||''
  if(!/^no\b/i.test(text)||!/\b(?:declar\w+|aro)\b/i.test(text))return false
  // If a negative answer only addresses declaration, ask for an independent
  // effect check. A genuine skill-specific prohibition can still produce No.
  return !/\b(?:can still|may still|may nevertheless|still (?:may|can|appl\w+|work\w+)|can use|may use|can turn|may turn|can be used|may be used|still usable|can apply|may apply|can choose|may choose|may rotate|can rotate|remains? (?:available|active)|takes? effect|can benefit|applies automatically|cannot use|cannot benefit|does not apply|cancel\w*|disabled|loses?|requires? (?:an?|the)|fails? (?:its|the)|requirements? (?:are|is) not)\b/i.test(text)
}

export function clarifyAutomatic(context,question,scoped){
  if(!context||!/\b(?:declare|declaring|declared|declaration|engaged|automatic skills?)\b/i.test(question))return scoped
  const terms=context.names.length?context.names.join(', '):'the automatic effect'
  return scoped+'\nClarification of the player’s intent for '+terms+': evaluate USE of the automatic effect. If "declare" is being used loosely for an automatic skill, the primary question is: Can an otherwise eligible trooper still benefit from this effect in the stated circumstances? Classify the binary verdict by that practical outcome. Then distinguish the technical question of whether an Order or ARO is spent. If only the scope of a declaration restriction is at issue, keep all independent prerequisites satisfied and list them in the answer. If the question specifically asks about spending an Order or ARO, answer that separately. Include a requirement check identifying what the restriction actually governs, and a separate one for the effect. If an effect is unavailable, cite a specific condition blocking it.'
}
