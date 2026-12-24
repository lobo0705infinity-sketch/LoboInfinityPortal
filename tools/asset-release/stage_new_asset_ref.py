#!/usr/bin/env python3
"""Create a NEW GitHub TTS asset branch from an already uploaded commit object.
No existing ref is moved. The exact guard is verified BEFORE creating the ref.
Default is read-only preflight; pass --publish when the inspected tree is approved.
"""
import argparse
import json
import os
import tempfile
import re
import subprocess
from pathlib import PurePosixPath
from urllib.parse import quote

REPO = "lobo0705infinity-sketch/LoboInfinityPortal"
GUARD = "lobo-infinity-portal/vercel.json"
SCHEMA = "https://openapi.vercel.sh/vercel.json"
EXTENSIONS = {".obj", ".mtl", ".png", ".jpg", ".jpeg", ".webp", ".glb", ".gltf",
              ".json", ".txt", ".zip", ".dds", ".tga", ".bmp", ".tiff", ".stl",
              ".fbx", ".assetbundle", ".lua", ".pdf", ".csv", ".svg", ".gif"}
APP_NAMES = {"package.json", "package-lock.json", "tsconfig.json", "vercel.json",
             "manifest.json", "composer.json", "deno.json", "deno.lock",
             "npm-shrinkwrap.json", "dockerfile"}
SHA = re.compile(r"^[0-9a-f]{40}$")
BRANCH = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$")

class Refused(Exception):
    pass

def guard(branch):
    return {"$schema": SCHEMA, "git": {"deploymentEnabled": {branch: False}},
            "ignoreCommand": "exit 0"}

def guard_bytes(branch):
    return json.dumps(guard(branch), indent=2) + "\n"

