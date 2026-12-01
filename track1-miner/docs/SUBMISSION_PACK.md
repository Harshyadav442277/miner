# LiveCert, Miners / Providers: submission pack (rules §08), draft of 2026-11-17, facts refreshed 2026-12-01

The deadline is Dec 1, 2026, 23:59 UTC (Dec 2, 05:29 IST). Claude drafts; the owner submits.

**Where:** `https://anjoman.ai/dashboard/submit` (Anjoman dashboard → Hackathon → Submit), read 2026-12-01 07:56 UTC:
"Pick the miners and WASM modules you registered, add the apps you built, and send them in with their public GitHub
repositories." The form needs sign-in; its fields have not been seen (G374). Sign in as `hyadav42774@gmail.com` with the
LiveCert wallet. Rules §08: growth links "can go in the existing public summary or evidence field".

**Before submitting:** (1) the 2–5 minute demo video (§08.02, required) is not recorded; (2) the X post links in §04 are
not filled; (3) paste the disclosure in §04 into the evidence field.

Every figure here comes from a dated evidence file. Re-read each figure, and replace any older than a week, on the
day of submission.

## 01 Project details

| Field | Value |
|---|---|
| Track | Miners / Providers |
| Project | LiveCert, miner id 4433, slug `livecert`, registration **6126** (manifest `f47f018`, hash `0xbad6049c…`; `active`, 44 intents, no rejection, per `GET /api/miners/6126` read 2026-12-01 07:55 UTC; 5292 is superseded) |
| Endpoint | `https://miner-wine.vercel.app` (`/health` shows it is up; `receipt.deployment` names the release where a receipt is returned, which on the five lean routes means `detail=full`; `/openapi.json` describes every route) |
| Intents | 44: `GET https://devnode.telegraphprotocol.com/api/miners/6126` → `supported_intents` |
| Missions | The intents touch all 15 missions (`track1-miner/docs/evidence/track1-diagnosis-2026-11-17/missions/matrix.json`) |
| Wallet | `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e` (fee and miner address) |
| GitHub user that starred `telegraphprotocol/bounties` | `Harshyadav442277` (starred; checked with the GitHub API 2026-11-29) |

Note, 2026-12-01: `/contract-audit`, `/company-registry`, `/chat`, `/web-search` and `/fact-check` reply without some
metadata (`receipt`, `confidence`, licensing, by route) unless called with `detail=full`; the registry also leaves
`reason`, `not_in_sources`, `us_filer`, `other_candidates` and `confidence` to `detail=full`, which the signed manifest's
field list does not yet say (G395). All five keep `checked_at` (fact check re-checked 2026-12-01 07:57 UTC).

## 02 Demo video

Built 2026-12-01 from live answers captured 17:27–17:35 UTC: `C:\Users\hyada\tg-video\out\livecert-demo.mp4` (2:43,
1080p). Scenes: the job and the routing path; gas price checked against `eth_gasPrice`; DNS checked against Cloudflare
DNS-over-HTTPS; Barclays checked against GLEIF; a refusal (Solana gas); 538 requests answered through Telegraph on 28–30 Nov
(Daemon feed, testnet); e93–e95 scores with the top score beside ours; how to try it. It does not show a paid request
from the owner's wallet. The owner uploads it (YouTube unlisted or similar) and pastes the link in the form.

Music credit, required in the video description by the licence: "Machina" by Scott Buckley,
https://www.scottbuckley.com.au/library/machina/, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).

### Original demo script (2–5 min, screen recording)

1. **0:00–0:30, the problem.** An app needs an answer it can act on and check: is this wallet sanctioned, has this
   issuer filed, what does a transfer cost now. Telegraph routes the request to the best-ranked miner for that intent.
2. **0:30–1:30, one real request through Telegraph.**
   - Show the request and the answer.
   - The answer opens with the direct sentence. The scored field follows under the intent's own name (`filing_count`,
     `gas_price_gwei`, `matched`), then `checked_at` and a `receipt` of every upstream read.
   - Good live example: EVENT_OUTCOME, "Will Club Atlético de Madrid win on 2026-02-21?" → "Yes: Atlético Madrid beat
     Espanyol 4–2…", with the ESPN record it was read from. The engine routed all 77 ranked event requests of 28–29 Nov
     to LiveCert (Daemon feed, `routed-requests-2026-11-28-29.json`).
