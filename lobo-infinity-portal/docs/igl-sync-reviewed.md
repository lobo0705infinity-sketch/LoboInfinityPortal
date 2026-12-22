# Reviewed IGL snapshot importer and privacy gates

This branch is a **disabled-by-default pilot** based on #122. It does not scrape or call an undocumented CorvuSphere API, send DMs, or write official results. On Dec 22 the official public January 2027 event offered registration, 48 players with zero matches/scores, and six scheduled rounds; the first round had no pairings. No machine-readable official feed/contract has been established. Do not enable automated network retrieval until IGL/Corvus Belli confirms an allowed read-only feed and schema.

The operator/approved feed adapter supplies a **reviewed normalized export** (not a declared CorvuSphere wire schema) and separate verified identity registry, both kept outside Git and public storage. No army codes, factions, or private results are needed. Match pairing requires exact official player ID and exact verified handle; no guessed/fuzzy identity. Byes, closed/non-current/expired matches, and pairs lacking both verified mappings cannot enable scheduling/reporting. Use a new stable official match ID when pairings change.

Example fictional registration snapshot:
```json
{"event":"61fd4ac6-654d-45d5-b66d-2a1d6655df21","updated":"2027-01-11T00:00:00Z","observedAt":"2027-01-11T00:01:00Z","status":"registration","currentRound":0,"standings":[{"playerId":"fictionalA","player":"Example A","rank":null,"games":0,"tp":0,"op":0,"vp":0}],"matches":[]}
```
Use a fresh actual UTC source version (updated) and verified observation time (observedAt), not invented timestamps, when applying. Status is registration/running/finished/cancelled. For current playable matches, add {id,round,open,bye,deadline,playerIds}; bye=true requires exactly one playerId, otherwise exactly two. No pairings may be open unless status=running. The private registry is an array of {playerId,player,discord,verified:true}; IDs are stable source IDs, Discord IDs only from validated private mappings.

Run on a single private worker/volume (no network input):
```sh
node scripts/igl-sync-reviewed.mjs --source /private/reviewed-export.json --registry /private/verified-identity-map.json
# After validating the dry-run counts, the authorized operator may apply:
node scripts/igl-sync-reviewed.mjs --source /private/reviewed-export.json --registry /private/verified-identity-map.json --apply
node scripts/igl-private-check.mjs
node scripts/igl-sync-check.mjs
```
The apply command writes only the normalized allowlisted standings and eligible pairings to igl-2027.json (0600, atomic replace). It rejects invalid, stale and same-version conflicting snapshots and keeps the last good file on errors. It prints counts only. An identical, freshly re-observed source may refresh the verified observation time. Keep any worker scheduler as a separate approved operation once the official source exists. The report path fails closed on snapshots older than 30 minutes, absent timestamps, non-running status, closed matches and deadlines; standings keep their dated snapshot. Existing manual unversioned snapshots intentionally cannot accept reports.

The public Vercel proxy projects only explicitly allowed response fields; worker projection excludes Discord IDs and raw fields. Sealed reports live only in the private IGL directory on the volume and are never read by the sync, public standings, general stats or exports. Both canonical source discovery (before list resolution) and the Army Intelligence refresh source guard refuse known IGL UUID, labels and private flags regardless of event status. No date, round or event completion releases lists; a separate explicitly reviewed release after final closure is required. Do NOT copy sealed reports into general Form Responses, Army Lists, canonical analytics, profile registry or public snapshot pipelines: those are not the IGL storage path and their normal sharing rules differ. General pipeline ingestion verification and live two-player testing remain required before enabling the pilot.

These checks use fictional data only. No actual reports, codes, registry rows, registrations, pairings, or credentials are added to Git.
