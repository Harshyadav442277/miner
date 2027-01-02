/** TRANSACTION_SIGNING_RISK: is it safe to sign this? Reads what the signature would allow, who would get that power, and where the request came from. */
import { getAddress, type Address } from "viem";
import { CHAINS, tokenByAddress, tokenBySymbol, type Chain } from "./chains.js";
import { decodeCall, isBait, type Decoded, type Grant } from "./decode.js";
import { hostOf, judgeSite, knownContract, siteOf } from "./lists.js";
import { jsonIn, parseTx, type Tx } from "./parse.js";
import { FREEZE_NOTE, listings, mildFreeze, shape, type Listing, type Shape } from "./profile.js";
import { meta, simulateTx, type Simulation } from "./simulate.js";
import { BadInput, MAX, Several, TooLong, addressesIn, amount, capital, list, same, unlimited } from "./text.js";

export type Level = "low" | "medium" | "high" | "critical";
const RANK: Level[] = ["low", "medium", "high", "critical"];
export const worst = (levels: Level[]): Level => RANK[Math.max(0, ...levels.map((l) => RANK.indexOf(l)))]!;
export interface Signal { level: Level; text: string }
/** What is being signed, whatever form it came in. `what` completes "This is …". */
export interface Ask {
  kind: "transaction" | "typed data" | "message" | "raw hash" | "described"; what: string; grants: Grant[]; transfers: Array<{ token: Address | null; to: Address; amount: bigint | null }>;
  signals: Signal[]; tx: Tx | null; chainId: number | null; missing: string[];
  /** A single transfer, which is meant to send something away for nothing in return. */
  plainTransfer: boolean;
  /** Addresses the text names; they are looked up whatever the text says about them. */
  mentions: Address[];
  /** The account a sign-in message is for. */
  signer: Address | null;
}
const ask = (kind: Ask["kind"], what: string, more: Partial<Ask> = {}): Ask => ({ kind, what, grants: [], transfers: [], signals: [], tx: null, chainId: null, missing: [], plainTransfer: false, mentions: [], signer: null, ...more });
const big = (v: unknown): bigint | null => { try { return v === undefined || v === null || v === "" ? null : BigInt(v as any); } catch { return null; } };
const at = (v: unknown): Address | null => (typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v) ? getAddress(v.toLowerCase()) : null);
const ZERO = "0x0000000000000000000000000000000000000000";

/** What calldata's own shape says against it. Every path that reads calldata goes through here. Pure. */
function callSignals(call: Decoded, value: bigint): Signal[] {
  const out: Signal[] = [];
  if (isBait(call.selector)) out.push(value > 0n ? { level: "critical", text: `it is named "${call.name}" yet sends ${amount(value, 18)} coins away: a claim does not ask you to pay` } : { level: "medium", text: `"${call.name}" is a name drainer contracts often use` });
  else if (call.selector && !call.name) out.push({ level: "medium", text: `the function ${call.selector} is not one this service can name` });
  else if (!call.understood) out.push({ level: "medium", text: `what "${call.name}" does to your assets cannot be told from the payload alone` });
  if (call.truncated) out.push({ level: "high", text: "it packs more calls than were read, so some of what it does is unknown" });
  if (call.delegated) out.push({ level: "critical", text: `it is a delegate call: the code at ${call.delegated} would run as the Safe itself and could take everything in it` });
  return out;
}

/** How long the permission lasts, from a deadline in seconds. */
function lasting(seconds: bigint | null, now: number): Signal | null {
  if (seconds === null || seconds === 0n) return null;
  const days = (Number(seconds > 10n ** 12n ? 10n ** 12n : seconds) - now / 1000) / 86_400;
  if (days < 0) return { level: "low", text: "its deadline has already passed, so it would be refused" };
  return days > 365 ? { level: "medium", text: `it stays usable for ${days > 36_500 ? "ever" : `${Math.round(days / 365)} years`}` } : days > 31 ? { level: "medium", text: `it stays usable for ${Math.round(days)} days` } : null;
}

