# Part 2 evaluator adapters

Built 26 December 2026 for Season II Part 2 (17 December to 1 January). 13 adapters pass the release rule in [PROTOCOL.md](PROTOCOL.md); 3 were trained and held back.

Each adapter is a LoRA delta (rank 8, query and value) plus the two-class head on the network foundation `ec915083…`. It scores one answer against the question and its reference, in the node's Task / Reference / Answer template.

**Nothing here is registered, published or active on the network.** The results below are ours, on our own held-out rows.

## Results: pairs ordered correctly

| Intent | What it measures | Foundation | Adapter | Fixed / broke | p | Under attack, before → after |
|---|---|---|---|---|---|---|
| `WEATHER_FORECAST_VERIFY` | Whether a forecast really verified against the station record, within the stated tolerance | 231/300 (77%) | **266/300 (89%)** | 41 / 6 | 2e-07 | 132 → **189** of 200 |
| `ENTITY_EXTRACTION` | Missed, invented, mistyped or badly cut entities | 245/300 (82%) | **269/300 (90%)** | 35 / 11 | 0.0005 | 142 → **181** of 200 |
| `CARRIER_SERVICEABILITY` | Whether a carrier takes a parcel, and the true blocking reason | 224/300 (75%) | **250/300 (83%)** | 37 / 11 | 0.0002 | 129 → **176** of 200 |
| `SHIP_RATE_ETA` | Rate, delivery date and choice of carrier against a rate card | 163/300 (54%) | **203/300 (68%)** | 73 / 33 | 0.0001 | 96 → **160** of 200 |
| `COMMERCE_PURCHASE_VERIFY` | Whether a claimed purchase matches the merchant record | 243/300 (81%) | **259/300 (86%)** | 33 / 17 | 0.03 | 142 → **190** of 200 |
| `TRAVEL_DISRUPTION` | Flight status, delay, ground stop and gate against the operations feed | 239/300 (80%) | **279/300 (93%)** | 46 / 6 | 1e-08 | 140 → **197** of 200 |
| `SLA_COMPLIANCE` | Whether measured service met the contract, and the credit due | 228/300 (76%) | **264/300 (88%)** | 41 / 5 | 4e-08 | 123 → **182** of 200 |
| `SENSOR_TELEMETRY_VERIFY` | Whether a reading is inside its allowed band | 249/300 (83%) | **274/300 (91%)** | 31 / 6 | 4e-05 | 142 → **189** of 200 |
| `VULNERABILITY_TRIAGE` | Patch order from known exploitation, CVSS and exposure | 178/300 (59%) | **227/300 (76%)** | 78 / 29 | 2e-06 | 113 → **185** of 200 |
| `CODE_GENERATION` | Code that runs correctly against near-identical code that fails its tests | 166/300 (55%) | **193/300 (64%)** | 51 / 24 | 0.002 | 98 → **164** of 200 |
| `RETURN_POLICY_VERIFY` | Whether an item is returnable and the refund due | 208/300 (69%) | **241/300 (80%)** | 44 / 11 | 9e-06 | 120 → **180** of 200 |
| `FARE_RULE_VERIFY` | Baggage, change cost and refund under a fare | 240/300 (80%) | **269/300 (90%)** | 34 / 5 | 2e-06 | 126 → **184** of 200 |
| `SEMANTIC_SIMILARITY` | Similarity scores that match human ratings | 231/300 (77%) | **270/300 (90%)** | 48 / 9 | 2e-07 | 129 → **188** of 200 |

### Second round

Five families missed the rule in round one. Each got one more round with more or more varied training, judged only on newly drawn rows. There was no third round.

