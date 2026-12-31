# Infinity map releases

All Infinity map setups must use the approved shared Map Controls panel. Before editing or releasing any Infinity map, read `tts-map-controls-standard/STANDARD.md` and preserve every required control. Do not substitute a menu copied from a historical map. The canonical renderer is `tts-map-controls-standard/standard-broker.lua`.

Every map release must pass the canonical-panel validation and actual-button Lua tests described there. This applies to general maps, Top 40 copies, Aurora variants and community archive setups. No Building Floors / Roofs, My View - Floors or Shared Interiors menu controls. All displayed control labels must use plain supported ASCII text.

A terrain or texture update must retain the standard panel, Turn 180 and separate bright DZ / Exclusion color controls. Preserve approved geometry, assets, states and per-map extras. Do not claim Steam publication or live TTS verification from offline tests.


# Asset-only branch publishing (TTS models, textures, map payloads)

All GitHub branches that exist solely to serve raw TTS model, texture, installer, or map payloads must opt out of Vercel deployments **before the first push**. The Portal project root is `lobo-infinity-portal`; a commit message containing `[skip ci]` does not prevent Vercel from cloning a branch, and the ordinary Portal ignore script cannot run when that directory is absent.

**Required staging entry point:** read `tools/asset-release/README.md`. For a new asset-only GitHub/API branch, upload the asset tree and detached commit without creating the ref, then run the **Guarded TTS asset branch publisher** workflow on `main` (or `python3 tools/asset-release/stage_new_asset_ref.py COMMIT EXACT_NEW_BRANCH`, followed by `--publish` after validation). It checks the complete tree, preserves every asset blob and creates the ref only after verifying the exact target guard. For local Git use the same utility with `--prepare-local`; push the returned guarded commit to the verified-absent exact branch using an ordinary non-force push. Do not create a temporary unguarded ref to upload assets. A guard inherited from another branch is not sufficient. Keep the existing guard for subsequent updates, and verify a representative public raw URL and no automatic deployment. These staging steps do not replace the Army or Workshop release gates below.

For each new **asset-only** branch, include the following minimal file in its initial commit at `lobo-infinity-portal/vercel.json` (replace `EXACT-ASSET-BRANCH-NAME` with the actual branch name):

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "git": {
    "deploymentEnabled": {
      "EXACT-ASSET-BRANCH-NAME": false
    }
  },
  "ignoreCommand": "exit 0"
}
```

The exact name matters. Preserve this file on every subsequent asset-only commit; include it when reconstructing a tree from scratch. Do not first push an unguarded branch and add the file later. Before creating or updating a ref, verify the guard matches the ref, the commit has no Portal application code, and that existing public asset locations and contents remain intact.

For a previously published asset-only branch without a guard, add only the above configuration file to that branch, retaining its asset tree and links. Verify no automatic Vercel deployment is created and a representative GitHub-hosted asset still downloads. Do not delete, rename, repoint, or force-push published branches. Do not apply this minimal config or an exit-zero ignore command to main, production, release branches that contain Portal code, or legitimate Portal preview branches. The normal production and preview configuration must remain unchanged. Do not rely on broad branch-name wildcards; inspect the actual branch contents and intended use.

The guard was tested with two commits on an isolated asset-only branch: no Vercel deployment was created and the public GitHub asset downloaded correctly. It is intended to reduce unnecessary builds, not to change asset hosting.

# Army Spawner releases

Use the Army spawner release workflow on main or the equivalent tools/army-release/release.py publish command documented in tools/army-release/README.md. Stage only the four payload parts before promotion. Compute the trusted SHA-256 from the original combined bytes. Never publish a hand-written active manifest. Keep byte and UTF-16 counts, both seat tests, staged forward recovery and postflight checks enabled. Confirm the actual published revision and all four files after promotion. Routine spawner releases do not require republishing maps.

# R40 Workshop map release protection

Use the Workshop map releases workflow on main and follow tools/map-release/README.md for every existing map update. Run the standard controls validation and simulated button tests before release. Stage approved r40/GUID.json files at immutable public commits on guarded asset branches and compute trusted SHA-256 values from the source bytes. Always fetch the old bag from its catalog-pinned commit. Never hand-edit the active or approved catalog. Keep unrelated entries and the Vercel guard intact. Verify the published payloads and guard after publication.

## Workshop inventory for map updates

For “all maps” use the current Workshop menu in `lobo-workshop-menu/menu.json`.
Include the active R40 catalog in `lobo-maps-production/r40/catalog.json`
and separately managed listings in `lobo-workshop-menu/additions.json`.
Verify that these match the menu. Use `tools/map-release/keys.txt` for R40
updates. Exclude the retired Lobo's Top 40 SET copies identified in
`tools/map-release/retired-top40.json` before downloading or processing maps,
including test installers. Keep the regular mission variants.
