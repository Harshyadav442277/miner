# Release 2026-11-27 — `0fb2186`: sports results from scoreboards, verified token contracts

| | |
|---|---|
| Build commit | `0fb2186` (branch `PR/focus-four-2026-11-27`) |
| Production | `https://miner-l3q8rjayi-wukong4.vercel.app`, `dpl_6RCxUvogrPrmU5VcsB7HepwBna7q`, deployed 2026-11-27 ~16:12 UTC |
| Rollback | `miner-19i4dsbxb` (`89acf9d`, `dpl_6kcdtkx4mbfYpUgFK796wpzW5HLf`) |

## Changes

| Intent | Change | Evidence |
|---|---|---|
| EVENT_OUTCOME | A sports match is answered from ESPN's public scoreboards (15 leagues) before any market search (`0fb2186`, `scoreboard.ts`) | EVENT_OUTCOME 0 in 9 of epochs 56–67; leaders are scoreboard miners (0.9994–0.9998). "Will Club Atlético de Madrid win on 2026-02-21?" got "no market found"; now "Yes: Atlético Madrid beat Espanyol 4–2" (preview) |
| TOKEN_HOLDER_COUNT | AAVE, UNI, COMP, MKR, LDO, SHIB, PEPE, ARB (Ethereum), ARB (Arbitrum), OP (Optimism) read from verified contracts; token names read as symbols (`d24f691`, `960472f`) | AAVE answered 9 holders (look-alike `0x96f4…`), now 197,372; "Uniswap" ran 7 s to unavailable, now 432,373 |

ESPN is registered as "unread" in `sources.ts` (no published API terms) and named in every answer; the licence gate
has been off since 2026-11-07 (owner).

## Gates (2026-11-27 16:12–16:28 UTC)

| Gate | Result |
|---|---|
| Unit tests | 1124/1124 |
| Preview probes | all correct (`preview-probes.txt`) |
| Preflight | 6/7: intent answers failed on security review, audit and text generation (Groq `429 rate_limit_exceeded` on gpt-oss-120b in the gate burst) |
| Intent answers re-run alone | 43/44; TEXT_GENERATION failed in the burst; an isolated `/generate` call at 16:28 UTC answered |
| Watch 6126 | endpoint ok 417 ms, activation active |

Not found yet: Base and Polygon Blockscout serve a Cloudflare challenge (403) to every client tried, so holder counts
for tokens GeckoTerminal lacks (Base WETH) stay unavailable without a keyed source (owner decision).