3. **1:30–2:30, check it yourself.**
   - Open the receipt's upstream URL: SEC EDGAR, the Federal Register, or an RPC `eth_gasPrice`.
   - Show the value matches. Then show a refusal: a malformed address gets an error that teaches the contract, not a guess.
4. **2:30–3:30, the evidence.**
   - The network's leaderboard for an intent, from `/api/miners`, with the epoch.
   - The availability report and the capacity test.
   - The release record with preflight gates.
5. **3:30–4:00, how to try it.** The integration doc, one `curl`, and the costs and limits below.

## 03 How to run it (reviewer steps)

Prerequisites: `curl`. No key is needed for the direct route.

```bash
curl "https://miner-wine.vercel.app/sec-filings?entity=Ozempic&period=last%2012%20months"
curl "https://miner-wine.vercel.app/gas-price?chain=ethereum"
curl "https://miner-wine.vercel.app/dns?domain=example.com&type=A"
```

- **Expected:** the first returns `filing_count` (US Federal Register documents naming the entity in the period) with
  `register: "Federal Register"` and the document URLs.
- **Through Telegraph:** recipes per mission intent are in `docs/INTEGRATE_LIVECERT.md`.
- **Network:** Telegraph devnode, Base Sepolia registry (testnet).
- **Price:** `min_price_usdc` 10,000 base units ($0.01).
- **Upstream cost to us:** $0 per request. Free keys with quotas: Groq, OpenAlex, NVD.
- **Known limitations:** `GAPS.md`, and the "Not verified" sections of each evidence folder.

## 04 Evidence

