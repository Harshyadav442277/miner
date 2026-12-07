# LiveCert quick start — call a Telegraph miner in five minutes

LiveCert is a miner on the Telegraph network (registration 6347, slug `livecert`). It answers 44 intents, each read
live from a named primary source. Apps normally reach it through Telegraph, which routes each request to the
best-ranked miner for its intent. You can also call it directly, as below, to see what an app receives.

Season II hackathon entry by @hyadav42774, prize-eligible.

## What you need

- `curl` (or any HTTP client). No key, no account, no wallet for direct calls.
- Base URL: `https://miner-wine.vercel.app`

## 1. Screen a name against sanctions lists

```bash
curl "https://miner-wine.vercel.app/sanctions-screen?name=Garantex"
```

```json
{"answer": "Potential match: \"Garantex\" matches GARANTEX EUROPE OU on the OFAC SDN list (RUSSIA-EO14024, CYBER4, entity, reference 36025), score 1. A name match alone does not establish identity, ...",
 "verdict": "match", "matched": true, "match_score": 1, "lists_checked": [...], ...}
```

Lists: OFAC SDN and Consolidated, UN Security Council, UK Sanctions List, EU Financial Sanctions. `lists_checked`
gives each list's publication date and entry count.

## 2. Look up a company's register record

```bash
curl "https://miner-wine.vercel.app/company-registry?company=Maersk&jurisdiction=DK"
```

```json
{"answer": "Maersk A/S is active, registered with Danish Business Authority under company number 32345794 in DK, incorporated 2013-12-04.",
 "verdict": "found", "active": true, "legal_name": "Maersk A/S", "lei": "254900BLYIXBFFRLUJ90", "jurisdiction": "DK", ...}
```

Source: the GLEIF LEI register and, for a US filer, SEC EDGAR. A company that is not in the jurisdiction asked
answers `not_found` rather than another company's record.

## 3. Check a TLS certificate

```bash
curl "https://miner-wine.vercel.app/ssl-check?query=github.com"
```

```json
{"answer": "The TLS/SSL certificate configuration for github.com is valid.", "verdict": "valid", "valid": true,
 "chain_complete": true, "issuer": "Sectigo Limited", "valid_to": "2027-01-27", "days_remaining": 58, ...}
```

## 4. Get a crypto price

```bash
curl "https://miner-wine.vercel.app/crypto-price?symbol=BTC"
```

```json
{"answer": "Bitcoin (BTC) is $58,288.80 USD, the last Bitstamp trade at 2026-11-30 18:35:12 UTC.", "price_usd": 58288.8, ...}
```

(Example answers above were read from production on 2026-11-30; yours will be current.)

## 5. See everything behind an answer

Add `detail=full` to any call:

```bash
curl "https://miner-wine.vercel.app/company-registry?company=Maersk&jurisdiction=DK&detail=full"
```

Every answer carries the `receipt` (every upstream URL the miner read, its HTTP status and timing) and the licensing
block. `detail=full` is accepted and returns the same complete answer; it is kept so existing callers keep working.

## Every route, and the terms of every source

- OpenAPI 3.1 description of all 43 routes and their parameters: `https://miner-wine.vercel.app/openapi.json`
- What each upstream's licence allows a paid miner to do: `https://miner-wine.vercel.app/sources`
- Intent → route table: [track1-miner/README.md](../README.md#registered-surface)

## Through Telegraph

Apps ask Telegraph for an intent (for example `SANCTIONS_SCREENING_MATCH_GENERAL` with `name`) and Telegraph routes
it to a ranked miner; each paid call is a testnet payment today. How to ask, pay and read the routed answer:
https://anjoman.ai/docs. Public record of routed requests: `https://devnode.telegraphprotocol.com/daemon/api/questions`.

## Costs and speed

- Direct calls to this endpoint are free. Calls routed through Telegraph cost what the network charges per call
  (0.01 test USDC per answered request in the public feed, 2026-11-28 to 30).
- Data routes answered in 0.3–0.4 s in the examples above, after a warm-up; the first call after idle can take
  1–2.5 s. Routes that write with a language model (chat, web search, research, audits) take longer.

## Troubleshooting

| You see | Meaning | Do |
|---|---|---|
| `"verdict": "unknown"`, `"error": "upstream_unavailable"` | The source or the language model did not answer in time | Retry after a minute; it is an outage, never a finding |
| `"error": "no_subject"` or a request for a name | The question named nothing to look up | Pass the documented parameter (`name`, `company`, `query`, `symbol`) |
| `404 not_found` | The path is not one of the declared routes | Check `/openapi.json` |
| `not_found` for a company you know exists | No record in that jurisdiction in GLEIF | Try without `jurisdiction`, or with its legal name |

## Next steps

- Read the code: https://github.com/Harshyadav442277/miner (`track1-miner/miner/src`, one file per route family).
- Found a wrong answer? Open an issue with the request URL; we check it against the source.
- Build your own miner: https://anjoman.ai/docs.
