# Next session: start-up prompt (written 2026-12-01 ~07:45 UTC / 13:15 IST)

Paste the block below into a new session. Update this file at the end of each session.

```
Project: Telegraph Season II miner "LiveCert", repo Harshyadav442277/miner (public).
Local folder: C:\Users\hyada\OneDrive\Documents\Work-Related\Hackathons\Telegraph
Goal: win the Miners / Providers track. Final submission and development deadline 2026-12-08 08:00 UTC (13:30 IST), extended 2026-12-04 (GAPS G419); the form is live.
Resolve every time in UTC (Git Bash `date -u`).

Read first, in order: CLAUDE.md; MEMORY.md top block; GAPS.md blocks dated 2026-11-30 and 2026-12-01 (G389–G403);
track1-miner/docs/SUBMISSION_PACK.md; track1-miner/docs/QUICKSTART.md.

State at 2026-12-01 07:45 UTC:
- Production 82ec665 (miner-ofy1mxx0x, dpl_4355fCs1DbR1TDS1diDqXif6K7Qk). main = production (PR #82).
- Registration 6126, 44 intents, active. https://miner-wine.vercel.app ; /openapi.json and /sources live.
- DEPLOY FREEZE LIFTED 2026-12-04 (development continues to Dec 8 08:00 UTC): preview first, preflight 7/7, owner's yes to promote. Rollback chain:
  miner-or0ouds3b (e7674d3, before the fact-check trim) → miner-ab8y57rz8 (05ad74a) → miner-cjwu8g73z (07f3f6d, before
  the chat/web trim) → miner-lhkfeonmh (d47c308, before the registry trim). Roll back with
  `npx vercel promote <url> --scope wukong4` from track1-miner/miner, only on two bad epochs in a row.
- Default replies on /company-registry, /contract-audit, /chat, /web-search, /fact-check are lean; detail=full returns
  every field. Each was chosen with the local copy of its judge on held-out answers (records under
  track1-miner/docs/evidence/release-2026-11-30-*). The signed manifest's wording now overstates these defaults (G395).
- FACT_CHECK is judged by OUR OWN evaluator (adapter 348) since epoch 90; disclose it in the submission (G402).
- Epochs 89–93: registry 0.41–0.94 (rank 1–5 except one 0.19), chat rank 1–5, web rank 3–17, audit swings by contract.

Local judges (run, never retrain without a reason): generic adapter
C:\Users\hyada\tg-eval\mc\train\generic\adapter-GENERIC-2d70a84881dd.safetensors; family adapters in
C:\Users\hyada\tg-eval\judges-2026-11-30\{crl,sca} and FACT_CHECK v2b in
C:\Users\hyada\tg-eval\hosting-minicheck\season2\minicheck\FACT_CHECK\v2b\. Harness:
track1-miner/docs/evidence/release-2026-11-30-chat-web-lean/holdout.py (render "### Task:\n{q}\n\n### Answer:\n{json}",
keys sorted, 512 tokens). Questions and other miners' answers: the public Daemon feed
https://devnode.telegraphprotocol.com/daemon/api/questions. Scores: node track1-miner/tools/recent-scores.mjs <sinceISO>.

Today's jobs:
1. Read the epochs after 07:38 UTC for FACT_CHECK, CORPORATE_REGISTRY, CHAT, WEB_SEARCH, SMART_CONTRACT_AUDIT; apply the
   rollback rule above and nothing else to production.
2. Help the owner submit: SUBMISSION_PACK needs the X post links and a line disclosing G402; confirm the submission
   place (G374). The owner submits; Claude never signs or submits.
3. Do not run the full preflight while an epoch may be scoring: it spends the Groq per-minute quota (G397).

Owner-only: wallet and signing (manifest re-sign, G395), posts, submission.
Rules: no Co-Authored-By or generated-by lines; check each commit with
git log -1 --format=%B | grep -iE '^co-authored-by:|generated with \[claude|🤖'. No secrets in output.
Next free GAPS number: G404.
```
