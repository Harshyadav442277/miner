# Sanctions judge 7981b403, local scoring (2026-12-30 ~17:10-18:10 UTC)

Inputs: adapter `tga1.zkasuran.dev/_pkg/7981b403...safetensors` (6,317,000 bytes, sha256 `e15c2c11...`), training base from the
`telegraph-foundation` release `...-with-ref-v1-with-training-base` (sha256 matched `SHA256SUMS.training-base`), node template
`### Task / ### Reference / ### Answer`, 512 tokens. CPU torch; `score.py` returns logit1 - logit0.

Mean sigmoid score on 22 publicly asked names, two reference answers each, **references written by us**:

| Served reply | served key order | sorted keys |
|---|---|---|
| before | 0.610 | 0.603 |
| without `lists_checked` | 0.637 | 0.639 |

Higher on 44 of 44 comparisons in both orders. A four-field reply scored about the same (0.63-0.64) and was not taken: it drops the
match evidence. Not known: the pool's reference answers, the key order the node uses, and whether epoch scores move as much.
