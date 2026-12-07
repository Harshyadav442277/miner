# Licensing decision brief, 2026-12-06 (QUALITY worker, G429)

Decision for the owner. `LICENCE_GATE` was NOT changed and `miner.yaml` was not touched. Season II payments are testnet and the gate is off by owner decision (2026-11-07); this brief says what a paying business would need.

**Reading limits.** Terms read in this session were fetched with a page summariser (WebFetch), so each finding names the URL and date but the clause wording needs a human re-read before anyone relies on it. Prices and "alternatives" below are candidates from general knowledge, **not read today**; none is a recommendation to buy. Items marked "none found" mean no alternative whose terms were read.

## A. The ten barred sources, per affected route

Status and read dates are from `src/sources.ts` (read 2026-10-23/24, Coinbase page 403 to a script on 2026-11-08, CoinPaprika 2026-11-22). Behaviour under gate=on is from `sources.ts` (`SERVES_NOTHING`, `permitted`) and `cryptoprice.ts`.

| Route(s) | Barred source(s) and the bar | Licensed alternative | Cost / terms (read?) | Answer under `LICENCE_GATE=on` |
|---|---|---|---|---|
| `/stock-price` | Yahoo Finance (no automated collection, no income from its APIs) and Nasdaq (personal, non-commercial; no automated capture) | None found with terms read. Candidates: a licensed market-data API with a redistribution clause (for example Twelve Data, Finnhub, Tiingo, Polygon; terms not read). SEC EDGAR is public domain but carries filings, not quotes | Unread; redistribution usually needs a business or enterprise plan, price not checked | **Refuses every request** (`SERVES_NOTHING`, `not_licensed`). Held-out H056-H060 and H178 would all refuse |
| `/financial` (equity) | Yahoo, Nasdaq (price, range, volume, cap fallback) | Same as above | Same | Price statistics, market cap (needs a price) and P/E go; filed figures (revenue, net income, EPS, assets, from SEC XBRL, public domain, `sec` conditional) stay: H052 would still answer |
| `/financial` (token), `/token-holders` fallback, `/token-supply`, `/onchain-metric` market fields | CoinGecko and GeckoTerminal (no redistribution without a signed agreement; Enterprise only) | CoinGecko paid API with a commercial plan, redistribution only on Enterprise (per `sources.ts`); Blockscout holder counts need no market data | CoinGecko price list not read today | Token statistics refused; holder counts fall back to Blockscout only (H081, Base, would not be answered while Blockscout's Base host is unreachable, as it was from this laptop) |
| `/crypto-price`, `/convert` crypto, `/event-outcome` price closes | Coinbase (no redistribution to any third party), CoinPaprika, CoinGecko | **Already licensed:** Bitstamp is the primary (`conditional`: allows commercial redistribution under a signed Data License Agreement, `met: no`: the agreement is not signed) | Agreement must be requested from Bitstamp; terms at https://www.bitstamp.net/api/ read 2026-10-24, not re-read | Bitstamp only. Coins Bitstamp lists no pair for (PEPE, TON, HYPE) answer `not_found` with the reason stated. H012-H019 all came from Bitstamp and agree with Kraken to 0.2% |
| `/crypto-price` `aggregate_price` | Needs a second venue | Kraken allows use "only for your own benefit" (cryptoprice.ts, 2026-10-24); no other venue with terms read | n/a | **Not served, by design** (see section C) |
| `/headlines`, `/news-search`, news half of `/web-search` | Google News RSS (non-commercial feed) | Tavily (paid key; `licensed`; no key set in production); GDELT (open project, terms not read); NewsAPI-type paid APIs | Tavily and NewsAPI prices not read | `/headlines` and `/news-search` **refuse every request**; `/web-search` loses news items and answers from Wikidata, Wikipedia, documentation hosts and filings |
| `/event-outcome` | Manifold (non-commercial; commercial needs a data licence) | Polymarket (terms **unread**: host unreachable to the fetcher), Wikidata (CC0, already used), NY Fed and SEC (public). Manifold sells a data licence on request (`docs.manifold.markets/api`) | Not priced | Manifold markets skipped; resolved events still answer from Wikidata, NY Fed, Bitstamp closes and Polymarket (unread); questions with only a Manifold market become `no_market_found` (H010 "Spain won Euro 2024" would drop to recalled or unresolved) |
| `/ip-geolocate` | ip-api.com, ipwho.is, IPinfo (each bars resale without written consent) | **RDAP from the regional registries**: public, keyless, returns owner, ASN, allocation country. It agreed with the miner's anycast answers for 9.9.9.9, 193.0.14.129 and 2606:4700:4700::1111 in the held-out run. MaxMind GeoLite2 (EULA, account) and IPinfo paid plans are candidates, terms not read | RDAP free; registry acceptable-use terms not read | **Refuses every request** (all three sources barred). An RDAP-only path (owner, ASN, registered country, no city) is the cheapest licensed answer and is not built |

## B. Sources marked `unread` or `unclear` in `sources.ts`

`sources.ts` at f6d8507c has **15** `unread` entries (1rpc blockscout drpc ensideas espn eurostat layerzero merkle npm-registry nyfed openchain polymarket pypi routescan tech-docs). The owner's 13 is not reproducible from the file; the two extra are most plausibly `espn` and `polymarket` (the entries that say "used since 2026-11-27" or "unreachable"), but that is an inference, not checked.

| Source | Read 2026-12-06 | Finding | Proposed status (patch `02-...patch`) |
|---|---|---|---|
| eurostat | https://ec.europa.eu/eurostat/help/copyright-notice | Reuse, commercial included, with acknowledgement; CC BY 4.0; some third-party and trade data excluded | conditional (credit Eurostat, indicate changes) |
| nyfed | https://www.newyorkfed.org/privacy/termsofuse ("Permissible Use") | Licence to use, copy, distribute for business purposes; keep copyright line; label changes; working papers excluded | conditional (copyright line: `partly`) |
| npm-registry | https://docs.npmjs.com/policies/open-source-terms | Public Registry data may be replicated via the Public APIs; no unreasonable volume | conditional (met) |
| pypi | https://policies.python.org/pypi.org/Terms-of-Service/ (the Terms of Use page is superseded since 2025-02-25) | API Terms: excessive frequency can be suspended; no clause on metadata reuse; Acceptable Use Policy not read | unclear |
| tech-docs | https://docs.python.org/3/license.html; https://nodejs.org/en/about/branding | Python docs: PSF License v2, permissive. nodejs.org: "All rights reserved", no content licence named | unclear |
| espn | https://disneytermsofuse.com/ | The page that loaded carried only the table of contents; "Usage Rules" not retrievable | unread (still) |
| polymarket | polymarket.com/tos, docs.polymarket.com | Host did not resolve from the fetcher | unread (still) |
| drpc, 1rpc, blockscout, routescan | drpc.org/terms, 1rpc.io/terms, blockscout.com/terms-of-use, routescan.io/terms | HTTP 404 on each guessed URL | unread (still); owner or a browser session must find the real terms pages |
| layerzero | layerzeroscan.com/terms | HTTP 429 | unread (still) |
| openchain | openchain.xyz/terms redirects to 4byte.sourcify.dev/terms | That page 404s. **The host `api.openchain.xyz` the miner calls appears to have moved to Sourcify's 4byte service**: worth a check that the call still answers | unread (still) |
| merkle, ensideas | not fetched (economy) | none | unread (still) |

`unclear` (not re-read; basis as recorded in `sources.ts`): chain-rpcs (no licence terms for relaying results), clinicaltrials (US public domain, international copyright on some entries), dns-resolvers (resolver service terms, no relay clause), flashbots (no clause on relaying), groq (agreement forbids reselling the Cloud Services; a Customer Application is allowed), publicnode (bars redistributing Service Content; on-chain data is public). `un-sanctions` is the sanctions worker's.

## C. `aggregate_price` on `/crypto-price` (G431)

Manifest text: "CoinGecko's cross-venue aggregate as a cross-check or fallback", and `aggregate_price` in the returned fields. The code stopped calling CoinGecko, Coinbase-as-primary and Kraken on 2026-10-24 because none allows redistribution; one venue (Bitstamp) is served and the answer says "from one exchange". A true cross-venue figure needs a second venue whose terms permit it; none has been read. **Decision: not served.** The manifest text is stale (it describes sources the code no longer uses) and can only be corrected with an `updateMiner` signature. Until then `openapi.json` and the QUICKSTART should say the field is declared and not served (docs pass not done).

## D. Notices are per endpoint, not per answer (defect found)

`licensingFor` builds `notices` from every source the endpoint's import graph can reach, so a Bitstamp-only BTC price carries "European Central Bank data are available free of charge" and a Yahoo stock price carries the same ECB notice. The notice claims data the answer did not use. Fix (shared file `sources.ts` / `envelope.ts`): derive notices from the hosts in the answer's own `receipt.upstream`. Not in the patch set: needs a test through the envelope, which is shared.

## E. What I would do before a paying launch (ranked)

1. Sign Bitstamp's Data License Agreement (the only crypto route that is conditional rather than barred).
2. Build the RDAP-only `/ip-geolocate` (free, licensed, already shown to agree).
3. Choose a licensed equity-quote vendor, or accept that `/stock-price`, `/financial` quotes refuse under gate=on.
4. Choose a news source (Tavily key is the nearest: already `licensed`, only the key is missing).
5. Re-read the unread terms in a browser (dRPC, 1RPC, Blockscout, Routescan, LayerZero, ESPN, Polymarket) and move the entries off `unread`.