/** EIP-712 typed data: permits, Permit2, NFT orders, direct transfer authorisations, Safe transactions. Pure. */
export function readTyped(j: any, now: number): Ask {
  const d = j.domain ?? {}, m = j.message ?? j.value ?? {}, type = String(j.primaryType ?? Object.keys(j.types ?? {}).find((t) => t !== "EIP712Domain") ?? "unknown");
  const verifying = at(d.verifyingContract), chainId = big(d.chainId), name = String(d.name ?? "").slice(0, 40);
  const out = ask("typed data", `a ${type} signature${name ? ` for ${name}` : ""}`, { chainId: chainId === null ? null : Number(chainId) });
  const give = (token: Address | null, to: Address | null, n: bigint | null): void => { if (token && to && n !== 0n) out.grants.push({ type: "allowance", to, token, amount: n, unlimited: n === null || unlimited(n) }); };
  const until = (v: unknown): void => { const s = lasting(big(v), now); if (s) out.signals.push(s); };
  if (type === "Permit") {
    out.what = `an off-chain approval (permit) for ${name || "a token"}`;
    // Two kinds of permit share this name. The declared fields decide which it is, as they do for the contract; a field that is shown and not declared is a trick.
    const fields = Array.isArray(j.types?.[type]) ? new Set((j.types[type] as Array<{ name?: unknown }>).map((f) => String(f?.name))) : null, has = (k: string): boolean => (fields ? fields.has(k) : k in m);
    const extra = fields ? Object.keys(m).filter((k) => !fields.has(k)) : [], no = (v: unknown): boolean => v === false || v === 0 || /^(?:false|0|0x0+)$/i.test(String(v));
    const daiStyle = has("allowed"), n = daiStyle ? (no(m.allowed) ? 0n : MAX) : big(m.value ?? m.amount);
    if (extra.length) out.signals.push({ level: "high", text: `it shows fields its type does not declare (${extra.slice(0, 3).join(", ").slice(0, 80)}), which the contract would ignore` });
    if (daiStyle && has("value")) out.signals.push({ level: "high", text: "it mixes the fields of two kinds of permit, so what it allows cannot be trusted" });
    if (n === null || !at(m.spender)) out.signals.push({ level: "high", text: "its amount or spender cannot be read, so treat it as unlimited" });
    give(verifying, at(m.spender), n);
    until(m.deadline ?? m.expiry);
    if (!verifying) out.missing.push("the token contract (domain.verifyingContract)");
  } else if (/^Permit(?:Single|Batch)$/.test(type)) {
    out.what = "a Permit2 approval";
    for (const x of ([] as any[]).concat(m.details ?? [])) { give(at(x.token), at(m.spender), big(x.amount)); until(x.expiration); }
  } else if (/^Permit(?:Batch)?(?:Witness)?TransferFrom$/.test(type)) {
    out.what = "a Permit2 transfer authorisation: the spender can take the tokens with this signature alone";
    for (const x of ([] as any[]).concat(m.permitted ?? [])) give(at(x.token), at(m.spender), big(x.amount));
    until(m.deadline);
  } else if (/^(?:TransferWithAuthorization|ReceiveWithAuthorization)$/.test(type)) {
    const to = at(m.to);
    out.what = "a signed token transfer: whoever holds the signature can make it happen";
    if (to) out.transfers.push({ token: verifying, to, amount: big(m.value) });
    until(m.validBefore);
  } else if (type === "OrderComponents" || type === "BulkOrder" || /^Order$/.test(type)) {
    // What comes back is counted only in coins whose worth is plain: the network's own, its wrapped form, and dollar or euro coins.
    const payment = (c: any): "real" | "tiny" | "unclear" => {
      const n = [big(c.startAmount), big(c.endAmount)].filter((x): x is bigint => x !== null).reduce<bigint | null>((m, x) => (m === null || x < m ? x : m), null), x = at(c.token);
      const t = Number(c.itemType ?? 0) === 0 ? { symbol: "ETH", decimals: 18 } : x ? Object.values(CHAINS).map((k) => tokenByAddress(k, x)).find((k) => !!k) : null;
      if (n === null || !t || !/^(?:W?(?:ETH|BNB|POL)|.*USD.*|DAI|GHO|FRAX|EURC)$/.test(t.symbol)) return "unclear";
      return n * 1_000n >= 10n ** BigInt(t.decimals) * (/^W?(?:ETH|BNB|POL)$/.test(t.symbol) ? 1n : 1_000n) ? "real" : "tiny";
    };
    out.signals.push({ level: "medium", text: "once signed, anyone can complete it and take what it offers, at the price it states" });
    const offer = ([] as any[]).concat(m.offer ?? []), want = ([] as any[]).concat(m.consideration ?? []), me = at(m.offerer) ?? at(m.trader) ?? at(m.maker);
    out.what = `a marketplace order that sells ${offer.length || "your"} item${offer.length === 1 ? "" : "s"}`;
    if (type === "OrderComponents" && offer.length) {
      const back = want.filter((c) => me && at(c.recipient) && same(at(c.recipient)!, me)).map(payment);
      if (!back.length) out.signals.push({ level: "critical", text: "the order gives your items away: no payment in it comes to you" });
      else if (!back.includes("real")) out.signals.push(back.includes("unclear") ? { level: "high", text: "what the order pays you is in a token whose worth could not be confirmed" } : { level: "critical", text: "the order sells your items for almost nothing" });
    } else out.signals.push({ level: "high", text: "a marketplace order can sell several items at once, and its price could not be confirmed from this payload" });
  } else if (type === "SafeTx") {
    const to = at(m.to);
    if (to) {
      const inner = decodeCall(to, /^0x[0-9a-fA-F]*$/.test(String(m.data)) ? m.data : "0x");
      out.what = `approval of a Safe transaction that calls ${inner.name ?? inner.selector ?? "no function"} on ${to}`;
      out.grants.push(...inner.grants); out.transfers.push(...inner.transfers.map((t) => ({ token: t.token, to: t.to, amount: t.amount })));
      out.signals.push(...callSignals(inner, big(m.value) ?? 0n));
      if (!/^0x(?:[0-9a-fA-F]{2})*$/.test(String(m.data ?? "0x"))) out.signals.push({ level: "high", text: "its calldata cannot be read" });
      if ((big(m.value) ?? 0n) > 0n) out.transfers.push({ token: null, to, amount: big(m.value) });
      if (big(m.operation ?? 0) !== 0n) out.signals.push({ level: "critical", text: "it is a delegate call: the target's code would run as the Safe itself and could take everything in it" });
    }
  } else if (/authorization/i.test(type) && at(m.address)) out.signals.push({ level: "critical", text: `it lets the code at ${at(m.address)} act as your whole wallet (EIP-7702)` });
  else if (/mail|login|auth|message|vote|ballot|delegation/i.test(type) && !addressesIn(JSON.stringify(m)).length) out.what = `a ${type} signature that names no token or spender`;
  else out.signals.push({ level: "medium", text: `"${type}" is not a signature type this service can interpret, so what it allows is not known` });
  if (!chainId) out.signals.push({ level: "medium", text: "the typed data names no chain, so the signature could be replayed on another one" });
  return out;
}

