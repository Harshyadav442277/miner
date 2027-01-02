#!/usr/bin/env bash
# Deploys HEAD to the three Vercel projects, each with MINER naming the one it serves.   bash tools/deploy.sh [presign|payee|token ...]
# Each project gets a clean copy of the commit outside the working tree, so nothing uncommitted is ever released.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain .)" ] || { echo "commit first: uncommitted changes would be tested and not deployed"; exit 1; }
npx tsc -p tsconfig.json --noEmit && npm test >/tmp/safety-test.log 2>&1 || { echo "types or tests fail, nothing deployed"; grep -E "^(✖|not ok)" /tmp/safety-test.log | head; exit 1; }
WORK="${SAFETY_WORK:-$HOME/tg-deploy/safety-links}" SCOPE=wukong4
declare -A PROJECT=([presign]=presign-miner [payee]=payeecheck-miner [token]=tokenproof-miner)
release() {
  local dir="$WORK/$1"
  mkdir -p "$dir"
  find "$dir" -mindepth 1 -maxdepth 1 ! -name .vercel -exec rm -rf {} +
  git archive HEAD . | tar -x -C "$dir"
  cd "$dir"
  [ -f .vercel/project.json ] || npx vercel link --yes --project "${PROJECT[$1]}" --scope $SCOPE >link.log 2>&1
  if npx vercel deploy --prod --yes --scope $SCOPE --env MINER="$1" >deploy.log 2>&1; then echo "$1 deployed"; else echo "$1 FAILED"; tail -15 deploy.log; return 1; fi
}
pids=()
for m in "${@:-presign payee token}"; do for one in $m; do release "$one" & pids+=($!); done; done
for p in "${pids[@]}"; do wait "$p"; done
