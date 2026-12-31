# Workshop map releases

## Active inventory

Build R40 changes from the current approved catalog and `keys.txt`. Both
describe the same 132 active setups. The Workshop menu also lists separately
managed additions. For a full Workshop update, include those via their own
release process. Check the live menu and additions manifest for their IDs.

The 14 IDs in `retired-top40.json` identify retired tournament copies. Keep
them out of release plans, rebuilds, installer manifests and payload checks.
Their regular counterparts remain active. The older R46 fixture still
contains the original files. The controls suite selects active IDs before
opening any bags. Archived files and old installer lists are not update
inventories.

Use the Workshop map releases action on main. The two inputs are an immutable public staging commit in this repository and a JSON object containing each approved GUID and the SHA-256 of its original staged bytes. Keep the staging commit reachable and retain public asset URLs. Never update the production catalog manually. A single run can update one or all existing GUIDs. New maps, renames and changes to the control standard require a separate review.

For a full reviewed release, the checksums field also accepts `sha256:<digest>`
of the exact bytes of `tools/map-release/reviewed-r46-spec.json` at the workflow
commit. Compare the reviewed file with freshly computed source checksums before
dispatch. This short input keeps all 132 active maps in one publication. Both jobs
verify the file digest and complete inventory before the same per-map checks.
Keep using inline JSON for subsets and for other checksum files.

Stage complete UTF-8 Bag objects at r40/GUID.json. Do not supply a save wrapper. Use a separate guarded asset branch with Vercel disabled as specified in AGENTS.md. Keep the tested source files byte-identical. Compute the input from those files with the following command.

    python3 -c 'import hashlib,json,pathlib,sys;print(json.dumps({p.stem:hashlib.sha256(p.read_bytes()).hexdigest() for p in map(pathlib.Path,sys.argv[1:])}))' r40/8100c6.json r40/be7400.json

Run the canonical controls checks in tts-map-controls-standard/STANDARD.md before approval. The read-only preflight runs simulated button tests, including the selected map's controls, order panel placement and launcher placement, and verifies the current Army release. Never use the publisher to execute unreviewed code. Visually check terrain, asset access from another computer, physics and sight lines in TTS. Verify the selected missions, both seats, original geometry and unchanged variants.

The publisher rechecks the checksums, existing pinned payloads, inventory and deployment guard, then updates the catalog, approved copy and previous snapshot together. The catalog is authoritative. Files at the branch tip may be historical. Always start with the immutable commit named by the current entry. On failed postflight it points the affected entries back to prior payloads under higher revisions. If GitHub is unavailable or concurrent writes prevent recovery, inspect the run and compare the pinned catalog to previous.json before attempting another promotion. Stale public branch URLs issue warnings. Cache refresh may take time.

The asset branch guards catalog edits and deletions on push. A scheduled job on main retries twice an hour. Both compare to approved.json. Changes can be visible before repair. Simultaneous changes to both copies and disabled Actions are outside this guard. Workflow publication uses skip-ci commits and performs its own postflight. These safeguards cover the R40 auto-updating Workshop maps; they do not alter standalone historical exports, Steam installers, or Army data.

## Compatibility and shared tools (December 2026)

Before staging, serialize the complete Bag with ASCII-safe JSON (JSON escapes, not
replacement characters). The installed Workshop wrapper checks Lua string
length against the catalog's UTF-8 byte count; TTS MoonSharp counts UTF-16 units.
ASCII-only transport makes both counts identical without altering decoded text.
The candidate gate rejects non-ASCII transport, noncanonical panel/launcher
scripts, missing periodic reconciliation, and direct duplicate map tools. Old
pinned files remain readable for recovery until migration. The checked-in R10
panel and the current canonical Army launcher are the approved shared tools.
Map-scoped launchers and panels must not be packed as additional objects.

Run `python tools/map-release/normalize.py input-dir output-dir` on the current
immutable approved Bags to migrate the previous standard. Re-run on already
normalized files to verify idempotence. The migration retains all non-tool
objects and Stage placements, removing only verified tagged duplicate tools and
their matching Stage markers. Active spawner objects, held launchers, and an
in-progress Army download are protected. The shared HUD owner wins equal-version
ties. A replacement must initialize before removing outdated tools. The order
panel's per-map epoch is preserved. The First Ruin's incompatible embedded UI
broker is separately restored from the checked-in standard.

The publisher runs the strict candidate gate both before simulation and before
publication; its test suite covers repeated loads, duplicate old/current tools,
held objects, active download leases, an overlapping map change, and failed
spawn retries. After guarded staging, verify actual TTS host and guest from
fresh and disposable existing-table saves, including the latest pinned map
revision (not an original fallback) and exactly one panel plus one launcher per
seat. Do not overwrite the live Workshop or an active save as part of testing.


## R46 control checks

For the full R46 collection, supply the directory of 132 active raw Bag files and
their trusted SHA-256 mapping. The existing save and ZIP checks continue to
use the historical format.

    python tts-map-controls-standard/validate_release.py r40 --checksums checksums.json
    python tools/map-release/test_order_panel.py
    python tools/map-release/test_reconcile.py
    python tools/map-release/test_launcher_transition.py

The collection check pins the upgraded broker for each map, verifies the
canonical R10 order panel, both current Army launchers and the shared
reconciliation and mounting logic, and compiles the Lua. Existing accented
names must stay on their exact reviewed object lines. A change to a broker
or those labels needs a corresponding review. The Workshop release workflow
still runs the actual button tests for all selected maps before publication.

## T81 recording support

The shared map controls and broker retain the R46 contract. Replay-enabled
bags also carry the exact T81 order panel, Blue and Red R45 adapters and
tool reconciliation code under `replay-t81/`. The launcher verifies the
current Army release first, then adds seat-specific recording hooks to
the in-memory payload. Both seats must use the same release. Each map
controller provides its exact six-character bag ID for save and resume.

The candidate check accepts only complete, matching sets. Older tooling
remains readable for recovery and archived variants. The publisher refuses
to replace a recording map with a non-recording bag during promotion.
The HUD and recording panel handle markers and Fireteams together. Keep
the duplicate mat listeners out of recording bags.

Run `python tools/map-release/test_reconcile.py` for both sets, including
failed replacements, existing recordings, seat mismatches and lease checks.
After deployment the host can use `!rec start` and `!rec stop`, then save
to a new slot and open the host JSON in T80. Keep that file private because
it can contain both players' hidden information.
