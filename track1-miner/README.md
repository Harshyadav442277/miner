# Track 1 — LiveCert miner

LiveCert answers 44 Telegraph intents (registration 6347) from <https://miner-wine.vercel.app>. Every answer is read from
a named primary source at request time, carries `checked_at`, and says so when the source could not
answer, rather than filling the gap.

**Try it in five minutes:** [docs/QUICKSTART.md](docs/QUICKSTART.md). Every route: <https://miner-wine.vercel.app/openapi.json>.

## Identity

| Field | Value |
|---|---|
| Slug | `livecert` |
| Miner ID (catalog id, used by the submission form) | `4433` — not a registration id |
| Active registration | `6347` — 44 intents, `active`, registered 2026-12-05 04:43 UTC by `updateMiner` (read from `/api/miners/6347`, 2026-12-05); `6126` (2026-11-19) is superseded; earlier ones too |
| Author wallet | `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e` |
| Production | <https://miner-wine.vercel.app> |
| Manifest | [`miner.yaml`](miner.yaml); the registered copy's hash is `yaml_hash` in `/api/miners/6347` (`9ebdafe5…e769` on 2026-12-05, registration 6347; `bad6049c…2037` was 6126) |

Look a registration up by id (`/api/miners/6347`), never by slug or catalog id: `/api/miners/4433`
returns a different miner.

## Registered surface

| Intents | Endpoint |
|---|---|
| `SSL_VERIFICATION` | `/ssl-check` |
| `STORM_ALERT` | `/storm-alert` |
| `WEATHER_FORECAST`, `WEATHER_CHECK` | `/weather-forecast` |
| `IP_GEOLOCATION` | `/ip-geolocate` |
| `LANGUAGE_TRANSLATION` | `/translate` |
| `ACADEMIC_SEARCH` | `/papers` |
| `CONTENT_EXTRACTION` | `/extract` |
| `NEWS_HEADLINES` | `/headlines` |
| `NEWS_SEARCH` | `/news-search` |
| `WEB_SEARCH` | `/web-search` |
| `FACT_CHECK` | `/fact-check` |
| `QUESTION_ANSWERING` | `/answer` |
| `RESEARCH_QUERY` | `/research` |
| `RESEARCH_SYNTHESIS` | `/research-synthesis` |
| `SENTIMENT_ANALYSIS` | `/sentiment` |
| `TEXT_CLASSIFICATION` | `/classify` |
| `WALLET_BALANCE_CHECK` | `/wallet-balance` |
| `ONCHAIN_TX_LOOKUP` | `/tx-lookup` |
| `CRYPTO_TRANSFER_VERIFY` | `/transfer-verify` |
| `TOKEN_HOLDER_COUNT` | `/token-holders` |
| `GAS_PRICE` | `/gas-price` |
| `CROSS_CHAIN_STATE_VERIFY` | `/cross-chain` |
| `CRYPTO_PRICE` | `/crypto-price` |
| `STOCK_PRICE` | `/stock-price` |
| `FINANCIAL_DATA` | `/financial` |
| `CURRENCY_EXCHANGE` | `/convert` |
| `MACRO_ECONOMIC_INDICATOR` | `/macro` |
| `EVENT_OUTCOME_RESOLUTION` | `/event-outcome` |
| `CVE_LOOKUP` | `/cve` |
| `URL_SCAN` | `/url-scan` |
| `URL_SAFE` | `/url-reputation` |
| `FRAUD_DETECTION` | `/fraud-check` |
| `SANCTIONS_SCREENING_MATCH` | `/sanctions-screen` |
| `CORPORATE_REGISTRY_LOOKUP` | `/company-registry` |
| `REGULATORY_FILING_MONITOR` | `/sec-filings` |

Each endpoint's description in `miner.yaml` opens with example questions and the fields it returns.
Recipes for calling it routed, direct or over MCP: [../docs/INTEGRATE_LIVECERT.md](../docs/INTEGRATE_LIVECERT.md).

## Sources and licences

Season II answers are sold, so each source's terms were read for commercial use (GAPS G186, G189,
G194–G197). Moved to licensed sources on 2026-10-18: weather and storm to MET Norway (CC BY 4.0),
geocoding to OpenStreetMap's Nominatim (ODbL, credited in the answer) with the largest cities served
from a built-in Wikidata table (CC0), translation to open-weight models on Groq. DeFiLlama TVL was
dropped as unlicensed. Current temperature reads the nearest NOAA Aviation Weather Center station report
(METAR, US Government public domain) first and MET Norway's model otherwise.

