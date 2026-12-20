# Register the Part 2 adapters

Prepared 26 December 2026. **Nothing is signed.** Only the owner signs, with `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e` as signer and fee address.

Requirements read 26 December from the [build guide](https://anjoman.ai/docs/scoring/build-a-scoring-module):

- Call `registerWasm(bytes32 hash, string url, string intent, address feeAddress, string runnableUrl)` on `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b` (Ethereum Sepolia).
- The bond is 0.10 test USDC each; approve the contract first.
- The runnable URL must answer before and during the check. A public check of 15 pairs needs 70%. A rejection is final for that registration.
- An adapter must then beat the live one, or the bare foundation, by 2 pairs on about 30 hidden pairs. Allow about 3.5 hours.

## Before signing

1. Publish the files to `telegraph-factscore` and use commit-pinned raw URLs.
2. Serve each package from the executor in `C:\Users\hyada\tg-eval\mc\executor` and pass `check_executor.py` for its URL.
3. Register the strongest first. Those are the intents with no active champion and the largest gain.

## Packages

| Order | Intent (family) | Active champion on 26 Dec | Keccak-256 | Bytes | Engine check |
|---|---|---|---|---|---|
| 1 | `SHIP_RATE_ETA` | none | `0x56195c109d964cf6318ffbbc1e5756fa0f26c121ae169a7aa2539cf22a84a949` | 3162920 | 5/5 same order |
| 2 | `TRAVEL_DISRUPTION` | none | `0xd246f4a48a1451a8106e541cae7dd4b4725858b4112d8c61ba69226cba7f033e` | 3162928 | 5/5 same order |
| 3 | `SEMANTIC_SIMILARITY` | none | `0xa3ea59d377517752257d6696374d76138c96929ea1483db9bc54d71bc178de13` | 3162928 | 5/5 same order |
| 4 | `WEATHER_FORECAST_VERIFY` | none | `0x099885de04076bed40a42da06ea7b75afb6df4b82680c4a969cc486ca577b2c8` | 3162936 | 5/5 same order |
| 5 | `RETURN_POLICY_VERIFY` | none | `0xcbee5b143891f9ef10f8b98dd872ab9e1336a0e16cd7ec16aaaedc38d8b5b873` | 3162928 | 5/5 same order |
| 6 | `FARE_RULE_VERIFY` | none | `0xf3c927f10289331cd334c246c6bcaa5980b8bf8c45b4eb46138f2e91c743b65c` | 3162928 | 5/5 same order |
| 7 | `CARRIER_SERVICEABILITY` | none | `0x8555e3d7eb63b5512135cf01d2d46b908d9b2d5611c36ef3d07c0fd4e232bc02` | 3162936 | 5/5 same order |
| 8 | `ENTITY_EXTRACTION` | none | `0xc85ed98339f1bbb3b532f4542274cf185d4d78d5ff5d22424b6348366a50f446` | 3162928 | 5/5 same order |
| 9 | `COMMERCE_PURCHASE_VERIFY` | none | `0x6709ccfd3ab8c38f8253641ac66f0608e3e4885ad5f57b90ca4b97b784ced70d` | 3162936 | 5/5 same order |
| 10 | `VULNERABILITY_TRIAGE` | 1439 | `0x426ff3610aec1f6cac15ccf3d88be1f2556d979a6198b3c688c3759218e0f262` | 3162928 | 5/5 same order |
| 11 | `SLA_COMPLIANCE` | 1795 | `0x5125f7b783f71816ae4387a13a395ed970d888d7cd7ce5ee1e244f06b5c05702` | 3162928 | 5/5 same order |
| 12 | `CODE_GENERATION` | 1552 | `0x76a5b693214399fb2fb12f84a80b4eeabf382abb78eba711624c18be7ef22524` | 3162928 | 5/5 same order |
| 13 | `SENSOR_TELEMETRY_VERIFY` | 1034 | `0x39a91736c45c1cacd8fe293f643a3050c7f2bb066435cebacf8a30700dbf9c6f` | 3162936 | 5/5 same order |
