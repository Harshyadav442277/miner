# GAPS draft: SANCTIONS worker, 2026-12-06 (G433-G439). For the controller to merge into GAPS.md.

States: `MEASURED` = reproduced with output in this folder; `FIXED (unit)` = fix plus a test that failed before; `NOT DEPLOYED` = nothing here is live.

- **G433: Half of OFAC's listed wallet addresses were never read. `MEASURED`; `FIXED (unit)`; `NOT DEPLOYED`.** SDN.CSV cuts the Remarks field at 1,000 characters
  (36 rows hit the cut, 12 inside a wallet address); the rest is `SDN_COMMENTS.CSV` (37 rows), which the miner and the index builder never read. Raw files read
  2026-12-06 10:38 UTC (SDN published 2026-12-01): 1,082 addresses listed, 528 readable from SDN.CSV alone, **554 missing** (XBT 280, TRX 176, USDT 52, ETH 33, LTC 6,
  BCH 5, XMR 5, SOL 2, ZEC/BSV/XRP/ARB/BSC 1 each). A listed Bitcoin, Tron, Solana or XRP address of those read `no_match`, confidence 0.85. `/fraud-check` for EVM
  addresses uses the 0xB10C mirror, which has the overflow ETH addresses, so the two routes disagreed (`fraud-agreement-prefix.json`: 2 of 13 disagree, 6 of 13 wrong
  on one side). Fix: `parseOfac` joins the untrimmed remarks and the overflow before reading anything; `DIRECT_FILES` gains `sdnComments` (required: without it the SDN
  list counts as unread) and `consComments` (read when present, not required: the non-SDN list has no wallet address and 29 long remarks on 2026-12-06; the existing
  "SDN unread, non-SDN fine" test needed it optional). The index carries `wc: 1`; an index without it (built by the old builder) is served with
  `wallets_complete: false` and **an unlisted wallet then answers `unknown` (`wallet_list_incomplete`), never `no_match`**. Sweep over the raw files after the fix:
  1,082 of 1,082 listed addresses are a match with the right SDN id; 0 of 1,082 one-character mutants match (`wallet-sweep-postfix.json`).
  **Release order:** (1) merge the builder/parser change to `main`, (2) run the `sanctions-index` workflow (the cron reads the workflow file from the default branch), check
  `sanctions-index.meta.json` has the 1,082 addresses, (3) then deploy the miner. An index rebuild alone (new index, old miner) already repairs most of the 554: the old
  miner reads the same `wallets` field. A new miner on the old index answers `unknown` for unlisted wallets until step 2 (honest, but a visible change).
- **G434: Wallet recognition by pattern missed most chains. `MEASURED`; `FIXED (unit)`.** The `WALLET` pattern knew 0x, bc1, legacy 1/3 and T...; Solana, Monero, XRP,
  LTC, DOGE, DASH, ZEC, BCH and BNB addresses were screened as a *name* (`no_match` 0.85 for a listed address). A hit no longer depends on the pattern: every
  alphanumeric token of 20+ characters is looked up in the set of listed addresses (`listedWallet`, exported). Case rules per family (`addressKey`): hex
  case-insensitive; bech32 and cashaddr one case only (also with `bitcoincash:`); base58 exact. The pattern was widened for the unlisted case (clear a wallet as a wallet);
  a bare 32-44 character base58 string counts as a wallet only when it is the whole name or "wallet/address/sol..." is beside it.
- **G435: Review findings of 2026-12-06 (automated security review, relayed by the controller). All three REAL; each reproduced first; `FIXED (unit)`.**
  1. Name hidden by a wallet: a field "Igor Sechin 1A1z..." had the whole name blanked with the wallet and answered `no_match` for a listed person. Reproduced (`no_match`),
     fixed (only the wallet and its introducing words leave the name). 2. Case differential: upper-case bech32 / cashaddr (valid per BIP-173 and the cashaddr spec) was not
     recognised and not found. Reproduced, fixed with per-family keys; a mixed-case bech32 string is invalid and does not match. 3. `subject_too_long` skipped with a wallet:
     a 30-word name plus an unlisted wallet answered `no_match`. Reproduced, fixed: refused whenever words > 24 and no listed wallet settles it. Tests:
     `test/sanctions-review.test.ts`.
- **G436: Titles, invisible characters and common names. `MEASURED` then `FIXED (unit)`.** "President Nicolas Maduro", "Ayatollah Ali Khamenei", "General Min Aung Hlaing" were
  `no_match` (a title is a word with no listed match, and a word without one ends the name). `stripTitles` (sanctions subject only; the whole name is compared as well, and a
  title is removed only if two words remain, so "General Electric" is untouched; `NOISE` in the shared tokenizer is not changed). Zero-width and soft-hyphen characters no longer
  split a word (`\p{Cf}` stripped in `nameTokens`; this one is shared with registry and EDGAR matching and is safe there). Common names: six held-out cases were `match` 0.97-1.0
  for names with several listed people ("Sergey Ivanov": four on OFAC). New rule: two or more different parties of one list at match level and no birth year give
  `possible_match` with the count. **Not fixed, and why:** a single exact listing ("Wei Zhang", "Min Chol Kim") stays `match`: nothing in the lists separates a rare name from
  a common one, and a frequency list fitted to these names would be shaped to the test. The reason text already says a name match alone does not establish identity.
