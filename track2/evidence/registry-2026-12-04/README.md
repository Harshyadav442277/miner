# Evaluator registry snapshot, fetched 2026-12-04 22:52 UTC (2026-12-05 04:22 IST)

Raw responses from `https://devnode.telegraphprotocol.com`, unedited except `intent-FACT_CHECK_GENERAL.json` (the `miners` array was dropped).

| File | Source |
|---|---|
| `api-wasm.json` | `GET /api/wasm` (810 registrations) |
| `intent-FACT_CHECK_GENERAL.json` | `GET /engine/v1/intents/FACT_CHECK_GENERAL`: `evaluation.via = "generic"` |
| `evalpool-FACT_CHECK.json`, `evalpool-TEXT_SUMMARIZATION.json` | `GET /api/evalpool/status?intent_id=...`: no active snapshot, 0 of 3 truth-source submitters |

What it shows (computed from `api-wasm.json`):

- Registrations 315 (TEXT_SUMMARIZATION) and 348 (FACT_CHECK) are `activation_status: superseded`, `stage: replaced`, `is_champion: false`,
  `updated_at: 2026-12-04T20:17:06Z`, `rejection_reason: foundation_updated: built for foundation 675c4647…, this node runs ec915083…`.
  Their `eval` block still records the promotion that made each the first Canonical, and `rank: 1` is that leftover, not a current standing.
- At 20:17:05–06 UTC the node superseded 96 registrations in 68 families, each with reason `foundation_updated … 675c4647…`
  (66 more were superseded earlier). 0 adapter champions remain. The only `active/canonical` entries are 6
  comparator registrations by wallet `0xb3fb14…` (CRYPTO_PRICE, CURRENCY_EXCHANGE, FX_NOW, SSL_VERIFICATION, STOCK_PRICE, WEATHER_CHECK).
- No registration has `registered_at` after `2026-12-03T22:57:37Z`; none exists on foundation `ec915083…`.
- Not saved here: the TEXT_SUMMARIZATION_GENERAL intent response and the SENTIMENT_ANALYSIS pool status; both read the same way (2026-12-04 22:52 UTC).
