# LiveCert

**Withdrawn after a later retest, 29 December:** `WEATHER_FORECAST_GENERAL` (`/weather-forecast`) and `ONCHAIN_TX_LOOKUP_GENERAL` (`/tx-lookup`) are not claimed. The entry claims 14 capabilities; counts below that include these two are superseded.

LiveCert is a Telegraph miner that answers questions with a checkable source: did this payment happen, what did an address hold at a block, who is this
company in its register, which vulnerability should be fixed first. Each reply is JSON. It opens with one sentence, gives the values as fields and says when
they were read. If a source does not answer, the reply says so and gives no figure.

- **Live:** <https://miner-wine.vercel.app>, no key and no login. Schema: [`/openapi.json`](https://miner-wine.vercel.app/openapi.json)
- **On Telegraph:** registration [7187](https://devnode.telegraphprotocol.com/api/miners/7187), slug `livecert`, Ethereum Sepolia testnet, 0.01 test USDC a request
- **This branch, `release/miner`, is what production runs.** Everything below was measured on 29 December 2026 at commit `7c5877a`

## Capabilities entered in Season II Part 2

The registration lists 48 Intents. The entry claims these 16. Each route links to a working example. "Review" is an internal review with new cases by
someone who did not write the fixes; "Replay" and "Median" come from the script below.

| Intent | Route | Consumer question, source and limits | Review | Replay | Median |
|---|---|---|---:|---:|---:|
| `OPTIMAL_EXECUTION_ROUTE_GENERAL` | [`/swap-route`](https://miner-wine.vercel.app/swap-route?pair=WETH/USDT&amount=37&chain=ethereum) | Best on-chain route to sell a stated amount. Venue contracts at one block. New. Nine tokens on Ethereum, four on Base, six on Arbitrum; no "buy exactly N". | 5/6 | 6/6 | 0.4 s |
| `MINING_HASHPRICE_VERIFY_GENERAL` | [`/hashprice`](https://miner-wine.vercel.app/hashprice?block_height=latest&efficiency=18.3&power_price=0.055&query=Is%20a%2018.3%20J/TH%20miner%20profitable%20at%20%240.055%20per%20kWh%20now%3F) | What a PH/s of Bitcoin mining earns at a block, and does a machine pay? New. Block height or latest, no dates; profit is answered in machine and reason. | 5/6 | 6/6 | 0.8 s |
| `CROSS_CHAIN_STATE_VERIFY_GENERAL` | [`/cross-chain`](https://miner-wine.vercel.app/cross-chain?reference=0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb&chains=ethereum,base) | Same contract or Ethereum header on two chains? Both chains read. consistent is false, not null, when a chain is not read. | 6/6 | 6/6 | 0.4 s |
| `WALLET_BALANCE_CHECK_GENERAL` | [`/wallet-balance`](https://miner-wine.vercel.app/wallet-balance?address=0x8d8d7ea4761e3c0a78652331a844a121a63ac2b3&chain=ethereum&query=What%20was%20the%20balance%20at%20block%2026600000%3F) | What an address holds, now or at a block or day. Public RPC nodes. Past state on Ethereum and Base only. | 6/6 | 6/6 | 0.3 s |
| `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` | [`/token-supply`](https://miner-wine.vercel.app/token-supply?token=0xae78736Cd615f374D3085123A210448E74Fc6393&chain=ethereum&block=26650000) | A token's supply now, at a block or day, or its change. Claimed by contract address; past blocks usually rest on one archive node. | 6/6 | 6/6 | 0.4 s |
| `GAS_PRICE_GENERAL` | [`/gas-price`](https://miner-wine.vercel.app/gas-price?chain=ethereum&query=What%20was%20the%20base%20fee%20on%20Ethereum%20at%20block%2019512345%3F) | What a transfer or swap costs on a named chain, or a past base fee. Comparing chains is not claimed: it failed. | 5/6 | 5/5 | 0.3 s |
| `ONCHAIN_TX_LOOKUP_GENERAL` | [`/tx-lookup`](https://miner-wine.vercel.app/tx-lookup?hash=0x8c526b89448175567276b38d70b020a0029200722694842647a52c50ed085f87) | What happened in this transaction, on which chain? Two nodes agree on the block. For a token transfer the first sentence says 0 ETH moved. | 5/6 | 6/6 | 0.9 s |
| `CRYPTO_TRANSFER_VERIFY_GENERAL` | [`/transfer-verify`](https://miner-wine.vercel.app/transfer-verify?hash=0x90b6bcb6eec9f57aad4162c148c77a625ec161f9b624e9166bbe6ce4ffd0707b&query=Did%20this%20pay%201459.25%20COMP%20to%200xde0e4baa56149d7d0fb0cc94e2c82a0fc3387d6c%3F) | Did this payment happen as claimed, by party, asset and amount? A true claim without an amount shows "0 ETH" beside it. | 6/6 | 6/6 | 0.4 s |
| `URL_SAFE_GENERAL` | [`/url-reputation`](https://miner-wine.vercel.app/url-reputation?url=https://www.rijksmuseum.nl/en/visit) | Which threat filters list this URL? Cloudflare and Quad9 only. A phishing name that no longer resolves gets no listing. | 5/5 | 8/8 | 0.5 s |
| `CORPORATE_REGISTRY_LOOKUP_GENERAL` | [`/company-registry`](https://miner-wine.vercel.app/company-registry?company=Tesco&company_number=00445790&jurisdiction=GB) | Who is this company in its register? GLEIF, SEC; LEI holders only. answer is cut at "PTE."; short names can be missed. | 5/6 | 5/6 | 0.8 s |
| `MACRO_ECONOMIC_INDICATOR_GENERAL` | [`/macro`](https://miner-wine.vercel.app/macro?indicator=UK%20CPI%20inflation&country=GB) | Official inflation, jobs or growth, one country a request. Outside US, UK, euro area: annual. Weakest pair: see below. | 3/6 | 5/6 | 0.4 s |
| `STORM_ALERT_GENERAL` | [`/storm-alert`](https://miner-wine.vercel.app/storm-alert?location=Oregon&query=Are%20there%20any%20active%20weather%20alerts%20in%20Oregon%3F) | Is an official weather warning in force here? US National Weather Service; elsewhere only a grade from MET Norway's forecast. | 6/6 | 6/6 | 0.5 s |
| `WEATHER_FORECAST_GENERAL` | [`/weather-forecast`](https://miner-wine.vercel.app/weather-forecast?location=Hobart&hours=24&query=Will%20it%20rain%20in%20Hobart%20in%20the%20next%2024%20hours%3F) | Will it rain or snow here, and how much? MET Norway. UTC days. Ask rain or snow, not both: "rain or snow" got "No" with rain due. | 5/6 | 5/6 | 0.3 s |
| `REGULATORY_FILING_MONITOR_GENERAL` | [`/sec-filings`](https://miner-wine.vercel.app/sec-filings?company=Boeing&form=10-K&query=When%20did%20Boeing%20file%20its%20latest%2010-K%3F) | What a company filed with the SEC, when, and what it reports. EDGAR. A misspelt name finds nobody; annual figures not tested. | 6/6 | 6/6 | 0.4 s |
| `VULNERABILITY_TRIAGE_GENERAL` | [`/vuln-triage`](https://miner-wine.vercel.app/vuln-triage?cve_id=CVE-2022-3602,%20CVE-2023-4966&exposure=internet-facing) | Which CVE to fix first, and by when? CISA, NVD, FIRST. New. An identifier without "CVE-" is dropped without a word. | 5/6 | 5/6 | 0.3 s |
| `ACADEMIC_SEARCH_GENERAL` | [`/papers`](https://miner-wine.vercel.app/papers?topic=What%20is%20the%20DOI%20of%20%22Initial%20sequencing%20and%20analysis%20of%20the%20human%20genome%22%3F) | Papers by author, title or topic, with DOI. OpenAlex, Crossref. One fresh review call; the order of results is weak. | 1/1 | not run | - |

Sixteen capabilities are at most twelve services. Balance, supply and gas share nodes and code, the two transaction routes share theirs, and the two weather
routes share a place reader and a forecast. `/hashprice`, `/swap-route` and `/vuln-triage` are new since 17 December 2026. The others existed before and were
extended.

## Call it

```bash
curl -G https://miner-wine.vercel.app/token-supply \
  -d token=0xae78736Cd615f374D3085123A210448E74Fc6393 -d chain=ethereum -d block=26650000

curl -G https://miner-wine.vercel.app/transfer-verify \
  -d hash=0x90b6bcb6eec9f57aad4162c148c77a625ec161f9b624e9166bbe6ce4ffd0707b \
  --data-urlencode "query=Did this pay 1459.25 COMP to 0xde0e4baa56149d7d0fb0cc94e2c82a0fc3387d6c?"
```

The second answers "No": the transfer moved 145.925 COMP. Two parameters work on every route:

- `query`: the question in plain words
- `detail=full`: every field, plus a receipt listing the sources read for this answer

Through Telegraph, ask with the Intent ID or name miner 7187. See [Telegraph's guide](https://anjoman.ai/docs/using/mcp-server) for MCP.

**Cases that should be refused:** a hash that does not exist, `block=99000001` on `/token-supply`, `chain=solana` on `/gas-price`, `chain=fantom` on
`/wallet-balance`, `pair=QZXV/USDC` on `/swap-route`, a made-up company, place or CVE.

## Replay the measurements

```bash
node replay.mjs                      # all 91 cases, about 4 minutes
node replay.mjs --only token-supply  # one route
```

Node 20 or later, nothing to install. Of the 91 cases, 60 are compared with a source the script reads itself: RPC nodes, GLEIF, SEC EDGAR, CISA, MET Norway, BLS,
ONS, World Bank, New York Fed, the US National Weather Service and others. Another 6 are links from OpenPhish's public feed, which are only named to the
service and never opened. The other 25 check fixed facts, such as refusing a block that does not exist. `/papers` is not included, because it can use a small shared
model quota.

**29 December 2026, 06:20 to 06:24 UTC: 87 of 91 passed.** Results: [`replay-2026-12-29.json`](replay-2026-12-29.json). We wrote the cases, so this is not a blind test.
Four did not pass:

- `reg-nl`: the Rijksmuseum in the Netherlands is not found under its short name, although GLEIF has the foundation.
- `wx-either`: "rain or snow in Tromso" was answered "No" for snow, while the same sentence said light rain was due. Ask about rain or snow, not both.
- `tri-noprefix`: `2022-3602`, written without `CVE-`, is dropped without a word.
- `macro-cold`: a World Bank figure for a random country and year. The World Bank answers the first request for a series slowly, and `/macro` then gives no figure
  and says the publisher did not answer. This is common on a first request. Asking again usually works.

### The review

90 new cases on the 16 Intents, 05:50 to 06:03 UTC the same day: 80 passed, 8 were incomplete, 2 were honest refusals and none was wrong. The incomplete
answers: a purchase of an exact amount on `/swap-route`; two chains compared on `/gas-price`; a token transfer that opens with "0 ETH" on `/tx-lookup`; an
answer cut at "PTE." on `/company-registry`; two countries compared, and Portugal given its 2025 annual rate although Eurostat has October 2026, on `/macro`; a
deadline read as one UTC day on `/weather-forecast`; and an identifier without `CVE-` on `/vuln-triage`.

## Availability and capacity

GitHub's runners called 43 routes in 52 sweeps from 17 to 29 December: 2,236 of 2,236 calls answered with HTTP 200 and a non-empty answer. That shows the
service was up, not that each answer was right. `/hashprice`, `/swap-route` and `/vuln-triage` are newer and were not in those sweeps.
[Runs](https://github.com/Harshyadav442277/miner/actions/workflows/uptime.yml). Load and other regions were not tested on this build, and the unit cost has not
been measured.

## Sources and licences

[`/sources`](https://miner-wine.vercel.app/sources) lists every upstream with its terms, the date they were read and what is open. For the entered routes:

| Terms | Sources |
|---|---|
| Open or public domain | US National Weather Service, BLS, GLEIF, CISA's exploited vulnerabilities, OpenAlex, Crossref, DOAJ |
| Open, credit required | MET Norway, World Bank, ONS, NVD, FIRST EPSS, OpenStreetMap, ECB |
| Conditions apply | SEC EDGAR (fair-access limits), CVE Program |
| Read, no clear grant found | public RPC nodes, PublicNode, Flashbots, Cloudflare and Quad9 resolvers, Groq |
| Not read yet | dRPC, Merkle, 1RPC, Pocket Network, Blockscout, Routescan, OpenChain, ENS Ideas, LayerZero Scan, Blockstream, Eurostat, New York Fed |
| Bars reuse | CoinGecko/GeckoTerminal, used to look up a token symbol missing from our table. Ask for supply by contract address |

Some other routes of this miner use sources whose terms bar commercial reuse. They are not part of the entry; `/sources` lists them.

This repository has no licence file.

## Limits

- Testnet only. No paid production use is claimed.
- One deployment serves every route, on public RPC nodes and free APIs. If they slow down, so does the answer.
- `/url-reputation` asks two DNS filters and does not read the page. No listing is not proof of safety.
- `/storm-alert` reads official warnings in the United States only. Elsewhere it grades MET Norway's forecast.
- `/weather-forecast` counts days in UTC. It also serves current temperature, which is not entered: out-of-range coordinates got a value for the wrong place.
- `/swap-route` is a read-only quote for an amount to sell. It sends nothing and does not ask market makers.
- `/hashprice` is gross: no pool fee. Its first sentence gives the hashprice; the answer on profit is in `machine` and `reason`.
- `/macro` takes one country a request. Outside the US, the UK and the euro area its figures are annual.
- `/sec-filings` needs the company's name spelt right. Annual figures were not tested.

## In this branch

| Path | What |
|---|---|
| `track1-miner/miner/src/` | the service |
| `track1-miner/miner/test/` | its tests: `cd track1-miner/miner && npm ci && npm run test:unit` |
| `replay.mjs`, `replay-2026-12-29.json` | the measurements above |

Other documents in this branch describe earlier versions of the miner. This page and `/openapi.json` are current.
