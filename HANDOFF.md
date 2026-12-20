# Handoff, written 26 December 2026, 14:35 UTC (20:05 IST)

For a new chat taking over the LiveCert miner. Read this, then the top blocks of MEMORY.md, GAPS.md (G507-G521) and TASKS.md **on branch
`PR/model-capacity-2026-12-25`**, not on `main`: `main` in the owner's folder is older and holds his own uncommitted edits.

## Where everything is

| What | Where |
| --- | --- |
| Newest code and notes | branch `PR/model-capacity-2026-12-25` in the owner's Telegraph folder (local only, never pushed) |
| Public deploy branch | `release/miner` on github.com/Harshyadav442277/miner (miner code, tools and `miner.yaml` only) |
| Live | https://miner-wine.vercel.app = `836eccc` (public), `miner-plz9aajn9-wukong4`, since 29 December evening |
| Rollback | `npx vercel promote https://miner-ppgrkve8x-wukong4.vercel.app --scope wukong4` |
| Registration | **7187**, 48 intents, signed by the owner 25 December. 6347 is superseded |
| Manifest | https://raw.githubusercontent.com/Harshyadav442277/miner/f572707b439c770ddbc3b1865527a480610ec816/track1-miner/miner-48-intents.yaml |
| Manifest hash | `0xb1bc4a9df89570c92a5f6292bd190bbd21e52c57893ae0a082baa33ed84f4fd1` |
| Rules and plan | `RULES_SEASON2_PART2.md`, `docs/PART2_WIN_PLAN.md` |
| Backup | `handoff-2026-12-26/` in the owner's folder: a git bundle of the branch, the YAML generator, the sanctions comparison harness |

Updated 26 December 15:45 UTC. Checks on this code: 1,837 of 1,837 unit tests, types clean, deploy probes passed, all 236 held-out cases run on it
(229 of 233 judged pass; the other four are faults of the case).

## What the owner has asked for

- Short replies. Do the work instead of giving him steps. Stay on free plans; no paid Groq.
- **Fix and deploy without asking; then say it is done** (standing yes, 26 December, repeated 29 December). Do not ask. Still stop for the
  wallet key or a signature, real money, posting or submitting in the owner's name, and force-push or deleting data.
- **The Telegraph test balance is fake currency: spend it without asking** (29 December), within Telegraph's rules. Record requests in
  `tg-eval/mcp-record/`. On 30 December (UTC) make two or three direct LiveCert requests, for a second date of use of our own miner.
- When the YAML changes, give him its URL directly. He signs; Claude never touches the wallet.
- Account `hyadav42774@gmail.com` and wallet `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e` only (AGENTS.md).

## How to deploy

1. Commit on `PR/model-capacity-2026-12-25`; `npm run test:unit` and `npx tsc -p tsconfig.json --noEmit` in `track1-miner/miner`.
2. Diff that branch against `release/miner` for these paths only: `track1-miner/miner`, `track1-miner/miner.yaml`, `docs/openapi.json`,
   `track1-miner/tools`, `.github/workflows/deploy.yml`, `track1-miner/docs/evidence/intent-mapping-2026-12-25`,
   `track1-miner/docs/evidence/part2-new-services/response-fields.json`. Scan the diff for secrets.
3. Apply it to a clone of `release/miner`, commit, push. **The push deploys:** tests, preview, probes, production, probes, rollback on failure
   (`track1-miner/tools/release.mjs`, about four minutes). `[skip ci]` in the message pushes without deploying.

Never publish strategy documents, MEMORY, GAPS, TASKS or held-out cases: that branch is public. Do not run `preflight.mjs` in a release; it spends
the day's free Groq calls (100 a day for each of three models) and paid callers then get outages.

## Scores

- Average of 40 intents scored in both: 0.32 (rounds 271-277) to 0.38 (279-280), all from the four new services; 36 older intents flat.
- At or near 0: sanctions, filings, macro, fact check, code review, research, event outcome, swap route.
- **No round has been read on the new code.** Rounds last 3 hours: 282 began about 14:10 UTC, 283 about 17:10. Compare averages, not one round.
- Read them from a browser: `https://devnode.telegraphprotocol.com/scores?miner=livecert&limit=100&offset=0`. The shells cannot reach that host.
- The previous chat has a check-in set for 27 December 09:00 IST that reads them. Do not schedule a second one.

## Next, in order

1. **Owner, required:** MCP requests on two different UTC dates, mission claims, demo, entry form. Part 2 closes 1 January 23:59 UTC
   (2 January 05:29 IST). Not started, as far as this chat knows.
2. Read round 283 onward (282 ran across four releases); fix what the answers show; deploy.
3. Done: held-out cases, all 236.
4. Choose about 12 services to enter, the strongest by evidence, against the 100-point scorecard (quality is 35).
5. **Owner, optional:** `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN` in the Vercel `miner` project, then redeploy. Free chat backup.
6. Done: `REGISTRATION_ID` is 7187.
7. A later manifest, only if worth a signature: G516 lists what it should say.

**Evaluators (Track 2) are a separate piece of work:** read `track2/part2/HANDOFF.md`.
