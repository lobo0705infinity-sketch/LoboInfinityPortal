# LLH approved rulings

## Publish a public benchmark

Only generic, reviewed public questions, answers and official citations belong in the public branch. Keep player data and server-specific rulings in the owner-only Discord review workflow.

1. Read branch `llh-live-rulings` at its current HEAD. Edit only `lobo-infinity-portal/data/infinity-rules/live-approved.json` on that branch. Never merge it into main.
2. Append one event to the existing schema 1 events array. Use the next consecutive revision. Supply explicit question variants, including any different conditions that genuinely have the same answer. Case, spaces and trailing periods or question marks already normalize. Numbers, signs and negation are significant.
3. Commit with [skip ci] and update the branch by fast-forward against the head you read. On conflict read again. Never overwrite history. The bot checks every eight seconds. Read Railway logs for LLH_LIVE, matching the revision and SHA-256 of the published bytes. Verify that the running deployment ID is unchanged. Measure from the ref update to the worker activation timestamp. Allow 30 seconds before diagnosing a delayed publication.
4. Use the same id with previous set to its last revision for a correction. Retain all existing question aliases. For an exact collision with a bundled question, list all intentionally superseded family IDs in supersedes. This only changes the specific matching text. To undo, append a new revision restoring the prior approved text, or withdraw the live entry to fall back to the bundled rules. Never delete historical records.

```json
{"revision":1,"id":"live-example","action":"approve","rules":"5.3","scope":"CORE","questions":["Example question?"],"answer":"No. Replace with reviewed reasoning.","conclusion":"NO","citations":[{"sourceId":"infinity-rules-n5.3","section":"Traits","url":"https://infinitythewiki.com/Traits"}]}
```

Use CORE for general rules, ITS18 for ITS-only decisions with an its-season-18 source. Valid conclusions are YES, NO, DEPENDS and EXPLANATORY. Use infinity-faq-n5-v0.1 for the FAQ. Withdrawal example follows.

```json
{"revision":2,"action":"withdraw","id":"live-example","previous":1}
```

## Operational safeguards

Commissioner approvals retain server and ITS boundaries. They and explicit local tournament rulings take priority over public live entries. Live entries precede the packaged benchmark, generated answers, pending reports and AI caches. The worker preflights new entries against the real retrieval path and Discord formatter with no AI or Discord send. Failure leaves the active map intact. Restore uses the atomic volume copy in rules-v1/live. An empty or rewritten history is rejected while the volume copy is intact. Logs include counts and checksums only. LLH_BASE and LLH_APPROVALS report packaged and private record counts at startup.

If a release fails, check LLH_LIVE rejected and retained revision. Repair only the never-activated suffix while preserving every event already accepted. If the remote feed is unavailable, Discord owner review still works. The 30-second target assumes a running worker and reachable current GitHub content. Reassess source versions on rules or ITS changes. Public branch write access grants public adjudication authority.
