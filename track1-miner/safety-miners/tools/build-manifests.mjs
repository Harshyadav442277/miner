#!/usr/bin/env node
/** Writes manifests/*.yaml, one per miner, and checks each output field against the intent's live schema.   node tools/build-manifests.mjs */
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CHAINS = "ethereum, base, arbitrum, optimism, polygon or bsc", chain = ["chain", `Network: ${CHAINS}.`], query = ["query", "The question, word for word."];
const MINERS = [
  { file: "presign", slug: "livecert-presign", base: "https://presign-miner.vercel.app", name: "LiveCert PreSign: what a transaction would do, and whether to sign it",
    about: "Checks a transaction before it is signed. The unsigned transaction is run on the latest block of a public node with eth_simulateV1 and never sent: success or the decoded revert reason, each coin, token and NFT moved, permissions granted, and the sender's own balances read before and after. A signing request (transaction, EIP-712 permit, Permit2, marketplace order, Safe transaction, sign-in message or raw hash) is decoded into who could take what, and the spender and the asking site are checked. Six networks. No language model. What cannot be read is reported as unknown, never as safe.",
    endpoints: [
      { path: "/simulate", intent: "TRANSACTION_SIMULATION_GENERAL", required: [["transaction", "The unsigned transaction: JSON {from, to, data, value}, serialised bytes, a function call, or words such as \"send 1.5 ETH from 0x… to 0x…\"."], chain], optional: [query], fields: ["success", "revert_reason", "asset_changes", "summary"],
        about: "Example questions: \"Simulate this swap from 0x6872...de on base before I send it: does it revert, and what leaves my wallet?\". Runs an unsigned transaction on the latest block without sending it. Returns success, revert_reason, asset_changes, sender_net_changes, gas_used and block." },
      { path: "/signing-risk", intent: "TRANSACTION_SIGNING_RISK_GENERAL", required: [["payload", "What is to be signed: the transaction, EIP-712 typed data, message or hash, or the request in words."], chain], optional: [["origin", "The site or app asking for the signature."], query], fields: ["recommendation", "risk_level", "signals", "summary"],
        about: "Example questions: \"A site asks me to sign this permit for unlimited USDC. Is it safe to sign?\". Decodes what the signature allows, who gets that power and where the request comes from. Returns recommendation (sign, caution or reject), risk_level, signals and grants." },
    ] },
  { file: "payee", slug: "livecert-payee", base: "https://payeecheck-miner.vercel.app", name: "LiveCert PayeeCheck: is this the right address, and is it safe to pay",
    about: "Checks a crypto address before it is paid. Whether it belongs to the intended recipient (ENS read on chain, token and well-known contracts) and can receive the asset there, tried with a trial transfer that is never sent; whether it is a look-alike planted in the wallet's history; and how risky it is, from OFAC's listed wallets, the Chainalysis sanctions contract, Circle's and Tether's freeze lists, mixer contracts and public scam reports. Names every list read and every list that did not answer. Six networks. No language model.",
    endpoints: [
      { path: "/verify-destination", intent: "PAYMENT_DESTINATION_VERIFY_GENERAL", required: [["address", "The destination: a full 0x address or an ENS name."], ["recipient", "Who or what it should belong to: an ENS name, an address, or a contract such as \"USDC token contract\"."], chain], optional: [["asset", "Token symbol or contract to be sent; the network's own coin when absent."], query], fields: ["verified", "is_contract", "resolved_address", "summary"],
        about: "Example questions: \"Before I send 500 USDC on base, is 0x6872...de really the address of alice.eth, and can it receive it?\". Returns verified, is_contract, resolved_address, can_receive, problems and notes. A recipient nothing on chain can confirm is reported as not verified." },
      { path: "/address-poisoning", intent: "ADDRESS_POISONING_DETECTION_GENERAL", required: [["address", "The address to check."], chain], optional: [["intended_address", "The address it should be, or its ENS name."], ["wallet", "The wallet whose recent history to search (Ethereum, Arbitrum and Optimism)."], query], fields: ["poisoned", "matched_address", "signals", "summary"],
        about: "Example questions: \"Is 0xd8dA6BF2...a96045 in my history really the address I paid before, or a look-alike?\". Compares all 40 characters with the intended address, and searches the wallet's latest token transfers (about six days on Ethereum, one on Optimism, ten hours on Arbitrum) for zero-value and dust transfers that planted it. Returns poisoned, matched_address and signals." },
      { path: "/address-risk", intent: "BLOCKCHAIN_ADDRESS_RISK_GENERAL", required: [["address", "Wallet or contract address, or ENS name."], chain], optional: [query], fields: ["risk_level", "risk_score", "signals", "summary"],
        about: "Example questions: \"How risky is it to interact with 0x6872...de on ethereum?\". Sanctions, issuer freeze, mixer and scam lists, then the address's age, activity, code and upgradeability. Returns risk_level, risk_score (0 to 1), signals, lists_checked and lists_not_read." },
    ] },
  { file: "token", slug: "livecert-token", base: "https://tokenproof-miner.vercel.app", name: "LiveCert TokenProof: can this token be sold, and is this stablecoin on its peg",
    about: "Checks a token before it is bought or held. A fresh address buys it and sells it again inside a simulation of the latest block, which shows honeypots and measures the real buy and sell tax; the owner's powers to mint and to freeze holders are tried the same way; functions that pause trading, change the tax or replace the code are found in the contract; a copied symbol is matched to the real contract. For 15 stablecoins, the price from live Uniswap v3 quotes and Chainlink's feed on Ethereum, and the distance from the peg in basis points. Contract data only, no language model. Nothing is sent.",
    endpoints: [
      { path: "/token-security", intent: "TOKEN_SECURITY_VERIFY_GENERAL", required: [["token", "Token contract address, or the symbol of a well-known token."], chain], optional: [query], fields: ["can_freeze", "can_mint", "honeypot", "risk_level", "findings", "summary"],
        about: "Example questions: \"Is token 0x8335...913 on base a honeypot, and can its owner mint or freeze balances?\". Returns honeypot, can_mint, can_freeze, risk_level, findings, buy_tax_percent, sell_tax_percent, owner and proxy." },
      { path: "/stablecoin-peg", intent: "STABLECOIN_PEG_VERIFY_GENERAL", required: [["stablecoin", "Symbol or contract: USDC, USDT, DAI, USDS, USDe, PYUSD, GHO, crvUSD, FRAX, TUSD, LUSD, RLUSD, FDUSD, USDP or EURC."]], optional: [chain, query], fields: ["price_usd", "deviation_bps", "peg_status", "summary"],
        about: "Example questions: \"Is USDC holding its dollar peg right now, and how far off is it?\". Returns price_usd, deviation_bps, peg_status (on_peg, minor_deviation or depegged) and each source's own price and time. EURC is measured against the euro." },
    ] },
];
const q = (s) => JSON.stringify(s), out = join(dirname(fileURLToPath(import.meta.url)), "..", "manifests");
mkdirSync(out, { recursive: true });
const schema = new Map(await Promise.all(MINERS.flatMap((m) => m.endpoints).map(async (e) => {
  const r = await fetch(`https://devnode.telegraphprotocol.com/engine/v1/intents/${e.intent}`), j = await r.json();
  const live = { fields: j.response.fields.map((f) => [f.name, f.type]), params: j.request.params.map((p) => p.name) };
  const missing = live.fields.map(([n]) => n).filter((n) => !e.fields.includes(n)), unknown = e.fields.filter((n) => !live.fields.some(([x]) => x === n)), names = [...e.required, ...e.optional].map(([n]) => n), unfilled = live.params.filter((p) => !names.includes(p) && p !== "source");
  if (missing.length || unknown.length || unfilled.length) throw new Error(`${e.intent}: missing ${missing}, unknown ${unknown}, parameters not taken ${unfilled}`);
  return [e.intent, live];
})));
const TYPE = { bool: "boolean", number: "number", list: "array" };
for (const m of MINERS) {
  const params = (rows, intent) => rows.map(([n, d]) => `          - name: ${n}\n            type: string\n            intents: [${intent}]\n            description: ${q(d)}`).join("\n");
  const fields = new Map(m.endpoints.flatMap((e) => schema.get(e.intent).fields).map(([n, t]) => [n, TYPE[t] ?? "string"]));
  const inputs = new Map(m.endpoints.flatMap((e) => [...e.required, ...e.optional]));
  const yaml = `version: "1"
kind: miner
slug: ${m.slug}
protocol: generic
name: ${q(m.name)}
description: ${q(m.about)}
base_url: ${m.base}

endpoints:
${m.endpoints.map((e) => `  - path: ${e.path}
    external_path: ${e.path}
    method: GET
    intents: [${e.intent}]
    description: ${q(e.about)}
    params:
      query:
        required:
${params(e.required, e.intent)}
        optional:
${params(e.optional, e.intent)}`).join("\n")}

semantics:
  signal_mapping:
    label_field: answer
    reason_field: summary
  supported_intents:
${m.endpoints.map((e) => `    - ${e.intent}`).join("\n")}

intent_mapping:
${m.endpoints.map((e) => `  ${e.intent}:
    endpoint: ${e.path}
    input:
${schema.get(e.intent).params.filter((p) => p !== "source").map((p) => `      ${p}: { from: ${p} }`).join("\n")}
    output:
${e.fields.map((f) => `      ${f}: { path: ${f} }`).join("\n")}`).join("\n")}

input_schema:
  type: object
  properties:
${[...inputs].map(([n, d]) => `    ${n}: { type: string, description: ${q(d)} }`).join("\n")}

output_schema:
  type: object
  properties:
    answer: { type: string }
${[...fields].map(([n, t]) => `    ${n}: { type: [${t}, "null"] }`).join("\n")}

errors:
  message_path: answer
  code_path: error

docs:
  website: ${m.base}
  repository: https://github.com/Harshyadav442277/miner/tree/safety-miners/track1-miner/safety-miners

auth:
  type: none

rate_limit_per_sec: 5
cache_ttl_sec: 15
circuit_threshold: 5
circuit_cooldown_seconds: 30
`;
  writeFileSync(join(out, `${m.file}.yaml`), yaml);
  console.log(`${m.file}.yaml  ${m.slug}  ${m.endpoints.length} intents  sha256 0x${createHash("sha256").update(yaml).digest("hex")}`);
}
