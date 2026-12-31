set -euo pipefail
branch=lobo-maps-production
for attempt in 1 2 3; do
  git fetch --depth=1 --filter=blob:none origin "refs/heads/$branch"
  git reset --hard FETCH_HEAD
  python3 - "$branch" <<'PY'
import json,sys
from pathlib import Path
v=json.loads(Path('lobo-infinity-portal/vercel.json').read_bytes())
assert v['git']['deploymentEnabled'][sys.argv[1]] is False and v['ignoreCommand']=='exit 0'
a=json.loads(Path('r40/approved.json').read_bytes())
import hashlib,re
keys=''.join(k+'\n' for k in sorted(a))
assert hashlib.sha256(keys.encode()).hexdigest()=='1fe225148681e967d2c3ef100774bfded1daee02be055e7bb49f1b61b4b346f9'
assert len(a)==132 and all(re.fullmatch('[a-f0-9]{6}',k) and re.fullmatch('[a-f0-9]{64}',v['sha256']) and re.fullmatch('[a-f0-9]{40}',v['commit']) and not v['name'].casefold().startswith("set_lobo's top 40 ") for k,v in a.items())
PY
  test "$(git ls-tree HEAD -- r40/approved.json | cut -d' ' -f1)" = 100644
  expected=$(git rev-parse HEAD:r40/approved.json)
  if [[ "$(git rev-parse --verify --quiet HEAD:r40/catalog.json || true)" = "$expected" && "$(git ls-tree HEAD -- r40/catalog.json | cut -d' ' -f1)" = 100644 ]]; then
    echo "Map catalog matches the validated copy."
    exit 0
  fi
  git update-index --add --cacheinfo "100644,$expected,r40/catalog.json"
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit -m 'Restore validated Workshop map catalog'
  if git push origin "HEAD:refs/heads/$branch"; then
    echo "::warning::Unapproved map catalog restored"
    exit 0
  fi
done
exit 1
