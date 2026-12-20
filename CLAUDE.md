# CLAUDE.md — Telegraph miner operating rules

**Season II Part 2 closes 1 January 2027 at 23:59 UTC (2 January at 05:29 IST).** See the [current rules, scoring and evidence plan](RULES_SEASON2_PART2.md). Part 1 dates and strategy below are historical.

Prioritize distinct qualified contributions. Capture real MCP use for every main track entry.

**Docs moved:** the V2 protocol docs are at https://anjoman.ai/docs (also served at
docs.telegraphprotocol.com). Anjoman (anjoman.ai) is Telegraph's consumer front end; its dashboard needs the
owner's sign-in.

**Season I is over and judged.** Track 2's WASM scorer is in [track2/](track2/CLAUDE.md); Track 3's app,
Morse, is the separate repo `../telegraph-morse`. **Not this project:** the Midnight / NightSeal hackathon.

## Docs — read at session start, keep current

- [MEMORY.md](MEMORY.md) — session continuity. **Read FIRST**, update at session end.
- [WINNING.md](WINNING.md) — Part 1 goal file: how we win the Miner and Evaluator tracks, against the
  published rubric. Use the Part 2 guide for current decisions.
- [track1-miner/docs/SEASON2_PLAN.md](track1-miner/docs/SEASON2_PLAN.md) — Season II goal, portfolio, next actions.
- [ARCHITECTURE.md](ARCHITECTURE.md) — decisions A1–A10. Conform, or update it before deviating.
- [TASKS.md](TASKS.md) — execution board. One task = one change = one commit.
- [GAPS.md](GAPS.md) — honesty ledger. Feeds the README's Assumptions & Limitations.
- [docs/TELEGRAPH_FACTS.md](docs/TELEGRAPH_FACTS.md) — verified protocol facts, with sources+dates.
- Part 1 X posts: one useful progress update per active week, tagging Telegraph (WINNING.md §8). The Season II
  rules encourage it but do not score it.

## Required account and wallet

The owner's fixed identity restriction is in [AGENTS.md](AGENTS.md): use only
`hyadav42774@gmail.com` and LiveCert wallet `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e`
for every track. Verify the identity before authenticated actions. Never substitute another
account, signer or payout wallet, including when the required session is unavailable. This
overrides older account guidance and the parent framework's college-email default.

## Hard rules

1. **Claude never touches the wallet.** No connecting, no signing, no sending transactions, no
   entering credentials or seed phrases. Claude prepares and validates; the **user** clicks.
2. **Never commit secrets.** No API key, seed, or private key in any tracked file — including the
   miner YAML, which is public, pinned to IPFS, and hashed on-chain. `.env` is gitignored from the
   first commit.
3. **Sandbox-validate before every on-chain send.** No `registerMiner` / `updateMiner` without a
   clean run at `integrate.telegraphprotocol.com` first. Registration is effectively immutable and
   a rejection releases the slug to anyone.
4. **Verify protocol facts against live docs**, never memory — https://anjoman.ai/docs (raw Markdown is gone since
   2026-10-31; docs.telegraphprotocol.com redirects there). The canonical intent set changes on-chain. Record
   what was checked, and when, in docs/TELEGRAPH_FACTS.md.
5. **Look up registrations by `registrationId`, never by slug.** By-slug returns whoever currently
   serves that slug, which may not be us.
6. **Commit messages describe the change and nothing else** — no attribution or generated-by lines
   of any kind.

## Useful commands

```bash
# per-intent miner counts — the input to the intent decision
curl https://devnode.telegraphprotocol.com/engine/v1/intents

# current miner catalog — check a numeric id is unused before claiming it
curl https://devnode.telegraphprotocol.com/api/miners

# our registration's health
curl -s https://devnode.telegraphprotocol.com/api/miners/<registrationId> \
  | jq '.miner | {activation_status, rejection_reason, retrying}'

# canonical-intent check — one bad string reverts the whole registration.
# V2: list intents (WEATHER_CHECK_TEMPERATURE, X_GENERAL), never a family prefix (WEATHER_CHECK).
# Since V2 the Diamond's isCanonicalIntent holds FAMILIES only: it answers 0 for every suffixed id, including the
# registered ones, and getPrefixes() no longer exists (2026-11-16, docs/TELEGRAPH_FACTS.md). Check both halves:
curl -s https://devnode.telegraphprotocol.com/engine/v1/intents/WEATHER_CHECK_TEMPERATURE   # the id exists
cast call "$DIAMOND" "isCanonicalIntent(string)(bool)" "WEATHER_CHECK" --rpc-url "$RPC"      # its family

# Deploy the miner. NOT `git push` — that deploys nothing (G22).
# Read GAPS G70 first: a redeploy 404'd every endpoint on 2026-09-04, and after a
# `vercel rollback` production is PINNED — `--prod` alone does not move the alias.
cd track1-miner/miner && npx vercel --scope wukong4 --yes            # preview first, always
npx vercel curl "<preview-url>/ssl-check?query=github.com" --scope wukong4
npx vercel --prod --scope wukong4 --yes && npx vercel promote <url> --scope wukong4
node ../tools/preflight.mjs                                          # 7/7 or roll back

# YAML hash for registration — SHA-256, NOT keccak256.
# PowerShell is the default shell here and has no sha256sum:
#   (Get-FileHash track1-miner/miner.yaml -Algorithm SHA256).Hash.ToLower()
sha256sum track1-miner/miner.yaml | awk '{print "0x"$1}'   # Git Bash only
```

## Standing orders

1. Session start: read MEMORY.md → ARCHITECTURE.md → top unchecked TASKS.md item.
2. Prefer deletion to addition. Boring, explicit code. Files under ~300 lines.
3. Anything unverified goes in GAPS.md rather than being rounded off to "fine."
4. Session end: update MEMORY.md, GAPS.md, TASKS.md; commit.
5. **Fix and deploy without asking** (owner, 29 December 2026). Finished, tested miner work goes live: commit, push to `release/miner`
   (that deploys), watch the run, check the live miner, then say it is done. Do not ask before a fix or a deploy. The Telegraph test balance
   is fake currency: spend it without asking, within Telegraph's rules (real mission tasks, no made-up traffic). Still stop for the wallet
   key or a signature, real money, posting or submitting in the owner's name, and force-push, history rewrite or deleting data.
   Said again 30 December: **deploy everything, evaluators included** (serve on the cloud scorer and PC backup, publish, list for signing), without asking.
