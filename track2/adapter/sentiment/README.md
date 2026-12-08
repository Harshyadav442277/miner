# SENTIMENT_ANALYSIS adapter, three-domain retrain (2026-12-08)

[build_pairs.py](build_pairs.py) builds the pairs. Trained on the MiniCheck foundation `ec915083…` with the local
trainer (`tg-eval/mc/train/train_run.py`, rank 8, warm start from the `ftref` adapter), 4,400 pairs. Package:
`tg-eval/mc/train/runs/SENTIMENT_MIX/m1/pkg/`, keccak256 `0x1304c0adb5a4f445ca1fd99991f70df1e69657f731ea625579c663e9a423f07a`.
**Not published, served or registered.**

Pairs ordered correctly (torch, measured 2026-12-08):

| Set | Foundation | `ftref` (registration 1130) | this one |
|---|---|---|---|
| Node's saved public pairs | 38/45 | 40/45 | 42/45 |
| Movie-critic lines, held out | 231/300 | 265/300 | 285/300 |
| Tweets, held out | 207/300 | 220/300 | 248/300 |
| Product reviews, held out | 388/400 | 390/400 | 391/400 |
| Product reviews, other reference wording | 193/200 | 197/200 | 194/200 |

Limits:
- The held-out rows use the same answer wording as training, so they flatter the adapter.
- The saved pairs were never trained on, and 18 source sentences sharing a 6-word run with them were dropped. They did
  guide which domains to add, so 42/45 is optimistic too.
- The registration bar set before training was 43/45. It was missed by one pair.
- Not run on the node's engine.
- Data: `stanfordnlp/sst2` train (licence listed as **unknown**), `cardiffnlp/tweet_eval` sentiment train (CC BY 3.0,
  under Twitter's terms), and our earlier Amazon-review pairs.
