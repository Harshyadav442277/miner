# How to ask for Telegraph work

Use a consumer task, a measurable outcome, the evidence required and a stopping point. Pick terms that fit the job. A score without a baseline or denominator is hard to interpret.

## Ready to paste

**Choose the work that best supports a prize**

> Recheck the official Part 2 rubric and the latest epoch. Rank opportunities by distinct qualifying service, real user demand, gap to the strongest baseline, effort and evidence risk. Separate testnet traffic, verified payments and prize eligibility. Give me a go or no go decision for each candidate.

**Improve one capability**

> Improve SANCTIONS_SCREENING_MATCH_GENERAL for a buyer checking multiple lists. Measure false clearances, false alarms and abstentions on a frozen holdout. Remove one required list at a time. A missing source must prevent an unsupported clearance. Preserve genuine hits and report the exact fields that change.

**Measure the miner fairly**

> Compare the deployed miner, local candidate and strongest accessible competitor on identical unseen inputs. Pin the block, time window or dataset version. Report paired wins, ties, losses, abstentions, p50 and p95 latency, timeouts and cost per successful answer. Do not tune on the holdout. Keep failure examples and disclose unavailable baselines.

**Build evaluation material**

> Prepare a private preference pair batch for one canonical Intent. Use independent references and hard negatives. Check provenance, normalized duplicates, leakage and correctness. Keep it separate from training, public demos and the miner holdout. Report generated, validated, uploaded, admitted and eligible counts separately. Stop before signing or uploading.

**Prepare a release**

> Identify the production commit and deployment, reconcile the candidate with it, run regression tests and compare the candidate against production on fresh cases. Prepare a rollback target and a reviewable diff. Keep the registered manifest unchanged. Do not deploy or transact. Flag anything that needs the owner.

**Collect evidence**

> Use free public MCP discovery with a zero spending cap. Capture the client and server versions, network, UTC, tool arguments and result. Separate discovery from a delivered miner request. For existing delivery receipts, distinguish direct from ranked routing and check accounting without assuming a wallet is an independent user.

## Terms worth using

| Term | What it asks for |
| --- | --- |
| Canonical Intent ID | The exact supported task, such as ONCHAIN_METRIC_VERIFY_GENERAL. |
| Miner and Intent pair | One service tested against one task. Multiple pairs can share one service. |
| Qualified unit | A distinct contribution accepted by reviewers. A deployment alone proves no count. |
| Epoch | The scoring period used to compare ranks. |
| Direct routing | The caller selected the miner. |
| Ranked routing | Telegraph selected the miner by rank. Verify from routing evidence. |
| Ground truth | An independently checked correct result, with a source and version. |
| Frozen holdout | Unseen evaluation cases locked before development and excluded from training. |
| Ablation | Remove or replace evidence and check whether the result changes appropriately. |
| Hard negative | A plausible incorrect answer, such as a valid value for the wrong block. |
| Abstention | An explicit unknown result when evidence is insufficient. Report its rate alongside accuracy. |
| Calibration | Whether stated confidence matches observed correctness across many cases. |
| RPC quorum | A stated minimum number of independent providers agreeing on specified fields. |
| Block pinning | Use an exact height and, where possible, its hash so all reads describe the same state. |
| p95 latency | The response time at or below which 95 percent of measured calls finish. Report timeouts separately. |
| Regression gate | A measurable condition that blocks release when a previously working case gets worse. |
| Provenance | Source, collection time, permission to use the data and how the answer was derived. |
| Preference pair | One question, a reference answer, a better answer and a plausible worse answer. |

For budget control, add “Use at most one low cost agent for inventory only. No paid calls, no wallet interaction and no external publication.”
