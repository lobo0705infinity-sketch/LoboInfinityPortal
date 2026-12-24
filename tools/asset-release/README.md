# Guarded TTS asset branch publisher

This is the staging entry point for **new asset-only branches**. It does not publish an Army Spawner or Workshop map release, update any active manifest, or change application deployment rules. Follow the existing production publishers after staging.

## A. GitHub Git-data API / Actions

Upload the asset-only blobs, tree and commit to GitHub **without creating a branch ref**. Use the [Guarded TTS asset branch publisher](../../.github/workflows/guarded-asset-publisher.yml) action on main. Supply the detached 40-character commit SHA and exact new branch; the default (publish=false) inspects the whole tree without writing. Once the asset-only contents are approved, dispatch with publish=true. The action returns the immutable guarded commit SHA to use in the ordinary Army / Workshop publication workflow or raw asset URL.

Equivalent command in an authorized GitHub CLI session:

    python3 tools/asset-release/stage_new_asset_ref.py COMMIT EXACT_NEW_BRANCH
    # Publish, after verifying the tree and intended public asset contents:
    python3 tools/asset-release/stage_new_asset_ref.py COMMIT EXACT_NEW_BRANCH --publish

The tool refuses existing refs, app files, unrecognized file types/modes, truncated trees, and incompatible Vercel configs. A guard inherited from a different asset branch is replaced only if it is a recognized exact guard. It constructs a detached guarded commit, verifies all non-guard blob paths and SHAs and the exact branch guard, then creates a ref atomically using GitHub POST /git/refs. It never updates an existing ref or force-pushes. If creation or readback is interrupted, inspect the destination before retrying.

## B. Local Git uploads

From a local Git checkout containing a committed, asset-only tree, use the same validator/guard builder, without making a branch or touching the working tree:

    python3 /path/to/main-checkout/tools/asset-release/stage_new_asset_ref.py COMMIT EXACT_NEW_BRANCH --prepare-local

Use the returned guarded commit SHA (not the original) for the initial ordinary, non-force push after checking the exact remote branch does not exist. For an API upload, prefer A, where new-ref creation atomically rejects an existing ref. If the local assets are large, use the normal authorized Git transport; do not make an unguarded remote branch simply to upload the commit.

## Existing refs and limits

For subsequent updates preserve the existing exact guard; inspect the full intended asset-only tree and compare content hashes. Do not repoint or overwrite existing public assets or use this new-ref command for old branches. If an old asset-only branch has no guard use the narrow existing-branch repair in AGENTS.md. Never apply the minimal config to legitimate Portal previews or main. No global Vercel settings or branch-name wildcard rules.

The validator is intentionally conservative about payload paths/extensions. If a genuine standalone installer has another format, review and extend the allowlist rather than bypassing it. Approval is still required to make private content public; a validated extension does not prove a file is safe to share.

The helper prevents this error for producers that use it, but cannot intercept arbitrary direct Git/API pushes. Keep the existing backstop monitoring. In particular, a guard on the old branch does not apply to a newly named branch sharing its commit.

## Tests and verified evidence

    python3 -B -m unittest discover -s tools/asset-release -v

Tests cover read-only mode, exact-guard first ref, old guard replacement, exact guard reuse, refusal of application/config/existing ref/changed blobs/truncated tree/main, and local committed asset tree preparation without moving refs or modifying the worktree.

Real R45 fixture: pre-guard commit 592e466afbcab009fc694642f8a7b0cfe1403e48 was based on an unguarded R44 payload. The correction 50d59de8c7bc06fe75b5b398cb56a19c0a3cec45 retained all 13 asset blob hashes and added only the guard.

Equivalent GitHub Git-data sequence tested on isolated synthetic branch assets/first-ref-guard-qa-20261224, first commit c12ac38c0382e036bbbb874827fdb5e55811f505: exact raw proof HTTP 200, no Vercel deployment observed. The live production payload was not touched.
