# Register evaluators

State on 28 December 2026, 11:26 IST: the six below are registered. **Left: `SENSOR_TELEMETRY_VERIFY` and `CREDIT_SCORE_VERIFY`.** Run this and paste the private key at
the hidden prompt. It skips what is registered, checks the rest and does not save the key.

```powershell
node C:\Users\hyada\tg-eval\sign\register.mjs
```

The links run on a cloud machine since 28 December, so this PC may be off.

## The first six, by hand (done, kept as a record)

1. Open <https://anjoman.ai/dashboard/eval>. Check the account is `hyadav42774@gmail.com` and the wallet is `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e`.
2. For each evaluator below, paste the **file link**. The page must show the same hash. If it does not, stop.
3. Enter the **family** and the **runnable URL**. The fee address is your wallet, `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e`.
4. Approve the bond (0.10 test USDC each, returned when you deregister), then register. The network is Ethereum Sepolia.


## 1. FARE_RULE_VERIFY

File link
```text
https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/d6b1426900cf3462b6dbec59d0d44137f204c188/season2/part2/adapters/FARE_RULE_VERIFY.safetensors
```
Hash the page must show
```text
0xf3c927f10289331cd334c246c6bcaa5980b8bf8c45b4eb46138f2e91c743b65c
```
Family
```text
FARE_RULE_VERIFY
```
Runnable URL
```text
https://runnable-proxy.vercel.app/FARE_RULE_VERIFY
```

## 2. ENTITY_EXTRACTION

File link
```text
https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/d6b1426900cf3462b6dbec59d0d44137f204c188/season2/part2/adapters/ENTITY_EXTRACTION.safetensors
```
Hash the page must show
```text
0xc85ed98339f1bbb3b532f4542274cf185d4d78d5ff5d22424b6348366a50f446
```
Family
```text
ENTITY_EXTRACTION
```
Runnable URL
```text
https://runnable-proxy.vercel.app/ENTITY_EXTRACTION
```

## 3. CARRIER_SERVICEABILITY

File link
```text
https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/d6b1426900cf3462b6dbec59d0d44137f204c188/season2/part2/adapters/CARRIER_SERVICEABILITY.safetensors
```
Hash the page must show
```text
0x8555e3d7eb63b5512135cf01d2d46b908d9b2d5611c36ef3d07c0fd4e232bc02
```
Family
```text
CARRIER_SERVICEABILITY
```
Runnable URL
```text
https://runnable-proxy.vercel.app/CARRIER_SERVICEABILITY
```

## 4. COMMERCE_PURCHASE_VERIFY

File link
```text
https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/d6b1426900cf3462b6dbec59d0d44137f204c188/season2/part2/adapters/COMMERCE_PURCHASE_VERIFY.safetensors
```
Hash the page must show
```text
0x6709ccfd3ab8c38f8253641ac66f0608e3e4885ad5f57b90ca4b97b784ced70d
```
Family
```text
COMMERCE_PURCHASE_VERIFY
```
Runnable URL
```text
https://runnable-proxy.vercel.app/COMMERCE_PURCHASE_VERIFY
```

## 5. SHIP_RATE_ETA

File link
```text
https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/d6b1426900cf3462b6dbec59d0d44137f204c188/season2/part2/adapters/SHIP_RATE_ETA.safetensors
```
Hash the page must show
```text
0x56195c109d964cf6318ffbbc1e5756fa0f26c121ae169a7aa2539cf22a84a949
```
Family
```text
SHIP_RATE_ETA
```
Runnable URL
```text
https://runnable-proxy.vercel.app/SHIP_RATE_ETA
```

## 6. RETURN_POLICY_VERIFY

File link
```text
https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/d6b1426900cf3462b6dbec59d0d44137f204c188/season2/part2/adapters/RETURN_POLICY_VERIFY.safetensors
```
Hash the page must show
```text
0xcbee5b143891f9ef10f8b98dd872ab9e1336a0e16cd7ec16aaaedc38d8b5b873
```
Family
```text
RETURN_POLICY_VERIFY
```
Runnable URL
```text
https://runnable-proxy.vercel.app/RETURN_POLICY_VERIFY
```

## Not on this list

`WEATHER_FORECAST_VERIFY`: the last two registrations by others (23 and 25 December) were rejected with "register the adapter on
WEATHER_FORECAST, not on its child". It is published for the prize, which does not need a registration.