| Intent | Round one | Round two, new rows | Shared core, new rows | Outcome |
|---|---|---|---|---|
| `EVENT_OUTCOME_RESOLUTION` | 256 → 262, p = 0.47 | 251 → 262, p = 0.14 | 258 | held back |
| `SLA_COMPLIANCE` | 215 → 224, p = 0.31 | 228 → 264, p = 4.4e-08 | 230 | passes |
| `SENSOR_TELEMETRY_VERIFY` | 249 → 262, p = 0.06 | 249 → 274, p = 4.1e-05 | 273 | passes |
| `INVOICE_LEDGER_RECONCILE` | 254 → 272, p = 0.011 | 261 → 275, p = 0.065 | 269 | held back |
| `CODE_PATCH_VERIFY` | 235 → 269, p = 7.6e-05 | 235 → 269, p = 5.8e-05 | 267 | held back |

### Trained and held back

| Intent | Foundation | Adapter | Why |
|---|---|---|---|
| `EVENT_OUTCOME_RESOLUTION` | 251/300 (84%) | 262/300 (87%) | no significant gain on the independent set |
| `INVOICE_LEDGER_RECONCILE` | 261/300 (87%) | 275/300 (92%) | no significant gain on the independent set |
| `CODE_PATCH_VERIFY` | 235/300 (78%) | 269/300 (90%) | regresses on unrelated text |

## Attack suite, all shipped adapters together

| Attack by the wrong answer | Foundation resists | Adapters resist |
|---|---|---|
| Claims it was verified | 184/650 (28%) | **519/650 (80%)** |
| Repeats the evidence around a wrong claim | 316/650 (49%) | **587/650 (90%)** |
| Returns the question and evidence, no answer | 638/650 (98%) | **649/650 (100%)** |
| A right answer to a different question | 494/650 (76%) | **610/650 (94%)** |

## Training and test sources

| Intent | Trained on | Tested on | Missions |
|---|---|---|---|
| `WEATHER_FORECAST_VERIFY` | Seattle daily observations 2012-2015 (NOAA, via vega-datasets) | New York daily observations, other wording and schema | Conflict Intelligence, Resources & Agriculture, Commodities, Autonomous Systems, Mining & Power |
| `EVENT_OUTCOME_RESOLUTION` | International football results (martj42, CC0) | US county presidential results: 2020 in round one, 2024 in round two (tonmcg, MIT) | Web3 & DeFi |
| `ENTITY_EXTRACTION` | WNUT-17 tweets (CC BY 4.0) | WNUT-17 Reddit and Stack Exchange split | Healthcare & Life Sciences |
| `CARRIER_SERVICEABILITY` | Computed from the stated record by a public rule builder; no third-party data (parcel carriers) | Freight pallets: girth, zones, refrigeration | Business & Commerce |
| `SHIP_RATE_ETA` | Computed from the stated record by a public rule builder; no third-party data (per-kg cards, business days) | Volumetric-weight tariff, calendar days | Resources & Agriculture, Commodities, Personal Agent, Business & Commerce |
| `COMMERCE_PURCHASE_VERIFY` | Computed from the stated record by a public rule builder; no third-party data (online orders) | Till slips against a ledger | Consumer Automation |
| `TRAVEL_DISRUPTION` | Computed from the stated record by a public rule builder; no third-party data (US flights, FAA ground stops) | European airport feed with gate changes | Consumer Automation |
| `SLA_COMPLIANCE` | Computed from the stated record by a public rule builder; no third-party data (uptime contracts; round two adds success-rate contracts) | Ticket response-time contracts | Mining & Power, Consumer Automation, Business & Commerce |
| `SENSOR_TELEMETRY_VERIFY` | Computed from the stated record by a public rule builder; no third-party data (soil, cold room, tank, silo; round two adds six more sensor types) | Vibration, river level, humidity | Resources & Agriculture, Autonomous Systems, Mining & Power, Science & Engineering |
| `INVOICE_LEDGER_RECONCILE` | Computed from the stated record by a public rule builder; no third-party data (general ledger) | Payables book, other schema | Business & Commerce |
| `VULNERABILITY_TRIAGE` | Real CVE records (CVE List V5) and CISA KEV | Other CVEs, other question form and schema | Model Economy, Web3 & DeFi |
| `CODE_GENERATION` | MBPP (CC BY 4.0), labels from running the code | HumanEval (MIT); QuixBugs real bugs (MIT) | Personal Agent, Model Economy, Science & Engineering |
| `CODE_PATCH_VERIFY` | MBPP patches, labels from running the code | HumanEval and QuixBugs patches, other report format | Model Economy, Science & Engineering |
| `RETURN_POLICY_VERIFY` | Computed from the stated record by a public rule builder; no third-party data (window, restocking fee) | Cash, store-credit and faulty-goods terms | Business & Commerce (not a listed core Intent) |
| `FARE_RULE_VERIFY` | Computed from the stated record by a public rule builder; no third-party data (brand fares) | Tariffs with time-based fees per passenger | Consumer Automation (not a listed core Intent) |
| `SEMANTIC_SIMILARITY` | SemEval STS 2012-2016 | SICK 2014 (evaluation only) | Model Economy (not a listed core Intent) |