**Still on sources whose terms bar commercial use, among them:** Google News RSS (`/web-search`, `/news-search`,
`/headlines`), Yahoo (`/stock-price`, the listed-company half of `/financial`), the IP lookups behind
`/ip-geolocate` (ip-api.com, ipwho.is, IPinfo), Manifold (a play-money market `/event-outcome` reads), and CoinGecko,
Coinbase, CoinPaprika and Nasdaq on the endpoints `/sources` lists them for. URLhaus "may require" a subscription for commercial use.
The owner's decision (2026-11-07, recorded in `miner/src/sources.ts`): they are called while payments are
testnet; `LICENCE_GATE=on` refuses them for a commercial deployment. `/sources` lists every source and its status.

Model-phrased answers (`/sentiment`, `/classify`, `/answer`, `/translate`) fall back to keyless rule
paths, or to an outage report, when the model does not answer in time.

## Verify

```powershell
cd track1-miner/miner
npm.cmd run test:unit
cd ../..
node track1-miner/tools/verify-deploy.mjs https://miner-wine.vercel.app
node track1-miner/tools/preflight.mjs https://miner-wine.vercel.app
```

Run the live suite (`npm.cmd run test:live`) one file at a time: in parallel it exceeds Nominatim's
one request per second and gets HTTP 429 (G196). The latest release's gate output is under
`docs/evidence/release-2026-12-03-quality-audit/` (`433d513`, released 2026-12-03 ~15:20 UTC).

## Assumptions & Limitations

Open as of 2026-12-03, after a quality audit of all 44 intents against primary sources (GAPS G414, G415):

- **Weather:** current temperature falls back to MET Norway's model value when the NOAA AWC station feed is slow, so
  the same place can get a model value or a station reading depending on AWC latency.
- **TOKEN_HOLDER_COUNT on Base fails:** `base.blockscout.com` answers 403 (G332).
- **SSL:** `/ssl-check` does not check revocation (no OCSP or CRL read); a revoked certificate can be reported valid.
- **Wallet balance:** `/wallet-balance` ignores a `token` parameter and reads the native coin. The registered manifest
  declares no `token`, so a token contract reaches it only inside `query`; declaring it needs an on-chain
  `updateMiner` (G371a).
- **Licences:** stock prices (Yahoo) and IP geolocation, among others, come from sources whose terms bar resale (G230,
  G189). They are called because payments are testnet; full list in "Sources and licences" and at `/sources`.
- **Self-built judges (G402):** FACT_CHECK and SENTIMENT_ANALYSIS are scored on the network by evaluator adapters 348 and
  346, which the same owner built and registered from the same wallet. Weigh those two scores with that in mind.
- **Fact check:** when the model is unavailable, the word-rule fallback can show an unrelated passage as evidence under
  an Unverified verdict (G400).
- **Partly fixed on 2026-12-03:** macro (World Bank timeouts are now reported as such, not avoided), url-scan (an
  unreachable site says it was not checked; verdict still safe at confidence 0.5), Solana token supply (named
  unsupported, not served), web search for current office-holders (an undated holder now falls to news). Research on
  FDA outcomes and extraction of absent fields are addressed in `dd0e643` (released ~19:35 UTC per `docs/evidence/release-2026-12-03-second-batch/`). Per-intent status: [docs/SUBMISSION_PACK.md](docs/SUBMISSION_PACK.md#2026-12-03-quality-audit).
- **Model-backed answers** (chat, fact-check judge, QA citations) changed on 2026-12-03 are verified by unit tests only,
  not on real traffic. Free-tier model keys are rate-limited, so a burst can get `unknown`.

Assumed, not verified: the network's routing and scoring formulas (not published). Full ledger: [GAPS.md](../GAPS.md).

## Source map

```text
miner.yaml       registered Telegraph manifest
miner/src/       endpoint implementations and router
miner/test/      unit, live-provider and regression tests
tools/           deploy gates, manifest checks, the places-table generator
docs/            Season II plan, signing notes and dated evidence
```

Season I's rank reports and benches were removed on 2026-10-17; they are in git history.
