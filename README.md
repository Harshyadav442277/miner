# LiveCert

LiveCert is a Telegraph miner that answers questions with a checkable source: did this payment happen, what was a token's supply at a block, who is
this company in its register, is this link on a threat list. Each reply is JSON. It opens with one sentence, gives the values as fields and says when
they were read. If a source does not answer, the reply says so and gives no figure.

- **Live:** <https://miner-wine.vercel.app>, no key and no login. Schema: [`/openapi.json`](https://miner-wine.vercel.app/openapi.json)
- **On Telegraph:** registration [7187](https://devnode.telegraphprotocol.com/api/miners/7187), slug `livecert`, Ethereum Sepolia testnet, 0.01 test USDC a request
- **This branch, `release/miner`, is what production runs.** Everything below was measured on 29 December 2026 at commit `7c5877a`

## Capabilities entered in Season II Part 2

The registration lists 48 Intents. The entry claims these 15. Each route links to a working example. "Passed" and "Median" come from the replay below.

| Intent | Route | Consumer question, source and limits | Passed | Median |
|---|---|---|---:|---:|
| `STORM_ALERT_GENERAL` | [`/storm-alert`](https://miner-wine.vercel.app/storm-alert?location=Oregon&query=Are%20there%20any%20active%20weather%20alerts%20in%20Oregon%3F) | Is an official weather warning in force here? US National Weather Service; elsewhere a grade from MET Norway's forecast, not tested here. | 6/6 | 0.7 s |
| `ACADEMIC_SEARCH_GENERAL` | [`/papers`](https://miner-wine.vercel.app/papers?topic=What%20is%20the%20DOI%20of%20%22Initial%20sequencing%20and%20analysis%20of%20the%20human%20genome%22%3F) | Find papers and DOIs by title, author or topic. OpenAlex, DOAJ as fallback. Author lists stop at four names. | 5/5 | 0.9 s |
| `ONCHAIN_TX_LOOKUP_GENERAL` | [`/tx-lookup`](https://miner-wine.vercel.app/tx-lookup?hash=0x8c526b89448175567276b38d70b020a0029200722694842647a52c50ed085f87) | What happened in this transaction, on which chain? Two RPC nodes agree on the block hash. Seven EVM chains. | 6/6 | 0.8 s |
| `CRYPTO_TRANSFER_VERIFY_GENERAL` | [`/transfer-verify`](https://miner-wine.vercel.app/transfer-verify?hash=0x90b6bcb6eec9f57aad4162c148c77a625ec161f9b624e9166bbe6ce4ffd0707b&query=Did%20this%20pay%201459.25%20COMP%20to%200xde0e4baa56149d7d0fb0cc94e2c82a0fc3387d6c%3F) | Did this payment happen as claimed? Parties, asset and amount checked against the receipt. Seven EVM chains. | 6/6 | 0.4 s |
| `GAS_PRICE_GENERAL` | [`/gas-price`](https://miner-wine.vercel.app/gas-price?chain=ethereum&query=What%20was%20the%20base%20fee%20on%20Ethereum%20at%20block%2019512345%3F) | What does a transfer cost now, or what was a past base fee? Chain's own RPC. 13 chains; comparing chains is not claimed. | 5/5 | 0.4 s |
| `CROSS_CHAIN_STATE_VERIFY_GENERAL` | [`/cross-chain`](https://miner-wine.vercel.app/cross-chain?reference=0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb&chains=ethereum,base) | Same contract, block header or LayerZero message on two chains? Both chains read. No Solana. | 6/6 | 0.4 s |
| `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` | [`/token-supply`](https://miner-wine.vercel.app/token-supply?token=0xae78736Cd615f374D3085123A210448E74Fc6393&chain=ethereum&block=26650000) | A token's supply now, at a block or on a day. Two RPC nodes. Claimed by contract address; history on Ethereum and Base only. | 6/6 | 0.5 s |
| `ONCHAIN_METRIC_VERIFY_GENERAL` | [`/onchain-metric`](https://miner-wine.vercel.app/onchain-metric?metric=base%20fee&chain=ethereum&block=23111222) | One balance, storage slot, gas or fee value at a stated block, two RPC nodes compared. Tested on Ethereum only; the schema lists six chains. | 6/6 | 0.4 s |
| `MINING_HASHPRICE_VERIFY_GENERAL` | [`/hashprice`](https://miner-wine.vercel.app/hashprice?block_height=latest&efficiency=18.3&power_price=0.055&query=Is%20a%2018.3%20J/TH%20miner%20profitable%20at%20%240.055%20per%20kWh%20now%3F) | What does one PH/s of Bitcoin mining earn, and does a machine pay? Block data from two sources. New service. Gross. The first sentence gives the hashprice; the profit answer is in the machine field and reason. | 6/6 | 0.9 s |
| `OPTIMAL_EXECUTION_ROUTE_GENERAL` | [`/swap-route`](https://miner-wine.vercel.app/swap-route?pair=WETH/USDT&amount=37&chain=ethereum) | Best on-chain route for a trade, after gas. Venue contracts quoted at one block. New service. Nine tokens on Ethereum, four on Base; also Arbitrum. | 6/6 | 0.5 s |
| `CORPORATE_REGISTRY_LOOKUP_GENERAL` | [`/company-registry`](https://miner-wine.vercel.app/company-registry?company=Tesco&company_number=00445790&jurisdiction=GB) | Who is this company in its register? GLEIF, SEC. A short name can be missed: Rijksmuseum, NL. No directors or owners. | 5/6 | 0.8 s |
| `MACRO_ECONOMIC_INDICATOR_GENERAL` | [`/macro`](https://miner-wine.vercel.app/macro?indicator=UK%20CPI%20inflation&country=GB) | Latest official inflation, jobs, rates or growth. BLS, ONS, New York Fed, World Bank, Eurostat, ECB (last two not in this replay). | 5/6 | 0.4 s |
| `URL_SCAN_VERDICT` | [`/url-scan`](https://miner-wine.vercel.app/url-scan?url=http://www.debian.org&query=Where%20does%20it%20end%20up,%20and%20is%20it%20safe%3F) | Where does this link end, and is it safe? Cloudflare and Quad9 filters on every host reached. Page not read; can say "appears safe" for a page that answers 403. A redirect onto a listed host was not tested. | 9/9 | 0.7 s |
| `URL_SAFE_GENERAL` | [`/url-reputation`](https://miner-wine.vercel.app/url-reputation?url=https://www.rijksmuseum.nl/en/visit) | Which threat lists hold this URL? Cloudflare and Quad9 only. Same evidence as `/url-scan`. | 8/8 | 0.4 s |
| `SECURITY_REVIEW_GENERAL` | [`/security-review`](https://miner-wine.vercel.app/security-review?target=PyPI%20aiohttp%203.9.1) | Which advisories affect this package version? OSV. Packages only, and only with the ecosystem named in target; without it PyPI and Maven names fail. | 7/9 | 0.6 s |

Fifteen capabilities are not fifteen services. Supply, metric and gas share nodes and code, the two URL routes share their evidence, and the two
transaction routes share theirs. `/hashprice` and `/swap-route` are new since 17 December 2026. The others existed before and were extended.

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

For package advisories, name the ecosystem in `target`: `npm ws 8.11.0`, `PyPI aiohttp 3.9.1`, `Go github.com/gin-gonic/gin@v1.8.1`, `cargo tokio 1.18.0`,
`maven org.yaml:snakeyaml:1.33`.

Through Telegraph, ask with the Intent ID or name miner 7187. See [Telegraph's guide](https://anjoman.ai/docs/using/mcp-server) for MCP.

**Cases that should be refused:** a hash that does not exist, `block=91000000`, `chain=solana` on `/gas-price`, `pair=QZXV/USDC` on `/swap-route`, a made-up
company or place.

## Replay the measurements

```bash
node replay.mjs                      # all 96 cases, about 4 minutes
node replay.mjs --only token-supply  # one route
```

Node 20 or later, nothing to install. Of the 96 cases, 63 are compared with a source the script reads itself: RPC nodes, GLEIF, BLS, ONS, World Bank,
New York Fed, the US National Weather Service, Crossref and OSV. Another 12 are links from OpenPhish's public feed, which are only named to the service and never
opened. The other 21 check fixed facts, such as refusing a block that does not exist.

**29 December 2026, 05:52 to 05:56 UTC: 92 of 96 passed.** Results: [`replay-2026-12-29.json`](replay-2026-12-29.json). We wrote the cases, so this is not a blind test.
Four did not pass:

- `reg-nl`: the Rijksmuseum in the Netherlands is not found under its short name, although GLEIF has the foundation.
- `macro-kenya`: the World Bank did not answer in time. The service said so and gave no figure.
- `pkg-bare-pypi`: `aiohttp@3.9.1` with no ecosystem is looked up on npm and reported as having no release. That is wrong; name the ecosystem.
- `pkg-bare-maven`: `org.yaml:snakeyaml@1.33` with no ecosystem goes to a language model and not to OSV. Name the ecosystem.

## Availability and capacity

GitHub's runners called 43 routes in 52 sweeps from 17 to 29 December: 2,236 of 2,236 calls answered with HTTP 200 and a non-empty answer. That shows the
service was up, not that each answer was right. `/hashprice` and `/swap-route` are newer and were not in those sweeps.
[Runs](https://github.com/Harshyadav442277/miner/actions/workflows/uptime.yml). Load and other regions were not tested on this build, and the unit cost has not
been measured.

## Sources and licences

[`/sources`](https://miner-wine.vercel.app/sources) lists every upstream with its terms, the date they were read and what is open. For the entered routes:

| Terms | Sources |
|---|---|
| Open or public domain | US National Weather Service, BLS, GLEIF, OpenAlex, Crossref, DOAJ |
| Open, credit required | MET Norway, World Bank, ONS, OSV, OpenStreetMap, ECB |
| Conditions apply | SEC EDGAR (fair-access limits) |
| Read, no clear grant found | public RPC nodes, PublicNode, Flashbots, Cloudflare and Quad9 resolvers |
| Not read yet | dRPC, Merkle, 1RPC, Pocket Network, Blockscout, Routescan, OpenChain, ENS Ideas, LayerZero Scan, Blockstream, Eurostat, New York Fed, npm, PyPI |
| Bars reuse | CoinGecko/GeckoTerminal, used to look up a token symbol missing from our table. Ask for supply by contract address |

Some other routes of this miner use sources whose terms bar commercial reuse. They are not part of the entry; `/sources` lists them.

This repository has no licence file.

## Limits

- Testnet only. No paid production use is claimed.
- One deployment serves every route, on public RPC nodes and free APIs. If they slow down, so does the answer.
- `/url-scan` and `/url-reputation` ask two DNS filters and do not read the page. "Appears safe" means neither filter lists the host, and
  it can be said of a page that answers 403. A redirect that ends on a listed host was not tested.
- `/storm-alert` reads official warnings in the United States only. Elsewhere it grades MET Norway's forecast, and that was not tested here.
- `/swap-route` is a read-only quote. It sends nothing and does not ask market makers.
- `/hashprice` is gross: no pool fee. Its first sentence gives the hashprice; the answer on profit is in `machine` and `reason`.
- `/onchain-metric` was tested on Ethereum only.
- Code and website reviews on `/security-review` use a language model on a small free quota and are not part of the entry.

## In this branch

| Path | What |
|---|---|
| `track1-miner/miner/src/` | the service |
| `track1-miner/miner/test/` | its tests: `cd track1-miner/miner && npm ci && npm run test:unit` |
| `replay.mjs`, `replay-2026-12-29.json` | the measurements above |

Other documents in this branch describe earlier versions of the miner. This page and `/openapi.json` are current.