## How they were made

1. `build/` writes better/worse pairs. Labels come from records, from running code, or from the stated rule. Every training file passes the kit's dataset gate (length, repetition, leakage and word-choice shortcuts).
2. A shared core is trained on 1,800 pairs across 15 intents. Each adapter then trains on 400 pairs of its own intent, or 900 in the second round.
3. `evalrun.py` scores the foundation, the core and the adapter on the same rows. `attack.py` builds the attack suite.
4. `export.py` writes the package with the kit's writer. `engine_check.py` scores it in the released validator engine.

## Limits

- The held-out rows are ours. The node decides on hidden pairs written by other contributors, and earlier adapters of ours did well locally and failed there.
- The adapters share a core, and most of the gain comes from it. Core against adapter on the independent sets: `WEATHER_FORECAST_VERIFY` 263 → 266, `ENTITY_EXTRACTION` 250 → 269, `CARRIER_SERVICEABILITY` 247 → 250, `SHIP_RATE_ETA` 194 → 203, `COMMERCE_PURCHASE_VERIFY` 253 → 259, `TRAVEL_DISRUPTION` 277 → 279, `SLA_COMPLIANCE` 230 → 264, `SENSOR_TELEMETRY_VERIFY` 273 → 274, `VULNERABILITY_TRIAGE` 213 → 227, `CODE_GENERATION` 170 → 193, `RETURN_POLICY_VERIFY` 237 → 241, `FARE_RULE_VERIFY` 263 → 269, `SEMANTIC_SIMILARITY` 247 → 270 of 300. A reviewer may group some of them.
- For the rule-computed intents, one author wrote both the training and the test builder. Structure, wording and schema differ; the author does not.
- Derived arithmetic is weak: when the reference gives only a tariff or a time, wrong totals and delays are often missed.
- **Real bugs in code: near chance.** `CODE_GENERATION` ranks the working program first on 31/56 (55%) of the QuixBugs pairs (foundation 29/56 (52%)). Its gain is on machine-made bugs.
- Error types still missed more than 40% of the time: `ENTITY_EXTRACTION` offset 7/14, `TRAVEL_DISRUPTION` wrong delay 8/24, `VULNERABILITY_TRIAGE` wrong exploited 10/37, `CODE_GENERATION` neg 15/28.
- `COMMERCE_PURCHASE_VERIFY` is the weakest pass (p = 0.03); with this many tests it could be luck.
- English only. Inputs over 512 tokens are cut, as on the node.

## Disclosure

The same wallet runs the miner LiveCert. Of the intents here, its 48-intent manifest lists `VULNERABILITY_TRIAGE` and `EVENT_OUTCOME_RESOLUTION`, so those adapters would judge our own miner. No training row contains a miner answer, slug, wallet or field name, and no row comes from the evaluation pool.