def validate_branch(branch):
    if (not BRANCH.fullmatch(branch) or ".." in branch or "//" in branch or
        branch.endswith(("/", ".", ".lock")) or branch.startswith("refs/") or
        any(x.lower() in {"main", "master", "trunk", "production", "develop"}
            for x in branch.split("/"))):
        raise Refused("Specify a new, explicit staging branch (not an application or production ref).")
    if subprocess.run(["git", "check-ref-format", "refs/heads/" + branch],
                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        raise Refused("Invalid Git ref.")

def is_old_guard(value):
    if not isinstance(value, dict) or set(value) != {"$schema", "git", "ignoreCommand"}:
        return False
    d = value.get("git")
    if value.get("$schema") != SCHEMA or value.get("ignoreCommand") != "exit 0" or not isinstance(d, dict) or set(d) != {"deploymentEnabled"}:
        return False
    e = d["deploymentEnabled"]
    return (isinstance(e, dict) and len(e) == 1 and
            all(isinstance(k, str) and BRANCH.fullmatch(k) and v is False for k, v in e.items()))

def validate_tree(result):
    if result.get("truncated", True):
        raise Refused("Full tree not available; do not guess.")
    blobs = {}
    for row in result["tree"]:
        path, kind, mode = row["path"], row["type"], row["mode"]
        if kind == "tree":
            continue
        if kind != "blob" or mode != "100644" or not SHA.fullmatch(row["sha"]):
            raise Refused("Non-asset Git entry: " + path)
        p = PurePosixPath(path)
        if path != GUARD:
            if (p.is_absolute() or any(x.startswith(".") for x in p.parts) or
                p.name.lower() in APP_NAMES or p.suffix.lower() not in EXTENSIONS or
                (p.parts[0] == "lobo-infinity-portal" and
                 p.parts[:3] != ("lobo-infinity-portal", "public", "assets"))):
                raise Refused("Unrecognized asset or application path: " + path)
        blobs[path] = row["sha"]
    if not any(p != GUARD for p in blobs):
        raise Refused("Empty asset tree.")
    return blobs

def github(method, endpoint, value=None, allow_missing=False):
    cmd = ["gh", "api", "--method", method, endpoint]
    if value is not None:
        cmd.extend(["--input", "-"])
    r = subprocess.run(cmd, input=json.dumps(value) if value is not None else None,
                       text=True, capture_output=True, timeout=120)
    if r.returncode:
        if allow_missing and method == "GET" and "HTTP 404" in r.stderr:
            return None
        raise Refused("GitHub request failed: " + method + " " + endpoint + ". If ref creation was attempted, inspect it before retrying.")
    return json.loads(r.stdout)

def stage(commit, branch, publish=False, api=github):
    validate_branch(branch)
    if not SHA.fullmatch(commit):
        raise Refused("Supply the immutable, already uploaded 40-character commit SHA.")
    root = "repos/" + REPO + "/git/"
    existing = root + "ref/heads/" + quote(branch, safe="")
    if api("GET", existing, allow_missing=True) is not None:
        raise Refused("Target branch already exists; use the separate existing-branch procedure.")
    base = api("GET", root + "commits/" + commit)
    root_tree = base["tree"]["sha"]
    blobs = validate_tree(api("GET", root + "trees/" + root_tree + "?recursive=1"))
    current = None
    if GUARD in blobs:
        import base64
        info = api("GET", root + "blobs/" + blobs[GUARD])
        if info["encoding"] != "base64":
            raise Refused("Guard encoding unknown.")
        try:
            current = json.loads(base64.b64decode(info["content"]))
        except (ValueError, TypeError):
            raise Refused("Existing guard is not valid JSON.")
        if not is_old_guard(current):
            raise Refused("Existing Vercel config is not an exact asset guard; do not replace it.")
    planned = {"branch": branch, "source": commit, "asset_count": len(blobs) - (GUARD in blobs),
               "guard_already_exact": current == guard(branch), "published": False}
    if not publish:
        return planned
    guarded_commit = commit
    if current != guard(branch):
        tree = api("POST", root + "trees", {"base_tree": root_tree, "tree": [
            {"path": GUARD, "mode": "100644", "type": "blob", "content": guard_bytes(branch)}]})
        guarded_commit = api("POST", root + "commits", {
            "message": "Prepare exact-branch TTS asset deployment guard [skip ci]",
            "tree": tree["sha"], "parents": [commit]})["sha"]
    detached = api("GET", root + "commits/" + guarded_commit)
    actual = validate_tree(api("GET", root + "trees/" + detached["tree"]["sha"] + "?recursive=1"))
    if {k: v for k, v in actual.items() if k != GUARD} != {k: v for k, v in blobs.items() if k != GUARD}:
        raise Refused("Asset paths or hashes changed.")
    import base64
    cfg = api("GET", root + "blobs/" + actual[GUARD])
    if json.loads(base64.b64decode(cfg["content"])) != guard(branch):
        raise Refused("Detached commit does not contain exact target guard.")
    # POST creates only a new ref, and rejects a pre-existing ref atomically.
    # Never use PATCH /git/refs, git push --force, or create_ref against the unguarded commit.
    if api("GET", existing, allow_missing=True) is not None:
        raise Refused("Target branch appeared while preparing the commit; stopping.")
    response = api("POST", root + "refs", {"ref": "refs/heads/" + branch, "sha": guarded_commit})
    if response.get("object", {}).get("sha") != guarded_commit:
        raise Refused("Unexpected create-ref receipt; inspect before retrying.")
    if api("GET", existing)["object"]["sha"] != guarded_commit:
        raise Refused("Ref readback mismatch; inspect before retrying.")
    planned.update(published=True, commit=guarded_commit)
    return planned

def git(*args, env=None, input_bytes=None):
    r = subprocess.run(["git", *args], input=input_bytes, capture_output=True,
                       env=env, timeout=120)
    if r.returncode:
        raise Refused("Git command failed: " + " ".join(args[:2]))
    return r.stdout

def local_tree(commit):
    data = git("ls-tree", "-r", "-z", commit)
    tree = []
    for rec in data.split(b"\0"):
        if not rec:
            continue
        meta, path = rec.split(b"\t", 1)
        mode, kind, sha = meta.decode("ascii").split()
        tree.append({"path":path.decode("utf-8"),"type":kind,"mode":mode,"sha":sha})
    return validate_tree({"truncated":False,"tree":tree})

def prepare_local(commit, branch):
    """Create a local detached guarded commit without changing refs or checkout."""
    validate_branch(branch)
    if not SHA.fullmatch(commit) or git("cat-file", "-t", commit).strip() != b"commit":
        raise Refused("Supply a full local commit SHA, not a tree or branch name.")
    original = local_tree(commit)
    old = None
    if GUARD in original:
        try:
            old = json.loads(git("cat-file", "blob", original[GUARD]))
        except (ValueError, TypeError):
            raise Refused("Existing local Vercel config is not valid JSON.")
        if not is_old_guard(old):
            raise Refused("Existing local Vercel config is not an asset guard.")
    guarded = commit
    if old != guard(branch):
        with tempfile.TemporaryDirectory(prefix="lobo-asset-index-") as temp:
            env = dict(os.environ, GIT_INDEX_FILE=os.path.join(temp,"index"))
            git("read-tree", commit, env=env)
            blob = git("hash-object", "-w", "--stdin", input_bytes=guard_bytes(branch).encode()).decode().strip()
            git("update-index","--add","--cacheinfo","100644,"+blob+","+GUARD,env=env)
            tree = git("write-tree",env=env).decode().strip()
            guarded = git("commit-tree",tree,"-p",commit,"-m",
                          "Prepare exact-branch TTS asset deployment guard [skip ci]").decode().strip()
    actual = local_tree(guarded)
    if {k:v for k,v in actual.items() if k!=GUARD} != {k:v for k,v in original.items() if k!=GUARD}:
        raise Refused("Local asset paths or hashes changed.")
    if json.loads(git("cat-file","blob",actual[GUARD])) != guard(branch):
        raise Refused("Local commit is missing exact target guard.")
    return {"branch":branch,"source":commit,"commit":guarded,
            "asset_count":len(actual)-1,"published":False}

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("commit")
    parser.add_argument("branch")
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument("--publish", action="store_true",help="Create the new GitHub ref after verification")
    mode.add_argument("--prepare-local", action="store_true",help="Prepare/verify a detached local commit; do not push")
    args = parser.parse_args()
    try:
        print(json.dumps(prepare_local(args.commit,args.branch) if args.prepare_local else stage(args.commit, args.branch, args.publish), indent=2))
    except (Refused, KeyError, subprocess.TimeoutExpired, ValueError) as e:
        parser.exit(1, str(e) + "\n")
