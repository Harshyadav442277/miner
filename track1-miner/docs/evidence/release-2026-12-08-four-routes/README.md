# Release 2026-12-08: chat, sanctions, web search, crypto price

Owner: "Yes, release it" (~07:21 UTC), then "Deploy 68a1f8ee" to the follow-up question. **The second deploy ran at
08:03-08:04 UTC, after the 08:00 UTC deadline**: the question was asked at about 07:34 and I did not read the clock
before deploying on the answer.

| | |
|---|---|
| Live build | `68a1f8ee`, `miner-e4q0utldq-wukong4.vercel.app`, `dpl_HVY8777RA9M1KNPuBMYharCCjfTY` (~08:04 UTC) |
| Live at the 08:00 deadline | `7073eaa4`, `miner-4paetcctq-wukong4.vercel.app`, `dpl_EH9Ym12pK8PoiRiE6xVbhs4kmJAo` (07:23 UTC); on `origin/main` |
| Before today's release | `4d5c5bc1`, `miner-o0rui5uqd-wukong4.vercel.app` |
| Difference between the two new builds | one sentence of the chat prompt (the weekday) and its test |

## Gates

| Build | Gate | Result |
|---|---|---|
| `7073eaa4` | unit on the exact tree | 1419/1419 |
| `7073eaa4` | preflight | 6/7: intent answers failed, "Will the Sun rise in the east tomorrow?" -> `Uncertain` (`preflight-7073eaa4.txt`) |
| `68a1f8ee` | unit on the exact tree | 1418/1418 |
| `68a1f8ee` | preflight | 6/7: intent answers pass; unit+live failed on one live news test (upstream 429), 10/10 when that file ran alone (`preflight.txt`) |
| `68a1f8ee` | registration 6347 | active, endpoint ok (`watch.txt`) |

## The failed gate

The weekday sentence added to the chat prompt changed the model's answer to the sunrise question: both builds with it
answered `Uncertain` with the brief "Uncertain: yes, the Sun rises in the east tomorrow."; the preview without it and the
previous build answered `Likely`. The sentence was removed. The model can again state a wrong weekday (seen once on a
preview).

## Production checks (`production-after.json`, 08:13 UTC)

17 requests: the sentence-form sanctions questions match, an IMO number is not screened, PostgreSQL 14, the Fed range,
the ECB rate (5.3 s), bitcoin in 2020, the F1 champion (brief cut at "drivers'"), both coins, rupees, $500, a Spanish
question, the unrecorded novel and today's weekday.

Still open: `GAPS.md` G480-G484.
