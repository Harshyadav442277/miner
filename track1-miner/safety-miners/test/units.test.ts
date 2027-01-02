import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeFunctionData, getAddress, parseAbi, serializeTransaction, type Address, type Hex } from "viem";
import { CHAINS, chainNamed, pickChain } from "../src/chains.js";
import { decodeCall, isBait, selectorsIn } from "../src/decode.js";
import { hostOf, judgeSite } from "../src/lists.js";
import { jsonIn, parseTx } from "../src/parse.js";
import { coinIn, status } from "../src/peg.js";
import { contactsIn, lookalike, shared } from "../src/poison.js";
import { resolveRecipient } from "../src/destination.js";
import { mildFreeze } from "../src/profile.js";
import { grade, type Facts } from "../src/risk.js";
import { revertReason } from "../src/rpc.js";
import { readAsk, worst } from "../src/signing.js";
import { changesIn } from "../src/simulate.js";
import { BadInput, MAX, addressesIn, amount, badChecksum, ensNameIn, truncatedIn } from "../src/text.js";
import { imitates } from "../src/token.js";
import { answer } from "../src/handler.js";

const E = CHAINS.ethereum, V = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045" as Address, X = "0x1111111111111111111111111111111111111112" as Address, USDC = E.tokens.find((t) => t.symbol === "USDC")!.address;
const abi = parseAbi(["function approve(address,uint256)", "function transfer(address,uint256)", "function multicall(bytes[])", "function setApprovalForAll(address,bool)"]);
const approve = encodeFunctionData({ abi, functionName: "approve", args: [X, MAX] });
const NOW = Date.UTC(2027, 0, 2);

