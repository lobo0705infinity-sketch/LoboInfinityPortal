import {EVENT_ID,resolveFixture} from './season2-core.mjs';

/*
 * Local preview/test entry adapters. Never call Live Apps Script, forms or APIs.
 * Context is supplied by the trusted fixture harness; do not construct it from
 * caller-supplied request bodies in a deployment adapter.
 */
const str=v=>String(v??'').trim();
const norm=v=>str(v).toLowerCase();
const assert=(ok,msg)=>{if(!ok)throw new Error(msg);};
function resolvePublicIdentity(draw, value, aliases={}) {
  const key=norm(value);
  assert(key,'Player identity is required.');
  // Real adapter must obtain canonical IDs from the existing validated identity
  // graph, not the draft display-name fallback used solely for local simulation.
  const hits=draw.players.filter(p=>norm(p.id)===key || norm(p.name)===key || (aliases[p.id]||[]).some(x=>norm(x)===key));
  assert(hits.length===1,'Unknown or ambiguous player identity.');
  return hits[0].id;
}
function resolveRoundOption(items,value,label) {
  const matches=items.filter(m=>norm(m.id)===norm(value)||norm(m.name)===norm(value));
  assert(matches.length===1,label+' is not an unambiguous approved option.');
  return matches[0].id;
}
function commonRequest(draw, raw, ctx, mapping, mode) {
  assert(ctx && ctx.testOnly===true && ctx.authorizedContext===true,'Isolated test context required.');
  const playerId=resolvePublicIdentity(draw,raw[mapping.player],ctx.aliases);
  const opponentId=resolvePublicIdentity(draw,raw[mapping.opponent],ctx.aliases);
  const pair=draw.fixtures.find(f=>f.kind==='match'&&[f.playerA,f.playerB].includes(playerId)&&[f.playerA,f.playerB].includes(opponentId));
  assert(playerId!==opponentId&&pair,'No scheduled fixture for these players.');
  const r=draw.rounds.find(x=>x.id===pair.roundId);
  const req={
    eventId:str(raw.eventId),drawVersion:str(raw.drawVersion),playerId,opponentId,
    fixtureId:str(raw.fixtureId||raw.matchId),roundId:str(raw.roundId),
    [mode==='report'?'playedDate':'proposedDate']:str(raw[mapping.date])
  };
  if(mode==='report') {
    req.missionId=resolveRoundOption(r.missions,raw[mapping.mission],'Mission');
    req.mapId=resolveRoundOption(r.maps,raw[mapping.map],'Workshop map');
  }
  return req;
}
function localFixtureAction(draw,raw,ctx,source,mapping,mode,ledger) {
  const req=commonRequest(draw,raw,ctx,mapping,mode);
  const outcome=resolveFixture(draw,req,mode,ctx);
  if(ledger && ledger.has(outcome.submissionKey)) throw new Error('Match already reported in isolated ledger.');
  return {...outcome,source,accepted:true,writePerformed:false};
}
function previewPortalLeagueResult(draw,params,ctx,ledger) {
  assert(ctx.authenticated===true,'Portal sign-in is required.');
  return localFixtureAction(draw,params,ctx,'portal',{player:'player',opponent:'opponent',date:'playedDate',mission:'mission',map:'mapSlug'},'report',ledger);
}
function previewGoogleFormImport(draw,submission,ctx,ledger) {
  // Trigger authority is not submitter identity. In the absence of identity proof
  // a real deployment must reject/hold for commissioner review, not trust a label.
  assert(ctx.trustedFormTrigger===true,'Trusted League form trigger is required.');
  assert(ctx.formIdentityVerified===true||ctx.commissionerOverride===true,'Form submission has no verified participant identity; review required.');
  return localFixtureAction(draw,submission,ctx,'google-form',{player:'player',opponent:'opponent',date:'playedDate',mission:'mission',map:'mapSlug'},'report',ledger);
}
function previewArrangeRequest(draw,params,ctx,ledger) {
  assert(ctx.authenticated===true,'Portal sign-in is required.');
  // Derive sender from trusted auth context; never accept the form's sender.
  const player=ctx.actorId;
  return localFixtureAction(draw,{...params,player},ctx,'arrange',{player:'player',opponent:'opponent',date:'proposedDate'},'arrange',ledger);
}
export {resolvePublicIdentity,previewPortalLeagueResult,previewGoogleFormImport,previewArrangeRequest};
