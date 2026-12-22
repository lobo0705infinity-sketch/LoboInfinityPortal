// The response snapshot may contain the requester's own list for private
// connected actions. Feedback records are a separate manager-readable store.
export function isPrivateAnalysis(context={}){
  if(context.privateResult===true)return true
  if(context.publicApproved===true)return false
  if(context.command==='inf-list')return true
  if(context.command==='list'){
    // A legacy grouped analysis context may lack a specific privacy flag.
    const input=context.inputs||[]
    return input.some(x=>x.name==='analyse'||x.name==='army-code')
  }
  return false
}
export function stripPrivateFeedback(context={}){
  if(!isPrivateAnalysis(context))return context
  // Whitelist only workflow metadata; no question/list, result, embeds, links,
  // source message URL, text attachment, Army code or raw input is exported.
  const {id,at,command,guildId,requesterId,detail,reportedAt,reporterId}=context
  return {id,at,command,guildId,requesterId,detail,reportedAt,reporterId,privateResult:true,
    inputs:[],output:{redacted:true},...(typeof context.reason==='string'?{reason:stripPrivateReportText(context.reason)}:{})}
}
export function stripPrivateReportText(value){
  return String(value||'').replace(/https?:\/\/\S*(?:army(?:[-_/]|%2F)|armycode|infinitytheuniverse)\S*/gi,'[private link removed]')
    .replace(/\bLLH-[A-F0-9]{16}\b/gi,'[private game code removed]')
    .replace(/\b[A-Za-z0-9+/_-]{40,}={0,2}/g,'[long encoded value removed]')
}
