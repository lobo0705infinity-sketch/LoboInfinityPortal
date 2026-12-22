// Defense in depth: never allow IGL sources into general intelligence. A future
// release must be an independently reviewed explicit process, not a date/round test.
export function isIglEmbargoedSource(source){
  if(!source||source.private||source.isPrivate||String(source.visibility||'').trim().toLowerCase()==='private')return true
  return [source.event,source.eventId,source.eventName,source.eventSlug,source.competitionId,source.sourceEventId,source.sourceEventName,source.sourceType,source.sourceId].some(value=>
    /(?:^|[^a-z])igl(?:[^a-z]|$)|infinity[ -]+global[ -]+league|61fd4ac6-654d-45d5-b66d-2a1d6655df21/i.test(String(value||'')))
}