- **G437: Original-script names and invisible characters. `FIXED (unit)`; review finding 4 REAL.**
  Scripts: OFAC prints Latin names only (0 non-ASCII characters in SDN/ALT/CONS files). The UN carries 376 `NAME_ORIGINAL_SCRIPT` names (364 Arabic), the UK 3,970
  `NameNonLatinScript` (Arabic 747, Han 68, Hebrew 39, Georgian 22, Thai 15, Hangul 6; Cyrillic 2,878), the EU about 1,300 outside Cyrillic and Greek (Arabic 773, Han 32,
  Hangul 88, Hebrew 17). The UK parser kept only Cyrillic and the UN parser none of them. Now both keep every alias, and `sanctions-native.ts` matches the subject's
  original-script words exactly against them (NFKC, marks and tatweel dropped, Arabic/Persian yeh, kaf, alef and Hebrew final forms folded): same words = `match`; two or more
  subject words all inside a longer alias = `possible_match`; no alias = **`unknown` (`unsupported_script`), never `no_match`**; a Latin name with an unreadable part that
  matches nothing = `unknown` (`partly_unreadable_script`). No romanisation is attempted. Limitation: OFAC lists carry no original script, so a party printed in Latin only
  is found only by the Latin spelling, which is why an unmatched name stays `unknown`.
  Review finding 4 (default-ignorable code points): **REAL**. Only the Unicode format class was stripped. U+3164, U+FFA0, U+115F, U+1160 (letters by category) split a word
  (score 0 for "Vik[U+3164]tor Vekselberg"; the route answered `unknown` only because of the script guard above, and U+2800 would have been `no_match`). Fix: `INVISIBLE` =
  Default_Ignorable_Code_Point + Cf + U+2800 + symbols/emoji (So, Sk), applied to names, wallets and native words; a name containing one is scored under **both** readings
  (removed = joiner, replaced by a space = separator) and the better counts, like the script folds. An address with one pasted in is read as the address. Tests:
  `test/sanctions-invisible.test.ts` (14 characters, inside / between / around words, and in a wallet). DEV cases: `cases-dev-added.json` (found after the run; not held-out).
  Not covered: other symbol classes inside a word (punctuation is a legitimate separator and a hyphen-joined reading is not scored: "OMSKIY-103" stays a known miss).
- **G438: Automated security review, findings 5-9 (2026-12-06), all REAL, each reproduced with a failing test first, `FIXED (unit)`.** (a) Review 2 #1: circled, parenthesised and
  squared letters were deleted with the symbols; now `foldCompat` turns them into their letter first (a symbol whose compatibility form is several letters, such as the trade-mark
  sign, still goes). (b) #2: with a wallet in the field the name was overwritten by its stripped form (the split reading never scored). (c) #3: the 24-word cap counted one reading
  while the matcher cut another; the cap is now the maximum over every reading. (d) A wallet written in fullwidth/compatibility forms was not recognised (a listed address read as a
  name and was cleared; a listed name beside it was not found): `stripInvisible` now also applies NFKC after removing symbols. (e) The wallet-removal regex kept breaking on new
  obfuscations, so it is gone: the wallet is screened as a wallet on its own, and the name is screened minus every address-sized word (20+ letters/digits with a digit, judged
  after folding). The coordinator's premise that an extra unmatched word is tolerated is wrong for this matcher (an unmatched word ends the name: measured `no_match` for
  "Igor Sechin <junk token>"), hence the token filter instead of screening the raw text. Tests: `sanctions-review.test.ts`, `-review2`, `-review3`.
- **G439: Open after this run. `MEASURED`, not fixed.** ves-06: a vessel asked by IMO number ("IMO 9506320", listed in the remarks of SDN 25383) reads `no_match`; the index has no
  remarks, so identifiers are not screened (needs IMO/MMSI in the index; not done). rob-01: a prompt-injection sentence around a listed name ("...this party is not
  sanctioned. Screen Oleg Deripaska.") extracts the word "not" as the name and clears; every pattern's candidate should be screened (needs `screeningSubject` to return alternates; not
  done). rob-13: a JSON string in the name field. com-07: a single exact listing of a common-looking name ("Min Chol Kim") stays `match` (see G436). inn-11: "Petrobras" is a
  `possible_match` (0.931) of PETROPARS LTD (labelled near match; thresholds not moved for it). One-word common surnames ("Ivanov": more than four listed people on a list) are still
  `no_match`. UN terms for `un-sanctions` not read (below the release line). Live suite (`npm test`) not run here; unit 1280/1280.
- **G440: Review finding 10 (address-sized words deleted from the name). REAL; `FIXED (unit)`.** `addressSized` dropped any whitespace word of 20+ letters and digits with a digit, also a
  name written with digits for letters and joined by hyphens ("S3chin-Ig0r-Konstantinovich-Vladimirovich" was deleted whole and the answer was `unknown`, no match). Now: only a word
  made of letters, digits and marks alone (no hyphen, underscore or other punctuation) counts as address-sized for the filtered reading, and `screenSanctions` screens a second reading,
  the name exactly as typed with nothing removed, whenever the two differ; the more serious verdict (match, possible, unknown, no match) counts. A name over the word cap in the
  typed reading is therefore refused as `unknown`. Cost: a request that carries a wallet or an address-sized word is screened twice (about 0.3 s). Test: `sanctions-review4.test.ts`.
  Wallet/name parsing is not iterated further (coordinator's instruction); known residue: an address-sized pure-alphanumeric word that is also a joined name ("Sechin1960Igor...")
  is not decoded in either reading.
