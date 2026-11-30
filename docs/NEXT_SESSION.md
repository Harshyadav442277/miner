# Next session: start-up prompt (written 2026-11-30 ~02:00 UTC / 07:30 IST)

Paste the block below into a new session. Update this file at the end of each session.

```
Project: Telegraph Season II miner "LiveCert", repo Harshyadav442277/miner.
Local folder: C:\Users\hyada\OneDrive\Documents\Work-Related\Hackathons\Telegraph
Goal: win the Miners / Providers track. Final submission 2026-12-01 23:59 UTC (2026-12-02 05:29 IST). Resolve all times in UTC.

Start by reading, in order:
1. CLAUDE.md
2. MEMORY.md (top block)
3. GAPS.md (the 2026-11-30 block first)
4. TASKS.md
5. track1-miner/docs/evidence/release-2026-11-30-registry-bare-name/README.md, then track1-miner/docs/SUBMISSION_PACK.md

State as of 2026-11-30 09:25 UTC:
- NOW (2026-11-30 13:45 UTC): 07f3f6d (miner-cjwu8g73z) is production, rollback miner-lhkfeonmh (d47c308).
  Read e88+ for CORPORATE_REGISTRY_LOOKUP (G390, G391) and SMART_CONTRACT_AUDIT (G389) first; the rollback rule is
  in MEMORY's top block. Do not reshape answers for the generic judge (G392).
  Older lines below are superseded where they differ.
- Production: 9b44bed (miner-osw9lf64o, dpl_EUHAYJdcehv5FSWQmHPYQmwq6yRj). Main matches production after PR merge.
- Rollback: miner-k5xycueco (be96bac). No deploy after 2026-12-01 08:00 UTC except a rollback.
- Open: G386 (registry 0.41 under its new family judge), G387 (no audit row), G388 (audit verdict varies). Testing
  either judge locally needs the owner's yes to download its adapter package (mrnetwork0001/Truvian, about 3 MB each).
- Registration 6126 active, manifest f47f018. Repo variable REGISTRATION_ID is 6126.
- Log fields: `LLM <model> HTTP <status> code=<Groq code> json=<0/1>`; `REVIEW … sha=<8 hex> via=<model|cache> salvaged=<0/1>`; `XCHAIN no_reference ref=<shape> chains=<n> proof=<0/1>`.
- Archivers: local (C:\Users\hyada\tg-deploy\scores, only while the PC is awake) and `.github/workflows/requests.yml` (hosted, needs repo secret VERCEL_TOKEN; check whether the owner has added it with `gh secret list`). Merge both by row `id`.
- The main checkout is on Codex's branch codex/rank1-14-intents and holds Codex's uncommitted edits. Work in a worktree branched from origin/main, and don't touch Codex's files.

Next, in order:
0. First: any failure_reason or non-2xx on our rows after 9b44bed means promote miner-k5xycueco. Check the archive for
   rows from dpl_EUHAYJ… and whether `/company-registry` still logs not_found with empty=sources.
1. Check /miner-status?miner=livecert (all 44 online), then recent epochs with `node track1-miner/tools/recent-scores.mjs <sinceISO>` (epoch-history.mjs now takes >15 min). A new 512-token judge since epoch ~68 (G381); rank is not the epoch score (G382).
2. Run `node track1-miner/tools/schema-sweep.mjs https://miner-wine.vercel.app` — it found G370; re-check every SCORED null.
3. CODE_REVIEW (G364): join `sha=` repeats with `via=` and scores; a fix that turns `Comment` into another verdict needs the owner (G244).
4. Still losing (G380): WEB_SEARCH, FINANCIAL, NEWS_SEARCH; re-count json_validate_failed in the archive (G378); FRAUD entity names.
5. G371 needs the owner's decision before any YAML work.
6. Fix only causes the logs prove. Test each fix and give it its own commit.
7. Release with the release-miner skill:
   - clean deploy tree under C:\Users\hyada\tg-deploy;
   - unit tests, preview probes, then prod plus `vercel promote`;
   - preflight 7/7 (re-run a failing gate alone before believing it; space intent-answers runs ~2 min apart, a burst trips Groq's per-minute limit);
   - `watch.mjs --registration-id 6126 --base-url https://miner-wine.vercel.app --once`;
   - a release record, PR, then merge.
   - The skill's mentions of registration 4829/5292 and codex/rank1-14-intents are stale. Use 6126 and main.

Standing authorisation: the owner said "take the decision as per your recommendation. all i want is to win". Build, commit, push, PR, merge and deploy without asking.

Still ask before:
- any wallet or signing action, which the owner does;
- posting outside the repo;
- deleting anything;
- changing the owner's G244 rule ("answer ambiguous", never guess a classification label).

Rules:
- No Co-Authored-By or "Generated with" lines in any commit or PR. Check every commit with:
  git log -1 --format=%B | grep -iE '^co-authored-by:|generated with \[claude|🤖'
- No secrets in tracked files, logs or output.
- Claims need evidence. Unverified items go in GAPS.md.
- Escaping traps:
  - Write regex-heavy code with the Edit or Write tools; sed and Python heredocs have eaten \b, \s and \n here.
  - The no-control-bytes test catches eaten escapes.
  - Use MSYS_NO_PATHCONV=1 with gh.
- GAPS numbers: take the next free number above the highest in GAPS.md (G390 on 2026-11-30); two sessions have collided before.

Owner-only items to remind them of:
- one app partner for a Stablecoin pre-payment screening workflow, with an independent reproduction (the biggest scoring gap: no verified app usage);
- a weekly X post tagging Telegraph;
- a news-source decision (G326);
- re-signing the manifest so the research and papers descriptions say a model writes the brief (G348);
- submitting from track1-miner/docs/SUBMISSION_PACK.md.

At the end, update MEMORY.md, GAPS.md, TASKS.md and docs/NEXT_SESSION.md, and merge them.
```
