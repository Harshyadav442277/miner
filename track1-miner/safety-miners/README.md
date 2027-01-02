# LiveCert safety miners

Three Telegraph miners that check something before money moves. One codebase, three deployments; `MINER` names the one a deployment serves.

| Miner | Address | Intents |
| --- | --- | --- |
| PreSign (`livecert-presign`) | https://presign-miner.vercel.app | `TRANSACTION_SIMULATION_GENERAL`, `TRANSACTION_SIGNING_RISK_GENERAL` |
| PayeeCheck (`livecert-payee`) | https://payeecheck-miner.vercel.app | `PAYMENT_DESTINATION_VERIFY_GENERAL`, `ADDRESS_POISONING_DETECTION_GENERAL`, `BLOCKCHAIN_ADDRESS_RISK_GENERAL` |
| TokenProof (`livecert-token`) | https://tokenproof-miner.vercel.app | `TOKEN_SECURITY_VERIFY_GENERAL`, `STABLECOIN_PEG_VERIFY_GENERAL` |

Networks: Ethereum, Base, Arbitrum One, OP Mainnet, Polygon and BNB Chain. No language model, and no key: nothing here can sign or send.

```bash
curl "https://presign-miner.vercel.app/simulate?chain=ethereum&transaction=send+1.5+ETH+from+0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045+to+0x1111111111111111111111111111111111111112"
```

## How it answers

- **Simulation** runs the transaction with `eth_simulateV1` on the latest block, and reads the sender's balances before and after in the same run.
- **Token checks** buy the token from a fresh address and sell it again in a simulation, and try the owner's powers the same way.
- **Peg checks** use live Uniswap v3 quotes and Chainlink's feed on Ethereum.
- A source that does not answer is named, and the result is `null` or a higher risk, never a clean one. HTTP 400: the request cannot be checked. HTTP 503: no node answered.

## Sources

| Source | Used for | Terms |
| --- | --- | --- |
| Public nodes: PublicNode, dRPC, MEV Blocker, and the chains' own | every chain read | PublicNode's terms (read 2026-12-25) allow chain data in an application and bar reselling it as a standalone product; the others state none we found |
| OFAC SDN list, US Treasury | listed wallets | public domain |
| MyEtherWallet `ethereum-lists` | reported scam addresses and sites | MIT |
| Chainalysis sanctions contract; Circle's and Tether's freeze lists; Chainlink feeds; ENS | read from their contracts | public chain state; Chainlink's terms page could not be read |

## Limits

- Simulation shows the latest block. State can change before a real transaction lands.
- Wallet history for address poisoning covers about six days on Ethereum, one on Optimism and ten hours on Arbitrum; other networks have no free node that searches it.
- A new token's locked liquidity and holder concentration are not checked.
- MyEtherWallet's reports are mostly from 2018 to 2020. A clean result means no list read here names the address.
- Public nodes set the capacity: they are free and rate limited.

## Work on it

```bash
npm ci && npm test            # unit tests, no network
node tools/live-check.mjs     # 62 questions with known answers, against the three live miners
node tools/build-manifests.mjs  # manifests/*.yaml, checked against the live intent schemas
bash tools/deploy.sh          # deploys HEAD to the three Vercel projects
```
