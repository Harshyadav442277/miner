# LiveCert

**30 December:** the entry claims 21 capabilities. `WEATHER_FORECAST_GENERAL` and `ONCHAIN_TX_LOOKUP_GENERAL` were withdrawn after a retest on 29 December and are not claimed; their routes still answer. Capacity under load and unit cost were not measured.

LiveCert is a Telegraph miner that answers questions with a checkable source: did this payment happen, what did an address hold at a block, who is this
company in its register, which vulnerability should be fixed first. Each reply is JSON. It opens with one sentence, gives the values as fields and says when
they were read. If a source does not answer, the reply says so and gives no figure.

- **Live:** <https://miner-wine.vercel.app>, no key and no login. Schema: [`/openapi.json`](https://miner-wine.vercel.app/openapi.json)
- **On Telegraph:** registration [7187](https://devnode.telegraphprotocol.com/api/miners/7187), slug `livecert`, Ethereum Sepolia testnet, 0.01 test USDC a request
- **This branch, `release/miner`, is what production runs.** Everything below was measured on 29 December 2026 at commit `7c5877a`

## Capabilities entered in Season II Part 2

The registration lists 48 Intents. The entry claims these 21. Each route links to a working example. "Review" is an internal review with new cases by
someone who did not write the fixes; "Replay" and "Median" come from the script below.

| Intent | Route | Consumer question, source and limits | Review | Replay | Median |
|---|---|---|---:|---:|---:|
| `OPTIMAL_EXECUTION_ROUTE_GENERAL` | [`/swap-route`](https://miner-wine.vercel.app/swap-route?pair=WETH/USDT&amount=37&chain=ethereum) | Best on-chain route to sell a stated amount. Venue contracts at one block. New. Nine tokens on Ethereum, four on Base, six on Arbitrum; no "buy exactly N". | 5/6 | 6/6 | 0.4 s |
| `MINING_HASHPRICE_VERIFY_GENERAL` | [`/hashprice`](https://miner-wine.vercel.app/hashprice?block_height=latest&efficiency=18.3&power_price=0.055&query=Is%20a%2018.3%20J/TH%20miner%20profitable%20at%20%240.055%20per%20kWh%20now%3F) | What a PH/s of Bitcoin mining earns at a block, and does a machine pay? New. Block height or latest, no dates; profit is answered in machine and reason. | 5/6 | 6/6 | 0.8 s |
| `CROSS_CHAIN_STATE_VERIFY_GENERAL` | [`/cross-chain`](https://miner-wine.vercel.app/cross-chain?reference=0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb&chains=ethereum,base) | Same contract or Ethereum header on two chains? Both chains read. consistent is false, not null, when a chain is not read. | 6/6 | 6/6 | 0.4 s |
| `WALLET_BALANCE_CHECK_GENERAL` | [`/wallet-balance`](https://miner-wine.vercel.app/wallet-balance?address=0x8d8d7ea4761e3c0a78652331a844a121a63ac2b3&chain=ethereum&query=What%20was%20the%20balance%20at%20block%2026600000%3F) | What an address holds, now or at a block or day. Public RPC nodes. Past state on Ethereum and Base only. | 6/6 | 6/6 | 0.3 s |
| `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` | [`/token-supply`](https://miner-wine.vercel.app/token-supply?token=0xae78736Cd615f374D3085123A210448E74Fc6393&chain=ethereum&block=26650000) | A token's supply now, at a block or day, or its change. Claimed by contract address; past blocks usually rest on one archive node. | 6/6 | 6/6 | 0.4 s |
| `GAS_PRICE_GENERAL` | [`/gas-price`](https://miner-wine.vercel.app/gas-price?chain=ethereum&query=What%20was%20the%20base%20fee%20on%20Ethereum%20at%20block%2019512345%3F) | What a transfer or swap costs on a named chain, or a past base fee. Comparing chains is not claimed: it failed. | 5/6 | 5/5 | 0.3 s |
| `CRYPTO_TRANSFER_VERIFY_GENERAL` | [`/transfer-verify`](https://miner-wine.vercel.app/transfer-verify?hash=0x90b6bcb6eec9f57aad4162c148c77a625ec161f9b624e9166bbe6ce4ffd0707b&query=Did%20this%20pay%201459.25%20COMP%20to%200xde0e4baa56149d7d0fb0cc94e2c82a0fc3387d6c%3F) | Did this payment happen as claimed, by party, asset and amount? A true claim without an amount shows "0 ETH" beside it. | 6/6 | 6/6 | 0.4 s |
| `URL_SAFE_GENERAL` | [`/url-reputation`](https://miner-wine.vercel.app/url-reputation?url=https://www.rijksmuseum.nl/en/visit) | Which threat filters list this URL? Cloudflare and Quad9 only. A phishing name that no longer resolves gets no listing. | 5/5 | 8/8 | 0.5 s |
| `CORPORATE_REGISTRY_LOOKUP_GENERAL` | [`/company-registry`](https://miner-wine.vercel.app/company-registry?company=Tesco&company_number=00445790&jurisdiction=GB) | Who is this company in its register? GLEIF, SEC; LEI holders only. answer is cut at "PTE."; short names can be missed. | 5/6 | 5/6 | 0.8 s |
| `MACRO_ECONOMIC_INDICATOR_GENERAL` | [`/macro`](https://miner-wine.vercel.app/macro?indicator=UK%20CPI%20inflation&country=GB) | Official inflation, jobs or growth, one country a request. Outside US, UK, euro area: annual. Weakest pair: see below. | 3/6 | 5/6 | 0.4 s |
| `STORM_ALERT_GENERAL` | [`/storm-alert`](https://miner-wine.vercel.app/storm-alert?location=Oregon&query=Are%20there%20any%20active%20weather%20alerts%20in%20Oregon%3F) | Is an official weather warning in force here? US National Weather Service; elsewhere only a grade from MET Norway's forecast. | 6/6 | 6/6 | 0.5 s |
| `REGULATORY_FILING_MONITOR_GENERAL` | [`/sec-filings`](https://miner-wine.vercel.app/sec-filings?company=Boeing&form=10-K&query=When%20did%20Boeing%20file%20its%20latest%2010-K%3F) | What a company filed with the SEC, when, and what it reports. EDGAR. A misspelt name finds nobody; annual figures not tested. | 6/6 | 6/6 | 0.4 s |
| `VULNERABILITY_TRIAGE_GENERAL` | [`/vuln-triage`](https://miner-wine.vercel.app/vuln-triage?cve_id=CVE-2022-3602,%20CVE-2023-4966&exposure=internet-facing) | Which CVE to fix first, and by when? CISA, NVD, FIRST. New. An identifier without "CVE-" is dropped without a word. | 5/6 | 5/6 | 0.3 s |
| `ACADEMIC_SEARCH_GENERAL` | [`/papers`](https://miner-wine.vercel.app/papers?topic=What%20is%20the%20DOI%20of%20%22Initial%20sequencing%20and%20analysis%20of%20the%20human%20genome%22%3F) | Papers by author, title or topic, with DOI. OpenAlex, Crossref. One fresh review call; the order of results is weak. | 1/1 | not run | - |
| `EMAIL_SECURITY_GENERAL` | [`/email-security`](https://miner-wine.vercel.app/email-security?domain=github.com) | Can mail from this domain be forged? SPF and DMARC by DNS. By domain only. | 7/8, retest | not run | - |
| `SANCTIONS_SCREENING_MATCH_GENERAL` | [`/sanctions-screen`](https://miner-wine.vercel.app/sanctions-screen?name=Uralvagonzavod) | Is a party or wallet listed, and where? OFAC, UN, UK, EU. A name match is not identity. | 6/7, retest | not run | - |
| `SECURITY_REVIEW_GENERAL` | [`/security-review`](https://miner-wine.vercel.app/security-review?target=PyPI%20jinja2%203.0.0) | Which advisories affect this package version, and which release clears them? OSV. Code and site reviews on this route are not claimed. | not yet | 4/4 | 1.5 s |
| `RESEARCH_QUERY_GENERAL` | [`/research`](https://miner-wine.vercel.app/research?query=What%20phase%203%20trials%20have%20tested%20donanemab%20for%20Alzheimer%20disease%3F) | Which registered trials of a phase tested this? ClinicalTrials.gov. Only the trial listing is claimed. | not yet | 3/3 | 0.3 s |
| `DNS_RECORD_LOOKUP_GENERAL` | [`/dns`](https://miner-wine.vercel.app/dns?domain=dnssec-failed.org&query=Is%20DNSSEC%20broken%3F) | Records of a name; whether DNSSEC is signed, unsigned or broken; whether a change reached two resolvers. | not yet | 4/4 | 0.3 s |
| `SSL_VERIFICATION_CERT` | [`/ssl-check`](https://miner-wine.vercel.app/ssl-check?domain=github.com&query=Does%20it%20accept%20deprecated%20TLS%20versions%3F) | Is the certificate valid, does it expire within N days, which of up to five expires first, which TLS versions are accepted? | not yet | 4/4 | 0.4 s |
| `EVENT_OUTCOME_RESOLUTION_GENERAL` | [`/event-outcome`](https://miner-wine.vercel.app/event-outcome?event=CVE-2021-44228%20will%20be%20on%20CISA%27s%20KEV%20list%20by%2015%20December%202021.) | Did a contract's condition occur, by the record it names? USGS earthquakes, ECB key and reference rates, CISA KEV listings. Claimed for those only: other questions go to prediction markets. | not yet | 7/7 | 0.6 s |

Twenty-one capabilities are at most nineteen services, and a strict reviewer may count fewer: balance, supply and gas share nodes, and DNS and email security
share resolvers. `/hashprice`, `/swap-route`, `/vuln-triage` and `/email-security` are new since 17 December 2026; the others existed before and were extended.
"Not yet" means no one but the author has tested the change.

## What the node's own validation says

[`/api/miners/7187`](https://devnode.telegraphprotocol.com/api/miners/7187), read 31 December: of the 21 claimed Intents, 5 are approved, 9 were never
graded (no request was asked) and 7 are rejected: swap route, hashprice, vulnerability triage, email security, sanctions, security review and event outcome.
All stay routable. The seven were graded between 25 December 21:55 and 26 December 02:22 UTC, on the build deployed on 25 December at 16:21 UTC. That build did
not yet serve swap route, hashprice, vulnerability triage or email security: they reached production on 26 December at 03:22 UTC. The other three have been
changed since. The node has not graded any of the seven again.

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
node replay.mjs                      # all 113 cases, about 5 minutes
node replay.mjs --only token-supply  # one route
```

Node 20 or later, nothing to install. Of the 113 cases, the 91 of the 29 December set and 22 added on 30 December are run together. In the older set 60 are compared with a source the script reads itself: RPC nodes, GLEIF, SEC EDGAR, CISA, MET Norway, BLS,
ONS, World Bank, New York Fed, the US National Weather Service and others. Another 6 are links from OpenPhish's public feed, which are only named to the
service and never opened. The other 25 check fixed facts, such as refusing a block that does not exist. `/papers` is not included, because it can use a small shared
model quota.

**30 December 2026, about 10:09 to 10:14 UTC: 111 of 113 passed** at commit `d6c4198`. Results: [`replay-2026-12-30.json`](replay-2026-12-30.json). We wrote the cases, so this is not a blind test.

Two did not pass, both links then in OpenPhish's feed: `rep-phish2` is on neither DNS filter, and `rep-phish6` refused the check. Neither was called safe.

### The review

29 December, before the changes of 30 December: 90 new cases on 16 Intents, 05:50 to 06:03 UTC the same day: 80 passed, 8 were incomplete, 2 were honest refusals and none was wrong. The incomplete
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
- `/hashprice` is gross: no pool fee. A profit question or a stated claim is answered in the first sentence; a claim is tested only when both units are written.
- `/macro` takes one country a request. Outside the US, the UK and the euro area its figures are annual.
- `/sec-filings` needs the company's name spelt right. Annual figures were not tested.

## In this branch

| Path | What |
|---|---|
| `track1-miner/miner/src/` | the service |
| `track1-miner/miner/test/` | its tests: `cd track1-miner/miner && npm ci && npm run test:unit` |
| `replay.mjs`, `replay-2026-12-29.json` | the measurements above |

Other documents in this branch describe earlier versions of the miner. This page and `/openapi.json` are current.
