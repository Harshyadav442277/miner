# Thesis: Apps & Agents entry, ready to paste

> **OUT OF DATE, do not paste.** Thesis was rebuilt on 8 Dec as an audit of written assumptions (commit eba5b4e).
> This text and the demo video describe the earlier app and are to be redone after the owner has checked the build.

**Closes 2026-12-08 08:00 UTC (13:30 IST).** Apps are submitted on the website only (anjoman.ai dashboard, hackathon
submit page), signed in with the LiveCert wallet account. The signed API does not take apps. Last updated 2026-12-08
~07:10 UTC. The app form itself has not been seen. Field names in brackets are the ones the miner API uses.
No length limit is documented.

**Before submitting:**
1. (Done 8 Dec: a real wallet check worked.)
2. Open the submit page and confirm this account can file an Apps & Agents entry.
3. Upload the video (see Demo video) and paste its link.

**You still have to supply:** contact name, contact email, Discord username, showcase permission (and buyer
introductions), and any X or other public posts you want counted.

---

## Project name (projectName)

Thesis

## Track and mission (missions)

Apps & Agents. Mission: **asset-management** (13): every Telegraph answer carries a receipt, and every company figure links to its SEC filing.

## GitHub repository (githubUrl)

https://github.com/Harshyadav442277/thesis

## Working / reviewer link (accessUrl, liveUrl)

https://thesis-tripwire-next.vercel.app

## Demo video (demoUrl)

