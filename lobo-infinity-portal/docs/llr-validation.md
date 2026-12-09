# LLH capability and private validation

The list-analysis response shows LLR 7.2, global gunfighter positions, objective coverage and missing cards, vision tools, and deployment. Detail buttons describe selected teams, order groups, loss sensitivity and mission fit. Global rank counts benchmark states with a higher rating plus one, so ties share a position. Archived inputs can differ from current Army. The current legality banner remains authoritative for that render. TTS exports in other commands are unchanged.

## Private study

Use the existing two-player LLH game exchange before playing. Joining or completing the legacy ready step scores the locked lists against the most recently computed Portal Elo projection. The worker stores Model D, model hash, component scores, benchmark timestamp, modeled rules and Army versions, Elo snapshot provenance and two expectations inside the existing private Railway exchange file. That file and its backups must stay private. The ordinary player views deliberately select only their existing fields. No study data is added to public snapshots, Elo, roles or list responses.

Only accepted matching receipts submitted after locking can score. The worker waits for the corresponding published game ID and the same players in the Elo feed, which can lag acceptance. Draws contribute half a point to squared error and are excluded from accuracy. Tied expectations earn half credit. Faction rows count each game once for each participating faction. Skill bins use the absolute pregame Elo gap. Reviews are stored at 50-game intervals. Predictions are never backfilled. A lock timestamp does not prove the game had not already begun.

Use /ratings validation in the Lobo server. This private attachment is available to the guild owner with Manage Server permission. To designate another commissioner set LLR_COMMISSIONER_ID to their Discord user ID. Manage Server permission is still required. The dashboard displays aggregate metrics only. No prediction or observed result is sent automatically to a channel.

Limits include the archived profile catalog, unresolved custom modifiers, 290–300 point range, group/order constraints and calculation timeouts. Unsupported submissions receive no competitive estimate. Result-only forms do not create a prediction. The ledger is a single-writer atomic file. Do not horizontally scale without changing persistence. Corrected and withdrawn outcomes retain private revisions and rebuild affected checkpoints. Do not overwrite a locked prediction. The frozen model uses the eight component scales in the order recorded in frozen.json. No automatic retraining is enabled.

Run node scripts/llr-validation-check.mjs and the regression commands in Dockerfile.bot. The test uses temporary synthetic exchanges and never contacts a live player.

## Phase 7.4

A local Elo computation expires after three minutes. A Portal cutoff older than 24 hours suspends new predictions. The authenticated worker requests a publication with an empty snapshot array at most once per six hours per process. A successful comparison against identical data can verify the same immutable pointer. Retain both the pointer cutoff and the confirmation time. This operation does not approve queued submissions.

Check game dates against the lock and accepted receipt in Eastern time. Check an explicit start instant when available. Same-day dates alone cannot prove a pregame lock. The dashboard denominator is locked exchanges, including failed predictions. It excludes games played outside the exchange. Predictions remain private.

Team-Ops profiles use the existing submitted-profile benchmark and selected upgrade labels. The optional season17 flag is exclusively for historical replay of the seasonal Sāchā profile. Never infer present eligibility from a replay. In the December 9 replay, 264 of 272 individual lists matched the archived capability scores, with 128 complete pairs. Three malformed inputs, three roster checks and two profiles outside the selected season remained excluded. These counts measure coverage only.

## Discord list overview

Active and reactive leaders use independent global benchmark percentiles rounded up to a whole top percentage. Exact positions count higher-rated states plus one. Each candidate must have an available same-group Fireteam at level 2 or above for a linked comparison in the modeled opening. Alternate combinations need not be simultaneously available. The calculated Capability and Model D weights are unchanged.

The experimental readiness screen gives equal weight to four indicators for each of twelve opponents. Component indicators use the achieved share of their maximum. Equipment and skill indicators saturate at the target number of providers in bot/llr/overview.mjs. Scores of 75 or more display as favorable, 55 through 74 as balanced, and lower scores as challenging. These bands have no empirical win-rate interpretation. Mission fit and readiness are separate from private competitive validation.
