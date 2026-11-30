# LiveCert, Miners / Providers: submission pack (rules §08), draft of 2026-11-17, facts refreshed 2026-11-30

The deadline is Dec 1, 2026, 23:59 UTC (Dec 2, 05:29 IST). The owner submits through the H2 website; Claude drafts.
Every figure here comes from a dated evidence file. Re-read each figure, and replace any older than a week, on the
day of submission.

## 01 Project details

| Field | Value |
|---|---|
| Track | Miners / Providers |
| Project | LiveCert, miner id 4433, slug `livecert`, registration **6126** (manifest `f47f018`, hash `0xbad6049c…`; active per `GET /api/miners/6126`, and 44 of 44 intents `online` per `GET /miner-status?miner=livecert`, both read 2026-11-29 ~13:00 UTC; 5292 is superseded; re-check before submitting) |
| Endpoint | `https://miner-wine.vercel.app` (`/health` shows it is up; each answer's `receipt.deployment` names the release; `docs/openapi.json` describes every route) |
| Intents | 44: `GET https://devnode.telegraphprotocol.com/api/miners/6126` → `supported_intents` |
| Missions | The intents touch all 15 missions (`track1-miner/docs/evidence/track1-diagnosis-2026-11-17/missions/matrix.json`) |
| Wallet | `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e` (fee and miner address) |
| GitHub user that starred `telegraphprotocol/bounties` | `Harshyadav442277` (starred; checked with the GitHub API 2026-11-29) |

Note, 2026-11-30: `/contract-audit`, `/company-registry`, `/chat` and `/web-search` reply without some metadata (`receipt`, `confidence`, licensing, by route) unless called with `detail=full`; the
registry also leaves `reason`, `not_in_sources`, `us_filer`, `other_candidates` and `confidence` to `detail=full`, which the
signed manifest's field list does not yet say. All four keep `checked_at`.

## 02 Demo script (2–5 min, screen recording)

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
| Per-intent standing with ranks, epochs and ties | `track1-miner/docs/evidence/release-2026-11-30-registry-bare-name/epochs-77-83.txt` (epochs 77–83, read 2026-11-30 ~01:28 UTC). From epoch ~68 the network judges with a 512-token model (MiniCheck): top scores on judged intents fell to about 0.1–0.4 for every miner, and rank is not the epoch score. Smart contract audit and company registry moved to family adapters in e82–e83 (we have no audit row there and score 0.41 on registry). Deterministic intents, e77–83: SSL 1.00, currency 1.00, crypto price 0.91–0.98, weather 0.64–0.95. Refresh on submission day |
| Routed paid requests, 28–29 Nov | `…/release-2026-11-29-compact-licensing/routed-requests-2026-11-28-29.json`: **227** `source: user` requests answered by LiveCert in 29 h (all `success`), 8.7% of the feed's 2,622; **81** routed by the engine's ranking (77 EVENT_OUTCOME: every ranked event request in the window), 100 naming LiveCert. Daemon feed, testnet; not app-attributed |
| Availability and latency per endpoint | `…/track1-diagnosis-2026-11-17/availability.md`: 99.76% of 1,653 calls, 45 sweeps |
| Capacity | `…/capacity-ssl-c10-60s.json`: 10 callers, 60 s, 1,691 requests, 0 errors |
| Releases and gates | `track1-miner/docs/evidence/release-*/README.md` (latest: `release-2026-11-30-registry-bare-name`; 7/7 in one run at `release-2026-11-27-json-room`) |
| Registration | `GET /api/miners/6126` |
| Paid usage, 1–4 Nov (network, not app-attributed) | 385 user signals; 341 Sepolia receipts, each a 0.01 test-USDC payer-to-Diamond transfer, 3.41 test USDC in all; 15 known payer wallets (Codex re-check, `docs/CODEX_AUDIT_2026-11-22_RESPONSE.md` on `codex/rank1-14-intents`) |
| Consumption (H2 mission apps) | **No qualifying mission app is named or verified.** What the public record does show, 2026-11-28 00:00 to 2026-11-30 ~18:40 UTC (Daemon feed, `evidence/routed-requests-2026-11-28-30/routed-livecert.json`, re-run with `routed.mjs`): 538 requests answered by LiveCert, all `success`; 505 routed by the engine (`routing_mode: auto`) and 33 sent to LiveCert by name; 395 from users and 143 from Daemon collectors; 24 intents; $5.38 in testnet fees ($0.01 a call). Each row has a `signal_hash` anyone can look up. The feed does not name the calling app, and our own test wallet may account for some asks, so this is routing and payment evidence, not app usage |
| Third-party accuracy check (X post by @ThePythonBoy352 promoting the touchstone-checked miner, reposted by the owner, seen 2026-11-30) | Says LiveCert was right on 13/14 of their fact checks while the rank-1 miner for FACT_CHECK got 0/13, and names touchstone-checked as buying from such miners. **Not reproduced by us**: the 14 questions and their grading are not published. Partly corroborated in the public Daemon feed: the same operator (the touchstone-checked miner, operator inferred from the post) probed miners with a made-up domain on 2026-11-29 10:19 UTC (`touchstone-nonexistent-8f3a1c.com`) and LiveCert answered NXDOMAIN correctly. The post promotes a competing miner, so this is not an independent app |
| Public updates on X (@hyadav42774, all tagging @Telegraphprotoc; read from the owner's screenshots 2026-11-30 ~18:20 UTC; add links) | 2026-11-24 CONTRACT_OBLIGATION_AUDIT evaluator first canonical scorer (82.76% on 29 hidden pairs, hackathon entry disclosed, pinned); 2026-11-26 miner lesson: BLS has no October 2025 CPI, we served "NaN%", the fix and its GitHub commit; ~2026-11-29 foundation switch to MiniCheck, two evaluators registered; 2026-11-30 TEXT_SUMMARIZATION evaluator canonical (95.65% on 23 hidden pairs) with the network record link. Engagement is small (0–2 replies, under 100 views each) |

## 05 Public summary (draft, about 120 words)

> LiveCert is a Telegraph miner that sells checkable answers across 44 intents, from sanctions screening and SEC or
> Federal Register filings to gas prices, DNS and CVE scores. Every answer starts with the direct answer, then the
> scored value under the intent's own field name, then a receipt of the primary sources it read (on request with `detail=full` for contract
> audits and company registry lookups), so an app or a reviewer can re-check it. Each source's terms are recorded in a public ledger, and a licence gate refuses the
> sources that bar resale for a commercial deployment; on this testnet deployment the gate is off. It is live at
> miner-wine.vercel.app and registered on the Telegraph devnode (registration 6126). Try it with the curl lines in
> the README. Integration recipes for each mission are in docs/INTEGRATE_LIVECERT.md. Issues and reproduction
> reports are welcome on GitHub.

## 06 Showcase permission

Owner's choice. Suggested: text, recordings and the tutorial may be shared publicly; buyer introductions yes.
