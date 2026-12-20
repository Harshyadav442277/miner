# TELEGRAPH_FACTS.md — verified protocol facts

## 2026-12-20 | Part 2 recheck

[Rules](https://anjoman.ai/dashboard/hackathon/season-2/part-2/rules) still count distinct qualified services. Free discovery on Telegraph MCP 2.4.3 confirmed ranks. [Recorded weather](https://devnode.telegraphprotocol.com/engine/v1/intents/WEATHER_FORECAST_VERIFY_GENERAL) scores temp_max_c for a past date. See [results](PART2_RESULTS.md).

## 2026-12-20 | Season II Part 2

**Season II Part 2 closes 1 January 2027 at 23:59 UTC (2 January at 05:29 IST).** See the [current rules, scoring and evidence plan](../RULES_SEASON2_PART2.md). Part 1 dates and strategy below are historical. The [official rules](https://anjoman.ai/dashboard/hackathon/season-2/part-2/rules) require meaningful MCP use across all three main tracks. The unqualified Season II rules link redirects to Part 1.

**Rule: verify against live docs, never memory.** Every fact below carries a source and a
verification date. Re-verify anything older than a few days — the canonical intent set and
contract parameters change on-chain.

**Submission API and deadline, checked 2026-12-07 ~10:45–10:55 UTC** (anjoman.ai/docs/using/hackathon-submission-api,
page dated Dec 5; anjoman.ai/dashboard/hackathon/season-2/rules and `/timeline`):
- **Deadline: 2026-12-08 08:00 UTC (13:30 IST)**, all three tracks. Replaces the Dec 1 and Dec 3 dates elsewhere in the repo.
- `https://backend.telegraphprotocol.com/hackathon/signed/...` submits, edits, withdraws and lists MINER, WASM and EVAL
  entries (apps use the dashboard). Each call is an EIP-191 message signed by the wallet that registered the item, under 10
  minutes old, naming the Anjoman account. `list` returns only entries sent through the API by that wallet. For EVAL the
  item is a row hash; the page does not say whether one entry covers a whole upload.
- Every track must star `github.com/telegraphprotocol/bounties` and give that GitHub username; section 8 also lists a
  2–5 minute demo "or accessible equivalent". The Evaluators track accepts an adapter, evaluation material, or both.

**Scoring and three compliance intents, checked 2026-11-04 ~20:40–21:10 UTC** (devnode `/api/miners`,
`/api/miners/4829`, `/engine/v1/intents/<id>`, `/api/evalpool/status?intent_id=`; anjoman.ai/docs
`miners/miner-overview`, `miners/miner-registration` (updated Nov 1) and `miners/yaml-config` (updated Nov 3).
Extract: `track1-miner/docs/evidence/intents-2026-11-04/`):
- **Scoring is live:** 1,938 of 1,986 registrations `scored: true`, epoch 2013. 4829 is `active` with 36 intents,
  including SANCTIONS_SCREENING_MATCH_GENERAL, CORPORATE_REGISTRY_LOOKUP_GENERAL and REGULATORY_FILING_MONITOR_GENERAL.
- **Routing:** "Top-ranked miner receives 70% of routed requests. Second-ranked receives 20%. Third-ranked receives
  10%" (miner-overview, Nov 1). Fourth and below get no routed requests.
- **The three intents** (class; request params; scored field; miners; eval pool rows/contributors):
  sanctions judgment, `name`, `matched` bool, 17, 645/9; registry deterministic, `company`+`jurisdiction`,
  `active` bool, 21, 630/4; filings deterministic, `entity`+`period`, `filing_count` number, 16, 53/1.
  4829's ranks at epoch 2013: 11th, 4th, 8th.
- **Without an `intent_mapping` the node asks a model to find the values** in the answer; with one it reads them
  by path and computes numbers in code. A mapping is validated at registration, so adding one needs `updateMiner`.
  Missing endpoint `params` make the node "guess your field names" (yaml-config, Nov 3).
- **Truth sources:** each epoch the node calls up to 3 from the ranking half and takes the median of the values
  it can read (contribute-evaluation-data, Nov 1). `/api/evalpool/submissions?intent_id=` answers 405; pools are
  not public.

**Evaluation material, checked 2026-11-01 ~19:10 UTC** (anjoman.ai/docs/scoring/contribute-evaluation-data,
updated Nov 1; devnode `/api/evalpool/status`, `/engine/v1/intents/<id>`; github.com/telegraphprotocol/bounties):
- Upload = signed JSON Lines, one intent per upload, EIP-191 over a 5-line message (body sha256, nonce, chain id
  11155111). No fee or bond. Rows: `preference_pair` (prompt 16–16,000 chars; chosen/rejected 8–32,000, must
  differ), `ground_truth`, `graded_exemplar`, or `truth_source` (a keyless miner-format YAML). A prompt ≥85%
  similar to an existing one is rejected. `http(s)` `source_url` makes a row `attested`; `source_kind`
  llm/synthetic/generated/model makes it `unverified`.
- Question rows are used once 5 contributors have material; **truth sources need only one** to get a deterministic
  intent scored (median of up to 3 sources per question). Rows take effect from the next epoch.
- Bounty issues #75–#168: one per intent, all `reward:unfunded`; join with `/claim`, `/progress` every 72 h, `/submit`.
  No issue for SSL_VERIFICATION_CERT.
- Class of 4829's intents: deterministic SSL_VERIFICATION_CERT (`ready`, answer `certificate_valid` bool),
  WEATHER_CHECK_TEMPERATURE (`ready`), CRYPTO_PRICE_USD, CURRENCY_EXCHANGE_CONVERT, STOCK_PRICE_US_EQUITY (not ready:
  "no decimals"); hybrid CVE_LOOKUP_CVSS (not ready), URL_SCAN_VERDICT (`ready`); the rest judgment.
  CRYPTO_TRANSFER_VERIFY and QUESTION_ANSWERING: "the intent has no response format".
- Pools (eligible rows/contributors): 15 of our intents empty; at ≥5 contributors only SANCTIONS (7), EVENT_OUTCOME
  (5), URL_SCAN_VERDICT (5); SSL_VERIFICATION_CERT 1 row from 1 contributor.

**Organiser, Discord, 2026-11-01 (Ahmed Ali), on the unranked intents:** "we are working on resolving it";
meanwhile start with evaluation material through the bounties (issues) and anjoman.ai/dashboard/eval. On mainnet,
eligible material used to evaluate miners can earn rewards over time, subject to protocol rules.

**Organiser, Discord, 2026-11-02 00:20 IST (2026-11-01 18:50 UTC), Ahmed Ali:** funding an evaluator bond on
Sepolia by taking test USDC and swapping it for MACHINA on the MACHINA/USDC pool is the intended way, but the USDC
is Telegraph's own deployed token: request it from the faucet on anjoman.ai (not a public USDC faucet).

Verified **2026-08-26** against https://docs.telegraphprotocol.com (docs updated 2026-08-20). The V2 docs
(updated 2026-10-27) were read on 2026-10-29: see the next section. Where it disagrees with an older section
below, the newer section wins.

---

## Organiser thread: Alibaba / Qwen commercial use cases (recorded 2026-11-25 ~19:17 UTC)

Source: text pasted into the session by the owner. No author, date or channel is shown in it; that it is the
organiser's is inferred from its voice. The thread itself was not opened by Claude. Participants' handles are
left out here.

| # | Use case | Ecosystem named | What is asked |
|---|---|---|---|
| 1 | Intelligent supplier discovery and verification | Alibaba.com / Accio | Beyond registry and sanctions checks: ownership, manufacturing capability, certifications, export history, product compliance, disputes, ability to fill the order (example: 10,000 units to a specification). Discover, verify claims, compare with evidence; then monitor |
| 2 | Independent trade assurance and dispute resolution | not named | Purchase orders, invoices, inspection reports, shipment records, goods received and accepted quantities; independent providers investigate disputes; payment held, released, split or refunded under agreed conditions. Names Takar and Praman as already well advanced |
| 3 | Cross-border trade and logistics intelligence | Alibaba.com / Cainiao | Purchase order to acceptance: supplier documents, bills of lading, vessel and container movements, port congestion, customs, deadlines, delivery evidence; document-versus-shipment mismatches, disruption and its contractual cost. Meant to feed use case 2. Names Countersign |
| 4 | Independent software and code verification | Qwen / Alibaba Cloud | For code from Qwen and other models: package authenticity, dependencies, vulnerabilities, insecure code, API compatibility, requirements met; official registries, deterministic checks and execution, not another model's opinion. Compare Qwen alone with Qwen plus Telegraph on correctness, security, completeness, cost, latency |
| 5 | Governed autonomous agents | Qwen / Alibaba Cloud | Agents that buy and pay within budgets, permissions and policies: check authority, counterparty, policy and conditions first; proceed, block or escalate with evidence |

**Wanted for each:** a complete commercial workflow; paid Telegraph intelligence with sources and receipts;
independent verification and evaluation; incorrect, missing and conflicting inputs; measured improvement over
existing approaches or a model alone; a working application, repository, walkthrough video and reproducible
results; who uses it, pays, and returns.

**Also said:** applications should consume each other's capabilities; "One useful specialist Miner could serve
several different applications and create recurring intelligence demand"; extend what exists rather than start
again; contributions welcome across all three tracks; not limited to these five. Participants are asked to share
progress, next work, missing intelligence and where others can help. Nothing has been posted from this repo.
It states no prize, rubric, deadline or submission change. Links given: the Season II missions page and
github.com/telegraphprotocol/bounties.

**Checked 2026-11-25 ~19:17 UTC:** the missions page's main text, the bounties README and the 100 newest bounty
issues matched none of "Alibaba", "Qwen", "Cainiao" or "Accio".

## Organiser announcement, 2026-11-23: Solana institutional and commercial use cases

Source: a thread by Ahmed Ali, pasted into the session by the owner and recorded 2026-11-25 ~19:10 UTC. The
thread itself was not opened by Claude. The one timestamp shown is "11/23/26, 4:47 PM", timezone unstated.
Unconfirmed points are GAPS G374–G376.

**Frame:** "part of Telegraph Hackathon Season II, using the existing tracks, prizes and rules. No separate
registration or new competition is required." Final submissions "through Anjoman by December 1, 2026". Solana
already has payments, tokenized assets, settlement, Pay.sh and confidential computing; the ask is new capability
and demand on top of these, not a rebuild.

**Five priority use cases** ("priorities, not limitations"; a stronger Solana idea is welcome):

| # | Use case | What it checks or does | Demonstration asked for |
|---|---|---|---|
| 1 | Institutional transaction intelligence and settlement assurance | Counterparty identity, contractual obligations, compliance evidence, asset restrictions and payment conditions, before a Solana transaction is authorized | A real financial scenario where specialist intelligence catches a consequential discrepancy, prevents a wrong authorization, or verifies an authorized settlement |
| 2 | Living institutional asset intelligence | Tokenized real-world assets: issuer, asset evidence, ownership and redemption rights, legal restrictions, disclosures, material changes | A working investigation of an actual Solana tokenized asset: original evidence, cross-source checks, ongoing monitoring |
| 3 | Verified intelligence economy (Telegraph × Pay.sh) | Solana agents buy specialists chosen by independent performance evaluation, with Telegraph's ranking, verification and recovery | An agent doing hard tasks through evaluated specialists, compared with a frontier model and with direct paid-API selection: correctness, cost, latency, task fulfillment |
| 4 | Verified global trade and autonomous commerce | Suppliers, contracts, shipments, milestones and obligations, tied to authorized Solana stablecoin payments | A buyer-to-supplier workflow that finds a material problem, holds or escalates the payment, and verifies settlement once conditions are met |
| 5 | Confidential institutional intelligence | Solana Confidential Compute plus specialist intelligence and verification for sensitive records | A prototype with protected data handling, execution attestations, verified intelligence and a consequential decision |

**Commercial opportunity given:** (1) make Solana settlement more useful to institutions with high-value
transactions; (2) help asset managers and custodians evaluate and monitor assets, drawing holdings to Solana;
(3) more paid intelligence use and recurring demand for specialist providers; (4) trade, merchant activity and
recurring B2B payments on Solana; (5) privacy-sensitive institutional AI applications.

**Standard for every application:** "real functionality, measurable commercial value, independent evidence and a
clear reason for Solana to want the product." **Beyond the prizes:** a successful Miner can keep earning from paid
demand on mainnet "subject to performance and protocol rules"; eligible Evaluator contributions can share protocol
rewards.

**Wanted for each:** a working end-to-end application with real Solana functionality where relevant; real
Telegraph Miners, Intents, competing providers and independently contributed evaluation; sources, paid
intelligence receipts, hard test cases and reproducible results; a measured advantage over existing tools or
frontier models; who pays and why; a live application, GitHub repository, short demo video, X post and results.
"Apps & Agents, Miners and Evaluators are all important." One capability may serve several applications, and
teams may build on existing projects, compete or collaborate.

**Asked of participants, in that thread:** the use case and what will be built; existing application, Miners or
evaluation work; what is missing; repository, progress, video and results. Nothing has been posted from this repo.

**Links given:** https://anjoman.ai/dashboard/hackathon/season-2/missions ·
https://github.com/telegraphprotocol/bounties (asks for a star) ·
https://anjoman.ai/dashboard/hackathon/season-2/rules

**Checked 2026-11-25 ~19:10 UTC:** the missions page opens without sign-in, shows fifteen missions with the same
names as `track1-miner/docs/evidence/missions-2026-10-31/matrix.json`, and its main text does not mention Solana or Pay.sh. The bounties README and the 100 newest issues matched
neither word. Devnode `/engine/v1/intents` returned no intent with "SOLANA" in its name.

## Checked 2026-11-22 ~09:00 UTC: ONCHAIN_METRIC_VERIFY_GENERAL schema

- Source: `curl https://devnode.telegraphprotocol.com/engine/v1/intents/ONCHAIN_METRIC_VERIFY_GENERAL`.
- Request: `address` (required), `block` (integer, required), `chain` in ethereum, polygon or arbitrum (default
  ethereum), and `metric` in balance or tx_count (default balance; tx_count is "its nonce").
- Response: `balance_gwei` is the only scored field (on-chain, 6 decimals, unit Gwei). `address`, `block`, `chain` and
  `tx_count` are off-chain. Class `judgment`, evaluated `via: generic`; 45 miners listed.

## Checked 2026-11-16 ~14:00 UTC: intent mapping docs, the Diamond's canonical intents

- **YAML intent mapping, re-read on https://anjoman.ai/docs/miners/yaml-config.** Unchanged from the 2026-11-08
  notes: `input.<param>.from` names the intent input that fills our param, filled by the node's extraction model.
  "An optional value that fails is dropped; a required one that is missing or fails means the request is not sent
  and the router uses its fallback miner." Endpoints may also declare `param_map: {incoming: upstream}`.
- **The Base Sepolia Diamond holds families, not V2 ids.** At block 59,584,938, `isCanonicalIntent(string)` on
  `0x5a2324aA18613FAD4e44bDF0d6c73Ec1f6D87ff8` (https://sepolia.base.org) returned 1 for `SSL_VERIFICATION` and
  `SECURITY_REVIEW`, and 0 for `SSL_VERIFICATION_CERT`, `SECURITY_REVIEW_GENERAL` and every other suffixed id,
  including those registration 5232 serves and is scored on. `getCanonicalIntents()` returned 134 strings;
  `getPrefixes()` reverts "Diamond: Function does not exist". On 2026-10-26 the 40 strings checked were families too
  (`track1-miner/docs/evidence/g208-intent-swap-2026-10-26/canonical-intents.json`). So a V2 id is checked in two
  halves: it exists at `GET /engine/v1/intents/<id>`, and its family is canonical on the Diamond. Anjoman's
  validator is the authoritative check; what it checks is not stated in the docs.

## Checked 2026-10-31 ~18:20–18:45 UTC: docs updated Oct 30–31, rules re-read, devnode (GAPS G237–G240)

Sources: all 37 pages under https://anjoman.ai/docs (25 show "Updated October 30" or "October 31, 2026"), diffed
sentence by sentence against copies taken at ~15:40–16:25 UTC the same day; /rules with the Miners and Evaluators
tabs in the browser pane; devnode `/api/wasm`, `/api/evalpool/status`, `/api/miners`, `/api/epoch`,
`/engine/v1/intents/{intent}`.

- **docs.telegraphprotocol.com now 301-redirects to anjoman.ai/docs**, and raw Markdown (`/docs/<page>.md`) is
  no longer served on either host. Read pages as HTML.
- **Evaluator adapters are now safetensors deltas** (`/docs/scoring/upgrade-shared-foundation`, Oct 31): every
  validator runs one shared Foundation Model (ModernBERT-base), and an adapter is "a few MB of LoRA deltas and a
  reward head". Full-model float `.wasm` adapters are refused (`legacy_full_model`) and active ones are superseded.
  No retraining is needed if the PEFT LoRA checkpoint exists: export with the kit's `float_runtime.export_adapter`.
  The docs list the deploy date, the `foundation.json` location and a reference executor as "to be announced".
- **Devnode already runs it:** at 2026-10-31 16:00 UTC Telegraph seeded safetensors adapters 900001–900004
  (`wasm_runnable_url: "manual-seed"`) as canonical for CONTRACT_OBLIGATION_AUDIT, LLM_OUTPUT_EVALUATION,
  THREAT_INTELLIGENCE and TASK_EXECUTION_QUALITY; the earlier adapters read `replaced`. Registration 25, a
  participant's safetensors adapter with a public runnable URL, became canonical for CUSTOMER_TICKET_RESOLUTION at
  18:07. CODE_REVIEW and FX_NOW have no champion.
- **Comparators are unchanged** ("the comparator interface did not change"). "A comparator has no model, so there
  is no 'better' comparator to build": the node checks a registered one computes its reference rule within ±10
  bps on ~1,260 cases (100 sent to the runnable URL, in two batches).
- **Deterministic intents do not need a registered comparator.** FX_NOW's three comparator registrations were all
  deregistered by 2026-10-28 20:11 UTC, yet 11 miners carry FX_NOW_EUR scores from epoch 1945 (18:02 UTC today).
  `/api/wasm?resolve=` returns `scorer: "comparator"`, `served_by: null`, `routed: true` for FX_NOW_EUR,
  CRYPTO_PRICE_USD, WEATHER_CHECK_TEMPERATURE and CURRENCY_EXCHANGE_CONVERT alike.
- **CRYPTO_PRICE_USD's intent is not ready:** `/engine/v1/intents/CRYPTO_PRICE_USD` has `onchain.ready: false`,
  `reason: "number field \"price_usd\" has no decimals"`, `format_version: 1`. FX_NOW_EUR and
  WEATHER_CHECK_TEMPERATURE have `ready: true`, `format_version: 3`. A comparator takes both values "already on
  the same fixed-point scale", which needs decimals.
- **Evaluation pool:** "An intent's questions are used only once the pool holds material from at least 5
  different contributors … Truth sources have no such minimum: one is enough for an intent to be scored." Every
  scored judgment intent has 6–10 eligible submitters. Of our 36 intents, 5 are deterministic (0–2 submitters),
  29 judgment (0–1 submitters) and 2 hybrid (CVE_LOOKUP_CVSS 1, URL_SCAN_VERDICT 5). None of the 31
  judgment/hybrid intents has an adapter (`served_by: null`); URL_SCAN_VERDICT reads `routed: false`.
- **Uploading evaluation data** needs no on-chain registration and no gas: a JSON Lines file `POST`ed to
  `/api/evalpool/submissions`, signed with EIP-191 `personal_sign` over a five-line message. The signer is the
  credited contributor.
- **Registering a module:** the call is now documented as `registerWasm(bytes32, string, string intent, address,
  string)`, where `intent` is the prefix. $5 MACHINA bond (`entityBonds()`), refunded in full on deregistration.
  New: `registerWasmFor` (EIP-712, anyone relays and pays the gas), and "the easy way": submit at
  integrate.telegraphprotocol.com, where "the platform hashes the file and sends the transaction for you".
- **Epochs are now 1 hour** (`/api/epoch` at 18:35 UTC: epoch 1945, `epoch_duration: "1h0m0s"`). At 15:39 they
  were 5 minutes.
- **4829:** `active`, no rejection, 36 intents, `registered_at` 2026-10-25T00:48:49Z, `updated_at` unchanged.
  `/api/miners`: 1,876 registrations, 71 scored.
- **Rules (/rules):** the substance matches the 2026-10-29 read. Added sentences: Miners, "A high-quality new
  capability can qualify even if customer demand for its Intent is still growing", and the consumption points
  "reward successful requests your Provider served through Telegraph to registered H2 Apps & Agents projects";
  Evaluators, "Judges will check correctness, robustness, fit with Telegraph's evaluation pipeline, useful
  coverage, and documentation". The prize-payment terms are still not linked (G218).
- **Bounties** (`/docs/bounties/*`): Season II issues carry `source:h2`; bounties use only existing intents;
  `reward:unfunded` means no payment is committed. "Network incentives and bounty payments are separate systems."

---

## Checked 2026-10-31 ~15:30–16:00 UTC (GAPS G235, G236)

- **Only families with an evaluator are scored.** Devnode `/api/miners`: 71 of 1,875 registrations are
  `scored: true`, all in the 7 families that `/api/wasm` lists evaluator registrations for. A scored entry carries
  `last_scored_epoch`, `last_scored_at` and `scores[]` (`intent_id`, `epoch_id`, `rank`, `score`); an unscored one
  carries `total_requests_served` instead.
- **Epochs are 5 minutes** (`/api/epoch`, epoch 1934 at 15:39 UTC).
- **The chain is Ethereum Sepolia** (11155111), Diamond `0x3624EB012B5E998BB57B6bE6C9Cfc9c4bc5eb99b`
  (`/docs/protocol/addresses-and-params`). Registration needs a MACHINA bond ($1 first intent, $0.10 to 9,
  $0.07 after) (`/docs/whats-new-v2`).
- **Grace period:** a miner "doesn't appear on the leaderboard" for 7 days after activation
  (`/docs/miners/miner-overview`). This contradicts the Season I observation below ("Unranked was wrong");
  it is not what keeps 4829 off the rankings now (G235).
- **Bounties:** the docs now have a bounty board section (`github.com/telegraphprotocol/bounties`, label
  `source:h2` for Season II issues). Unread beyond `/docs/bounties/overview` and `/season-two`.

---

## V2 docs and the Anjoman site, read 2026-10-29 ~16:30–16:47 UTC

Sources: https://anjoman.ai/docs (`introduction`, `whats-new-v2`, `miners/miner-overview`,
`miners/miner-registration`, all "Updated October 27, 2026"). https://docs.telegraphprotocol.com serves the same
text and also serves raw Markdown at `/docs/<page>.md`. The Season II rules built on them are in
[RULES_SEASON2.md](../RULES_SEASON2.md).

- **Two hosts, one doc set.** anjoman.ai/docs is the new address; the H2 site still links
  docs.telegraphprotocol.com. `anjoman.ai/llms.txt` and `/llms-full.txt` return 404, although the introduction
  page advertises them.
- **Intents are families with intents under them.** Register `X_SUFFIX` or `X_GENERAL`, never the prefix `X`
  ("a prefix is not an intent" reverts). `getPrefixes()(string[],uint8[])` lists the families. Anyone can
  propose an intent; the admin approves it.
- **Registration 4829 is on V2:** `active`, no rejection, 36 suffixed intents (`SSL_VERIFICATION_CERT`,
  `WEATHER_CHECK_TEMPERATURE`, `CURRENCY_EXCHANGE_CONVERT`, 25 `_GENERAL` intents, and others). Devnode
  `/api/miners/4829` reports `registered_at` **2026-10-25T00:48:49Z** (checked 2026-10-29 16:47 UTC). It
  activated 2026-10-16, so the date reads like the V2 import. Whether that import restarted the 7-day grace
  period is not known (G220).
- **Spot checks:** "on average about once per hour for each Intent (the node default), at randomised times".
  Any non-empty answer passes. **This replaces "roughly every 20 seconds" below.**
- **`updateMiner`** still issues a new `registrationId`. The docs now describe it as changing the YAML, price,
  fee address or intents "in one transaction". A revert leaves the old registration untouched.
- **`intent_mapping`** (optional) reads each answer field exactly. Jobs no longer read the YAML's `on_chain`
  blocks. `result` comes back in the Intent's own shape, and `parsed` is gone.
- **Validation API:** the registration page (2026-10-27) still documents `POST
  integrate.telegraphprotocol.com/api/validate`, but it returned an HTML 404 at 2026-10-29 16:45 UTC (G212).
- **Evaluators:** `registerWasm(hash, url, prefix, feeAddress, runnableUrl)`, registered on a family. Only float
  model adapters in WASM are accepted: "The older formats are refused." Anjoman's Eval page: an adapter
  "replaces the live scorer only when it beats the incumbent on a hidden sample by the replacement margin".
- **Anjoman** (anjoman.ai) is Telegraph's consumer front end: "Tell Anjoman what you want done", "Routed on
  Telegraph Protocol". Its dashboard has Earn (register an endpoint), Eval, Validate, Jobs and Train ("SOON").
  It is sign-in gated, and the sign-in is the owner's. Earn says "Each answer it returns is paid in USDC". The
  miner docs say USDC is swapped to MACHINA (G219).

---

## Organizer answers — Discord, 2026-08-30 (via the user)

1. **Third-party APIs are allowed** — build your own or integrate any external one — but the
   participant is "responsible for making sure your integrated api is uninterrupted, and
   reliable." Upstream reliability (Open-Meteo, OpenAlex, geolocation feeds…) is our obligation,
   not an excuse.
2. **The exact submission deadline is posted in the Discord `#announcements` channel.** The
   rules page gives only "Aug 17 – Aug 31" with no hour. Not yet transcribed here — whoever
   reads `#announcements` next should paste the exact wording and timestamp into this section.
3. **Continued building is allowed and encouraged — "all of this is permissionless."** Code and
   registrations may keep improving during and after the track windows; Track 3 agents "need a
   reliable, best api and intelligence to make decisions."
4. **Rankings persist after the hackathon, and Track 3 traffic is judged.** Agent requests are
   routed only to the higher-ranked intelligence, "and those requests will be counted when
   submissions are being judged." Consequences: rank held at the moment Track 3 opens (Aug 31)
   compounds into routed — and therefore judged — traffic; this routing is what feeds the
   ≥100-real-requests eligibility guardrail; and reliability through Sep 7 is part of the judged
   record, not passive uptime.

## Organizer answer — Discord, 2026-09-04 ~14:50 UTC (via the user, to Morse's questions)

Asked whether a "check my miner's endpoints" tool would be useful, and how a Track 3 app could
reach all three top-ranked miners to compare answers, an organizer answered both together:

5. **Do not build tooling that duplicates the protocol.** The explorer "already caters to all of
   this" and "has all the data". Checking or re-ranking miners from an app is "building a router
   for our direct miners, which is already handled by Telegraph".
6. **Paying N miners per request is uneconomic and reads as spam.** Finding the best miner is
   "what the whole protocol is designed to do"; an app that pays several miners per question to
   re-derive it "doesn't work economically for the end user" and "would be spamming".
7. **What they want from Track 3 is adoption of an app or agent built on Telegraph.** The part of
   Morse they called good was "extending Telegraph into Telegram". Consequences recorded in the
   Morse repo (GAPS G32): its podium, automatic second opinion and consensus report were retired
   the same day, and the miner-check idea was dropped before it was built.

## Organizer answer — Discord, 2026-09-07 ~23:19 UTC (via the user, on standing watches)

The user reported field research to the CTO: friends and CS students who relay sports scores, storm
warnings and token prices by hand into Telegram and WhatsApp groups all day. What they asked for was
not a bot to question but a bot to instruct once — "watch India vs Australia" — that posts on change
and on the final result, then stops. The design put up for a ruling was deliberately bounded: a human
starts each watch, every watch has an end, one routed call per check on a slow cadence, a per-person
cap, an `/unwatch`, and the subscriber recorded on every call in the public ledger. The same research
reported, unprompted and uncontradicted, that users keep asking for **more intents**.

8. **A standing watch a human explicitly subscribed to counts as organic demand** — "Yes, it will
   count." This answers the question the 2026-09-04 pivot left open, where re-ranking and paying
   several miners per question were called spam (items 5–6). Bounded, human-initiated, attributed
   repetition is not in that category. It removes the reason the capped-watch stretch item in the
   Morse repo's `PHASES.md` was never built; see that repo's GAPS G37.
9. **The WebSocket subscription is their macro version of the same idea** — "we already have some
   version of it on macro level, you can look into our websockets subscription where answers and
   questions are sold to agents, on which they can make decisions." Mechanics are in "Consumer
   surfaces" below. Three things it does not give a group chat: you subscribe to an *intent*, not a
   subject, so a watch on one cricket match means taking every `GAME_RESULT` signal and filtering;
   there is **one subscription per wallet**, and chat users hold no wallets; and the daemon's
   3-hour push cadence is far too slow for a live score, where polling the miner directly wins.
   What does transfer is the **billing shape** — escrow, a per-session spend limit, an hourly cap,
   and automatic cancellation when the budget is exhausted. That is the safety model a watch needs
   and it already exists.

Replied 2026-09-09 ~21:29 UTC, committing to build on the WebSocket subscription rather than beside
it, and to test the bots in Telegram and WhatsApp groups after the judging window and report back.
Answered "awesome". One question was deliberately **not** asked and is still open: whether many
named watches fanned out under one bot-held wallet is acceptable, or whether each watch must resolve
to its own wallet and escrow. Ask it once there is a test result to attach to it.

## Organizer answers — Discord, 2026-10-25 by ~17:59 UTC (Ahmed, via the user)

Earlier the same day Ahmed had said the current WASM system will be deprecated "in couple of days" and
"migrated to v2", and told builders to build on the intents the hackathon site lists. Two questions were sent
in reply: are miners judged and routed only on the site's 93 listed intents, and do registrations carry over
to v2 (and does an update restart the 7-day grace period)?

10. **Miners carry over to v2:** "your miners will carry over." Registration 4829 needs no re-registration
    for the migration.
11. **On listed versus unlisted intents:** "let us check." Overtaken on 2026-10-29: the site now lists 134
    intents, including all 36 of ours (GAPS G208, closed).

Not answered: whether `updateMiner` restarts the 7-day grace period (GAPS G206). It was asked as part of
question 2, and the reply covered only the carry-over.

## Organiser answers — 2026-11-05 (Ahmed, to the owner; pasted into the session ~09:30 UTC)

Six questions were sent 2026-11-04 UTC (TASKS.md, winning push). Quoted or closely paraphrased:

12. **No grace period on update.** "There is no seven-day grace period for a new or updated Miner.
    updateMiner creates a new registration ID, and the Miner follows the normal evaluation and ranking
    process. Updating does not create a reserved period of traffic or reset a grace-period clock." Closes
    GAPS G206. **Conflict:** the registration guide (anjoman.ai/docs/miners/miner-registration, "Updated
    November 1, 2026", read 2026-11-05) still has "Step 7: The grace period" (5% shared traffic for 7 days).
    The organiser's statement is the later and more specific one; the docs page is recorded, not followed.
13. **Missing scores mean missing evaluation coverage.** An Intent is scored only with "a working evaluation
    adapter, and sufficient evaluation material or reference data". He invites Track 2 work on those Intents:
    bounties at github.com/telegraphprotocol/bounties/issues, docs at anjoman.ai/docs/scoring/build-a-scoring-module,
    submissions at anjoman.ai/dashboard/eval. "Multiple contributors can work on the same Intent."
14. **Close scores.** Displayed scores may be rounded. "Latency and price are not tie-breakers in the ranking."
15. **Judging is separate from live rankings** (Rules §5–7). "Each Intent you claim must pass its relevant
    tests, so i'd recommend submitting the capabilities you can reliably demonstrate rather than claiming
    everything. A failed Intent isn't automatically a fixed deduction from an average, but it can affect your
    technical assessment and what counts as verified."
16. **Consumption evidence:** "real request and response records, delivery receipts or transaction evidence
    where available, and your own service logs showing successful requests", reproducible, and "distinguish
    actual paid requests from evaluation or test traffic".
17. **YAML:** validate and sandbox-test on Anjoman before updating the registration (anjoman.ai/dashboard/earn,
    the owner's wallet session). The public `dashboard/validate` endpoint answers 404 (registration guide).

## Network records of paid requests — checked 2026-11-05 ~10:00 UTC

- **The Daemon feed lists paid user requests.** `GET https://devnode.telegraphprotocol.com/daemon/api/questions`
  (no auth). "Rows with source: user are requests people paid for through the Engine", each with `routing.miner_slug`,
  `routing.intent`, `routing_mode`, `routing.reasoning`, `execution.result` and a `signal_hash`
  (anjoman.ai/docs/using/daemon-signals, updated 2026-11-01). Rows the Daemon itself asks are internal traffic.
- **`GET /engine/v1/signal/{hash}` names the paying wallet** (`wallet_address`) and, for x402, the payment
  `tx_hash`, beside the request and the miner's whole answer.
- **How a row says who chose the miner** (read from `routing.reasoning` on our rows): "miner livecert given by
  the caller" and "user-directed" are named-miner requests; "intent given by the caller", or a model's intent
  classification, means the engine picked the miner by rank. Only the second kind can earn ranked-routing points.
- **Scores per intent:** `GET /api/miners` carries `scores[]` per miner (intent, epoch, rank, score, scored_at)
  and `total_requests_served`. Epoch 2017 (2026-11-05 ~08:44 UTC): 4433 scored on 35 of 36 intents; the
  unscored one, SENTIMENT_ANALYSIS_GENERAL, is scored for 14 other miners. `total_requests_served` 387.

---

## The single most important fact

**`base_url` is the UPSTREAM API you are wrapping — not a server you must write.**

Telegraph is a *declarative* standard. You publish a YAML file describing an existing API;
Telegraph nodes proxy requests to it. A miner can be **pure YAML with zero code**.

> "instead of writing code, you write a YAML file that describes your API"
> — [YAML Configuration](https://docs.telegraphprotocol.com/docs/miners/yaml-config)

You only need to host your own endpoint if you want logic that no upstream API provides.

---

## Registration requirements

| Requirement | Detail |
|---|---|
| Bond / stake | **None.** Registration is permissionless and free. |
| Cost | Gas only, on **Base Sepolia** (testnet) |
| YAML hosting | Public stable URL; IPFS recommended. Must stay reachable while registered. |
| Fee address | Any EVM address for MACHINA payouts |
| Live API | Endpoint must respond when the protocol routes to it |
| Tooling | `cast` (Foundry) for the manual path; the web console does it all otherwise |

**Recommended path:** `integrate.telegraphprotocol.com` validates the YAML, sandbox-tests every
declared endpoint against the real upstream, pins to IPFS, sends `registerMiner`, and stores the
API key. It is *the only path that lets you supply an API key yourself*.

## Contract

```
DIAMOND  0x5a2324aA18613FAD4e44bDF0d6c73Ec1f6D87ff8   (Base Sepolia)
```

```
registerMiner(string yamlUrl, bytes32 yamlHash, address feeAddress,
              uint256 minPriceUsdc, string[] supportedIntents)
```

- `yamlHash` is **SHA-256 of the raw YAML bytes**, `0x`-prefixed. **Not keccak256.**
- `minPriceUsdc` is 6-decimal USDC; **minimum `10000` = $0.01**. Changeable later via `updateMiner`.
- Every intent must be canonical **exactly and case-sensitively**, or the whole tx reverts with
  `MinerRegistryFacet: unsupported intent`.

Check before spending gas:
```bash
cast call "$DIAMOND" "isCanonicalIntent(string)(bool)" "WEATHER_CHECK" --rpc-url "$RPC"
cast call "$DIAMOND" "getCanonicalIntents()(string[])" --rpc-url "$RPC"
```

## YAML schema

Exactly **six required top-level fields**: `version`, `kind`, `id`, `slug`, `name`, `base_url`.

`additionalProperties: false` at the root and inside `endpoints[]`, `auth`, and
`semantics.signal_mapping`. **An unknown key is a hard rejection, not an ignored field.**

Traps that reject registrations:

- `input_schema` / `output_schema` are **top-level only**. Nesting them under an endpoint —
  the natural guess — fails with `endpoints.0: Additional property input_schema is not allowed`.
- `semantics.signal_mapping` accepts only `confidence_field`, `label_field`, `reason_field`.
  A `type` field is rejected.
- `slug` must match `^[a-z0-9]+(-[a-z0-9]+)*$`.
- `id` must be unused network-wide — requests route on it, so a clash is rejected.
- `endpoints[]` entries accept exactly eight keys: `path`, `external_path`, `method`,
  `description`, `endpoint_base_url`, `content_type`, `multipart_fields`, `param_map`.

## Identity

- **A slug is bound to a wallet.** Only the wallet holding it may register it.
- **API keys never go in the YAML** (it is public, pinned, and hashed on-chain). They are
  installed against the slug *after* registration, via an EIP-191 `personal_sign` challenge.
  The key is bound to the wallet, not the slug — a slug changing hands transfers nothing.

## Economics

Miners earn **only from demand** — there are no protocol emissions.

```
agent pays USDC → 2% treasury → 98% into TWAP escrow
→ dripped into Uniswap V3 over 24h (0.01 USDC at a time, ±30s jitter)
→ MACHINA sent to fee address
```

Minimum **100 USDC** must accumulate before a settlement cycle runs; below that it rolls over.

`Earnings = min_price_usdc × demand_multiplier × 0.98`

| 24h request volume | Multiplier |
|---|---|
| 0 – 999 | 1.0× |
| 1,000 – 9,999 | 1.5× |
| 10,000 – 99,999 | 2.5× |
| 100,000 – 999,999 | 5.0× |
| 1,000,000+ | 10.0× |

## Routing — winner-take-most

| Rank | Share of routed requests |
|---|---|
| 1st | **70%** |
| 2nd | 20% |
| 3rd | 10% |
| 4th+ | **nothing** |

Governance-adjustable; 70/20/10 at genesis. Position is the **Canonical Score** — the
stake-weighted median of validator local scores from the last epoch tournament plus spot checks.

**Strategic consequence: an empty intent is worth far more than a crowded one.** Rank 4 in a
popular category earns zero; rank 1 in a quiet one takes 70%.

## The 70/20/10 split governs a small minority of traffic (measured 2026-09-06)

**Rank buys share of `daemon` traffic only, and `daemon` traffic is ~1.6% of the total.** Paged the
question feed (`explorer.telegraphprotocol.com/api/daemon/api/questions`, `limit` caps at 100, so
page with `offset`) over the 8 hours to 2026-09-06 05:41Z — 3,000 rows:

| Type | Rows | Who decides the miner |
|---|---|---|
| `direct` | 2,952 | **the caller**, by miner id — rank is irrelevant |
| `daemon` (routed) | 48 | the router, by the 70/20/10 rank share |

Across our thirteen intents in that window: **237 requests, livecert received 2.** We were rank 1
in IP_GEOLOCATION and CONTENT_EXTRACTION and received **none** of theirs, because every one was a
`direct` call addressed to somebody else.

| Intent | Total | livecert | Recipient |
|---|---|---|---|
| STORM_ALERT | 137 | 2 | `skywire-storm-alert` 122, `finwire-financial-data` 12 |
| WEATHER_FORECAST | 80 | 0 | `skywire-forecast` 80 |
| ACADEMIC_SEARCH | 7 | 0 | `scholarwire-academic-search` 7 |
| CONTENT_EXTRACTION | 6 | 0 | `netwire-content-extraction` 6 |
| LANGUAGE_TRANSLATION | 5 | 0 | `langwire-translation` 5 |
| IP_GEOLOCATION | 1 | 0 | `netwire-ip-geolocation` 1 |

The recipients are a family — `skywire-`, `netwire-`, `langwire-`, `scholarwire-`, `finwire-` —
one operator running single-purpose miners and driving their own direct volume to them.

Of the 48 genuinely routed requests, **none** fell in an intent we lead: RESEARCH_QUERY 23,
ACADEMIC_SEARCH 7, CVE_LOOKUP 2, STOCK_PRICE 2, then singles. Routed volume network-wide is on the
order of **150 requests/day across all 45 canonical intents**.

**What this changes.** "Rank 1 takes 70%" is still true and still worth pursuing — it is what the
leaderboard and the judged record measure. But it is not a lever on request *volume*: 70% of a
150/day pie split 45 ways is not what the busy miners are living on. Two distinct goals, and they
need different work:

- **Rank** — beat the cliff in the intents where we sit at 4+ and therefore earn *nothing* routed.
  At epoch 310 that is WEATHER_CHECK (#7, ratio 0.0996) and WALLET_BALANCE_CHECK (#7, 0.0000).
- **Volume** — something has to call `POST /engine/v1/ask/4433` directly. No change to miner code
  can produce this. Morse is the only direct caller we control.

This also sharpens the reading at the end of "Consumer surfaces": the organizers' own Track 3
examples bypass routing, and the feed now shows the whole network does too, by 60 to 1.

## Grace period

First **7 days** after activation: all grace-period miners **share 5% of routed traffic equally**.
Your grace-period score sets your opening leaderboard position.

**"Unranked" was wrong and is struck (G58, 2026-08-31).** The grace period throttles routed
traffic; it does not withhold scoring or ranking. `txlens` registered `2026-08-31T13:34:43Z` and
was scored across 13 intents with two rank-1s ~40 minutes later, in the same epoch's pass.
`preflight-ssl-verification` registered Aug 30 20:06Z and held five rank-1s the next epoch. The
operative rule is **a registration lands in the next epoch's scoring pass** — do not plan around a
7-day ranking blackout, because there isn't one.

## Spot checks and revocation

**Superseded 2026-10-29:** the V2 docs say about once per hour per intent, at random times, and that any
non-empty answer passes (see the top section). The 2026-08 text follows.

Validators spot-check **roughly every 20 seconds**, triggered deterministically by the latest
Base L2 block hash. If a spot check score drops **more than 20%** below the leaderboard score:

- immediate **Routing Revocation**
- removed from the routing table, traffic redistributed
- recorded immutably in the epoch block
- no new traffic until the next epoch tournament re-scores you

**This is the hard operational constraint.** Uptime and latency are not hygiene — they are the
product. Sleeping free tiers with cold starts will read as failures.

## Activation

Nodes activate you on the `MinerRegistered` event, usually **within a minute** — not epoch-gated.

```bash
curl https://devnode.telegraphprotocol.com/api/miners          # the loaded catalog
curl -s https://devnode.telegraphprotocol.com/api/miners/<registrationId> | jq '.miner'
```

Always look up by `registrationId`, never by slug — by-slug returns whoever currently serves it.

| `activation_status` | Meaning | Action |
|---|---|---|
| `active` | Live and routable | none |
| `pending` | Validated, activating | wait seconds |
| `unreachable` | YAML URL didn't answer; retries ~every 5 min, up to 5 | wait |
| `rejected` | **Terminal.** `rejection_reason` says why | fix, then `updateMiner` |
| `superseded` | Newer registration took the slug | use newer id |
| `deregistered` | Withdrawn on-chain | re-register |

A rejection **releases the slug immediately** — someone else can claim it. Fix and resubmit fast.

## Updating

`updateMiner(uint256 oldRegistrationId, ...)` deregisters and re-registers atomically. You get a
**new `registrationId` and a new `intentId`** — anything holding the old `intentId` breaks.
Only the registering address can update or deregister. No admin override.

Re-read 2026-11-05 (registration guide, updated 2026-11-01): a non-canonical intent reverts the whole update and
leaves the original registration untouched. The node's request-contract checks (every endpoint needs a
description; an endpoint's intents must be in `supported_intents`) apply on the next update; "If a
re-submission is refused, your existing registration keeps serving and keeps your slug." Each update leaves the
old entry behind in `/miner-dispatcher/miners/address/<wallet>/yamls`. No grace period on update (item 12).

## Live endpoints

```
https://devnode.telegraphprotocol.com/api/miners          current miner catalog
https://devnode.telegraphprotocol.com/engine/v1/intents   canonical intents + miner counts
```

## Source pages

The same pages are at `https://anjoman.ai/docs/...` (V2, 2026-10-27).

- [What Miners Do](https://docs.telegraphprotocol.com/docs/miners/miner-overview)
- [YAML Configuration](https://docs.telegraphprotocol.com/docs/miners/yaml-config)
- [Registering as a Miner](https://docs.telegraphprotocol.com/docs/miners/miner-registration)
- [Intents](https://docs.telegraphprotocol.com/docs/using/intents)
- [Build a Scoring Module](https://docs.telegraphprotocol.com/docs/scoring/build-a-scoring-module)
- Repo of examples: https://github.com/telegraphprotocol/telegraph-usecases

---

## Routed queries are payment-gated (verified 2026-08-26)

`POST /engine/v1/ask` returns **HTTP 402** without a payment payload:

```json
{ "error": "payment required",
  "accepts": [{ "scheme":"exact", "price":"$0.01",
                "network":"eip155:84532",
                "payTo":"0x5a2324aA18613FAD4e44bDF0d6c73Ec1f6D87ff8" }] }
```

**$0.01 USDC per routed request**, on Base Sepolia, paid to the Diamond contract.

Two consequences that matter:

1. **We cannot test end-to-end routing for free.** Verifying that the engine constructs a correct
   call against our YAML costs a real (testnet) payment.
2. **The eligibility guardrail has a price.** An intent needs ≥100 real Track 3 requests to be
   prize-eligible (G13). At $0.01 each that is **~$1.00 of testnet USDC** — trivially cheap, but
   it must actually be spent, and testnet USDC must be obtained from a faucet first.

Base Sepolia USDC: `0x036CbD53842c5426634e7929541eC2318f3dCF7e`
Faucet: https://faucet.circle.com

---

## Consumer surfaces beyond the auto-routed ask (read 2026-09-03)

Sources: the console's Integrate Out page (`integrate.telegraphprotocol.com/integrate`) and the
three docs pages it links — [Paying with x402](https://docs.telegraphprotocol.com/docs/using/x402-inference)
(updated 2026-08-13), [WebSocket Signal Subscriptions](https://docs.telegraphprotocol.com/docs/using/websocket-signals)
(updated 2026-08-20), [MCP Server](https://docs.telegraphprotocol.com/docs/using/mcp-server)
(updated 2026-08-13), plus the [Telegraph-MCP](https://github.com/telegraphprotocol/Telegraph-MCP)
README. Read, not exercised: no paid call has been made against any of them. The auto-routed
ask and its 402 were already recorded above; the MCP server was noted in the 2026-08-26 strategy
review. Everything else here was missing from this repo until 2026-09-03.

**1. Call a specific miner — `POST /engine/v1/ask/:id`.** The path value is the miner's numeric
`id` from `/api/miners`, i.e. **4433** for LiveCert, not the registration id. Body
`{ "method", "endpoint", "payload" }` — the upstream verb, our own path (`/ssl-check`, ...), and the
payload forwarded as body or query params. It is x402-gated like the routed ask: the docs' example
is a 402 whose challenge reads "Payment required for direct subnet inference". The node runs the
same pre-request validation as the routed path but **halts** instead of falling back, because the
caller named the miner; `"acknowledge_warnings": true` forces it through. Response shape:
`{ miner_id, miner_name, result, cost_usd, duration_ms, signal_hash }`.
**Track 3 consequence:** a direct call reaches LiveCert regardless of rank, but the G13 guardrail
counts *intent* demand and only the routed path classifies to an intent. Whether direct calls
count is unknown — do not assume they do.

**2. Payment mechanics worth knowing.** Price = miner floor (`min_price_usdc`, 6-decimal units,
`10000` = $0.01) × a demand multiplier from 24-hour intent volume; the `amount` in the decoded
`PAYMENT-REQUIRED` header is authoritative, the body's `price` string is not enough to sign with.
`payTo` is per node — read it from the challenge. Base Sepolia **or Solana Devnet** USDC. **Failed
calls are never charged.** Every paid call yields a `signal_hash`; `GET /engine/v1/signal/{hash}`
returns the signal, the result and the hashed payload for independent verification. Free
discovery: `GET /api/miners?intent=…&status=…&limit=…`, `GET /miner-dispatcher/openapi.json`.
The x402 client needs Node ≥ 20 (WebCrypto); on Node 18 payments fail with
`Crypto API not available`.

**3. WebSocket — `wss://devnode.telegraphprotocol.com/engine/ws`** (the console prints the bare
`ws://13.237.89.59:7044/engine/ws`; same node). Anonymous connections get only `list_subnets` and
`ping`, and the server sends a `connected` greeting first — match replies on `type`, not arrival
order. Everything else needs `?wallet_address=0x…` plus a `personal_sign` challenge/response
within 15 s, **and ≥ $1.00 USDC deposited in escrow** via `EscrowFacet.depositUSDC()` on the
Diamond. Actions: `subscribe` / `unsubscribe` / `list_subscriptions` (one subscription per wallet;
`intents[]`, required `spend_limit_usdc` per session, optional `category`, `min_interest`,
`max_per_hour`), `ask`, `ask_direct` (same semantics as the HTTP pair, and the docs say **no x402
charge at the WebSocket layer** and no deduction from the spend limit), `ping`. Pushed signals
come from the **Daemon's 3-hour cycle** (collectors → LLM router → miner mesh) and are settled
against escrow per signal at the intent's price; hitting the session spend limit cancels the
subscription and closes the socket. Signals arrive in batches, not continuously. **Do not build on the free ask.** An unpaid ask on the socket, when the same call over HTTP is x402-gated, reads as an oversight rather than a policy; assume it will be closed.

**4. Telegraph MCP server** — a local Node ≥ 20 process, npm `telegraph-protocol-mcp`, on the MCP
Registry as `io.github.telegraphprotocol/telegraph`. Env: `TELEGRAPH_NODE_URL`,
`TELEGRAPH_ENGINE_URL` (`…/engine`), `TELEGRAPH_DAEMON_URL` (`…/daemon`) — one host, path
prefixes — plus a burner `TELEGRAPH_EVM_PRIVATE_KEY`. Tools: free node/daemon reads
(`tg_node_list_subnets`, `tg_daemon_questions` with category/source/since_hours filters),
`tg_engine_ask` (routed, paid), `tg_engine_ask_subnet` (direct, paid), and **one auto-generated
tool per miner endpoint**, refreshed every 5 minutes from `/api/miners`: name
`tg_<slug>_<path>` with `/` and `-` → `_`, so LiveCert appears as `tg_livecert_ssl_check`,
`tg_livecert_storm_alert`, `tg_livecert_weather_forecast`, … to every MCP client with no work on
our side. Building our own MCP layer duplicates this.

**5. The console's boilerplate apps** (TruthWire, TrustFilter, ScholarGuard, ReviewReward,
SuperSignal, AdGuard) all live in one monorepo,
`github.com/telegraphprotocol/telegraph-truthwire`, one folder each — a different repo from the
`telegraph-usecases` one listed under Source pages. Five have live apps on
`*.telegraphprotocol.com`; AdGuard's is "coming soon".

**6. There is a third path, and it is the one the organizers' own apps use.** Every reference app in
`telegraph-usecases` (AdGuard, TruthWire, ScholarGuard, ReviewRadar, TrustFilter) calls the node's
**miner dispatcher directly** — `POST {node}/subnet-dispatcher/v1/<minerId>/<endpoint>` (older
name; the spec now says `miner-dispatcher`) — with an x402 fetch wrapper, hard-coded to miner ids
32, 34, 101 and 102. None of them touches `/engine/v1/ask` or routing at all. The node publishes
the whole surface as OpenAPI at `GET /miner-dispatcher/openapi.json` (270 paths on 2026-09-03), and
**LiveCert is there as twelve operations**, `/v1/4433/ssl-check` … `/v1/4433/ai-detect`, with our
manifest descriptions verbatim. The MCP server discovers miners from
`/miner-dispatcher/integrations` and its `tg_engine_ask_subnet` posts to `/engine/v1/ask/<id>`.
**Guardrail reading this changes:** if the organizers' own Track 3 examples bypass routing, then
"real requests from Track 3 applications" to an intent cannot mean routed requests only — direct
calls to a miner must count toward the intents it serves. Which intent a direct call to a
multi-intent endpoint (our `/weather-forecast` serves two) is credited to is still unknown.
See also GAPS G67 for how the spec renders our parameters.

None of this changes Track 1, which is closed and frozen: the miner is already reachable on all
three paths and inside the MCP server with no action from us. It is input for Morse
(`../telegraph-morse`): call LiveCert by id **4433** when the demand is meant to land on our
intents, use routing when the point is the network picking; note the escrow prerequisite before
touching the WebSocket; and the x402 client needs Node ≥ 20.


---

## Epochs are 9 hours long (verified 2026-08-26)

```
GET https://explorer.telegraphprotocol.com/api/epoch
{"current_epoch":284,"epoch_duration":"9h0m0s","epoch_duration_seconds":32400, ...}
```

This matters more than it looks, and I wasted several checks not knowing it.

The landing page's epoch ticker counts down in minutes, which reads as though epochs turn
constantly. They do not — **scoring lands roughly three times a day.** So:

- A fix deployed just after an epoch is scored will not show up for up to 9 hours.
- There is no fast feedback loop. Polling for a new score minutes after a change is pointless.
- Across the whole Track 1 window (Aug 17 – Aug 31) there are only ~40 scored epochs total, and we
  registered with ~5 days left — roughly **13 scoring opportunities**.
- Any change that requires `updateMiner` costs a fraction of the remaining feedback cycles, which
  raises the bar for making one on a hypothesis rather than evidence.

Corollary for working method: prefer changes justified by **replaying real paid questions**
(`tools/replay-intents.mjs`; the Season I `replay-corpus.mjs` is in git history), which gives an answer in seconds, over changes justified by a scoring
theory, which take up to 9 hours to test and have twice been wrong.

## This machine's IPv6 path to raw.githubusercontent.com hangs (2026-08-31)

`curl` to `raw.githubusercontent.com` takes **~15.1s to connect** over the default stack and
**0.036s with `-4`**, reproducibly. `github.com`, Vercel and devnode are all sub-100ms. It is a
local IPv6 problem, not GitHub and not the manifest. Use `curl -4` here before concluding a host is
slow — a 15-second hang measured from this machine says nothing about what Telegraph's node sees.

## Docs re-check 2026-09-16 (~08:40 UTC) — all 25 pages read; 13 updated 2026-09-08/09

Source: https://docs.telegraphprotocol.com/docs/* fetched with curl and a browser user-agent
(the root answers a 307 loop to curl; the browser pane loads it). Pages updated 2026-09-09:
introduction, miners/{miner-overview, miner-registration, validation-api, yaml-config},
scoring/build-a-scoring-module, troubleshooting, using/{engine-ask, inference-paths, mcp-server,
websocket-signals}; 2026-09-08: using/{intents, erc8183-jobs}. Everything else is August or older.

**What changed, and what it means for this miner**

| Fact | Now (docs) | Live check | Effect on us |
|---|---|---|---|
| Payment for the HTTP ask | Still x402 per call (`PAYMENT-SIGNATURE`; the library handles the 402 challenge). The new page `inference-paths` lists six rails: HTTP ask, ask/{id}, WebSocket ask ($0.01 from escrow per call), WebSocket subscribe (per delivered signal), ERC-8183 job (jobBasePrice, 1 USDC), on-chain miner request (gas only), plus the free Daemon feed | not re-verified | None. "402 changed" is not supported by the docs; the docs added a chooser, not a replacement |
| Scoring tiers | Every intent labelled Tier A (deterministic, "WASM exact match"), Tier B (LLM-Judge: "LLM context + WASM"), or A/B hybrid. Of ours: A = STOCK, CRYPTO, FINANCIAL, CURRENCY, WALLET, GAS, TOKEN_HOLDER, TVL, ONCHAIN, WEATHER_CHECK, STORM, WEATHER_FORECAST, SPORTS, GAME, SSL, CVE, IP, URL_SCAN, FRAUD; B = WEB_SEARCH, NEWS_HEADLINES, NEWS_SEARCH, RESEARCH_SYNTHESIS, RESEARCH_QUERY, ACADEMIC, FACT_CHECK, TELEGRAPH_KNOWLEDGE, SENTIMENT, TEXT_CLASSIFICATION, CONTENT_VERIFICATION, AI_TEXT, TEXT_AUTHENTICITY, CONTENT_EXTRACTION, LANGUAGE_TRANSLATION; hybrid = EVENT_OUTCOME; A = CROSS_CHAIN | consistent with G154/G168: the B-tier references are LLM prose | Tier B leaders are LLMs; keyless prose scores near zero there unless the reference is a short verdict (FACT_CHECK, CONTENT_EXTRACTION still cross) |
| Canonical intents | Page: 108 as of 2026-09-08 (63 added that day) | `/engine/v1/intents`: **134** on chain; **45 champions**, unchanged (G82) | None of the 89 new intents can rank (G118). Ten miners already sit on most of them. Rankable and unserved by us: AGENT_TASK, CHAT_COMPLETION, CONTENT_MODERATION, DEEPFAKE_DETECTION, IMAGE_VERIFICATION, LANGUAGE_GENERATION, MEDIA_AUTHENTICITY_CHECK, TASK_COMPLETION, TEXT_GENERATION, TWITTER_SEARCH (0 miners), VIDEO_VERIFICATION |
| Registration checks | New "request-contract rejections": every endpoint serving an intent must declare `intents:` and a `description:`; `semantics.supported_intents` non-empty; an endpoint intent must be in supported_intents. Warnings: an endpoint without `params` ("the node has to guess your field names — the most common reason an active miner fails the calls it is sent"); a utility endpoint without intents is legal | our 1408 is active and predates the checks | They apply on the NEXT `updateMiner`. Validate at integrate.telegraphprotocol.com first (unchanged rule 3) |
| Activation | Event-driven, "usually within a minute"; not epoch-gated. `unreachable` retries every ~5 min up to 5 times; `rejected` is terminal (fix, then updateMiner); a rejected registration releases its slug immediately | matches G60/G87 | None |
| Validation API | `POST https://integrate.telegraphprotocol.com/api/validate {yaml, api_key, miner_address}` — same checks and messages as the console, no wallet; per-endpoint timeout 30 s on the default node | not run today | Scriptable pre-check for the next update |
| API keys | Stored per slug, bound to the registering wallet; installed via a keccak fingerprint challenge + personal_sign; not in the YAML; not from the environment | n/a (keyless miner) | None |
| Scoring ABI | `rank_answer(q, gt, ma)` → f32; the documented example scores the fraction of the miner answer's words that appear in the ground truth | matches the harness (`track2/harness/wasm-abi.mjs`) and the G153/G168 measurements | Extra words and numbers the reference lacks are what cost score |
| Spot checks | ~every 20 s, keyed on the latest Base L2 block hash; a >20 % drop against the last leaderboard score triggers routing revocation | unchanged from 2026-08 | None |

Not re-read today: protocol/{tokenomics, roles, addresses-and-params}, validators/*, deployment
(dated August or earlier; unchanged since the last check). The intents page is explicitly behind
the chain ("the chain is what actually decides"): 26 intents on chain are not on the page.

## Rules and protocol re-check 2026-09-16 (~09:10 UTC)

**Rules page (https://hackathon.telegraphprotocol.com/rules): unchanged.** The Track 1 tab text
fetched today matches docs/JUDGING.md (Season I, removed) (read 2026-08-29/30) word for word: track
windows (Track 1 and 2 Aug 17–31, Track 3 Aug 31–Sep 7, winner selection Sep 8–18, announcement
Sep 19–25), the 75/25 split, "the best Miner in every Intent automatically gets full points", the
guardrail (≥3 active miners and ≥100 real Track 3 requests per intent), the six important rules,
and the prize table ($2,000 / $1,000 / $2,000). Only the Track 1 tab was compared; the Track 2 and
3 tabs are JS-rendered and were not re-clicked. Snapshot:
`track1-miner/docs/evidence/rank1-build-2026-09-16/rules-page-2026-09-16.txt`.

**Landing page:** Season I is a three-hackathon series — H1 $5K (Aug 17–Sep 7, this one),
**H2 $10K "mid October 2026"** ("improve on Hackathon 1, attract more participants, refine Miners
and evaluation scripts"), H3 mainnet "December 2026 onwards, rewards TBD". The page's own miner
judging bullets add "number of applications built on your Miner" and "total requests served" to
ranking and X updates; the rules page's 75/25 formula is the binding one. The static countdown in
the HTML is stale server-rendered text, not a new deadline.

**Protocol pages (protocol/how-it-works, roles, tokenomics, addresses-and-params; all dated
2026-08-12/13): unchanged** against the facts above — 2 % treasury / 98 % TWAP, 100 USDC settlement
minimum, the demand-multiplier table, 70/20/10 routing, 5 % grace share for 7 days, spot checks
~every 20 s with revocation on a >20 % drop, 43/64 governance, jobBasePrice with the same
multiplier table for ERC-8183 jobs, Diamond `0x5a2324aA18613FAD4e44bDF0d6c73Ec1f6D87ff8`. The
miner-overview page (updated 2026-09-09) repeats the same numbers; it still says a grace-period
miner "doesn't appear on the leaderboard", which G58 disproved by observation.

**YAML schema drift since the "eight keys" note above:** `endpoints[]` now accepts **ten** keys —
the eight listed plus `intents` (required on at least one endpoint) and `params` (recommended; the
request contract by location, `required`/`optional`). Our manifest already declares `intents`,
`description` and `params` on all 35 endpoints, so the new request-contract rejections would pass
on an `updateMiner`; validate at integrate.telegraphprotocol.com first regardless.

## Escrow is the default payment rail (announced on Discord 2026-09-16; docs page dated 2026-09-16)

Source: https://docs.telegraphprotocol.com/docs/using/escrow-inference (not in the docs nav at the
09:00 UTC crawl; snapshot `track1-miner/docs/evidence/rank1-build-2026-09-16/docs-escrow-inference-2026-09-16.txt`).

- **What it is.** A second scheme inside the same x402 challenge: the 402 body's `accepts` array
  now carries `{"scheme":"escrow","network":"eip155:84532","price":"$0.01","payTo":<Diamond>}`
  next to the EVM exact scheme. The caller deposits USDC once (`EscrowFacet.depositUSDC` on the
  Diamond, `0x036C…CF7e` USDC on Base Sepolia), then signs a human-readable EIP-191 message per call
  (wallet lowercased, amount in μUSDC from the template, ≤2-minute validity window, fresh nonce)
  and sends it base64 in `X-PAYMENT` (not `PAYMENT-SIGNATURE`). No facilitator, no per-request
  on-chain transaction; charges settle once per epoch in `submitEpoch`. Receipt in
  `X-PAYMENT-RESPONSE` with `rail: "escrow"`, `receipt_hash`, `epoch_id`, no `tx_hash`.
- **x402 exact is still accepted** — the page calls escrow "the second way to pay"; the
  announcement calls it the default for new integrations and asks existing apps to migrate.
  Announced latency: escrow 2.38 s vs 5.82 s x402 (Base) and 7.01 s (Solana), "varies by miner".
- **Effect on this miner: none.** "Both rails converge on exactly the same aggregator, the same
  merkle root and the same claim path. A miner cannot tell which one paid it." Our earnings path,
  registration, scoring and routing are unchanged. Nothing to deploy.
- **Effect on callers we control.** Morse (`../telegraph-morse`, Track 3) pays miners with x402;
  it keeps working, but the organisers now ask apps to migrate to escrow. That is a change for the
  Morse repo, not this one, and it is logged there, not here.
- Same-day operational notes for a caller: the body field is `query`; a refusal burns the nonce
  only after the signature verifies; `insufficient escrow … available=0` means the signature was
  fine and only funding is missing; withdrawals are timelocked.

## Season II intents and manifest validation (verified 2026-10-13/14)

- **Canonical definitions** of the seven added intents and TVL_LOOKUP were read from
  `https://devnode.telegraphprotocol.com/engine/v1/intents` on 2026-10-13 (134 intents listed). All
  eight are `canonical: true`. Miner counts that day:
  - URL_SAFE 13
  - CRYPTO_TRANSFER_VERIFY 19
  - REGULATORY_FILING_MONITOR 14
  - SANCTIONS_SCREENING_MATCH 13
  - CORPORATE_REGISTRY_LOOKUP 19
  - MACRO_ECONOMIC_INDICATOR 23
  - QUESTION_ANSWERING 10
  - TVL_LOOKUP 21

  The descriptions are quoted in the endpoint docstrings (`src/sanctions.ts`, `src/qa.ts`, …).
- **Validation API works as documented.** `POST https://integrate.telegraphprotocol.com/api/validate`
  with `{yaml, api_key: "", miner_address}` returned HTTP 200 in 14 s on 2026-10-14 ~05:45 UTC:
  `valid: true`, all 42 endpoints sandbox-called with HTTP 200 (226–545 ms), `api_key_stored: false`.
  The bytes validated were `git show f67834d:track1-miner/miner.yaml`, SHA-256
  `0x4bc7011c38d29fd4b96532f4e189b18b7a3335bcfd6203cd6b24e72bfab60ef0`. Result file:
  `track1-miner/docs/evidence/season2-release-2026-10-14/integrate-validate.json`.
- **Season II miner judging rules:** still "published separately" on the rules page (checked
  2026-10-13 18:28 UTC).

## Checked 2026-10-27 ~13:30–14:00 UTC

- **Telegraph ships an MCP server.** The docs page `using/mcp-server` (updated 2026-10-25) describes
  `github.com/telegraphprotocol/Telegraph-MCP`: a local Node process that gives MCP agents the miners, Engine and
  Daemon as tools, auto-discovers miner tools, and pays x402 inside the process. So we do not build one.
- **There is no public liveness history per miner.** Devnode `/api/miners/<id>` has registration fields only. The
  explorer answers `/api/epoch` (epoch 444, 9 h epochs), and returns a 404 page for `/api/miners/<id>/health`,
  `/api/leaderboard` and `/api/spotchecks`.
- **Devnode `/api/miners` lists 1,921 registrations,** each with `endpoints` (path, method, description; no intents
  or params), `scores` per intent and epoch, and `total_requests_served`. The intent-to-endpoint mapping is only in
  each miner's YAML.

## Integrate console, re-checked 2026-10-26 ~10:45 UTC (GAPS G212)

Checked against the live console and its script bundle: `/register` page chunk and the shared client module.

- **The keyless validator is gone.** `POST https://integrate.telegraphprotocol.com/api/validate` returns the
  console's HTML 404, although the docs page `miners/validation-api` still documents it.
- **The console now calls `https://backend.telegraphprotocol.com`** with a bearer token from its own sign-in. Sign-in
  is by email and OTP, or by a wallet-signed message.
  - Validation: `POST /registrations/yaml-hash {yamlUrl}`, then `POST /registrations/validate {yaml}`. Without a
    token the second call returns `401 Unauthorized`.
  - Updating: `POST /registrations/miner/update {registrationId, yamlUrl, feeAddress, minPriceUsdc,
    supportedIntents}`, which returns a `txHash`. Registering is `POST /registrations/miner`. The page reads a
    `smartWalletAddress`.
- **Canonical intents on-chain:** `isCanonicalIntent` was true for all 40 strings in the G208 draft at Base Sepolia
  block 50447293 (`track1-miner/docs/evidence/g208-intent-swap-2026-10-26/canonical-intents.json`).

## Organiser, 2026-10-25: the current WASM system is about to be deprecated

Ahmed Ali (Telegraph), on Discord, relayed by the operator as a screenshot: "i'd hold off on that for now, as the
current wasm system will be deprecated in couple of days". The screenshot shows 19:14 with no time zone.

- Read the section below as superseded once that happens.
- Which system "current" means is unknown. Ahmed then added: **"it will be migrated to v2"**. The kit branch our
  adapter used is named `feature/v2-integration`, so v2 may be that format; this is unconfirmed.
- After the operator ("saroj") said they would focus on miners, Ahmed wrote: **"make sure your miners are actually
  achieving the functionality, in other words, build on intents hackathon website have"**.
  - Read that against the site's Intents page. For each of about 92 intents it gives the tier, the job, a service
    type, example data sources, a latency target and a difficulty.
  - A miner should serve an intent only when it really does that job.

## Season II evaluators: `rank_answer` is retired (read 2026-10-21 ~06:40 UTC)

Sources: `docs/scoring/build-a-scoring-module` and `docs/scoring/train-a-scoring-adapter` (both
"Updated October 21, 2026"), `docs/scoring/contribute-evaluation-data` (October 19),
`docs/using/intents.md`, `docs/protocol/how-it-works.md`, fetched with curl + browser UA.

- **The Season I module kind is gone.** The docs say the node "no longer runs" modules exporting
  `rank_answer`/`alloc`/`dealloc`, and rejects a new one immediately with "MiniLM rank_answer
  scoring modules are retired and are no longer accepted". Our `track2/scorer` is that kind.
- **Each intent has a class, and the class fixes the module kind.**
  - Deterministic intents use a **comparator**. It exports
    `imw_score_deterministic(truth: i64, miner: i64, spec_ptr: i32) -> i64`, `imw_alloc` and
    `imw_free`, and returns basis points (0–10000).
  - The comparator must reproduce a fixed reference rule within ±10 bp on about 1,260 cases.
    Codes: 0 Exact, 1 AbsTol, 2 RelTol, 3 PassFail. Linear falloff to 0 at 2 × tolerance.
    Multiplication saturates, RelTol is computed in 128 bits, and an unknown code counts as Exact.
  - The docs: "there is no 'better' comparator to build". One that passes replaces the
    previous one.
  - Judgment and hybrid intents use a **wide adapter**: a ModernBERT-base reward model with a LoRA
    adapter. It runs in the node's Q32.32 interpreter and is packaged as one `.wasm` of about
    1.2 GB.
  - Wide adapters are built with the kit `telegraph-wasm-baseline`, branch
    `feature/v2-integration` (commit `992f2650`, 2026-10-16). Its `main` branch still holds the
    August MiniLM baseline.
- **Wide adapters compete on a hidden evaluation pool** of 200 preference pairs by default.
  - The first canonical module needs a win rate of at least 70%.
  - A challenger must beat the incumbent by 2 points on the same sample.
  - Nothing is evaluated until the intent's pool holds material from at least 5 contributors.
    Until then the module waits, with no time limit.
  - A module registered on a family intent (`WEATHER_FORECAST`) serves its `_` children too.
- **The evaluation pool is public and signed.** Anyone uploads JSONL preference pairs, or
  truth-source YAMLs for deterministic intents, with an EIP-191 signature. The endpoint is
  `POST /api/evalpool/submissions`, and the chain ID in the signed message is 84532.
  - A deterministic intent with no truth source is not ranked.
  - An intent with no module for its class is not scored, and its miners keep their previous
    ranking.
- **`registerWasm` now takes four arguments:** `(bytes32 wasmHash, string wasmUrl, string intent,
  address feeAddress)`. The Diamond is the same as Season I, `0x5a2324aA…87ff8` on Base Sepolia.
  Registration 3236 already carries a `FeeAddress`.
- **Rollout is incomplete on devnode at 06:40 UTC.**
  - `/api/evalpool/status` returns 404, and `/api/wasm?resolve=` is ignored.
  - SECURITY_REVIEW registration 3236 (2026-10-20, author `0x23060ffa`) was still judged by the
    Season I gate (margin, Spearman 0.79) and is `active`.
  - What was observed: the docs describe a node that devnode is not yet running. What is not
    known: when devnode switches to it.
- **Tier of the intents the 15 Season II missions buy** (a count of example builds per intent,
  taken from the hackathon site's `550-…js` chunk and joined to the intents-doc tier table):
  - Deterministic: 31 intents, 135 buys. Top: WEATHER_FORECAST_VERIFY 14, SENSOR_TELEMETRY_VERIFY 11.
  - Judgment: 19 intents, 90 buys. Top: WEB_SEARCH 15, FACT_CHECK 14, TASK_EXECUTION_QUALITY 10.
  - Hybrid: 11 intents, 39 buys. Top: SANCTIONS_SCREENING_MATCH 6.
  - Not in the tier table: 15 intents, 59 buys, including QUESTION_ANSWERING 13.
- **Registry at 06:30 UTC** (`/api/wasm`): 2,421 registrations and 46 active.
  - `0x8b224783` (zkasuran) holds 43 of the 46, all `rank_answer`.
  - We hold 2: CURRENCY_EXCHANGE 2945 and TEXT_AUTHENTICITY_CHECK 1882.
  - Of the 76 intents the missions buy, 15 have any registered scorer, and every one of those
    is a `rank_answer` module. They are the Season I intents plus SECURITY_REVIEW.
- **Season I Track 2 result** (hackathon site `/winners`, read 2026-10-21): 1st @zkasuran,
  **2nd @hyadav42774 (us)**, 3rd @BangDropID.
- **Evaluator track rules and judging are still unpublished.** `/rules` and `/judging` say
  "published separately", re-read 2026-10-21 06:30 UTC.
- **The kit packages only 31 intents, and FACT_CHECK is not one of them** (2026-10-21 ~08:45 UTC).
  - The kit is at `992f2650`. Its compiled-in classification, `pkg/scoring/catalog/catalog.go`,
    lists 11 judgment and 20 hybrid intents.
  - All 31 come from the 63 intents added on 2026-09-08. None of the Season I intents is in it.
  - `adapterbuild --intent FACT_CHECK` and `--intent WEB_SEARCH` both fail with "not a judgment
    or hybrid intent in the compiled-in catalog — refusing to guess a class".
    `TASK_EXECUTION_QUALITY` and `LLM_OUTPUT_EVALUATION` resolve to class judgment.
  - The packager has no flag to load other classes. The node can load an `intent_classes`
    table from its database, which would override the compiled map.
  - `docs/using/intents.md` tiers FACT_CHECK as "B — Judgment". The docs and the kit disagree,
    and only the organisers can say which one the node follows.
## Evaluator adapter size and fetch limits (read 2026-10-24 ~06:20 UTC)

Source: https://docs.telegraphprotocol.com/llms-full.txt, sections "Evaluator Adapters" and node configuration.

- **A wide (judgment/hybrid) package may be just under 4 GiB** (`WIDE_WASM_MAX_BYTES`), and the node must
  download it within **30 minutes** (`WIDE_WASM_FETCH_BUDGET` = `30m`). The docs call ~1.2 GB typical.
- **The node decides a file is wide from its export section, read from the first MiB of the download.** A file
  it does not recognise as wide is held to the **32 MB** comparator limit and refused with
  "`WASM from … exceeds the 32 MB limit`". A wide package must export `imwq_embedded`.
- **Our package passes both byte checks.** `C:/Users/hyada/tg-eval/runs/LLM_OUTPUT_EVALUATION_node/LLM_OUTPUT_EVALUATION.wasm`
  is 1,205,363,765 bytes, and its export section starts at byte 287 (section headers read with a read-only
  parser on 2026-10-24).
- **Host:** GitHub release assets must each be "under 2 GiB", with no bandwidth limit
  (docs.github.com, "About releases", read 2026-10-24). That fits the 1.2 GB package.
- **Not verified:** whether the node follows the GitHub release-asset redirect, and whether the download
  finishes inside 30 minutes. The docs say nothing about redirects. Both can only be checked once the release
  exists: hash the release URL with `cmptool.exe hash`, as track2 SIGN_S2.md step 1b says.
## 2026-11-07 IST: URL Scan resolution and live ranking

- Sepolia Diamond `getPrefixes()` lists `URL_SCAN` with hybrid kind 2, and
  `intentKind("URL_SCAN_VERDICT")` also returns 2. See the [intent catalog docs](https://anjoman.ai/docs/using/intents).
- [Scorer resolution](https://devnode.telegraphprotocol.com/api/wasm?resolve=URL_SCAN_VERDICT) shows
  `GENERIC` fallback and `routed: true`. [Epoch 2030 leaderboard](https://devnode.telegraphprotocol.com/leaderboard/miners)
  listed eight ranked miners for the intent. [Pool status](https://devnode.telegraphprotocol.com/api/evalpool/status?intent_id=URL_SCAN_VERDICT)
  showed five eligible contributors and 65 eligible rows. Those counts do not identify the ranking truth sources.
