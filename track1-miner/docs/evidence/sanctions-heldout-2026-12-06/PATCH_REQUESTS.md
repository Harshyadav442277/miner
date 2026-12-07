# Patch requests for shared files (controller applies; one writer at a time)

## 1. `src/fraud.ts`: one wallet lookup for both routes (release item 4)
Reason: `/fraud-check` reads EVM addresses from the 0xB10C GitHub mirror (ETH list only) and other chains through `screenSanctions`. Measured before the fix
(`fraud-agreement-prefix.json`): the two routes disagreed on 2 of 13 wallets; after the sanctions fix they agree on 13 of 13 (`fraud-agreement-postfix.json`), but only because
the mirror happens to be current. The mirror is a second, unlicensed-terms host and a second source of truth. Change:

- In `fraud.ts` replace the body of `sanctioned(address)` with
  `const r = await walletListing(address); return r.listed;` (import `walletListing` from `./sanctions`; it is exported, tested in `test/sanctions-wallets.test.ts`).
  `null` already means "unread, not a clearance" for every caller; `walletListing` returns `null` also when the index is known to lack the SDN overflow file.
- Delete `OFAC_LISTS` and `getText` if nothing else uses them (check `grep -n getText src/fraud.ts`).
- Keep the non-EVM branch that calls `screenSanctions("", foreign)`; it now recognises every chain. Its `foreign && !/^0x/i` guard can go: an EVM address can take the same path.
- Test to add: in `fraud.test.ts`, stub the index fetch as in `test/sanctions-wallets.test.ts` and assert a listed overflow ETH address is `high_risk` with `sanctioned: true`.
- `screeningSubject(text, "").wallet` now also recognises Solana-length tokens when "wallet/address/sol" is beside them and bech32/cashaddr in upper case; re-run `fraud.test.ts` (unit suite passes at 1280/1280 with fraud.ts unchanged).

## 2. Release order for the index (no code)
1. Merge the parser/builder change. 2. Run workflow `sanctions-index` (dispatch) and check `sanctions-index.meta.json` for 1,082 wallet addresses in the SDN rows (`wallet-sweep.js` does this against the built file). 3. Deploy the miner.
An index rebuild alone already repairs most of the 554 missing addresses on the deployed build. A new miner on the OLD index answers `unknown` (`wallet_list_incomplete`) for unlisted wallets until step 2.

## 3. `sources.ts` / `miner.yaml`
- `sources.ts`: no new host. OFAC `SDN_COMMENTS.CSV` and `CONS_COMMENTS.CSV` are on the host already listed for OFAC (`sanctionslistservice.ofac.treas.gov`). The UN licence finding is not done (below the release line): `un-sanctions` stays `unclear`.
- `miner.yaml`: description lines ~1010-1023 still say UK/EU are optional; the served answer is unchanged in shape (new `error` values: `wallet_list_incomplete`, `partly_unreadable_script`, `unsupported_script` now also for no-list-readable). No field is removed; nothing needs `updateMiner` for these.
