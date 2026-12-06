# LiveCert availability, latency and serving cost

Generated 2026-12-06T10:40:55.731Z from 97 sweeps, 2026-11-04T21:03:18.234Z to 2026-12-06T02:43:23.904Z, of https://miner-wine.vercel.app (tools/availability.mjs, run by the `uptime` workflow every 30 minutes).

- **Sweeps with every endpoint up:** 95/97 (97.94%)
- **Endpoint calls answered:** 3885/3889 (99.90%). Up = HTTP 200 with a non-empty `answer`.
- **Upstream cost per request: $0.** Every upstream is keyless or on a free key; the binding limits are listed per endpoint.

| Endpoint | Up | Availability | Licence refusals | p50 ms | p90 ms | Upstreams | Binding limit |
|---|---:|---:|---:|---:|---:|---|---|
| /ssl-check | 97/97 | 100.0% | 0 | 425 | 1016 | none (computed in the function) | — |
| /storm-alert | 97/97 | 100.0% | 0 | 625 | 804 | metno, nominatim | Nominatim policy: 1 request a second (places table answers most weather places first) |
| /papers | 97/97 | 100.0% | 0 | 1167 | 3449 | doaj, groq, openalex | Groq free-tier key: per-minute and per-day quotas; OpenAlex free key: metered daily |
| /translate | 97/97 | 100.0% | 0 | 361 | 580 | groq | Groq free-tier key: per-minute and per-day quotas |
| /ip-geolocate | 71/71 | 100.0% | 7 | 366 | 584 | ip-api, ipinfo, ipwhois | — |
| /weather-forecast | 97/97 | 100.0% | 0 | 230 | 521 | awc, metno, nominatim, nws | Nominatim policy: 1 request a second (places table answers most weather places first) |
| /extract | 97/97 | 100.0% | 0 | 88 | 156 | groq | Groq free-tier key: per-minute and per-day quotas |
| /headlines | 71/71 | 100.0% | 7 | 503 | 586 | google-news | — |
| /wallet-balance | 97/97 | 100.0% | 0 | 181 | 253 | 1rpc, chain-rpcs, drpc, ensideas, flashbots, merkle, publicnode | — |
| /tx-lookup | 97/97 | 100.0% | 0 | 67 | 109 | 4byte, blockscout, chain-rpcs, dns-resolvers, doaj, drpc, eu-sanctions, merkle, ofac, ofac-list, openalex, openchain, publicnode, routescan, uk-sanctions, un-sanctions | OpenAlex free key: metered daily |
| /cve | 97/97 | 100.0% | 0 | 190 | 3687 | cve, nvd, ofac-list | NVD free key: rate-limited |
| /news-search | 71/71 | 100.0% | 7 | 1239 | 2132 | endoflife, google-news, groq, openfda, wikidata, wikipedia | Groq free-tier key: per-minute and per-day quotas |
| /convert | 97/97 | 100.0% | 0 | 444 | 653 | bitstamp, coinbase, ecb, frankfurter | — |
| /gas-price | 97/97 | 100.0% | 0 | 107 | 148 | chain-rpcs, drpc, merkle, publicnode | — |
| /financial | 97/97 | 100.0% | 7 | 127 | 314 | bitstamp, coinbase, coingecko, coinpaprika, ecb, frankfurter, nasdaq, sec, yahoo | — |
| /fraud-check | 97/97 | 100.0% | 0 | 72 | 120 | 4byte, blockscout, chain-rpcs, dns-resolvers, doaj, drpc, eu-sanctions, merkle, ofac, ofac-list, openalex, openchain, publicnode, uk-sanctions, un-sanctions | OpenAlex free key: metered daily |
| /token-holders | 97/97 | 100.0% | 0 | 299 | 920 | blockscout, coingecko | — |
| /research | 97/97 | 100.0% | 0 | 3278 | 7077 | clinicaltrials, ebi, groq, ncbi, openfda, wikipedia | Groq free-tier key: per-minute and per-day quotas |
| /crypto-price | 97/97 | 100.0% | 0 | 96 | 194 | bitstamp, coinbase, ecb, frankfurter | — |
| /stock-price | 71/71 | 100.0% | 7 | 2203 | 3275 | bitstamp, coinbase, coingecko, coinpaprika, ecb, frankfurter, nasdaq, sec, yahoo | — |
| /cross-chain | 97/97 | 100.0% | 0 | 67 | 111 | 4byte, blockscout, chain-rpcs, drpc, layerzero, merkle, openchain, publicnode | — |
| /event-outcome | 97/97 | 100.0% | 0 | 360 | 682 | bitstamp, coinbase, ecb, espn, frankfurter, groq, manifold, nyfed, polymarket, wikidata | Groq free-tier key: per-minute and per-day quotas |
| /url-scan | 97/97 | 100.0% | 0 | 236 | 302 | dns-resolvers | — |
| /web-search | 97/97 | 100.0% | 7 | 1226 | 2505 | bitstamp, clinicaltrials, coinbase, ebi, ecb, endoflife, frankfurter, google-news, groq, ncbi, openfda, tech-docs, wikidata, wikipedia | Groq free-tier key: per-minute and per-day quotas |
| /sentiment | 97/97 | 100.0% | 0 | 338 | 626 | groq | Groq free-tier key: per-minute and per-day quotas |
| /classify | 97/97 | 100.0% | 0 | 346 | 521 | datamuse, groq | Groq free-tier key: per-minute and per-day quotas |
| /research-synthesis | 97/97 | 100.0% | 0 | 1797 | 5255 | clinicaltrials, doaj, ebi, groq, ncbi, openalex, openfda, wikipedia | Groq free-tier key: per-minute and per-day quotas; OpenAlex free key: metered daily |
| /fact-check | 97/97 | 100.0% | 0 | 525 | 971 | groq, tavily, wikipedia | Groq free-tier key: per-minute and per-day quotas; Tavily paid key: not set in production, unused |
| /sanctions-screen | 97/97 | 100.0% | 0 | 1944 | 3882 | eu-sanctions, ofac, ofac-list, uk-sanctions, un-sanctions | — |
| /company-registry | 97/97 | 100.0% | 0 | 908 | 1202 | eu-sanctions, gleif, ofac, ofac-list, sec, uk-sanctions, un-sanctions | — |
| /sec-filings | 97/97 | 100.0% | 0 | 323 | 493 | eu-sanctions, federal-register, ofac, ofac-list, sec, uk-sanctions, un-sanctions | — |
| /transfer-verify | 97/97 | 100.0% | 0 | 68 | 108 | 4byte, blockscout, chain-rpcs, dns-resolvers, doaj, drpc, eu-sanctions, merkle, ofac, ofac-list, openalex, openchain, publicnode, routescan, uk-sanctions, un-sanctions | OpenAlex free key: metered daily |
| /macro | 97/97 | 100.0% | 0 | 234 | 342 | bls, ecb, eurostat, nyfed, ons, worldbank | — |
| /url-reputation | 97/97 | 100.0% | 0 | 115 | 173 | dns-resolvers | — |
| /answer | 97/97 | 100.0% | 0 | 949 | 1797 | endoflife, groq, wikidata, wikipedia | Groq free-tier key: per-minute and per-day quotas |
| /dns | 97/97 | 100.0% | 0 | 86 | 127 | dns-resolvers | — |
| /token-supply | 97/97 | 100.0% | 0 | 192 | 296 | 1rpc, blockscout, chain-rpcs, coingecko, drpc, ensideas, flashbots, merkle, publicnode | — |
| /keywords | 8/10 | 80.0% | 0 | 87 | 121 | none (computed in the function) | — |
| /vuln-triage | 8/10 | 80.0% | 0 | 250 | 778 | none (computed in the function) | — |
| /onchain-metric | 87/87 | 100.0% | 0 | 156 | 196 | 1rpc, blockscout, chain-rpcs, coingecko, drpc, ensideas, flashbots, merkle, publicnode | — |
| /chat | 61/61 | 100.0% | 0 | 880 | 1755 | endoflife, groq, openfda, wikidata, wikipedia | Groq free-tier key: per-minute and per-day quotas |
| /code-review | 61/61 | 100.0% | 0 | 567 | 700 | endoflife, groq, openfda, wikidata, wikipedia | Groq free-tier key: per-minute and per-day quotas |
| /contract-audit | 61/61 | 100.0% | 0 | 66 | 157 | endoflife, groq, openfda, wikidata, wikipedia | Groq free-tier key: per-minute and per-day quotas |
| /generate | 61/61 | 100.0% | 0 | 1276 | 1773 | endoflife, groq, openfda, wikidata, wikipedia | Groq free-tier key: per-minute and per-day quotas |
| /security-review | 53/53 | 100.0% | 0 | 64 | 105 | dns-resolvers, groq, npm-registry, osv, pypi | Groq free-tier key: per-minute and per-day quotas |

A licence refusal (`not_licensed`) passes the spot-check bar and counts as up; the refusals column shows it is not service.
Sweeps before 2026-11-05 did not record refusals, so their refusals read 0.
Latency is one call per endpoint per sweep from a GitHub-hosted runner, so it includes that runner's round trip to Vercel.
These are our own direct calls: availability evidence only, never use or demand.
