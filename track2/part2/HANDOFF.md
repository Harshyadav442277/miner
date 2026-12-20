# Evaluators (Track 2): state on 27 December 2026, 14:30 IST

Read this for Track 2 work in Season II Part 2. The miner is separate: its state is in the root `HANDOFF.md`.

**16 adapters trained, 13 pass [the release rule](PROTOCOL.md), 3 held back. None is published, registered or submitted.**
Part 2 closes 1 January 2027 at 23:59 UTC (2 January, 05:29 IST).

## Where everything is

| What | Where |
|---|---|
| Results, limits, how to reproduce | [README.md](README.md), raw numbers in `results/` |
| The 13 packages, hashes and signing order | `adapters/`, [REGISTER.md](REGISTER.md) |
| Post drafts and the private note to Telegraph | [POSTS.md](POSTS.md) |
| Code: pair builders, training, evaluation, export | `build/`, `tools/` |
| Test rows that were scored | `heldout/` |
| Every checkpoint, the shared core, training rows, logs | `archive/` (4 files, about 52 MB, not in git) |
| Library, kit and dataset versions | [VERSIONS.md](VERSIONS.md) |
| Checksums | `SHA256SUMS` |
| Git | branch `PR/part2-evaluators-2026-12-27`, local only, never pushed. `main` holds the same files uncommitted |

To continue training, unpack all four archive files into `$TG_WORK/lab`. Exporting the restored checkpoints gives the 13 shipped files byte for
byte (checked 27 December). **Do not publish `archive/`:** its similarity test rows come from SICK, whose licence is non-commercial.

## What the owner asked for

- Work on evaluators only, make many, improve them, and win Track 2. Create posts after the training.
- Save everything so another chat can take over (27 December).
- He signs and posts. Claude never touches the wallet. Account and wallet: see the root `AGENTS.md`.

## Open question to the owner

May these 13 evaluators, with code, test rows and results, be published to the public `Harshyadav442277/telegraph-factscore`? Asked
26 December. **Not answered: "save everything" is not a yes to publishing.**

## Next, in order

1. On his yes, publish everything here except `archive/` and `POSTS.md`, then put commit-pinned links in `REGISTER.md`.
2. Get access to `C:\Users\hyada\tg-eval` (both prompts on 26 December timed out). Its `mc\executor` must serve each package.
3. Score the 13 on the saved node pairs there, where an intent matches. Do not train on them.
4. Pass `check_executor.py` for each URL. Then the owner signs, strongest first. A rejection is final for that registration.
5. Owner: Telegraph MCP use, mission claims, a 2 to 5 minute demo, the website form. All are required. None was done here.

Judges can accept an adapter before it is active on the network if they can test it, so 1 and 5 matter most.

## Known problems

- All 13 share one core, and most of the gain comes from it. Judges may group some. The biggest gains over the core are `SLA_COMPLIANCE` (+34),
  `CODE_GENERATION` (+23), `SEMANTIC_SIMILARITY` (+23), `ENTITY_EXTRACTION` (+19) and `VULNERABILITY_TRIAGE` (+14) out of 300.
- `CODE_GENERATION` is near chance on real bugs (31/56). `SHIP_RATE_ETA` is right 68% of the time. `COMMERCE_PURCHASE_VERIFY` passes at p = 0.03.
- Our December adapters did well locally and several failed on the node's hidden pairs. The 13 have not been near those pairs.
- Post 4 describes a weakness miners could abuse. Hold it until Telegraph has replied to the private note.

## Facts read on 26 December, re-check before use

- `/api/wasm`: 137 families, 96 with an active champion. Three wallets hold 93; ours holds one (802, `TEXT_SUMMARIZATION`).
- Part 2 registrations: `0x8b22…` 259 (17 active), `0xb3fb…` 186 (11), `0xc82e…` 81 (7), `0x4cde…` 54 (1). Track 2 has three prizes.
- Many registrations fail before the hidden test: an adapter must order 70% of 15 public pairs correctly at its own URL.
