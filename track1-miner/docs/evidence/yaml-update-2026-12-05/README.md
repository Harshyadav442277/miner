# miner.yaml update: describe the lean default answers (prepared, NOT signed)

Written 2026-12-05 ~04:00 UTC (09:30 IST). Base commit `1d40f570`. Nothing here was signed, sent, deployed or pushed.

## Why
Since 2026-11-30, six routes serve a trimmed default answer and return the full body only with `detail=full`
(`track1-miner/miner/src/envelope.ts` `LEAN`, `LEAN_WITHOUT_LICENSING`; `src/handler.ts` `sendAnswer`, `detail` read
at line ~607). The registered YAML still promised fields the default answers no longer carry. The worst case was
`/sanctions-screen`: it promised `verdict`, `confidence`, `matches`, `closest`, `lists_checked` and `lists_not_checked`,
and said the UK and EU lists are not screened. The default answer is
`{answer, attribution?, checked_at, matched, name, summary}` (`src/sanctions-lean.ts`), and the UK and EU lists are
screened when the daily index is read (`src/sanctions-index.ts`, `src/sanctions-lists.ts` `OPTIONAL_LISTS`).

## What changed (description strings only)
A PyYAML structural diff of old against new shows exactly 5 differences, all `description` values: the top-level one and
endpoints 23, 27, 28 and 29 (`/web-search`, `/fact-check`, `/sanctions-screen` and `/company-registry`). The diff is
+28/-27 lines.

| Where | Old claim | New text | Code it rests on |
|---|---|---|---|
| top, lines 10-13 | every answer returns "the source"; sanctions "against the OFAC SDN and UN lists" | values and time checked; `detail=full` returns any field a route trims; OFAC and UN, plus UK and EU from a daily index; wallets against OFAC | envelope.ts LEAN (the `/chat` default drops `source`); sanctions-lists.ts CORE/OPTIONAL_LISTS; sanctions.ts wallet branch |
| /web-search | returns confidence, articles | answer, verdict, reason, checked_at, brief, sources, background; `detail=full` adds confidence, articles | envelope.ts omits receipt, confidence, direct_answer, brief_basis, articles; intent-fields.ts adds sources, brief |
| /fact-check | returns confidence; "at lower confidence" | confidence moved to `detail=full`; the clause is dropped | envelope.ts omits confidence, receipt, reasoning, source, rating_basis, verdict_detail; intent-fields.ts `sources` names the model for a knowledge-based rating; factcheck.ts `withRating` puts the basis in `reason` |
| /sanctions-screen | verdict, confidence, matches, closest, lists_checked, lists_not_checked; "EU and UK are not screened" | OFAC SDN, OFAC non-SDN, UN, and UK/EU when the daily index is read; wallets against the SDN digital currency addresses. Default: answer, summary, matched, name, checked_at, attribution (UK/EU name screens). `detail=full`, unknown and error answers add the rest | sanctions-lean.ts; sanctions-index.ts header; sanctions-lists.ts `download()`; sanctions.ts line ~330 |
| /company-registry | lei_registration_status, us_filer, other_candidates by default; "every answer says" directors are missing | those, plus reason, confidence and not_in_sources, are under `detail=full` and in unknown answers | envelope.ts REGISTRY_LEAN; registry.ts `NOT_IN_SOURCES`, and the directors sentence sits at the end of `reason` |

Not changed:
- **`/chat` and `/contract-audit`.** Their "Returns" lists never named the dropped fields.
- **`semantics.signal_mapping.confidence_field: confidence`.** It is global and strictly validated, and the lean routes
  lack `confidence`. Changing it touches every intent and risks a rejection.
