# LiveCert Part 2 implementation review

20 December 2026. See the [decision plan](PART2_WIN_PLAN.md), [official rules](https://anjoman.ai/dashboard/hackathon/season-2/part-2/rules) and [prompt guide](TELEGRAPH_PROMPTS.md).

## Decision

Prioritize the provider entry. Demonstrate actual differences on failure cases before adding more registrations. Seven improvements to existing capabilities and a separate weather prototype are candidates only. There is no evidence that judges will count them as eight services. Preserve prior work and identify the specific contribution made during Part 2. Aim for a separate evaluation entry only after private review. No adapter met a new comparative release gate in this work.

The [active record](https://devnode.telegraphprotocol.com/api/miners/6347) matched the required wallet and 44 Intents. Its SHA256 matched the Git blob of the manifest on main. On Windows the working file uses different line endings. Do not sign the working file based on the Git hash. The original 8,130 row sample is time bounded. A later count was 8,142. The count of new active miner records remained 98. Neither counts as prize evidence.

Main code revision ff22d60 includes the updated routes and tests. The separate local integration branch codex/livecert-p2-integrated at 881767eb combines them with the newer December 13 quality work. The public deployment's exact source commit is still unconfirmed. Do not assume either tree is production. No live manifest, service, account or wallet changes.

## What changed and how to replay

From track1-miner/miner run npm run typecheck, npm run test:unit and npm run build. For manual local probes use npm start on a development machine and the paths below with URL encoded query parameters. Keep real customer and protected evaluation data out of examples.

| Capability | Reproduction and outcome | Remaining limit |
| --- | --- | --- |
| Sanctions | /sanctions-screen with query “Screen Example Widgets Limited against OFAC, EU, UK and UN sanctions lists”. Hosted no_match became unknown with matched null when EU was unavailable. | Coverage detection recognizes common list names. The matcher still checks broader sources and a name hit alone cannot identify a person. |
| Onchain | /onchain-metric with query “Transfer log index 13 for tx” followed by a transaction hash. Tests select an event beyond the display cap and refuse contradictory receipts. Block reads return the hash. | Confirmation applies to receipt and block reads. Other state calls still compare values at a height. |
| Filings | /sec-filings with company and form=10-K/A. Original and amendment must share the issuer index, reporting period and compatible tagged dates. | Fixture tests cover missing and ambiguous originals. An ordinary live AAPL 10-K returned the same accession as the leader. A live amended pair remains unverified. |
| URL reputation | /url-scan with query https://github.blog/changelog/ returned 301 then 200. Both DNS services passed for blog.github.com. A missing destination check now yields unknown. | Host reputation only. No page content review. /url-reputation distinguishes initial host listing from a blocked redirect. |
| Company registry | /company-registry with company_number and jurisdiction. Conflicting numbers or multiple eligible LEIs abstain. Tesla in US-TX returned an active record locally. | Tests use synthetic duplicates. A unique returned record depends on register coverage. |
| Supply | /token-supply with token set to the USDC Ethereum contract and query “Ethereum total supply between blocks 26669850 and 26669853”. PublicNode and dRPC both reported a change of minus 177313876 raw units reconciled to zero address flows on the first probe. | A later run lacked complete history. Public endpoints showed archive restrictions and rate limits. The result then abstains and returns per provider errors. Limit is 100 blocks. Zero address flows cannot explain every token design. |
| Gas | /gas-price with query “Gas price on Ethereum”. The next block base fee uses [EIP 1559](https://eips.ethereum.org/EIPS/eip-1559). Block 20000000 implied 4776082506 wei, equal to its actual child block. | Ethereum mainnet base fee only. One replay cannot establish performance over time. |
| Weather pilot | Run node track1-miner/tools/recorded-weather.mjs "New York" 2025-01-01 from the repository root. [NOAA](https://www.ncei.noaa.gov/support/access-data-service-api-user-documentation) returned 10.6 °C high, 3.9 °C low and trace precipitation at Central Park. | [The Intent](https://devnode.telegraphprotocol.com/engine/v1/intents/WEATHER_FORECAST_VERIFY_GENERAL) scores the recorded high. Five US stations only. No forecast skill claim. Separate CLI pending rights review, service integration and registration. |

## Twenty case comparison

[Raw observations](../track1-miner/docs/evidence/part2-dec20/blocks.json) from the integrated candidate at 6e72e980, hosted LiveCert and a1-preflight, the highest ranked miner at the time. The later diagnostic change touched supply and sanctions only. For i from 0 to 19, block = 21000407 + i × 151237. Cycle through gas limit, gas used, transaction count and base fee in gwei. Supply each query to the local verifyOnchainMetric function and both public /onchain-metric endpoints. Compare the corresponding structured field, checking the requested block. Read eth_getBlockByNumber directly at the pinned height from Ethereum PublicNode and check the saved reference hash. PublicNode can also supply the miner. This is a consistency check with potential shared upstream data.

| Measure | Local | Hosted | a1-preflight |
| --- | ---: | ---: | ---: |
| Exact numeric agreement | 20/20 | 20/20 | 15/20 |
| Within 0.0001 gwei on fees and exact on other metrics | 20/20 | 20/20 | 20/20 |
| Median by nearest rank, ms | 565 | 326 | 338 |
| p95 by nearest rank, ms | 1196 | 413 | 512 |

Each ms array in the data follows this column order. Different network locations, function versus HTTP calls and caches prevent fair speed conclusions. The five discrepancies are decimal precision differences. All examples are normal block reads. No evidence of superior accuracy or a ranking gain. Next benchmark should include failed providers, mismatched blocks, explicit log requests and incomplete history.

## Public MCP discovery and private material

At 06:54 UTC, livecert-public-review 1.0.0 used SDK 1.32.3 and Telegraph MCP 2.4.3 over stdio on the default Sepolia testnet node. No payer, zero spending caps. To replay, copy [the review client](../track1-miner/tools/part2-public-mcp.mjs) into a temporary npm project, install @modelcontextprotocol/sdk@1.32.3 and @telegraphprotocol/telegraph-protocol-mcp@2.4.3 with scripts disabled, then run node part2-public-mcp.mjs. The tool telegraph_find_miners used limit 100 for each Intent.

| Intent | Returned count | Leader | LiveCert |
| --- | ---: | --- | --- |
| SANCTIONS_SCREENING_MATCH_GENERAL | 37 | san-ofac-entity | 17 |
| ONCHAIN_METRIC_VERIFY_GENERAL | 48 | a1-preflight | 7 |
| REGULATORY_FILING_MONITOR_GENERAL | 30 | praman-compliance-miner | 14 |
| WEATHER_FORECAST_VERIFY_GENERAL | 33 | praman-compliance-miner | absent |

Discovery confirms ranks only. Still needed are an actual mission delivery, supported accounting evidence, owner verified Part 2 entry and final confirmation. Keep the [MCP guide](https://anjoman.ai/docs/using/mcp-server) and [submission form](https://anjoman.ai/dashboard/submit) separate from the public GitHub review.

Four generated preference pairs for one Intent are stored outside Git with six private reference blocks, each checked against at least two RPCs. Generated provenance is unverified under the [material rules](https://anjoman.ai/docs/scoring/contribute-evaluation-data). No upload, admission or eligibility claim. Review diversity and duplicates before scaling. Do not use any of these rows to train or test LiveCert.
