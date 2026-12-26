type TestContext = { authorizedContext:boolean; testOnly:boolean; actorId:string; authenticated:boolean; trustedFormTrigger:boolean; formIdentityVerified:boolean }
type TestOutcome = { accepted:boolean;writePerformed:boolean;fixtureId:string;roundId:string;submissionKey:string;source:string;makeup:boolean;testOnly:boolean }
export function previewArrangeRequest(draw:unknown, request:Record<string,unknown>, context:TestContext):TestOutcome
export function previewPortalLeagueResult(draw:unknown, request:Record<string,unknown>, context:TestContext):TestOutcome
export function previewGoogleFormImport(draw:unknown, request:Record<string,unknown>, context:TestContext):TestOutcome
