---
name: release-miner
description: Deploy the LiveCert miner (track1-miner/miner) to Vercel production and record the gates. Use when the owner has said yes to a deploy of a given commit; never for push, sign or updateMiner.
---

# Release the miner

Needs the owner's yes for this deploy. A yes covers one commit's release, not later ones.
A deploy is not a push, and neither one is an `updateMiner`.

## Steps

1. **Land and check the commit.** Work lands on `main` by fast-forward push, no PR. Unit tests must pass on that exact
   tree: `npm run test:unit` in a worktree at the same commit. A change to the sanctions index builder takes effect
   only from `main` (`sanctions-index.yml`).
2. **Make a clean deploy tree outside OneDrive.** OneDrive sync locks break builds.

   ```bash
   git -C <main> worktree add --detach C:/Users/hyada/tg-deploy/m<sha> <sha>
   mkdir -p C:/Users/hyada/tg-deploy/m<sha>/track1-miner/miner/.vercel
   cp <main>/track1-miner/miner/.vercel/project.json C:/Users/hyada/tg-deploy/m<sha>/track1-miner/miner/.vercel/
   ```

3. **Deploy a preview first**, from `track1-miner/miner`: `vercel --scope wukong4 --yes`. Find its URL with
   `vercel ls --scope wukong4`.
4. **Probe the preview.** It is behind Vercel auth, so use `vercel curl "<preview>/<route>?..." --scope wukong4`.
   - Probe every changed route and two unchanged ones.
   - Save the output to `C:/Users/hyada/tg-deploy/preview-probes-<sha>.txt`.
5. **Deploy production:** `vercel --prod --scope wukong4 --yes`, then `vercel promote <prod-url> --scope wukong4 --yes`.
   A 409 "already the current production deployment" means the alias moved: good. G70: after a rollback, `--prod`
   alone does not move the alias.
6. **Run the gates.** First `npm ci` in the deploy tree's `track1-miner/miner`; preflight runs `npm test` there.

   ```bash
   node track1-miner/tools/preflight.mjs https://miner-wine.vercel.app
   ```

   - Re-run any failing gate alone before believing it. The badssl live test has flaked once (2026-10-26).
   - **Known environment limits** (checked 2026-12-07), not regressions:
     - OpenAlex answers HTTP 429 to this laptop, which fails the paper-fraud live tests in the unit+live gate;
     - the merkle RPC answering 429 is a failover warning only;
     - model routes answer `upstream_unavailable` under bursts (G464): re-run that intent alone.
   - Anything else failing: run the same check against the previous build. If it passes there, roll back to that
     URL with `vercel promote`. Never loosen a check to get a green gate (G428, G467).
7. **Check the registration:** `node track1-miner/tools/watch.mjs --registration-id <id> --base-url https://miner-wine.vercel.app --once`.
   `<id>` is the repository variable `REGISTRATION_ID` (`gh variable list`; 6347 on 2026-12-07). `--once` goes last.
8. **Record the release** in `track1-miner/docs/evidence/release-<date>-<topic>/README.md`:
   - the build commit;
   - preview and production URLs and deployment ids;
   - the rollback target;
   - a gate table with notes;
   - copies of `preflight.txt` and `watch.txt`.

   Then update MEMORY.md's top block, commit, and fast-forward `origin/main`.

## Traps already hit

- **New intents need correctness checks.** `intent-answers.mjs` fails on any declared intent without a check
  (coverage). Add the checks with the code, not after.
- **Latency is measured on production,** with fresh questions: `tools/latency-targets.mjs <site-intents.json> <out>
  <base> <questions.json>`. A repeated question is answered from cache.
- **Files go through the Write tool,** never heredoc patch scripts: heredocs eat backslashes, and Write turns
  `\u2028` into a raw line separator. Check with `od -c` when a regex or escape is involved.
