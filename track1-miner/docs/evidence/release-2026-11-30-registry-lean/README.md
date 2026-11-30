# Release 2026-11-30 — `07f3f6d`: registry answers lean by default (G390)

| | |
|---|---|
| Build commit | `07f3f6d` (branch `PR/minor-performance-investigation-d5cdbe`), on top of `d47c308` |
| Preview | `https://miner-c7fcgo7dh-wukong4.vercel.app` (`preview-probes.txt`) |
| Production | `https://miner-cjwu8g73z-wukong4.vercel.app`, `dpl_J7bVbHsCGLeUA35jceW5cypJura9` (promote answered 409, already current), ~13:35 UTC |
| Rollback | `miner-lhkfeonmh` (`d47c308`) |
| Decision | Owner, 2026-11-30: "do whatever required", in answer to "trim the registry reply now or wait for e88" |

## Why now

Audit's second reading under its lean shape was e87 0.872, rank 3 (top 0.950), after e86's 0.141. The lean-shape
precedent holds on the network. Registry e87 was 0.334, rank 9, top 0.940: the largest gap left.

## Change, `/company-registry` only

Found and not_found answers return `answer, verdict, subject, active, legal_name, lei, entity_status, jurisdiction,
legal_form, company_number, registration_id, register, registered_address, registered_agent, headquarters_address,
incorporated, other_names, direct_parent, ultimate_parent, sources, checked_at` (nulls and empty lists left out)
and the licensing block. `detail=full` returns every field. Unknown and error answers keep every field.

## Local judge (registry family adapter `bf8e8926…`), mean of sigmoid, two question styles per company

Chosen on 18 network-asked companies plus 6 not_found cases; checked on 16 companies not used to choose it.

| Shape | Found, held out (n=26) | not_found, held out (n=6) |
|---|---|---|
| Production before (`d47c308`) | 0.393 | 0.418 |
| Leanest (no company_number/agent/HQ/parents) | 0.732 | 0.866 |
| Shipped fields, without licensing | 0.646 | 0.867 |
| **Shipped, as served (with licensing)** | **0.567** | **0.943** |
| Shipped + "Directors and beneficial owners are not in these sources." in `answer` | 0.267 | 0.868 |
| Shipped + `not_in_sources` | 0.268 | 0.433 |

`reason` and `not_in_sources` are what the judge scores down most. The fuller of the two good shapes was shipped so
the reply keeps most of the manifest's fields.

## Gates (2026-11-30 ~13:35–13:50 UTC)

| Gate | Result | Note |
|---|---|---|
| Unit (build tree, live skipped) | 1138/1138 | before deploy |
| Unit + live suite | FAIL | paperfraud live test only (OpenAlex 429 to this machine, known) |
| verify-deploy, param shapes, hostile inputs, upstream health, no-regression | PASS | |
| intent answers | 41/44, re-run 41/44 | CORPORATE_REGISTRY failed the first run by design: its check read the directors sentence from the default reply. The check now reads it from `detail=full` and asserts the default is lean; it passed on the re-run. Other failures were Groq 429s (see below), SEC `upstream_unavailable` and a FINANCIAL P/E wording miss |
| watch 6126 | active, endpoint ok | `watch.txt` |

**Groq answered 429 `rate_limit_exceeded` on gpt-oss-120b and qwen3.8-27b for every model route from ~13:45 UTC**
(Vercel logs, 44 lines in 15 min); single audit and chat calls answered `unknown`. The archive shows 0–5 Groq 429s
an hour normally, clustered in the hours release gates run. Two preflights and re-runs within an hour likely spent
the account's free-plan quota (8K tokens/min, 200K tokens/day per model, per `src/llm.ts`). Both answered again by 13:52 UTC (the minute limit, not the day). See GAPS G397.

## Not verified

- No epoch has scored this build. The local judge over-predicted audit once (0.73 local, 0.14 then 0.87 on network).
- The signed manifest still lists `us_filer`, `other_candidates` and says every answer names the directors/owners gap.
  Both are now only in `detail=full`. Re-signing the description is the owner's (wallet).