- **`intent_mapping`, params, endpoints, intents, `output_schema`, scalars.** Unchanged. `matched` (SANCTIONS),
  `brief` (CHAT, WEB_SEARCH), `verdict` (FACT_CHECK) and `active` (CORPORATE_REGISTRY) stay mapped. The lean code
  keeps them: sanctions-lean.ts always emits `matched`, and envelope.ts keeps `brief` and `verdict`. One exception:
  REGISTRY_LEAN drops null values, so a found or not_found registry answer with no GLEIF record has no `active` field.
  That was true before this change and is not altered by it.
- **The top-level "each read live" claim.** Sanctions normally read a daily-built index. The index is accepted when it
  is up to 72 h old (sanctions-index.ts `MAX_AGE_MS`). There were no bytes left to qualify the claim, and it predates
  this change.
- **No `detail` param is declared.** The node never sends it, so it stays a caller option.
- **`src/openapi-spec.ts` / `docs/openapi.json`.** They embed the old description and now drift from it. Regenerating
  them is a code change and needs a deploy.
- **The 33,902-record count.** It goes stale inside a hashed file, so it is left out.

## Hashes (SHA-256 of the LF bytes, the form registered)
The registered `yaml_hash` was `bad6049c…2037` on 2026-11-30 (track1-miner/README.md), and it matches the LF git blob.
**The working copy on Windows is CRLF.** `Get-FileHash track1-miner/miner.yaml` gives a different hash
(`ef21f236…1795` for the old file). Pin and hash the LF bytes (`git show HEAD:track1-miner/miner.yaml`).

| | bytes (LF) | SHA-256 |
|---|---|---|
| old (`1d40f570`) | 96,988 | `0xbad6049cee6aa314fb1c502ae66025813569a56a158c787f9652e92447452037` |
| new (this commit) | 96,988 | `0x9ebdafe512d1c8d057d86e72436390360d7a334c01e3bde3a3206a63d5f2e769` |

The size is unchanged, by design. `intent-mapping.test.ts` caps the file at 97,000 bytes. Its comment records that
93,175 bytes validated on 2026-11-07 and that 103,086 was refused as too large. The registered old file is
96,988 bytes. A CRLF copy is 99,166 bytes, so never submit a CRLF copy. The repo README (`track1-miner/README.md:18`)
quotes `bad6049c…2037` as the registered hash. Until the owner signs, the committed miner.yaml no longer hashes to the
registered one. No deploy gate compares the two: `preflight.mjs`, `watch.mjs` and `verify-deploy.mjs` contain no
`yaml_hash`, `sha256` or `createHash`.

## Tests (replica at C:\Users\hyada\tg-deploy\wt-yaml, outside OneDrive)
- `tsc -p tsconfig.test.json`, then `node --test --test-skip-pattern="\(live\)" dist-test/test/*.test.js`:
  **tests 1166, pass 1166, fail 0.** No `(live)` test ran.
  - The same suite with the OLD miner.yaml also counts 1166/1166, so the difference from the 1164 in the brief is not
    caused by this edit.
  - Machine checks on the YAML: manifest.test.ts covers routes and the intent sets. intent-mapping.test.ts covers the
    size cap and the mapping set. It also reads mapped paths against the recorded production answers of 2026-11-08,
    which PREDATE the lean defaults, so it says nothing about lean shapes.
  - The lean shapes the new text describes are tested in sanctions-lean.test.ts (6 tests), registry-lean.test.ts (3)
    and chat-web-lean.test.ts (fact check, web, chat, licensing).
- `node track1-miner/tools/manifest-diff.mjs <old> <new>`: **PASS.** Identity scalars are unchanged, all 43 endpoints are
  unchanged in path, method, intents and params, and 44/44 intents are preserved, all suffixed.
- `tools/field-check.py` was not run. It needs the live `/api/miners` catalogue from devnode, so it does not run offline.

## Not verified
- **Anjoman sandbox validation** (integrate.telegraphprotocol.com / anjoman.ai dashboard). It needs the owner's browser
  session. Hard rule 3: no `updateMiner` without a clean run.
- **Whether the node or the judges read these descriptions for scoring or routing.** Unknown.
- **The mappings have not been validated against lean answers.** The sandbox run may be the first validation of
  `intent_mapping` against the lean default answers.