test("a testnet or an unread network is never answered as another one", () => {
  assert.equal(chainNamed("Base Mainnet"), "base"); assert.equal(chainNamed("eip155:10"), "optimism"); assert.equal(chainNamed("base sepolia"), null);
  assert.deepEqual(pickChain("solana", ""), { refused: "solana" }); assert.ok("refused" in pickChain("", "simulate this on sepolia")); assert.ok("refused" in pickChain("", "is this token on Solana safe"));
  const c = pickChain("", "what happens"); assert.ok("chain" in c && c.assumed && c.chain.name === "ethereum");
  const b = pickChain("unknown", "send it on base"); assert.ok("chain" in b && b.chain.name === "base");
});
test("transactions are read from JSON, a wallet request, raw bytes, labels, calls and words", () => {
  const want = { from: V, to: USDC, data: approve };
  for (const text of [JSON.stringify({ from: V, to: USDC, data: approve, value: "0x0" }), JSON.stringify({ method: "eth_sendTransaction", params: [{ from: V, to: USDC, input: approve }] }), `from ${V} to ${USDC} data ${approve}`,
    `{"sender":"${V}","target":"${USDC}","function":"approve(address,uint256)","args":["${X}","${MAX}"]}`, `{"from":"${V}","to":"${USDC}","function":"approve(${X}, unlimited)"}`, `approve(${X}, max) on ${USDC} from ${V}`, `Simulate approve(address,uint256) with args ${X}, ${MAX} on contract ${USDC} from ${V}`, `approve unlimited USDC to ${X} from ${V}`]) {
    const t = parseTx(text, E);
    assert.deepEqual({ from: t.from, to: t.to, data: t.data }, want, text.slice(0, 80));
  }
  const raw = serializeTransaction({ chainId: 1, to: USDC, data: approve, value: 5n, type: "eip1559", maxFeePerGas: 1n }), t = parseTx(`${raw} from ${V}`, E);
  assert.deepEqual({ from: t.from, to: t.to, data: t.data, value: t.value }, { ...want, value: 5n });
  assert.equal(parseTx(serializeTransaction({ chainId: 1, to: X, value: 5n, type: "eip1559", maxFeePerGas: 1n }), E).value, 5n);
  assert.throws(() => parseTx(serializeTransaction({ chainId: 8453, to: X, value: 5n, type: "eip1559", maxFeePerGas: 1n }), E), /chain id 8453/);
});
test("the sender is found however the sentence is built", () => {
  for (const t of [`If ${V} sent 1.5 ETH to ${X} now, would it revert?`, `${V} wants to send 1.5 ETH to ${X}`, `Would it fail if ${V} sends 1.5 ETH to ${X}?`, `send 1.5 ETH to ${X} from ${V}`]) { const x = parseTx(t, E); assert.equal(x.from, V, t); assert.equal(x.to, X, t); }
  assert.equal(parseTx(`send 1.5 ETH to ${X}`, E).from, null);
});
test("amounts: whole coins, tokens' decimals, and wei are told apart", () => {
  assert.equal(parseTx(`send 1.5 ETH from ${V} to ${X}`, E).value, 15n * 10n ** 17n);
  assert.equal(parseTx(JSON.stringify({ from: V, to: X, value: "1000000000000000000" }), E).value, 10n ** 18n);
  assert.equal(parseTx(JSON.stringify({ from: V, to: X, value: "0.1" }), E).value, 10n ** 17n);
  assert.equal(parseTx(JSON.stringify({ from: V, to: X, value: 1e18 }), E).value, 10n ** 18n);
  const t = parseTx(`transfer 250 USDC from ${V} to ${X}`, E);
  assert.equal(t.to, USDC); assert.equal(decodeCall(t.to!, t.data).transfers[0]!.amount, 250_000_000n);
  assert.throws(() => parseTx(`send 5 FOO from ${V} to ${X}`, E), BadInput); assert.throws(() => parseTx("swap my ETH for USDC", E), /calldata/); assert.throws(() => parseTx("", E), BadInput);
  assert.throws(() => parseTx(JSON.stringify({ from: V, to: "0x123" }), E), /not an address/);
});
test("braces in text, and broken JSON, do not break the reader", () => {
  assert.deepEqual(jsonIn('use {this} then {"a":"}"} ok'), { a: "}" }); assert.equal(jsonIn("{".repeat(3000)), null); assert.equal(jsonIn("none"), null);
});
test("approvals inside a multicall are found", () => {
  const d = decodeCall(USDC, encodeFunctionData({ abi, functionName: "multicall", args: [[approve, encodeFunctionData({ abi, functionName: "setApprovalForAll", args: [X, true] })]] }));
  assert.equal(d.grants.length, 2); assert.ok(d.grants[0]!.unlimited); assert.equal(d.grants[1]!.type, "all NFTs");
  assert.ok(isBait("0x4e71d92d"), "claim()"); assert.equal(decodeCall(X, "0x12345678").name, null);
  assert.deepEqual([...selectorsIn("0x6340c10f19146300000000" as Hex)], ["0x40c10f19", "0x00000000"]);
});
test("revert reasons are decoded, and unknown errors are not guessed", () => {
  assert.equal(revertReason("0x08c379a00000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000000568656c6c6f000000000000000000000000000000000000000000000000000000", null), "hello");
  assert.match(revertReason(`0x4e487b71${"11".padStart(64, "0")}`, null), /overflow/); assert.match(revertReason("0xdeadbeef", null), /0xdeadbeef/); assert.equal(revertReason(null, "execution reverted"), "reverted without giving a reason");
});
test("event logs become changes, and Polygon's duplicate coin log is dropped", () => {
  const T = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" as Hex, p = (a: string): Hex => `0x${a.slice(2).toLowerCase().padStart(64, "0")}`, n = (x: bigint): Hex => `0x${x.toString(16).padStart(64, "0")}`;
  const c = changesIn([{ address: USDC, topics: [T, p(V), p(X)], data: n(1_500_000n) }, { address: "0x0000000000000000000000000000000000001010", topics: [T, p(V), p(X)], data: n(1n) }, { address: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", topics: [T, p(V), p(X)], data: n(10n ** 18n) }], E, new Map([[USDC.toLowerCase(), { symbol: "USDC", decimals: 6 }]]));
  assert.deepEqual(c.map((x) => `${x.amount} ${x.asset}`), ["1.5 USDC", "1 ETH"]);
});
test("signing: permits, orders, hashes, and sign-ins are told apart", () => {
  const permit = { primaryType: "Permit", domain: { name: "USD Coin", chainId: 1, verifyingContract: USDC }, message: { owner: V, spender: X, value: String(MAX), deadline: "99999999999" } };
  const a = readAsk(JSON.stringify(permit), E, NOW); assert.equal(a.kind, "typed data"); assert.ok(a.grants[0]!.unlimited); assert.equal(a.grants[0]!.to, X);
  const p2 = readAsk(JSON.stringify({ primaryType: "PermitSingle", domain: { chainId: 1 }, message: { details: { token: USDC, amount: String(2n ** 160n - 1n), expiration: "1" }, spender: X } }), E, NOW); assert.ok(p2.grants[0]!.unlimited);
  const order = { primaryType: "OrderComponents", domain: { chainId: 1 }, message: { offerer: V, offer: [{ itemType: 2, token: X }], consideration: [{ itemType: 0, endAmount: "1", recipient: X }] } };
  assert.equal(worst(readAsk(JSON.stringify(order), E, NOW).signals.map((s) => s.level)), "critical");
  order.message.consideration = [{ itemType: 0, endAmount: String(10n ** 18n), recipient: V }]; assert.ok(!readAsk(JSON.stringify(order), E, NOW).signals.some((s) => s.level === "critical"));
  assert.equal(readAsk(`0x${"ab".repeat(32)}`, E, NOW).kind, "raw hash"); assert.equal(worst(readAsk("Welcome! Sign to prove you own this wallet.", E, NOW).signals.map((s) => s.level)), "low");
  const login = `opensea.io wants you to sign in with your Ethereum account:\n${V}\n\nWelcome\n\nURI: https://opensea.io\nNonce: 1`; assert.deepEqual(readAsk(login, E, NOW).mentions, []); assert.equal(readAsk(login, E, NOW).signer, V);
  assert.equal(worst(readAsk(`opensea.io wants you to sign in with your Ethereum account:\n${V}`, E, NOW).signals.map((s) => s.level)), "medium"); assert.deepEqual(readAsk(`${login} and pay ${X}`, E, NOW).mentions, [X]);
  assert.equal(readAsk(approve, E, NOW).grants.length, 1); assert.ok(readAsk(approve, E, NOW).missing.length);
  const seed = readAsk("Enter your seed phrase to verify", E, NOW); assert.equal(seed.signals[0]!.level, "critical");
  assert.ok(readAsk(`approve 100 USDC to ${X}`, E, NOW).grants[0]!.amount === 100_000_000n);
});
test("sites: real, copied and unknown", () => {
  for (const s of ["https://app.uniswap.org/swap", "opensea.io"]) assert.equal(judgeSite(s)!.verdict, "real", s);
  for (const s of ["uniswap-claim.com", "app.uniswap.org.evil.xyz", "opensea.lo", "un1swap.org", "xn--unswap-l9a.org", "un\u0456swap.org", "metamask.app"]) assert.equal(judgeSite(s)!.verdict, "copy", s);
  for (const s of ["example.com", "mydapp.xyz", "basement.org"]) assert.equal(judgeSite(s)!.verdict, "unknown", s);
  assert.equal(judgeSite("web3nodes.network")!.verdict, "reported"); assert.equal(judgeSite(""), null);
});
test("look-alikes need both ends and a different middle", () => {
  const fake = getAddress(`0xd8da${"1".repeat(32)}6045`);
  assert.deepEqual(shared(V, fake), { head: 4, tail: 4 }); assert.ok(lookalike(fake, V)); assert.ok(!lookalike(V, V)); assert.ok(!lookalike(X, V));
  assert.deepEqual(truncatedIn("0xd8dA6BF2...a96045"), { head: "d8da6bf2", tail: "a96045" }); assert.equal(truncatedIn(V), null);
  const T = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" as Hex, p = (a: string): Hex => `0x${a.slice(2).toLowerCase().padStart(64, "0")}`, z = `0x${"0".repeat(64)}` as Hex, one = `0x${(5_000_000n).toString(16).padStart(64, "0")}` as Hex;
  const c = contactsIn([{ address: USDC, topics: [T, p(X), p(V)], data: one }, { address: USDC, topics: [T, p(X), p(fake)], data: z }], X, E);
  assert.equal(c.get(V.toLowerCase())!.sentTo, 1); assert.equal(c.get(fake.toLowerCase())!.zero, 1); assert.equal(c.get(fake.toLowerCase())!.real, 0);
});
test("risk grades follow the facts", () => {
  const f: Facts = { flags: [], unread: [], label: null, kind: "wallet", delegateFlagged: false, sent: 500, balance: 1n, sentAgo: { days: 365, sent: 100 }, upgradeable: null, name: null };
  assert.equal(grade(f, E).level, "low"); assert.equal(grade({ ...f, sent: 0, balance: 0n, sentAgo: null }, E).level, "medium"); assert.equal(grade({ ...f, flags: [{ severity: "critical", text: "listed" }] }, E).level, "critical");
  assert.equal(grade({ ...f, flags: [{ severity: "high", text: "mixer" }] }, E).level, "high"); assert.equal(grade({ ...f, unread: ["a", "b"] }, E).level, "medium");
});
test("an issuer's freeze means less on a contract than on a wallet", () => {
  const freeze = { severity: "critical" as const, text: "frozen", source: "x", issuer: true as const }, listed = { severity: "critical" as const, text: "listed", source: "y" };
  assert.ok(mildFreeze([freeze], "contract")); assert.ok(!mildFreeze([freeze], "wallet")); assert.ok(!mildFreeze([freeze], "delegated wallet")); assert.ok(!mildFreeze([freeze, listed], "contract")); assert.ok(!mildFreeze([], "contract"));
});
test("peg grades and coin names", () => {
  assert.equal(status(-26), "on_peg"); assert.equal(status(-94), "minor_deviation"); assert.equal(status(267), "depegged");
  assert.equal(coinIn("Is Tether stable?")!.symbol, "USDT"); assert.equal(coinIn(USDC)!.symbol, "USDC"); assert.equal(coinIn("USDe")!.symbol, "USDE"); assert.equal(coinIn("BTC"), null); assert.equal(coinIn(V), null);
});
test("a copied symbol is caught, spelled as it may be", () => {
  assert.equal(imitates(E, X, "USDC")!.symbol, "USDC"); assert.equal(imitates(E, X, "USD₮")!.symbol, "USDT"); assert.equal(imitates(E, USDC, "USDC"), null); assert.equal(imitates(E, X, "MYCOIN"), null);
});
test("a payload cannot hide what it does", () => {
  const t = (types: string[], message: object): string => JSON.stringify({ types: { Permit: types.map((name) => ({ name, type: "uint256" })) }, primaryType: "Permit", domain: { name: "X", chainId: 1, verifyingContract: USDC }, message });
  const level = (s: string): string => worst(readAsk(s, E, NOW).signals.map((x) => x.level));
  const trick = readAsk(t(["owner", "spender", "value", "deadline"], { spender: X, value: String(MAX), allowed: false }), E, NOW);
  assert.ok(trick.grants[0]!.unlimited); assert.ok(trick.signals.some((s) => s.level === "high"));
  assert.ok(readAsk(t(["holder", "spender", "allowed"], { spender: X, allowed: 1 }), E, NOW).grants[0]!.unlimited); assert.equal(readAsk(t(["holder", "spender", "allowed"], { spender: X, allowed: false }), E, NOW).grants.length, 0);
  assert.equal(level(t(["spender", "value"], { spender: X, value: "lots" })), "high");
  const many = encodeFunctionData({ abi, functionName: "multicall", args: [[...Array.from({ length: 300 }, () => encodeFunctionData({ abi, functionName: "transfer", args: [X, 0n] })), approve]] });
  assert.equal(level(JSON.stringify({ from: V, to: USDC, data: many })), "high");
  const late = encodeFunctionData({ abi, functionName: "multicall", args: [[...Array.from({ length: 50 }, () => encodeFunctionData({ abi, functionName: "transfer", args: [X, 0n] })), approve]] }); assert.equal(decodeCall(USDC, late).grants.length, 1);
  assert.throws(() => readAsk(JSON.stringify([{ from: V, to: X, value: "0x1" }, { from: V, to: USDC, data: approve }]), E, NOW), /more than one/); assert.throws(() => parseTx(JSON.stringify({ method: "wallet_sendCalls", params: [{ from: V, calls: [{ to: X }, { to: USDC, data: approve }] }] }), E), /more than one/);
  assert.throws(() => parseTx(`{"from":"${V}","to":"${X}","value":"0x1"} {"from":"${V}","to":"${USDC}","data":"${approve}"}`, E), /more than one/); assert.throws(() => parseTx(JSON.stringify({ from: V, to: X, value: "1", chainId: "0x2105" }), E), /chain id 8453/);
  assert.throws(() => parseTx(`{"from":"${V}","to":"${X}","value":"0x1"} {"note":1} {"sender":"${V}","target":"${USDC}","calldata":"${approve}"}`, E), /more than one/);
  const safe = parseAbi(["function execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes)", "function deposit()"]), zero = "0x0000000000000000000000000000000000000000" as Address;
  const exec = (value: bigint, data: Hex, op: number): Hex => encodeFunctionData({ abi: safe, functionName: "execTransaction", args: [X, value, data, op, 0n, 0n, 0n, zero, zero, "0x"] });
  assert.equal(decodeCall(V, exec(5n, "0x", 0)).transfers[0]!.amount, 5n); assert.equal(level(JSON.stringify({ from: V, to: V, data: exec(0n, "0x", 1) })), "critical");
  const dep = encodeFunctionData({ abi: safe, functionName: "deposit" }); assert.ok(decodeCall(E.wrapped, dep).understood); assert.ok(!decodeCall(X, dep).understood);
  const safeTx = (data: string, operation = 0): string => JSON.stringify({ primaryType: "SafeTx", domain: { chainId: 1, verifyingContract: V }, message: { to: USDC, value: "0", data, operation } });
  assert.equal(level(safeTx(many)), "high"); assert.equal(level(safeTx("0x12345678")), "medium"); assert.equal(level(safeTx("0x", 1)), "critical");
  assert.equal(judgeSite("https://app.uniswap.org@evil.xyz/")!.verdict, "hidden"); assert.equal(hostOf("https://evil.xyz\\@app.uniswap.org"), "evil.xyz"); assert.equal(judgeSite("https://evil.xyz\\@app.uniswap.org")!.verdict, "unknown");
});
test("a request in words holds one action, and a swap never hides an address", () => {
  const swap = `swap 1 ETH for USDC from ${V}`;
  assert.equal(parseTx(swap, E, true).to, E.v3!.router); assert.throws(() => parseTx(swap, E), /swap/);
  assert.throws(() => parseTx(`${swap} to ${X}`, E, true), /another address/); assert.throws(() => parseTx(`${swap} and then send 5 USDC to ${X}`, E, true), /more than one/); assert.throws(() => parseTx(`approve 5 USDC to ${X} and send 5 USDC to ${X}`, E), /more than one/);
  assert.equal(parseTx(`send 1 ETH from ${V} to ${X} for my swap`, E).value, 10n ** 18n);
  const a = readAsk(`${swap} to ${X}`, E, NOW); assert.ok(a.mentions.includes(X)); assert.notEqual(worst(a.signals.map((s) => s.level)), "low");
});
test("a token's contract is recognised, a person's address is not", async () => {
  for (const r of ["USDC token contract", "the official USDC contract address", "Circle's USDC token"]) assert.ok("address" in (await resolveRecipient(r, E))!, r);
  for (const r of ["Alice's USDC address", "USDC address", "my friend USDC contract", "Coinbase", ""]) assert.equal(await resolveRecipient(r, E), null, r);
  assert.equal(parseTx(`Simulate swapping 1 ETH for USDC from ${V} before I send it`, E, true).to, E.v3!.router);
  const padded = readAsk(`approve 1 USDC to ${X} ${"please ".repeat(400)} and approve unlimited USDC to ${V}`, E, NOW); assert.equal(worst(padded.signals.map((s) => s.level)), "high"); assert.ok(padded.mentions.includes(V));
  const odd = readAsk(JSON.stringify({ primaryType: "Agreement", domain: { chainId: 1 }, message: { owner: V, helper: X } }), E, NOW); assert.deepEqual(odd.mentions, [V, X]);
  const worthless = { primaryType: "OrderComponents", domain: { chainId: 1 }, message: { offerer: V, offer: [{ itemType: 2, token: USDC }], consideration: [{ itemType: 1, token: X, endAmount: String(10n ** 30n), recipient: V }] } }; assert.equal(worst(readAsk(JSON.stringify(worthless), E, NOW).signals.map((s) => s.level)), "high");
  for (const t of ["and after you approve it: unlimited USDC to", "once you send it. all USDC to", "and after you approve it unlimited USDC to", "once you send it all USDC to"]) assert.throws(() => parseTx(`send 1 USDC from ${V} to ${X} ${t} ${X}`, E), /more than one/, t);
  const from = (uri: string): string => `opensea.io wants you to sign in with your Ethereum account:\n${V}\n\nURI: ${uri}\nNonce: 1`; assert.equal(worst(readAsk(from("https://evil.xyz/login"), E, NOW).signals.map((s) => s.level)), "critical"); assert.equal(worst(readAsk(from("https://opensea.io@evil.xyz/"), E, NOW).signals.map((s) => s.level)), "critical"); assert.equal(worst(readAsk(from("https://opensea.io/login"), E, NOW).signals.map((s) => s.level)), "low");
  for (const t of ["after that swap USDC for ETH", "for the swap everything", "for a swap USDC to ETH"]) assert.throws(() => parseTx(`send 1 ETH from ${V} to ${X} ${t}`, E), /more than one/, t);
  assert.throws(() => parseTx(`send 1 ETH from ${V} to ${X} ${"x ".repeat(1_500)}`, E), /too long/);
  assert.throws(() => parseTx(`approve 100 USDC to ${X} and then swap all my ETH`, E), /more than one/); assert.equal(decodeCall(USDC, parseTx(`approve 100 USDC to ${X} for my swap`, E).data).grants[0]!.amount, 100_000_000n);
  assert.throws(() => readAsk(`approve unlimited USDC to ${X} and then swap it all, send 5 USDC to ${X}`, E, NOW), /more than one/); assert.throws(() => parseTx(`send 1 ETH from ${V} to ${X}, then swap my USDC`, E), /more than one/);
});
test("hostile text is read quickly", () => {
  const started = Date.now();
  for (const s of ["a(" + "address ".repeat(12_000) + "!)", "{".repeat(100_000), "approve ".repeat(12_000), "9".repeat(100_000), "data 0x" + "ab".repeat(50_000) + "g", "x".repeat(100_000) + " wants you", "a.".repeat(50_000), "send 1 ".repeat(14_000), "[" .repeat(50_000) + "1" + "]".repeat(50_000)]) {
    const t = Date.now(); try { readAsk(s, E, NOW); } catch (e) { assert.ok(e instanceof BadInput, String(e)); } try { parseTx(s, E); } catch (e) { assert.ok(e instanceof BadInput, String(e)); } judgeSite(s); ensNameIn(s.slice(0, 8_000));
    assert.ok(Date.now() - t < 700, `${s.slice(0, 20)} took ${Date.now() - t} ms`);
  }
  assert.ok(Date.now() - started < 4_000);
});
test("text helpers", () => {
  assert.equal(amount(1_234_567_891_000n, 6), "1,234,567.89"); assert.equal(amount(123n, 18), "0.000000000000000123"); assert.equal(amount(-15n * 10n ** 17n, 18), "-1.5"); assert.equal(amount(0n, 6), "0");
  assert.ok(badChecksum("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96046")); assert.ok(!badChecksum(V)); assert.ok(!badChecksum(V.toLowerCase())); assert.equal(addressesIn(`${V} ${V.toLowerCase()} ${approve}`).length, 1);
  assert.equal(ensNameIn("pay Vitalik.eth now"), "vitalik.eth"); assert.equal(ensNameIn("no name"), null);
});
test("a request that cannot be checked is refused, never guessed", async () => {
  assert.equal((await answer("/simulate", { chain: "solana", transaction: "x" })).status, 400); assert.equal((await answer("/simulate", { chain: "base" })).status, 400);
  assert.equal((await answer("/address-risk", { chain: "base", address: "0x123" })).status, 400); assert.equal((await answer("/stablecoin-peg", { stablecoin: "BTC" })).status, 400); assert.equal((await answer("/nope", {})).status, 404);
  const p = await answer("/address-poisoning", { chain: "base", address: getAddress(`0xd8da${"1".repeat(32)}6045`), intended_address: V }); assert.equal(p.body.poisoned, true);
});