| What | Where |
|---|---|
| Per-intent standing with ranks, epochs and ties | `track1-miner/docs/evidence/submission-2026-12-01/scores-e87-e93.txt` (and `.json`; epochs 87–93, read 2026-12-01 07:57 UTC with `tools/recent-scores.mjs`). From epoch ~68 the network judges with a 512-token model (MiniCheck): top scores on generically judged intents sit about 0.15–0.25 for every miner, and rank is not the epoch score. Judge of each intent, read 2026-12-01 ~08:10 UTC: `submission-2026-12-01/judges.json`. Family adapters: company registry (316) 0.19–0.94 (rank 1 in e91, 3 in e93); smart contract audit (312) 0.00–0.87 (rank 2–3 when scored; no row in e90 and e93); sanctions (369) 0.03 vs top 0.93 in e93; translation (352) 0.00 vs 0.71 in e93; sentiment (346, ours) 0.01–0.13 vs 0.94–0.98; fact check (348, ours) 0.00. Comparators, e87–93: SSL 1.00, currency 1.00, crypto price 0.94–1.00, weather 0.47–1.00. The other 30 intents use the generic judge |
| Disclosure: two family judges are our own evaluators (G402) | **Paste into the evidence field.** "Two of the family judges that score this miner are evaluator adapters we built and registered from the same wallet as the miner (`0xdAd2…A39e`): FACT_CHECK (registration 348) and SENTIMENT_ANALYSIS (346), both active since 2026-11-30 15:48 UTC (`GET /engine/v1/intents/<id>` → `evaluation.adapter.author`). Both are public in `Harshyadav442277/telegraph-factscore`. Sentiment answers were not changed after that judge went live; we score 0.01–0.13 under it, rank 7–16. For fact check, on 2026-12-01 07:38 UTC we shipped a leaner default reply after running adapter 348 locally on 23 of our answers (0.010 → 0.188; the run is not saved as a separate record). It is the same lean shape shipped on four other routes judged by adapters or the generic judge we did not build; the full reply is one `detail=full` away. Our FACT_CHECK scores in epochs 90–93 were 0.000–0.0015, rank 10–12. Please weigh our FACT_CHECK and SENTIMENT_ANALYSIS results with this in mind." |
| Routed paid requests, 28–29 Nov | `…/release-2026-11-29-compact-licensing/routed-requests-2026-11-28-29.json`: **227** `source: user` requests answered by LiveCert in 29 h (all `success`), 8.7% of the feed's 2,622; **81** routed by the engine's ranking (77 EVENT_OUTCOME: every ranked event request in the window), 100 naming LiveCert. Daemon feed, testnet; not app-attributed |
| Availability and latency per endpoint | `…/track1-diagnosis-2026-11-17/availability.md`: 99.76% of 1,653 calls, 45 sweeps |
| Capacity | `…/capacity-ssl-c10-60s.json`: 10 callers, 60 s, 1,691 requests, 0 errors |
| Releases and gates | `track1-miner/docs/evidence/release-*/README.md` (latest with a folder: `release-2026-11-30-chat-web-lean`; production is `82ec665`, the fact-check trim of 2026-12-01, recorded in `GAPS.md` G402 without its own folder; 7/7 in one run at `release-2026-11-27-json-room`) |
| Registration | `GET /api/miners/6126` |
| Paid usage, 1–4 Nov (network, not app-attributed) | 385 user signals; 341 Sepolia receipts, each a 0.01 test-USDC payer-to-Diamond transfer, 3.41 test USDC in all; 15 known payer wallets (Codex re-check, `docs/CODEX_AUDIT_2026-11-22_RESPONSE.md` on `codex/rank1-14-intents`) |
| Consumption (H2 mission apps) | **No qualifying mission app is named or verified.** What the public record does show, 2026-11-28 00:00 to 2026-11-30 ~18:40 UTC (Daemon feed, `evidence/routed-requests-2026-11-28-30/routed-livecert.json`, re-run with `routed.mjs`): 538 requests answered by LiveCert, all `success`; 505 routed by the engine (`routing_mode: auto`) and 33 sent to LiveCert by name; 395 from users and 143 from Daemon collectors; 24 intents; $5.38 in testnet fees ($0.01 a call). Each row has a `signal_hash` anyone can look up. The feed does not name the calling app, and our own test wallet may account for some asks, so this is routing and payment evidence, not app usage |
| Third-party accuracy check (X post by @ThePythonBoy352 promoting the touchstone-checked miner, reposted by the owner, seen 2026-11-30) | Says LiveCert was right on 13/14 of their fact checks while the rank-1 miner for FACT_CHECK got 0/13, and names touchstone-checked as buying from such miners. **Not reproduced by us**: the 14 questions and their grading are not published. Partly corroborated in the public Daemon feed: the same operator (the touchstone-checked miner, operator inferred from the post) probed miners with a made-up domain on 2026-11-29 10:19 UTC (`touchstone-nonexistent-8f3a1c.com`) and LiveCert answered NXDOMAIN correctly. The post promotes a competing miner, so this is not an independent app |
| Public updates on X (@hyadav42774, all tagging @Telegraphprotoc; read from the owner's screenshots 2026-11-30 ~18:20 UTC) | 2026-11-24 CONTRACT_OBLIGATION_AUDIT evaluator first canonical scorer (82.76% on 29 hidden pairs, hackathon entry disclosed, pinned): **LINK NEEDED**. 2026-11-26 miner lesson: BLS has no October 2025 CPI, we served "NaN%", the fix and its GitHub commit: **LINK NEEDED**. ~2026-11-29 foundation switch to MiniCheck, two evaluators registered: **LINK NEEDED**. 2026-11-30 TEXT_SUMMARIZATION evaluator canonical (95.65% on 23 hidden pairs) with the network record link: **LINK NEEDED**. Engagement is small (0–2 replies, under 100 views each). Only the miner-lesson post is about this miner; the other three are evaluator work |

## 05 Public summary (draft, about 120 words)

> LiveCert is a Telegraph miner that sells checkable answers across 44 intents, from sanctions screening and SEC or
> Federal Register filings to gas prices, DNS and CVE scores. Every answer starts with the direct answer, then the
> scored value under the intent's own field name, then a receipt of the primary sources it read (on request with `detail=full` for contract
> audits, company registry lookups, chat, web search and fact checks), so an app or a reviewer can re-check it. Each source's terms are recorded in a public ledger, and a licence gate refuses the
> sources that bar resale for a commercial deployment; on this testnet deployment the gate is off. It is live at
> miner-wine.vercel.app and registered on the Telegraph devnode (registration 6126). Try it with the curl lines in
> the README. Integration recipes for each mission are in docs/INTEGRATE_LIVECERT.md. Issues and reproduction
> reports are welcome on GitHub.

## 06 Showcase permission

Owner's choice. Suggested: text, recordings and the tutorial may be shared publicly; buyer introductions yes.