- **Whether the submission form quotes the old hash** (`bad6049c…`) or registration 6126. The repo README does quote
  both.
- **Live default shapes were not re-probed for this note.** The sanctions shape was checked live at the releases in
  `release-2026-12-05-sanctions-lean/`.

## Risks the owner must weigh before signing
- **`updateMiner` issues a NEW `registrationId`** and a new intentId (docs/TELEGRAPH_FACTS.md "Updating";
  RULES_SEASON2.md line ~239). Registration 6126 stops existing. Anything keyed on 6126 breaks: the watch commands,
  scores history lookups and any submission text citing 6126.
- **There is no grace period on update** (organiser answer 12, TELEGRAPH_FACTS.md). The new registration "follows the
  normal evaluation and ranking process". During judging (Dec 2-8 per CLAUDE.md; the owner's memory says the
  deadline moved) this may cost current ranking or history. That is unmeasured.
- **The rejection outcome is not established.** TELEGRAPH_FACTS.md "Updating" (re-read 2026-11-05) quotes the
  registration guide: "If a re-submission is refused, your existing registration keeps serving and keeps your slug."
  A non-canonical intent also reverts the whole update. But TELEGRAPH_FACTS.md's status table and Hard rule 3 say a
  `rejected` registration is terminal and releases the slug. It is not established which applies to a YAML the node
  rejects AFTER the update transaction lands (as opposed to an on-chain revert). Treat the sandbox run as mandatory.

## Owner checklist (in order)
1. Validate the new `track1-miner/miner.yaml` in the Anjoman sandbox (integrate.telegraphprotocol.com). Stop on any
   error.
2. Check the submission form, the README and the Anjoman listing for the old hash `bad6049c…2037` or for 6126, and
   decide whether an update now is worth a new registrationId.
3. Pre-sign check, which must show `activation=active`:
   `node track1-miner/tools/watch.mjs --registration-id 6126 --base-url https://miner-wine.vercel.app --once`
4. Export the LF bytes in Git Bash, not PowerShell, because PowerShell redirection can rewrite line endings. The
   expected size is 96,988 bytes and the expected hash is `0x9ebdafe5…e769`. Pin that file:
   `C=$(git log -1 --format=%H -- track1-miner/docs/evidence/yaml-update-2026-12-05); git show $C:track1-miner/miner.yaml > miner-pin.yaml && wc -c miner-pin.yaml && sha256sum miner-pin.yaml`
5. Sign `updateMiner(6126, …)` in MetaMask, only while 6126 is `active`. Claude does not sign.
6. Afterwards, run the same watch with the NEW registration id from the transaction or `/api/miners`:
   `node track1-miner/tools/watch.mjs --registration-id <new id> --base-url https://miner-wine.vercel.app --once`
7. Rollback: re-pin the file from commit `1d40f570` (`git show 1d40f570:track1-miner/miner.yaml`, hash `bad6049c…2037`)
   and run another `updateMiner`. That creates yet another registrationId.

## Status 2026-12-05 ~05:10 UTC
Organiser (Ahmed, pasted by the owner): updating is OK until submission closes; updateMiner no longer creates a new registration id;
ranking and history stay. UNVERIFIED on-chain: check the id still reads 6126 after signing. Pushed to origin/main at
`6a460ed42e8ac1d2c5bbda2f67d18ccf79357208`. Raw URL (serves 96,988 bytes, sha256 `9ebdafe5…e769`, checked):
https://raw.githubusercontent.com/Harshyadav442277/miner/6a460ed42e8ac1d2c5bbda2f67d18ccf79357208/track1-miner/miner.yaml
Code deployed the same hour: production `miner-3elf7wkc0` (6a460ed4, includes the soft-kind matcher fix 31e33d0a); rollback
`miner-60m0zkywq`. Owner: sandbox-validate, then sign.
