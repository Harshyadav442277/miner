# Sanctions screening quality: recall and false positives on the real lists (judge-independent)

2026-12-05. `qualEval.js` runs `screenSanctions` end to end on the live lists (33,902 records: OFAC SDN, OFAC non-SDN, UN, UK, EU).
Recall: 220 random listed parties (fixed seed), each perturbed 4-6 ways. Precision: 87 innocent names (large companies, common
person names, public figures, crypto firms, NGOs). A listed name should come back `match` or `possible_match`; an innocent one
`no_match`. `baseline.json` is before, `after.json` after.

| Perturbation | n | hit before | hit after |
|---|---|---|---|
| exact primary name | 207 | 97.1% (6 `unknown`: names over 8 words refused) | 100.0% |
| alias | 114 | 99.1% | 100.0% |
| typo (two adjacent letters swapped) | 182 | 85.2% | 99.5% |
| lowercase, punctuation removed | 207 | 93.2% | 95.2% |
| middle word dropped | 74 | 90.5% | 95.9% |
| "Last, First" reordered | 45 | 100% | 100% |

Innocent names (87): clear 77 -> 79; false `match` 4 -> 3; possible 6 -> 5.

## Defects fixed
1. **A subject word could match the same listed word twice.** "Johnson & Johnson" was a score-1 `match` for "ANDRE, Johnson".
   Each listed word now answers one subject word (`nameScore`).
2. **Listed names of nine words or more could not be screened** (`subject_too_long`, `unknown`), for example an exact IRGC unit
   name. `MAX_WORDS` 8 -> 24; longer subjects are still refused.
3. **A slip in a legal-form word zeroed the score** ("LIIMTED", "CMOPANY", "COMPNAY"): such a word, one edit from a
   legal-form word of 6+ letters, is noise like the word itself (`typoOfNoise`).

## Left as is, and why
- The 3 remaining false `match` results are exact hits on listed **aliases** of common names ("WEI, Zhang", "Ali Mohammed",
  "HAROUN, Ahmed Mohamed"). They are real list entries; the answer says a name match alone does not establish identity.
- Possible matches for common names ("Maria Garcia", "Olga Ivanova", "Chen Li") are the correct, reviewable outcome without a
  date of birth.
- Misses left: names with punctuation joined into one word ("OMSKIY-103" -> "omskiy103"), a distinctive middle word dropped.
## Limits
Perturbations are synthetic and the sample is 220 of 33,902 parties; the negatives are hand-picked. This measures the matcher,
not the live judge. Unit 1168/1168. Not deployed at the time of writing.

## Follow-up (security review, same day): exhaustive assignment
The first fix assigned listed words greedily. A search over similar name words found 38 pairs where an early subject word took
the listed word a later one needed, so a listed name read as a clearance (for example subject "mohammed mohamed" against listed
"mohamed muhammad": greedy 0, now 0.93). `nameScore` now searches the assignments exhaustively (budget 20,000 steps; if it is
exceeded the old per-word score, held below a match, is used, never a clearance). The eval above is unchanged
(`after-exhaustive.json`): recall and negatives identical. Unit 1169/1169.

## Follow-up 2 (security review): bounded cost
The exhaustive search was bounded per `nameScore` call but a screening makes ~200,000 calls, and candidates were built for every
subject word before giving up. Measured on the real lists: a 24-word subject of `mohamed` took **6,951 ms**. Now the search has a
per-screening step cap (400,000, reset in `screenParties`), past which the loose score held below a match answers, and
candidates are built word by word so a party that fails the first word costs one word again: same query **251 ms**, ordinary
screens ~160 ms. Quality eval identical (`qual3` = `after-exhaustive.json`). Unit 1170/1170.

## Follow-up 3 (security review): exhaustion fails closed
When the search budget ran out, the fallback (`looseScore`) returned 0 for a descriptor word the exact search would have skipped
("Grinex Exchange" for GRINEX), so a tangled earlier subject could starve later parties into a clearance. The fallback is removed:
on exhaustion every party whose words all have a candidate is held at 0.94 (possible match, for review). Only a deliberately
tangled subject reaches it (normal screens use a few hundred steps of the 400,000). Test: after spending the budget,
"grinex exchange" against GRINEX is still >= 0.9. Quality eval identical. Unit 1171/1171.
