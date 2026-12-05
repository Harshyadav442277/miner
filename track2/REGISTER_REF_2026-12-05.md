# Register the new evaluator adapters (foundation `ec915083…`), prepared 2026-12-05

**UPDATE 2026-12-05 09:08 UTC: TEXT_SUMMARIZATION 802 is ACTIVE CANONICAL (23/23 vs the foundation's 21/23). FACT_CHECK 803 was rejected (29/30 vs 28/30; a challenger needs 2 more pairs than the foundation alone). The sanctions adapter below is the next registration; its URL is the one in the table at the end.**

**Nothing is signed or registered.** Claude prepared and checked everything below; the owner signs. Required identity
(root CLAUDE.md): account `hyadav42774@gmail.com`, wallet `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e`, also as fee address.
Entries close **Tue 2026-12-08 08:00 UTC (13:30 IST)**; the node decides a registration at the first epoch after it
(epochs are 3 h) and retries a failing check up to 3 times, so register early enough to leave a retry.

## Values to paste at `https://anjoman.ai/dashboard/eval` (step 1 link and hash, step 2 checks, step 3 publish)

| | TEXT_SUMMARIZATION | FACT_CHECK |
|---|---|---|
| Binary link (commit-pinned, bytes re-downloaded and compared 2026-12-05 06:20 IST) | `https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/1729c6600bc7c6dddf493a7dd4aa7c613f36db32/season2/minicheck-ref/TEXT_SUMMARIZATION/v1/TEXT_SUMMARIZATION.safetensors` | `https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/1729c6600bc7c6dddf493a7dd4aa7c613f36db32/season2/minicheck-ref/FACT_CHECK/v1/FACT_CHECK.safetensors` |
| Keccak-256 the page should show | `0x09af5fb0e388d4687476bbbfd39756e7d96b31bb60e81bc0e42d58e5f636256e` | `0x72531318bf986d365db00a9501f29dbeb51473ad5637d6c84abb72d5b486ea43` |
| Family (the parent prefix, not `_GENERAL`) | `TEXT_SUMMARIZATION` | `FACT_CHECK` |
| Fee address | `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e` | same |
| Runnable endpoint | `https://population-fraser-fashion-sole.trycloudflare.com/TEXT_SUMMARIZATION` | `https://population-fraser-fashion-sole.trycloudflare.com/FACT_CHECK` |

The runnable URLs are a Cloudflare quick tunnel from this laptop. **They live only while the laptop is on, awake, online and the
executor supervisor runs.** If `executor.ps1 -Action status` shows a process not running, the URL is dead and a new one is
printed on restart; tell Claude and use the new one. Of our 40 earlier registrations, 14 were rejected citing an unreachable tunnel (counted from the
full rejection reasons in `evidence/registry-2026-12-04/api-wasm.json`), and 5 more failed the node's 70% floor on 15 public pairs
at the runnable URL. Do not sleep, restart or log off until both registrations have left `pending`.

## Route, and what to do if the form differs

The build guide (updated Dec 2) says the dashboard form has **no** runnable-URL field and tells authors to call `registerWasm` directly; a
Nov 1 note says step 3 of `dashboard/eval` has one. Which is true today was **not verified** (this session cannot sign in). If step 3 shows
no "Runnable endpoint URL" field, **do not publish**: tell Claude, and use the direct call in `SIGN_S2.md` (`registerWasm(bytes32 hash, string url,
string family, address fee, string runnableUrl)` on the Diamond, after approving the bond). A registration without a runnable URL reverts.
The bond is shown next to the MACHINA balance on the page; two registrations need two bonds. A dry-run `eth_call` was not possible (no `cast` here).

## What was checked (2026-12-05)

- Packages load on the node's foundation and score identically twice (`adapterbuild lora --score`, released engine
  `7927d9c8…`): TEXT_SUMMARIZATION `0xbff4225e`, FACT_CHECK `0xbf76ce59`. The public URL returns the same bits as the local executor.
- Public URL, node-style batch, bit-identical to the local executor: 3 short items for both, and 30 items of full length (512 tokens
  TEXT_SUMMARIZATION, 511 FACT_CHECK), both PASS. Full-length batches take about 3 minutes on this laptop; real pairs are much shorter.
- Local win rates on held-out pairs, foundation alone vs this adapter, in both templates: `season2/minicheck-ref/README.md` in the
  evaluator repo (branch `hosting/minicheck-ref-v1`). TEXT_SUMMARIZATION 97.75/96.0/100 vs 84.75/86.0/85.5. FACT_CHECK 89.6 vs 78.6.
- Held-out overlap: 0 prompts of the 800 FACT_CHECK test pairs and 0 of the 1,000 TEXT_SUMMARIZATION test pairs appear in the train or validation files (normalised prompt match).
- The node's pre-check scores public pairs through the runnable URL and rejects below 70% (seen on rejected 314 and 347). Our local
  numbers are far above that on our own pairs; the node's pairs are other contributors'.

## What is not known

- Which template the node renders (with or without `### Reference:`). Both were measured; the adapters beat the foundation in both.
- Whether the foundation alone counts as the incumbent and so whether the +2 point margin applies (the Stage 2 text says "current module").
- The node's hidden sample is about 30 pairs per round; a local edge of a few points is noise at that size.
- FACT_CHECK is the weaker bet: the foundation alone went from 54.5% to 78.6% on our pairs, and the previous adapter scored 76.7% on the node's.
- Rivals: 0x8b2247… registered in most families before the swap and may re-register; the best candidate in a round wins.

## Keep the evidence alive

The evaluator repo branch `hosting/minicheck-ref-v1` holds the files at the pinned commit. Do not delete it. Land it on `main` by a
PR before the pack cites it as a final link.

## SANCTIONS_SCREENING_MATCH (prepared 2026-12-05 ~15:30 IST)

| | |
|---|---|
| Binary link | `https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/6c2c01c3a0b13aacbdbf895d24d815ed34a01c3e/season2/minicheck-ref/SANCTIONS_SCREENING_MATCH/v1/SANCTIONS_SCREENING_MATCH.safetensors` (bytes re-downloaded, SHA-256 `eed079cf…d5164c1f`) |
| Keccak-256 | `0x841deaf25245dd624e8e1c18d27c231aac79308c7735837e5c0f847d2e3def5c` |
| Family | `SANCTIONS_SCREENING_MATCH` (not `_GENERAL`) |
| Fee address | `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e` |
| Runnable endpoint | `https://tmp-rpm-pink-sports.trycloudflare.com/SANCTIONS_SCREENING_MATCH` |

Checked: engine load and double score `0xbf8136d9`; public URL 3-item batch and 30 x 512-token batch both bit-identical to the local executor. The tunnel changed when the
executor restarted (the TEXT_SUMMARIZATION registration 802 is already active, so its old URL no longer matters). Keep the laptop on until the registration leaves `pending`.
Odds: the foundation alone is the incumbent and the adapter must beat it by 2 pairs on about 30 hidden pairs; the foundation was fine-tuned by the organisers to judge against a
reference and may already be strong here. Registering gives the node's number for the foundation on this family, which tells us whether a v2 is worth building.
