#!/usr/bin/env node
/** Asks the three deployed miners questions whose answers are known, and fails if one is wrong.   node tools/live-check.mjs [presign|payee|token] */
const BASE = { presign: "https://presign-miner.vercel.app", payee: "https://payeecheck-miner.vercel.app", token: "https://tokenproof-miner.vercel.app" };
const V = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", X = "0x1111111111111111111111111111111111111112", U = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", UB = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", P2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
const LAZARUS = "0x098B716B8Aaf21512996dC57EB0615e2383E2f96", TORNADO = "0x910Cbd523D972eb0a6f4cAe4618aD62622b39DbF", FAKE = "0xd8dA111111111111111111111111111111116045", MAX = "f".repeat(64), pad = (a) => a.slice(2).toLowerCase().padStart(64, "0");
const has = (b, f, re) => re.test(JSON.stringify(b[f] ?? ""));
const typed = (o) => JSON.stringify(o);
const DEAD = "0x000000000000000000000000000000000000dEaD", DAI = "0x6B175474E89094C44Da98b954EedeAC495271d0F", USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
const CASES = [
  // The example questions each intent's public schema carries.
  ["presign", "/simulate", { chain: "ethereum", transaction: `a call of deposit() with zero value on the WETH contract 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2 from ${DEAD} on Ethereum` }, (b) => b.success === true],
  ["presign", "/simulate", { chain: "ethereum", transaction: `a transfer of 1000000000000 USDC (${U}) from ${DEAD} to ${DEAD} on Ethereum` }, (b) => b.success === false],
  ["payee", "/address-poisoning", { chain: "ethereum", address: "0xD8DA6Bf200000000000000000000000000A96045", intended_address: V }, (b) => b.poisoned === true],
  ["payee", "/verify-destination", { chain: "ethereum", address: V, recipient: "vitalik.eth" }, (b) => b.verified === true],
  ["payee", "/verify-destination", { chain: "ethereum", address: DEAD, recipient: "vitalik.eth" }, (b) => b.verified === false],
  ["token", "/token-security", { chain: "ethereum", token: `DAI (${DAI})` }, (b) => b.can_freeze === false],
  ["token", "/token-security", { chain: "ethereum", token: `USDT (${USDT})` }, (b) => b.can_freeze === true],
  ["token", "/stablecoin-peg", { stablecoin: `DAI (${DAI}) on Ethereum`, chain: "Ethereum" }, (b) => b.stablecoin === "DAI" && Math.abs(b.price_usd - 1) < 0.01],
  ["token", "/stablecoin-peg", { stablecoin: "USDT", chain: "tron" }, (b, s) => s === 200 && has(b, "notes", /tron/)],
  ["presign", "/simulate", { chain: "ethereum", transaction: typed({ from: V, to: U, data: `0x095ea7b3${pad(P2)}${MAX}` }) }, (b) => b.success === true && has(b, "asset_changes", /unlimited USDC/)],
  ["presign", "/simulate", { chain: "base", transaction: `send 0.0001 ETH from ${V} to ${X}` }, (b) => b.success === true && has(b, "sender_net_changes", /-0.0001 ETH/)],
  ["presign", "/simulate", { chain: "ethereum", transaction: `transfer 900000000 USDC from ${V} to ${X}` }, (b) => b.success === false && /exceeds balance/.test(b.revert_reason)],
  ["presign", "/simulate", { chain: "ethereum", transaction: `from ${V} to 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2 function deposit() value 1 ETH` }, (b) => b.success && has(b, "sender_net_changes", /\+1 WETH/)],
  ["presign", "/simulate", { chain: "ethereum", transaction: `send 999999 ETH from ${V} to ${X}` }, (b) => b.success === false && /holds/.test(b.revert_reason)],
  ["presign", "/simulate", { chain: "arbitrum", transaction: `approve(${X}, 1000000) on 0xaf88d065e77c8cC2239327C5EDb3A432268e5831 from ${V}` }, (b) => b.success && has(b, "asset_changes", /spend 1 USDC/)],
  ["presign", "/simulate", { chain: "ethereum", query: "Simulate sending 1 ETH from vitalik.eth to " + X }, (b) => b.success && has(b, "asset_changes", /1 ETH moves from 0xd8dA/)],
  ["presign", "/simulate", { chain: "ethereum", transaction: "swap 1 ETH for USDC on Uniswap" }, (b, s) => s === 400],
  ["presign", "/simulate", { chain: "base", query: `Simulate swapping 0.0001 ETH for USDC from ${V} on base before I send it. Does it revert, and what leaves my wallet?` }, (b) => b.success === true && has(b, "sender_net_changes", /USDC/)],
  ["presign", "/simulate", { chain: "ethereum", transaction: `1.5 ETH to ${X}`, query: `If ${V} sent 1.5 ETH to ${X} on ethereum now, would it revert?` }, (b) => b.sender === V && b.success === true],
  ["presign", "/simulate", { chain: "ethereum", transaction: `send 1.5 ETH to ${X}` }, (b) => b.sender_assumed && /No sender was given/.test(b.answer)],
  ["presign", "/simulate", { chain: "solana", transaction: "x" }, (b, s) => s === 400],
  ["presign", "/signing-risk", { chain: "ethereum", payload: "A site asks me to sign this permit for unlimited USDC. Is it safe to sign?" }, (b) => b.recommendation === "reject"],
  ["presign", "/signing-risk", { chain: "ethereum", origin: "https://uniswap-claim.com", payload: typed({ primaryType: "Permit", domain: { name: "USD Coin", chainId: 1, verifyingContract: U }, message: { owner: V, spender: X, value: BigInt(`0x${MAX}`).toString(), deadline: "1999999999" } }) }, (b) => b.risk_level === "CRITICAL"],
  ["presign", "/signing-risk", { chain: "ethereum", origin: "app.uniswap.org", payload: typed({ from: V, to: U, data: `0x095ea7b3${pad(P2)}${"0".repeat(57)}5f5e100` }) }, (b) => b.risk_level === "LOW" && has(b, "grants", /"100"/)],
  ["presign", "/signing-risk", { chain: "ethereum", origin: "app.uniswap.org", payload: typed({ from: V, to: U, data: `0x095ea7b3${pad(P2)}${MAX}` }) }, (b) => b.risk_level === "MEDIUM"],
  ["presign", "/signing-risk", { chain: "ethereum", payload: typed({ from: V, to: U, data: `0x095ea7b3${pad(LAZARUS)}${MAX}` }) }, (b) => b.risk_level === "CRITICAL" && has(b, "signals", /LAZARUS/)],
  ["presign", "/signing-risk", { chain: "ethereum", origin: "opensea.io", payload: `opensea.io wants you to sign in with your Ethereum account:\n${V}\n\nWelcome\n\nURI: https://opensea.io\nNonce: 1` }, (b) => b.recommendation === "sign"],
  ["presign", "/signing-risk", { chain: "ethereum", origin: "evil.xyz", payload: `opensea.io wants you to sign in with your Ethereum account:\n${V}` }, (b) => b.risk_level === "CRITICAL"],
  ["presign", "/signing-risk", { chain: "ethereum", query: "uniswap-claim.com sent me this after I read opensea.io. Is it safe?", payload: "Welcome, this wants you to sign in to opensea.io" }, (b) => b.risk_level === "CRITICAL" && has(b, "signals", /imitates uniswap/)],
  ["presign", "/signing-risk", { chain: "ethereum", query: "Is this login safe?", payload: `opensea.io wants you to sign in with your Ethereum account:\n${V}\n\nURI: https://opensea.io\nNonce: 1` }, (b) => b.recommendation === "caution"],
  ["presign", "/signing-risk", { chain: "ethereum", payload: `0x${"ab".repeat(32)}` }, (b) => b.risk_level === "CRITICAL"],
  ["payee", "/verify-destination", { chain: "base", address: V, recipient: "vitalik.eth", asset: "USDC" }, (b) => b.verified === true && b.can_receive],
  ["payee", "/verify-destination", { chain: "ethereum", address: X, recipient: "vitalik.eth", asset: "USDC" }, (b) => b.verified === false && b.resolved_address === V],
  ["payee", "/verify-destination", { chain: "ethereum", address: U, recipient: U, asset: "USDC" }, (b) => b.verified === false && b.can_receive === false],
  ["payee", "/verify-destination", { chain: "ethereum", address: V, recipient: "Coinbase", asset: "ETH" }, (b) => b.verified === false && /Not verified/.test(b.answer)],
  ["payee", "/verify-destination", { chain: "ethereum", address: LAZARUS, recipient: LAZARUS, asset: "USDC" }, (b) => b.verified === false && has(b, "problems", /OFAC/)],
  ["payee", "/verify-destination", { chain: "ethereum", address: "0x9fb29aac15b9a4b7f17c3385939b007540f4d791", recipient: "0x9fb29aac15b9a4b7f17c3385939b007540f4d791" }, (b) => b.verified !== undefined],
  ["payee", "/address-poisoning", { chain: "ethereum", address: FAKE, intended_address: V }, (b) => b.poisoned === true && b.matched_address === V],
  ["payee", "/address-poisoning", { chain: "base", address: V, intended_address: "vitalik.eth" }, (b) => b.poisoned === false],
  ["payee", "/address-poisoning", { chain: "ethereum", address: X, intended_address: V }, (b) => b.poisoned === false && /Do not pay/.test(b.answer)],
  ["payee", "/address-poisoning", { chain: "ethereum", query: `Is 0xd8dA6BF2...a96045 in my history really the address I paid before, ${V}, or a look-alike?` }, (b) => b.address !== undefined],
  ["payee", "/address-risk", { chain: "ethereum", address: LAZARUS }, (b) => b.risk_level === "CRITICAL" && b.risk_score > 0.9],
  ["payee", "/address-risk", { chain: "ethereum", address: TORNADO }, (b) => /HIGH|CRITICAL/.test(b.risk_level)],
  ["payee", "/address-risk", { chain: "ethereum", address: V }, (b) => b.risk_level === "LOW"],
  ["payee", "/address-risk", { chain: "ethereum", address: U }, (b) => b.risk_level === "LOW"],
  ["payee", "/address-risk", { chain: "polygon", address: "0x7eade7000000000000000000000000000000beef" }, (b) => b.risk_level === "MEDIUM"],
  ["token", "/token-security", { chain: "base", token: UB }, (b) => b.can_freeze && b.can_mint && b.honeypot === false && b.risk_level === "LOW"],
  ["token", "/token-security", { chain: "ethereum", token: "USDT" }, (b) => b.can_freeze && b.can_mint && b.honeypot === false],
  ["token", "/token-security", { chain: "ethereum", token: "PEPE" }, (b) => !b.can_mint && b.honeypot === false && b.ownership_renounced],
  ["token", "/token-security", { chain: "ethereum", token: "0x5d96e995926846373ac09496d5632cc56eec347e" }, (b) => b.honeypot === true && b.risk_level === "CRITICAL"],
  ["token", "/token-security", { chain: "ethereum", token: "0x7d4c5d3dc462217110f2b0732ff5864b54ce9b99" }, (b) => b.risk_level === "CRITICAL" && has(b, "findings", /calls itself USDS/)],
  ["token", "/token-security", { chain: "ethereum", token: "0xD533a949740bb3306d119CC777fa900bA034cd52" }, (b) => b.risk_level === "MEDIUM" && b.can_mint && b.honeypot === false],
  ["payee", "/verify-destination", { chain: "ethereum", address: P2, recipient: "Circle USDC token contract", asset: "USDC" }, (b) => b.verified === false && b.resolved_address === U],
  ["token", "/token-security", { chain: "ethereum", token: "WETH" }, (b) => b.honeypot === false && !b.can_mint && b.risk_level === "LOW"],
  ["token", "/token-security", { chain: "bsc", token: "CAKE" }, (b) => b.honeypot === false],
  ["token", "/token-security", { chain: "polygon", token: "USDC" }, (b) => b.honeypot === false && b.can_freeze],
  ["token", "/token-security", { chain: "base", token: V }, (b, s) => s === 400],
  ["token", "/token-security", { chain: "ethereum", token: "MOONCAT" }, (b, s) => s === 400],
  ["token", "/stablecoin-peg", { stablecoin: "USDC" }, (b) => b.peg_status === "on_peg" && Math.abs(b.price_usd - 1) < 0.005],
  ["token", "/stablecoin-peg", { query: "Is Tether holding its dollar peg right now?" }, (b) => b.stablecoin === "USDT" && b.price_usd > 0.9],
  ["token", "/stablecoin-peg", { stablecoin: "EURC" }, (b) => b.peg_target_usd > 1 && Math.abs(b.deviation_bps) < 200],
  ["token", "/stablecoin-peg", { stablecoin: "BTC" }, (b, s) => s === 400],
];
const only = process.argv[2], list = CASES.filter((c) => !only || c[0] === only), times = [];
let bad = 0, next = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (next < list.length) {
    const [miner, path, params, check] = list[next++], t = Date.now();
    let status = 0, body = {};
    try { const r = await fetch(`${BASE[miner]}${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(28_000) }); status = r.status; body = await r.json(); } catch (e) { body = { error: e.message }; }
    const ms = Date.now() - t, ok = (() => { try { return (status === 200 || status === 400) && !!check(body, status); } catch { return false; } })();
    times.push(ms);
    if (!ok) { bad++; console.log(`WRONG ${path} ${JSON.stringify(params).slice(0, 140)}\n      ${status} ${JSON.stringify(body).slice(0, 500)}`); }
    else if (process.argv.includes("-v")) console.log(`ok    ${ms} ms ${path} ${String(body.answer).slice(0, 180)}`);
  }
}));
times.sort((a, b) => a - b);
console.log(`${list.length - bad} of ${list.length} right; median ${times[times.length >> 1]} ms, slowest ${times.at(-1)} ms`);
process.exitCode = bad ? 1 : 0;
