# /chat, /sanctions-screen, /web-search, /crypto-price — 2026-12-08 05:42-07:03 UTC

Code `68526940` (branch `PR/livecert-route-quality-df51b1`), preview `miner-61rpunc9i-wukong4.vercel.app`
(`dpl_9qcyDrTEKvmSwY3B3tkHmCDXPps8`). **Production is unchanged** (`miner-o0rui5uqd`, `4d5c5bc1`).

## Evidence

| Claim | File or command |
|---|---|
| Production before | `before-*.json` (`probe.mjs` on the `q-*.json` questions) |
| Preview after | `preview-a.json` (sanctions, price; build `973f58c5`), `preview-b.json` (web; `973f58c5`), `preview-c.json` (chat; `81d27a5f`), `preview-final.json`, `preview-ecb2.json` (`68526940`) |
| Unit tests | `npm run test:unit` 1419/1419 at `68526940`, replica outside OneDrive (baseline 1380/1380) |
| Sanctions held-out, 174 cases, same index file | `ho-before.json` 169 ok / 2 wrong / 2 overconfident / 1 weak; `ho-after.json` 170 / 0 / 2 / 2 (runner: `../sanctions-heldout-2026-12-06/run.js`) |
| 160 sentences about 20 innocent parties, real lists | `sanctions-real-lists-after.txt`: 0 false matches, 0 wrong names; 80 `no_match`, 80 `unknown` (`real-sanctions.cjs`) |
| Intent checks, local build, no model key | `intent-answers-local-68526940.txt` 36/44. Failures: five model routes and translation (no key), ip-api (laptop), and WEB_SEARCH once (news fetch; the first run passed it and the same question answered 3/3 afterwards) |

New tests were written first and seen to fail before the fix for sanctions, price, chat and the ECB fallback. The
first web search tests were written first, but were run against the old code only after the fix had been written (8 of
8 failed there).

## Primary sources used to grade

PostgreSQL, Python, Node end of life: endoflife.date. ECB rates: `data-api.ecb.europa.eu` (DFR 2.50% since
2026-09-16). Fed range: `markets.newyorkfed.org` EFFR (3.75-4.00%). 2026 F1 champion: Wikidata `Q115942640`.
Nobel Peace and Physics 2026: `api.nobelprize.org`. Apple iPhone Duo: apple.com newsroom, seen through a web
search. Prices: Coinbase and Kraken public tickers. Sanctions: the same names sent alone to the route.
MK-2870 not approved: web search results only.