**PENDING.** The file is `thesis-demo.mp4` (2 min 54 s, re-cut 8 Dec 07:05 UTC), at the root of this worktree and in
`%LOCALAPPDATA%\thesis-video\`. Upload it (YouTube, as for the miner video, or a release on the thesis repository) and
paste the link here. It opens with 42 seconds of the live reason check, then shows recorded purchases and typeset real command output (the
older part still shows the earlier form); no browser wallet payment.

## GitHub username that starred telegraphprotocol/bounties

Harshyadav442277

## Short public summary (publicSummary)

Thesis checks whether the reasons you own a stock are still true. Say "sales keep growing and debt stays low" and it
compares the company's latest SEC reports with a year earlier, shows the evidence against you and links the filing
(free, from the SEC's public data). It also watches the price and new 8-K filings with answers bought through
Telegraph, each with a receipt. Fixed rules, no language model: HOLDING, WEAKENING, BROKEN or UNKNOWN. A missing answer
is never shown as fine. The reason check is on the web page and over MCP; the alerts also run from the command line and OpenClaw.
Telegraph testnet.

## Who is it for, and how often?

An analyst, portfolio manager or private investor holding a concentrated position for stated reasons. The reasons need
re-checking several times a day to weekly; scheduled alert runs default to every 6 hours. The reason check runs on demand.

## What does it improve?

A reason for holding a stock goes stale quietly: a price slips, a company files an 8-K, the market value drifts.
Checking by hand gets skipped. Thesis does the check, and for scheduled alerts speaks when a status changes.

## What does it do today?

Checks six stated reasons (sales, profit, profit per sale, cash, debt, share count) against the company's own SEC
reports, free and without a wallet. Lists recent SEC 8-K filings with dates and links. Buys three kinds of answer through Telegraph (`STOCK_PRICE_US_EQUITY`, `REGULATORY_FILING_MONITOR_GENERAL`,
`FINANCIAL_DATA_GENERAL`), judges them with fixed rules, buys one routed second opinion for bad news about a price or
market value, keeps every receipt, enforces spending caps ($0.60 per run, $2.00 per thesis and overall) and never
buys the same thing twice in a window. Alerts run on the web (your wallet signs each purchase), the command line, an MCP
server and an OpenClaw automation.

## Why would someone adopt it?

It answers "is my reason still true?" with the company's own numbers and a link to the filing, free. Every bought
alert names the purchase and signed record behind it, at about one test cent each. It refuses to guess: wrong company, refused answer or related-party-only evidence is UNKNOWN. Before
any signature it confirms the miner is still the one it expects.

## How can someone try it? (howToRun)

No wallet: open the link, pick a company (try TSLA), type "sales and profit keep growing", press "Check my reasons".
For the bought Telegraph answers, press "See a real result, no wallet needed".

With a wallet (Ethereum Sepolia, free test money): connect, get test ETH from a Sepolia faucet, press "Get test
USDC" and "Add funds" in the wallet menu, pick AAPL, keep "drops by 10%", press Check now and sign each message.
(That is the alerts part; the reason check above needs none of this.)
Expected: a status card per alert; the first percent check records the starting point.

No wallet, no key, offline (Node 24, no packages):

```
git clone https://github.com/Harshyadav442277/thesis && cd thesis
node apps/thesis/bin/thesis.mjs run apps/thesis/theses/aapl.example.json
node apps/thesis/bin/thesis.mjs run apps/thesis/theses/aapl.example.json --scenario wrongentity   # failure case: UNKNOWN
node --test "apps/thesis/test/*.test.mjs"
```

From an agent (MCP): `claude mcp add thesis -- node <path>/apps/thesis/bin/mcp.mjs`, then ask "plan a thesis check
for NVDA: price above 100". Planning, rehearsal and record checks are free; buying stays off unless the owner sets
`THESIS_MCP_LIVE=1` and an API key.

Network: Telegraph testnet (devnode). Costs: $0.01 test USDC per purchase.

## Evidence (evidence)

- Reason check, live: https://thesis-tripwire-next.vercel.app/api/facts?cik=1318605 (Tesla). Code: commit `111a8e0`;
  238 tests pass at `2e5bcab`.
- What company figures looked like when bought (8 Dec, three paid asks, $0.03, one refused unpaid):
  https://github.com/Harshyadav442277/thesis/blob/main/apps/thesis/evidence/fundamentals-probe-2026-12-08/answers.json

All purchases below are the author's own test runs on testnet, not external users or demand.

- 16 recorded alert purchases ($0.16 test USDC, not counting the three above): 10 on 1 Dec, 3 on 7 Dec, 3 on 8 Dec, plus 3 probe asks on 1 Dec outside
  the ledger. Receipts: https://github.com/Harshyadav442277/thesis/tree/main/apps/thesis/evidence
- Unattended purchase (a scheduled OpenClaw job nobody triggered), 8 Dec 01:45 UTC:
  https://github.com/Harshyadav442277/thesis/blob/main/apps/thesis/evidence/openclaw/unattended-run-2026-12-08.json
- Signal records from that run:
  receipts file `apps/thesis/evidence/aapl-openclaw/receipts.md` (each links to the node's record)
- Routed second opinion confirming a broken floor (1 Dec, deliberate $10,000 floor on Microsoft):
  https://github.com/Harshyadav442277/thesis/blob/main/apps/thesis/evidence/msft-stress/receipts.md
- Escrow deposit: https://sepolia.etherscan.io/tx/0xaed4523dca9572d6ec6e386dd7214ce9b2df36ac880be5637000493ca7cf698f
- Paying wallet on the receipts: `0xa27b61ca4377dbda503cfd941f08b4161bb0e3b9` (the wallet charged for purchases made with our API key), funded by
  `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e`. Purchases settle in batches: no per-purchase chain transaction.
- The web page's example is a recording taken on 7 Dec, so it lists 13 of the 16.

## Links to paste as content (contentLinks)

- https://github.com/Harshyadav442277/thesis#readme
- https://github.com/Harshyadav442277/thesis/blob/main/apps/thesis/README.md#use-it-from-an-agent-mcp
- https://github.com/Harshyadav442277/thesis/blob/main/apps/thesis/GAPS.md
- the demo video link, and any public posts of yours

## Limitations

- The reason checks use the SEC's public data directly, not Telegraph, and have no Telegraph receipt: company figures
  could not be bought reliably (8 Dec: no figure, "Unverified", and a verdict from 2023 numbers).
- Telegraph supplies price and 8-K filings (market value too from the command line). No products, guidance, news or sentiment.
- One first-choice miner per question. If it cannot answer, the result is UNKNOWN (seen 8 Dec: the market value
  miner's own price source was rate-limiting it).
- The first source is a miner the app names; Telegraph's ranking picks only the second opinion.
- Paying from a real browser wallet was confirmed by the author on 8 Dec (price and filing answers). Automatic checks
  in the browser have not run with a funded wallet. Wallet payment was not re-run after the 8 Dec 07:00 UTC form change.
- The reason check runs only when asked: no schedule and no notification.
- The OpenClaw runs are command jobs: no agent turn, no chat channel, one unattended firing.
- A filing is a flag to read, not a verdict. Testnet only. No external user yet.

## Disclosures

- This team also runs the Telegraph miner **LiveCert (registration 6347)** and enters the Miner and Evaluator tracks.
  Thesis never routes to it on purpose; an answer from it is labelled related party and never counts. Miner
  `referenceforge-numeric` is labelled the same way. Related-party purchases in the evidence: none.
- Reuse: the refusal check and related-party labelling come from our Season I app Morse
  (`telegraph-morse`, commit `e1ddd75`). The rest was written in Season II.
