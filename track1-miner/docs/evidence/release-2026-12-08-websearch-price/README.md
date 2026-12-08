# Release 2026-12-08 ~02:17 UTC (07:47 IST): web search and crypto price

Owner: "work on web search and crypto price usd and deploy and update all required things".

| | |
|---|---|
| Build commit | `4d5c5bc1` (on `origin/main`) |
| Preview | `miner-4qeoc8cw3-wukong4.vercel.app`, `dpl_7CswWxStXGaLhJD6XXX8afJ2ngJL` |
| Production | `miner-o0rui5uqd-wukong4.vercel.app`, `dpl_G96PyisRn7vJz1bMgaosYMmgZ7bA` |
| Rollback | `miner-fsdp1gzw2-wukong4.vercel.app`, `dpl_8wJNEJopwBGxAXipSxAz6DZB1hYL` (`5e1504bb`) |

## Gates

| Gate | Result | Note |
|---|---|---|
| unit on the exact tree | 1380/1380 | fresh tree outside OneDrive, before the deploy |
| preflight | 6/7 | `preflight.txt` |
| verify-deploy | failed in preflight, all checks pass alone | one check slow in preflight (p95 8.2 s); `verify-deploy-alone.txt` |
| registration 6347 | active, endpoint ok | `watch.txt`; read again 05:35 UTC, same |

## What changed, and the evidence

Before: `../websearch-price-2026-12-08/` (`preview-4d5c5bc1.json` is the release preview). After: this folder.

- Another time ("in 2020", "last week", "all-time high", "next month") was answered with today's price; now declined.
- "2.5 BTC" and satoshis are valued; Tron, Stellar, Toncoin, Shiba Inu, Polygon, Uniswap and other names, and
  `ETHUSDT`/`SOLUSD`, are priced; a dated question fills `price_usd` with that day's close.
- Web search with a `topic` now answers release and office questions from the record, not from a headline.
- A named version's release date and "Node.js LTS" are read from endoflife.date; record answers carry a source URL.
- The five coins the scorer asks about (BTC, ETH, SOL, BNB, XRP) are priced as before: `five-keys-after.json`, at
  most 55 basis points from Coinbase and Kraken (tolerance 100).

One existing test changed: its example of a name outside the table was "Shiba Inu", now in the table; it is
"Floki Inu" and asserts the same.

## Not fixed (`web-after.json`)

- "What was the price of bitcoin in 2020?" on `/web-search` no longer gives today's price, but its `brief` is an
  unrelated headline. It does not answer.
- "Will Apple release a foldable iPhone?" briefed "Yes, Apple will release a foldable iPhone", a model sentence.
- "MK-2870 has not yet received FDA approval" is the model's memory, not a read record.
- The ECB question is briefed "decide on rates from meeting to meeting": true, and not the decision.
- The 2025 Nobel question names no winner; the Nvidia answer repeats a headline's "reinstated".
- "Compare BTC and ETH" prices only BTC.
