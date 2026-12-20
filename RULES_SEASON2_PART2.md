# LiveCert | Season II Part 2

Checked 20 December 2026 against the [official rules](https://anjoman.ai/dashboard/hackathon/season-2/part-2/rules), [timeline](https://anjoman.ai/dashboard/hackathon/season-2/part-2/timeline), [overview](https://anjoman.ai/dashboard/hackathon/season-2/part-2) and [build guide](https://anjoman.ai/dashboard/hackathon/season-2/part-2/build).

**Final website entry and evidence due 1 January 2027 at 23:59 UTC (2 January at 05:29 IST).** Work opened 17 December 2026 at 00:00 UTC. Part 1 results stand. The old December submission dates and growth rubric belong to [Part 1](RULES_SEASON2.md).

## What wins

Judges first screen for quality, then rank entrants by how many distinct contributions pass independent review. Each entry needs **70/100** overall and the applicable minimum below. A passing total does not qualify every unit. Count each result once across missions and tracks.

| Track | Awards | Counted unit and minimum | Tie breakers in order |
| --- | --- | --- | --- |
| Miner / Provider | 6 × $250 | Distinct working service. Each service and claimed capability needs 24/35 quality. Test every service and Intent combination. | Useful breadth and mission fit, measured quality, verified repeat use and reliability |
| Evaluator Adapters | 3 × $250 | Distinct measurement capability with new coverage or a demonstrated improvement. Each adapter needs 28/40 validity. | Validity, useful coverage, reproducible gain |
| Evaluation Pool Material | 3 × $200 | Each accepted, distinct item in a batch scoring at least 28/40 validity. | Meaningful and edge case coverage, sound references, reproducibility |

The separate $150 contract security award uses the private channel in rule 10. Total prize pool is $3,000. One award per independent group per track. Distinct work can win across tracks. Unfilled awards may lapse. Remaining main track ties use a witnessed draw. Network earnings and GitHub bounties are separate.

Individuals and teams can enter multiple missions. Register through the official flow. Existing supply is eligible competition. There is no requirement to find an empty Intent or wait for an epoch. Document rights and attribution for reused work, identify the substantive change made in this window and exclude previously rewarded results. Aliases, near identical wrappers, adapter renames, minor releases and paraphrased items add no units.

## Evidence by criterion

Use these tables to decide what to build and what to retain. The evidence examples are LiveCert's proposed tests.

| Miner criterion | Points | Evidence to retain |
| --- | ---: | --- |
| Intelligence quality | 35 | Fresh inputs per pair, authoritative answers, observed output and failures |
| Reliability and capacity | 20 | Timestamped probes, timeouts, upstream outage behavior and load limits |
| Useful breadth | 15 | Consumer task completed by each capability and its limits |
| Telegraph consumption | 10 | Request, route, delivery and accounting records described below |
| Serving economics | 10 | Latency distribution, unit cost, quotas and assumptions |
| Integration and docs | 10 | Version, access steps, schema, licence and reproducible example |

Consumption is scored once per entrant. Earn one point for initial relevant use and one per independent consuming group up to three more. Team use can establish the first point. Three distinct inputs and use on two UTC dates earn one each. Ranked routing and matching delivery to accounting are worth up to two each. Direct calls through Telegraph can demonstrate use and cost. Only verified ranked requests support routing credit. Never manufacture traffic.

| Evaluation criterion | Points | Evidence for adapters and material, scored separately |
| --- | ---: | --- |
| Validity | 40 | Reference checks, unseen cases, correct vs plausible wrong outputs and comparable baseline or new coverage |
| Integrity | 20 | Evidence removal, misleading formatting, leakage and duplicate checks |
| Repeatability and compatibility | 15 | Pinned versions, exact commands, test inputs and expected results available to reviewers |
| Coverage and improvement | 20 | Case mix, boundary conditions and measured change by case type |
| Documentation | 5 | Target, integration steps, provenance and limitations |

A new service can qualify before outside use grows. Reviewers can accept compatible evaluation work before canonical activation. Record actual network evidence separately for activation, ranking, paid production use and earnings. The advertised network is Ethereum Sepolia.

## LiveCert plan before implementation

**Proposed first review, Mission 10.** A developer deciding whether to trust a URL needs current, verifiable evidence. LiveCert already has URL scanning work. Its earlier evaluator pilot failed the local comparison. Use that result as a baseline. A useful improvement would distinguish an unsupported safety claim from a verdict backed by current evidence. No mission has been selected on the owner's behalf.

1. **Highest risk is double counting.** Inventory existing services and versions first. Registration 6347 and the historical 44 Intent mappings establish no Part 2 count. For each candidate explain what changed since 17 December, who uses it and what independently testable capability it adds.
2. **Next risk is weak discrimination.** Compare the strongest applicable baseline and candidate on the same frozen unseen set. Replace or remove supporting evidence and check whether unsupported answers lose credit. Record misses. Hold a failed candidate back.
3. **Next risk is missing proof.** Plan one genuine MCP task early and preserve its result. Make each claimed pair replayable with fresh inputs and failures. Keep protected test material private.

## Entry checklist

1. Verify the fixed account and applicable full wallet under [AGENTS.md](AGENTS.md) before authenticated work. Only the owner handles the wallet and signing. Confirm Part 2 registration, team, missions and tracks. Record registration separately from final submission.
2. Open the [mission directory](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions) or use the table below. Follow the linked issue's current commands for claims, progress and review. Claims are nonexclusive. GitHub review does not complete website entry.
3. **All three main tracks require installed Telegraph MCP and meaningful use.** Follow [setup](https://anjoman.ai/docs/using/mcp-server) or [Integrations](https://anjoman.ai/dashboard/integrations). Use a supported payment mode within an explicit spending limit. Save client and version, network, UTC time, genuine mission request, actual result and safe delivery or accounting proof. Keep credentials and personal data out of logs.
4. Prepare the inventory below. Include a working demo lasting 2 to 5 minutes or an accessible equivalent. Show the real workflow, representative successes, errors, costs and limits. Supply private reviewer access for protected evaluation evidence.
5. Use the official Part 2 website form before the cutoff. Include entrant details, mission links, tracks, inventory, evidence, MCP record and showcase consent choices. Save the confirmation. Verify the live form from the [event hub](https://anjoman.ai/dashboard/hackathon/season-2/part-2) before filing. No Part 1 submission API is assumed valid here.
6. After provisional notice, log the receipt time. Appeals for factual, eligibility or calculation errors close 72 hours after the individual notice. Payment depends on final review and official payout terms.

### Copy for each candidate

~~~text
Candidate ID / track / mission issue / team
Consumer objective / prior version / dated Part 2 change / distinct unit
Source rights / attribution / dependencies / limitations
Artifact or endpoint / version / actual network / canonical Intent
Replay steps / fresh input / expected and actual result / failure case
MCP evidence reference / routing / delivery / cost / latency
Miner only | service ID / each tested pair / quality / uptime / capacity
Adapter only | target / method / baseline or new coverage / test results
Material only | batch ID / proposed and accepted counts / reference provenance / private review
GitHub review / demo / website receipt / judge decision and exclusions
~~~

## Mission directory

Each issue link was read from its official mission page on 20 December. Check the issue for current participation instructions.

| ID | Mission | GitHub review |
| --- | --- | --- |
| 01 | [Exchange](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/exchange) | [#189](https://github.com/telegraphprotocol/bounties/issues/189) |
| 02 | [Stablecoin](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/stablecoin) | [#190](https://github.com/telegraphprotocol/bounties/issues/190) |
| 03 | [Institutional Markets](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/institutional-markets) | [#191](https://github.com/telegraphprotocol/bounties/issues/191) |
| 04 | [Legal](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/legal) | [#192](https://github.com/telegraphprotocol/bounties/issues/192) |
| 05 | [Conflict Intelligence](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/conflict-intelligence) | [#193](https://github.com/telegraphprotocol/bounties/issues/193) |
| 06 | [Resources and Agriculture](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/resources-and-agriculture) | [#194](https://github.com/telegraphprotocol/bounties/issues/194) |
| 07 | [Consumer Platform](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/consumer-platform) | [#195](https://github.com/telegraphprotocol/bounties/issues/195) |
| 08 | [Commodities](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/commodities) | [#196](https://github.com/telegraphprotocol/bounties/issues/196) |
| 09 | [Personal Agent](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/personal-agent) | [#197](https://github.com/telegraphprotocol/bounties/issues/197) |
| 10 | [Model Economy](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/model-economy) | [#198](https://github.com/telegraphprotocol/bounties/issues/198) |
| 11 | [Autonomous Systems](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/autonomous-systems) | [#199](https://github.com/telegraphprotocol/bounties/issues/199) |
| 12 | [Mining and Power](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/mining-and-power) | [#200](https://github.com/telegraphprotocol/bounties/issues/200) |
| 13 | [Asset Management](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/asset-management) | [#201](https://github.com/telegraphprotocol/bounties/issues/201) |
| 14 | [Web3 Native and DeFi](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/web3-defi) | [#202](https://github.com/telegraphprotocol/bounties/issues/202) |
| 15 | [Consumer Automation](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/consumer-automation) | [#203](https://github.com/telegraphprotocol/bounties/issues/203) |
| 16 | [Business & Commerce](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/business-commerce) | [#266](https://github.com/telegraphprotocol/bounties/issues/266) |
| 17 | [Healthcare & Life Sciences](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/healthcare-life-sciences) | [#267](https://github.com/telegraphprotocol/bounties/issues/267) |
| 18 | [Science & Engineering](https://anjoman.ai/dashboard/hackathon/season-2/part-2/missions/science-engineering) | [#268](https://github.com/telegraphprotocol/bounties/issues/268) |

Technical references from the build guide include [Intent schemas](https://anjoman.ai/docs/using/intent-schema), [Miner registration](https://anjoman.ai/docs/miners/miner-registration), [adapter development](https://anjoman.ai/docs/scoring/build-a-scoring-module) and [pool contributions](https://anjoman.ai/docs/scoring/contribute-evaluation-data).