const SIWE = /(?<![^\s"'`])([^\s"'`]{1,200}) wants you to sign in with your Ethereum account/i;
const LIMITLESS = /\b(?:unlimited|infinite|infinity|max(?:imum)?(?:\s+(?:amount|allowance))?|uint256[\s_.-]?max|2\^?\*{0,2}256)\b/i;

/** A personal_sign message, a raw hash, or a request described in words. Pure. */
export function readText(text: string, chain: Chain): Ask {
  const t = text.trim().slice(0, 5_000);
  if (/^["'`]?0x[0-9a-fA-F]{64}["'`]?$/.test(t) || (/\b(?:eth_sign|raw hash|blind sign)/i.test(t) && /0x[0-9a-fA-F]{64}(?![0-9a-fA-F])/.test(t))) {
    return ask("raw hash", "a bare 32-byte hash", { signals: [{ level: "critical", text: "it is a raw hash (eth_sign): it can stand for any transaction, and nothing shows what it authorises" }] });
  }
  if (/\b(?:seed phrase|recovery phrase|secret phrase|mnemonic|private key|12 words|24 words)\b/i.test(t) && !/\bnever\b/i.test(t)) return ask("message", "a request that mentions your seed phrase or private key", { signals: [{ level: "critical", text: "no real site or signature ever needs a seed phrase or private key" }] });
  const siwe = t.match(SIWE);
  if (siwe) return ask("message", `a Sign-In with Ethereum message for ${hostOf(siwe[1]!)}`);
  const addresses = addressesIn(t);
  if (/\bset\s?approval\s?for\s?all\b/i.test(t)) {
    const to = addresses.at(-1) ?? null, token = addresses.length > 1 ? addresses[0]! : ZERO;
    return ask("described", "permission over every NFT in a collection (setApprovalForAll)", to ? { grants: [{ type: "all NFTs", to, token: token as Address, amount: null, unlimited: true }] } : { missing: ["the operator address"], signals: [{ level: "high", text: "the operator can take every NFT of that collection, now and later" }] });
  }
  if (/\b(?:permit|approv\w*|allowance|spending cap|spend)\b/i.test(t)) {
    const endless = LIMITLESS.test(t), sym = t.match(/\b(USDC|USDT|DAI|WETH|WBTC|USDE|PYUSD|USDS|LINK|UNI|AAVE|STETH|ARB|OP|PEPE|SHIB)\b/i)?.[1], token = sym ? tokenBySymbol(chain, sym) : null;
    const n = t.match(/(\d[\d,]*(?:\.\d+)?)\s*\$?(?:USDC|USDT|DAI|WETH|WBTC|USDE|PYUSD|USDS|LINK|UNI|AAVE|STETH|ARB|OP|PEPE|SHIB)\b/i)?.[1];
    const spender = addresses.find((a) => !token || !same(a, token.address)) ?? null;
    const what = `${/\bpermit\b/i.test(t) ? "an off-chain approval (permit)" : "an approval"} to spend ${endless ? "unlimited " : n ? `${n} ` : ""}${sym?.toUpperCase() ?? "a token"}`;
    const raw = n && token && !endless ? BigInt(Math.round(Number(n.replace(/,/g, "")) * 1e6)) * 10n ** BigInt(token.decimals) / 10n ** 6n : null;
    return ask("described", what, {
      ...(spender ? { grants: [{ type: "allowance" as const, to: spender, token: token?.address ?? (ZERO as Address), amount: endless ? MAX : raw, unlimited: endless }] } : {}),
      signals: spender ? [] : [{ level: "high", text: endless ? "whoever holds it can take the whole balance, now and later, without asking again" : "the spender is not shown, so nobody can say who would be able to take the tokens" }],
      missing: spender ? [] : ["the spender address"],
    });
  }
  const dangerous = t.match(/\b(claim|airdrop|reward|refund|verify your wallet|validate|synchroni[sz]e|migrat\w+|security update|unlock)\b/i)?.[0];
  if (dangerous && /\b(?:sign|site|wallet)\b/i.test(t) && /\b(?:asks?|wants?|told|sent|prompt)/i.test(t)) return ask("described", "a request described in words, without the payload", { missing: ["the exact payload from the wallet window"], signals: [{ level: "high", text: `"${dangerous}" requests are the usual cover for drainers, and the payload itself was not given` }] });
  if (addresses.length || /0x[0-9a-fA-F]{8,}/.test(t)) return ask("message", "a text that contains addresses or hex data", { signals: [{ level: "medium", text: "the text names an address or hex data whose meaning it does not explain" }] });
  return ask("message", "a plain text message", { signals: [{ level: "low", text: "a readable text signature moves no funds and approves nothing by itself; it can only prove who you are to the site" }] });
}

/** The request as read: typed data, then a transaction, then text. Pure. */
export function readAsk(payload: string, chain: Chain, now: number): Ask {
  const j = jsonIn(payload);
  const typed = j && !Array.isArray(j) && (j.domain || j.primaryType || j.types) ? j : Array.isArray(j) && typeof j[1] === "string" ? jsonIn(j[1]) : Array.isArray(j?.params) && typeof j.params[1] === "string" ? jsonIn(j.params[1]) : null;
  if (typed && (typed.domain || typed.primaryType)) {
    // Every address in it is looked up, whatever field it sits in and whoever it is said to be.
    return { ...readTyped(typed, now), mentions: addressesIn(JSON.stringify([typed.domain ?? {}, typed.message ?? {}, typed.value ?? {}])) };
  }
  let tx: Tx | null = null, long = false;
  try { tx = parseTx(payload, chain); } catch (e) { if (!(e instanceof BadInput) || e instanceof Several || j) throw e; long = e instanceof TooLong; }
  if (tx && (tx.data !== "0x" || tx.value > 0n)) {
    const call = decodeCall(tx.to ?? (ZERO as Address), tx.data);
    const out = ask("transaction", !tx.to ? (/^0x60/.test(tx.data) ? "a transaction that creates a contract" : `a call to ${call.name ?? `an unnamed function (${call.selector})`}`) : tx.data === "0x" ? `a payment of ${amount(tx.value, 18)} ${chain.native} to ${tx.to}` : `a transaction calling ${call.name ?? `an unnamed function (${call.selector})`} on ${tx.to}`, { tx, grants: call.grants });
    out.transfers = [...call.transfers.map((t) => ({ token: t.token as Address | null, to: t.to, amount: t.amount as bigint | null })), ...(tx.value > 0n && tx.to ? [{ token: null, to: tx.to, amount: tx.value }] : [])];
    if (!tx.to && !/^0x60/.test(tx.data)) out.missing.push("the contract it is sent to");
    out.signals.push(...callSignals(call, tx.value));
    out.plainTransfer = tx.data === "0x" || /^(?:transfer|transferFrom|safeTransferFrom|safeBatchTransferFrom)$/.test(call.name ?? "");
    out.mentions = addressesIn(payload);
    return out;
  }
  const out = readText(payload, chain);
  if (long || payload.length > 5_000) out.signals.push({ level: payload.length > 5_000 || /approv|permit|allow|transfer|send|swap|pay|claim|unlimited|delegat|seed|phrase|private key/i.test(payload) ? "high" : "medium", text: "it is too long to have been read whole" });
  if (!SIWE.test(payload.slice(0, 5_000))) return { ...out, mentions: addressesIn(payload) };
  // In a well-formed sign-in (EIP-4361) the address alone on the second line is the signer's own. It is still looked up, and any other address still counts.
  const strict = payload.trim().match(/^[^\s]{1,200} wants you to sign in with your Ethereum account:\r?\n(0x[0-9a-fA-F]{40})\r?\n/), whole = strict && /^URI: \S+/m.test(payload) && /^Nonce: \S+/m.test(payload);
  if (!whole) return { ...out, mentions: addressesIn(payload), signals: [...out.signals, { level: "medium", text: "it is not a complete sign-in message, which states its site, address, URI and nonce" }] };
  // The site on the first line and the one in the URI must be the same, or the message says one thing and serves another.
  const named = siteOf(strict![0]!.split(" ")[0]!), uris = [...payload.matchAll(/^URI: (\S+)/gm)].map((m) => siteOf(m[1]!)), uri = uris.length === 1 ? uris[0] : null;
  if (!named || named.hidden || !uri || uri.hidden) out.signals.push({ level: "critical", text: "the site it names is not a plain web address, or is given more than once" });
  else if (uri.host !== named.host) out.signals.push({ level: "critical", text: `it says it is for ${named.host} but its URI is ${uri.host}` });
  return { ...out, signer: addressesIn(strict![1]!)[0]!, mentions: addressesIn(payload.replace(strict![1]!, " ")) };
}

/** The values the intent's schema allows (read 2 January 2027). */
const RECOMMEND: Record<Level, string> = { low: "sign", medium: "caution", high: "reject", critical: "reject" };

export async function signingRisk(payload: string, chain: Chain, origin: string, named: string[] = []): Promise<Record<string, unknown>> {
  const a = readAsk(payload, chain, Date.now()), signals = [...a.signals];
  const site = judgeSite(origin), siwe = payload.slice(0, 5_000).match(SIWE)?.[1];
  if (site?.verdict === "reported") signals.push({ level: "critical", text: `${site.host} is on MyEtherWallet's list of phishing sites` });
  if (site?.verdict === "hidden") signals.push({ level: "critical", text: `its web address puts a false name before an @; the real site is ${site.host}` });
  if (site?.verdict === "copy") signals.push({ level: "critical", text: site.of ? `${site.host} imitates ${site.of} and is not that site` : `${site.host} uses look-alike letters` });
  if (site?.verdict === "unknown") signals.push({ level: "medium", text: `${site.host} is not a site this service knows` });
  if (siwe && site && hostOf(siwe) !== site.host) signals.push({ level: "critical", text: `the sign-in is for ${hostOf(siwe)} but ${site.host} is asking: that is how a login is stolen` });
  const others = named.map(judgeSite).filter((x) => !!x && x.host !== site?.host).map((x) => x!);
  for (const x of others.filter((o) => o.verdict !== "real" && o.verdict !== "unknown").slice(0, 3)) signals.push({ level: "critical", text: `it involves ${x.host}, ${x.verdict === "reported" ? "a reported phishing site" : x.of ? `which imitates ${x.of}` : "a disguised web address"}` });
  const strange = others.find((o) => o.verdict === "unknown" && o.host.includes("."));
  if (strange && !site) signals.push({ level: "medium", text: `${strange.host} is not a site this service knows` });
  if (siwe && !site) signals.push({ level: "medium", text: `the site asking was not given, so check that it is really ${hostOf(siwe)}` });
  if (siwe) { const own = judgeSite(siwe); if (own && own.verdict !== "real" && own.verdict !== "unknown") signals.push({ level: "critical", text: `the site it names, ${own.host}, is a copied, disguised or reported one` }); }
  if (a.chainId !== null && a.chainId !== chain.id) signals.push({ level: "high", text: `the typed data is for chain id ${a.chainId}, not ${chain.label} (${chain.id})` });

  // What a trial run shows is added to what the payload says, so an approval made deep inside another contract is graded too.
  const sim: Simulation | null = a.tx?.from ? await simulateTx(a.tx, chain).catch(() => null) : null;
  if (a.tx?.from && !sim) signals.push({ level: "medium", text: "a trial run was not possible just now" });
  for (const c of sim?.changes ?? []) {
    if (!same(c.from, sim!.from)) continue;
    if (c.kind === "approval" && c.token && c.amount !== "0" && c.amount !== "none" && !a.grants.some((g) => same(g.to, c.to) && same(g.token, c.token!))) a.grants.push({ type: c.amount === "all" ? "all NFTs" : "allowance", to: c.to, token: c.token, amount: c.raw, unlimited: !!c.unlimited });
    if (c.kind === "transfer" && c.raw === null && !a.transfers.some((t) => same(t.to, c.to))) a.transfers.push({ token: c.token, to: c.to, amount: 1n });
  }
  const explained = [...a.grants.flatMap((g) => [g.to, g.token]), ...a.transfers.flatMap((t) => [t.to, t.token]), a.tx?.to, a.tx?.from].filter((x): x is Address => !!x);
  // Typed data shows what its addresses are for by the fields they sit in, so there they are only looked up.
  const unexplained = a.kind === "typed data" ? [] : a.mentions.filter((x) => !explained.some((u) => same(u, x)) && !knownContract(x, chain.name) && !tokenByAddress(chain, x));
  if (unexplained.length > 6) signals.push({ level: "high", text: `it names ${unexplained.length} addresses it does not explain, more than were checked` });
  // Explained or not, every address named is looked up, apart from the sender's own and the listed contracts.
  const looked = a.mentions.filter((x) => !(a.tx?.from && same(x, a.tx.from)) && !knownContract(x, chain.name) && !tokenByAddress(chain, x)), foreign = [...a.grants.map((g) => g.token), ...a.transfers.map((t) => t.token)].filter((t): t is Address => !!t && t !== ZERO && !tokenByAddress(chain, t));
  const parties = [...new Map([...a.grants.map((g) => g.to), ...a.transfers.map((t) => t.to), ...(a.tx?.to ? [a.tx.to] : []), ...looked, ...foreign, ...(a.signer ? [a.signer] : [])].map((x) => [x.toLowerCase(), x])).values()].slice(0, 12);
  const tokens = [...new Set([...a.grants.map((g) => g.token), ...a.transfers.map((t) => t.token)].filter((t): t is Address => !!t && t !== ZERO))].slice(0, 5);
  const [facts, metas] = await Promise.all([
    Promise.all(parties.map(async (p): Promise<[string, Listing, Shape]> => { const [l, s] = await Promise.all([listings(chain, p), shape(chain, p)]); return [p.toLowerCase(), l, s]; })),
    Promise.all(tokens.map(async (t): Promise<[string, string, number]> => { const m = tokenByAddress(chain, t) ?? (await meta(chain, t).catch(() => null)); return [t.toLowerCase(), m?.symbol ?? t, m?.decimals ?? 0]; })),
  ]);
  const of = new Map(facts.map(([k, l, s]) => [k, { l, s }])), tokenName = (t: Address | null): string => (t ? metas.find(([k]) => k === t.toLowerCase())?.[1] ?? "a token" : chain.native);
  const qty = (t: Address | null, n: bigint | null): string => (n === null ? "" : `${amount(n, t ? metas.find(([k]) => k === t.toLowerCase())?.[2] ?? 0 : 18)} `);
  const unread = new Set<string>();
  if (new Set([...a.grants.map((g) => g.to), ...a.transfers.map((t) => t.to), ...looked, ...foreign].map((x) => x.toLowerCase())).size > 11 || a.grants.length > 8) signals.push({ level: "high", text: "it involves more addresses than were checked" });
  for (const [k, l, s] of facts) { const mild = mildFreeze(l.flags, s.kind); for (const f of l.flags) signals.push({ level: mild ? "medium" : "critical", text: `${parties.find((p) => p.toLowerCase() === k)}: ${f.text}${mild ? ` (${FREEZE_NOTE})` : ""}` }); l.unread.forEach((u) => unread.add(u)); }
  for (const g of a.grants.slice(0, 8)) {
    const who = of.get(g.to.toLowerCase()), name = knownContract(g.to, chain.name), called = name ? `${name} (${g.to})` : g.to;
    if (g.amount === 0n) { signals.push({ level: "low", text: `it removes ${called}'s permission to spend ${tokenName(g.token)}` }); continue; }
    if (g.type === "allowance") signals.push({ level: name ? (g.unlimited ? "medium" : "low") : g.unlimited ? "high" : "medium", text: `${called} could spend ${g.unlimited ? "an unlimited amount of" : qty(g.token, g.amount).trim()} ${tokenName(g.token)}${g.unlimited ? ", now and later" : ""}` });
    if (g.type === "all NFTs") signals.push({ level: name ? "medium" : "high", text: `${called} could take every NFT you hold in ${tokenName(g.token)}` });
    if (g.type === "ownership" || g.type === "module" || g.type === "upgrade") signals.push({ level: "high", text: `it hands ${g.type === "upgrade" ? "the contract's code" : "control"} of ${g.token} to ${g.to}` });
    if (who && who.s.kind !== "contract" && g.type !== "ownership") signals.push({ level: "critical", text: `${g.to} is a private wallet, not a contract: no real app asks to let a wallet spend your assets` });
  }
  if (a.transfers.length > 12) signals.push({ level: "high", text: `it makes ${a.transfers.length} transfers, more than were checked one by one` });
  const vouched = (to: Address): boolean => !!knownContract(to, chain.name) || !!tokenByAddress(chain, to);
  for (const t of [...a.transfers].sort((x, y) => Number(vouched(x.to) || x.amount === 0n) - Number(vouched(y.to) || y.amount === 0n)).slice(0, 12)) signals.push({ level: t.amount === 0n || vouched(t.to) ? "low" : "medium", text: t.amount === 0n ? `what it buys goes to ${t.to}` : `it sends ${qty(t.token, t.amount)}${tokenName(t.token)} to ${t.to}` });
  if (a.tx?.to && a.tx.data !== "0x" && of.get(a.tx.to.toLowerCase())?.s.kind === "wallet") signals.push({ level: "medium", text: `${a.tx.to} has no contract on ${chain.label}, so the call would do nothing there` });
  if (sim?.success === false) signals.push({ level: "medium", text: `run now it would fail: ${sim.revert_reason}` });
  if (sim?.success) {
    const lost = sim.net.filter((n) => n.raw < 0n).map((n) => n.text.slice(1)), won = sim.net.filter((n) => n.raw > 0n);
    if (lost.length && !won.length && !a.plainTransfer) signals.push({ level: "high", text: `in a trial run ${list(lost)} leaves the wallet and nothing comes back` });
    else if (lost.length || won.length) signals.push({ level: "low", text: `in a trial run the wallet's change is ${list(sim.net.map((n) => n.text))}` });
  }
  for (const x of unexplained.slice(0, 6)) signals.push({ level: "medium", text: `it names ${x} without showing what that address would get` });
  if (!signals.length) signals.push({ level: "low", text: "nothing in it gives a permission or moves an asset" });
  let level = worst(signals.map((s) => s.level));
  if (unread.size && level === "low" && parties.length) { level = "medium"; signals.push({ level: "medium", text: `${list([...unread])} did not answer, so the addresses are not fully checked` }); }
  signals.sort((x, y) => RANK.indexOf(y.level) - RANK.indexOf(x.level));
  const recommendation = RECOMMEND[level], top = signals.filter((s) => s.level === level).slice(0, 2).map((s) => s.text);
  const verdict = recommendation === "reject" ? "Do not sign this." : recommendation === "caution" ? "Check this before you sign." : "This looks safe to sign.";
  const summary = `${verdict} It is ${a.what}: ${top.join("; ")}.${a.missing.length ? ` Not given: ${list(a.missing)}.` : ""}`;
  return {
    answer: summary, recommendation, risk_level: level.toUpperCase(), signals: signals.map((s) => `${s.level}: ${s.text}`), summary,
    payload_type: a.kind, grants: a.grants.slice(0, 10).map((g) => ({ type: g.type, spender: g.to, token: g.token === ZERO ? null : g.token, amount: g.unlimited ? "unlimited" : qty(g.token, g.amount).trim(), spender_is: knownContract(g.to, chain.name) ?? of.get(g.to.toLowerCase())?.s.kind ?? null })),
    origin: site?.host ?? null, missing: a.missing, simulated: sim ? sim.success : null,
    advice: recommendation === "reject" ? "Reject it in the wallet. If you already signed a permission, revoke it from the wallet or the token's own contract." : capital(recommendation === "caution" ? "approve only the exact amount you need, and open the site from your own bookmark." : "read the wallet's own window and confirm it shows the same thing."),
  };
}
