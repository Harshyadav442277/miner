# Patch requests for shared files (QUALITY worker, 2026-12-06)

Each patch is `git diff` against `f6d8507c` plus my commits (apply after them), independent of the others. Not applied in the worktree.

| Patch | File | Reason | Test |
|---|---|---|---|
| `01-wallet-balance-activity.patch` | `handler.ts` (+ new `test/wallet-activity-handler.test.ts`) | H071: the routed WALLET_BALANCE_CHECK question "report its on-chain activity: the date it was deployed and the total number of transactions" was answered with a balance. The pure recogniser `walletQuestionIsActivity` is already committed (`contractactivity.ts`, b049327f); the patch routes it to `lookupActivity` | Fails on the unpatched handler ("native-coin balance of 0 ETH"), passes patched, with `handler.test.ts` still green (13/13) |
| `02-sources-licence-reads.patch` | `sources.ts` | Licence reads of 2026-12-06 for eurostat, nyfed, npm-registry, pypi, tech-docs (see `../licensing-brief-2026-12-06.md` section B) | `sources.test.ts` and `licence-gates.test.ts` 18/18 with it |

Not written as a patch (needs a test through shared `envelope.ts`/`sources.ts`): licensing notices should be derived from the hosts in the answer's own `receipt.upstream`, not from every source an endpoint can reach (a Bitstamp-only BTC price carries the ECB notice).
Also for the controller: repository variable `REGISTRATION_ID` is `6126` (the superseded registration); the registration is 6347. Do not `workflow_dispatch` the uptime workflow until it is changed, because its `check` job runs `watch.mjs` against that id and can open a public issue.
`fraud.ts` (OFAC mirror lag) was not examined: not done.
