# Portal LLH workspace

The Portal is a preparation desk; Discord remains the game conversation and notification channel. The home page and player tools navigation now link to:

* Army Lab: verified-account Analyze/Build, random legal rosters, identification sheets, TTS exports, and Stress Test. List codes sit in memory only. ID sheets require a separate explicit disclosure consent: the existing identification renderer sends the code to Infinity Data to obtain cards and miniature art. TTS export decodes locally and fetches only public faction/unit metadata. Downloads are bounded below the Vercel response ceiling; use Discord for files that exceed that limit.
* Combat Lab: deterministic matchups, Calculator links, stress fixture and existing LLH exact-profile ARO counters, including optional army and range.
* Scouting: same public-only scouting, ratings, aggregate benchmarks and matchup practice. No private lists.
* Rules & Missions: existing rules desk/AI gate, source display, MissionGeist edition lookup and direct references, Portal mission/map/event links.
* Game workspace: recurring availability and one-off requests, private list exchange create/join/status/resend/cancel, and existing event registration/status links. It runs the same authenticated Discord command handlers, using the signed Portal session as the sole identity source and the Lobo guild supplied by the worker. The browser cannot change guild, user or permissions fields, and the shared list-exchange store controls lock and release. Published scheduling notes are labelled; find-game posting and exchange mutations require explicit confirmation.
* Commissioner → System & Recovery → LLH administration: original Portal Commissioner gate plus signed, verified Discord Commissioner identity on the worker for ratings sync/link, inventory and incorrect-answer report downloads. No public secret or private report is in the frontend. Cache metrics become available when the separate persistent-cache branch is merged.

New operations use the existing private, no-store, origin-checked /api/llh transport. No preview-to-production bypass is introduced. The signed Discord OAuth callback only accepts a fixed list of internal tool paths and uses identify-only scope for tools. Deployment requires the updated worker and Portal frontend together; the production-only proxy makes the ordinary preview visual-only for worker-backed actions. No changes to Discord command registration, roles, the list exchange store, or player identities are made by this branch.

## Local verification
* node scripts/portal-workspace-check.mjs (real fixture-based random/TTS/counters engines, actual private list exchange and scheduling handler using synthetic users, authorization/consent/OAuth checks; included in worker Dockerfile).
* CHROMIUM_PATH=/path/to/chromium node scripts/portal-workspace-browser-check.mjs (actual desktop/mobile routes with synthetic HTTP responses, no production traffic).
* npm run test:combat-lab and test:combat-lab:browser for existing calculations.
* node scripts/matchmaking-command-check.mjs, npm run test:list-exchange, TypeScript build.

ID renderer delivery and live Discord OAuth/availability/confirmation require a real signed verified user and worker configuration at rollout, not live production writes from this isolated test.
