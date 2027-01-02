/** TOKEN_SECURITY_VERIFY: can holders sell it, and what can its owner do to them? Powers are tried in a simulation, not only read off the code. */
import { concat, encodeFunctionData, parseAbi, toFunctionSelector, type Address, type Hex } from "viem";
import { CHAINS, tokenByAddress, tokenBySymbol, type Chain } from "./chains.js";
import { selectorsIn } from "./decode.js";
import { FREEZE_NOTE, existedAgo, listings, mildFreeze, proxyOf, shape } from "./profile.js";
import { addressIn, code, read, simulate, type SimCall } from "./rpc.js";
import { worst, type Level } from "./signing.js";
import { NOBODY, meta } from "./simulate.js";
import { BadInput, addressesIn, capital, list, same } from "./text.js";
import { holdersMove, tryTrade, type Trade } from "./trade.js";

const named = (...fns: string[]): Map<string, string> => new Map(fns.map((f) => [toFunctionSelector(f), f]));
const MINT = named("mint(address,uint256)", "mint(uint256)", "issue(uint256)", "mintTo(address,uint256)", "ownerMint(uint256)", "mint(address,uint256,bytes)", "increaseSupply(uint256)", "crosschainMint(address,uint256)");
const FREEZE = named("blacklist(address)", "addBlackList(address)", "addToBlacklist(address)", "setBlacklist(address,bool)", "blacklistAddress(address,bool)", "blacklistAddress(address)", "addBlacklist(address)", "freeze(address)",
  "freezeAccount(address,bool)", "freezeAddresses(address[])", "blockBots(address[])", "addBots(address[])", "setBots(address[])", "setBot(address,bool)", "delBots(address[])", "setBlackList(address,bool)", "updateBlackList(address,bool)", "denylist(address)",
  "setIsBot(address,bool)", "blockAccount(address)", "blockUser(address)", "pauseAccount(address)", "addToBlockedList(address)", "wipeFrozenAddress(address)");
const PAUSE = named("pause()", "pauseTrading()", "setTradingEnabled(bool)", "setPaused(bool)");
const TAX = named("setFee(uint256)", "setFees(uint256,uint256)", "setTax(uint256)", "setTaxes(uint256,uint256)", "setBuyFee(uint256)", "setSellFee(uint256)", "setSellTax(uint256)", "updateBuyFees(uint256,uint256,uint256)", "updateSellFees(uint256,uint256,uint256)", "setTaxFeePercent(uint256)", "updateFees(uint256,uint256)");
const TAKE = named("destroyBlackFunds(address)", "forceTransfer(address,address,uint256)", "burnFrom(address)", "seize(address,uint256)", "controllerTransfer(address,address,uint256,bytes,bytes)");
const hits = (code: Set<string>, of: Map<string, string>): string[] => [...of].filter(([s]) => code.has(s)).map(([, f]) => f);

const VICTIM: Address = "0x7eade7000000000000000000000000000000beef";
const DEAD = new Set(["0x0000000000000000000000000000000000000000", "0x000000000000000000000000000000000000dead"]);
const fns = parseAbi(["function mint(address,uint256)", "function issue(uint256)", "function transfer(address,uint256) returns (bool)", "function totalSupply() view returns (uint256)"]);
const first = (f: string): Hex => toFunctionSelector(f);
const arg = (a: Address): Hex => `0x${a.slice(2).toLowerCase().padStart(64, "0")}`;

interface Powers { owner: Address | null; renounced: boolean; roles: Array<{ role: string; address: Address }>; mint: string[]; freeze: string[]; pause: string[]; tax: string[]; take: string[]; anyoneMints: boolean; minter: Address | null; freezer: Address | null; ownerKind: string | null }

async function powersOf(chain: Chain, token: Address, selectors: Set<string>): Promise<Powers> {
  const getters = ["owner()", "getOwner()", "masterMinter()", "blacklister()", "pauser()", "minter()", "supplyController()", "assetProtectionRole()"] as const;
  const found = await Promise.all(getters.map(async (g) => { const w = await read(chain, token, first(g)); return { g, w, a: addressIn(w) }; }));
  const own = found[0]!.w ? found[0]! : found[1]!, zero = !!own.w && (/^0x0{64}$/.test(own.w) || (!!own.a && DEAD.has(own.a)));
  const owner = zero ? null : own.a, roles = found.slice(2).filter((r) => r.a && !DEAD.has(r.a)).map((r) => ({ role: r.g.slice(0, -2), address: r.a! }));
  const p: Powers = { owner, renounced: zero, roles, mint: hits(selectors, MINT), freeze: hits(selectors, FREEZE), pause: hits(selectors, PAUSE), tax: hits(selectors, TAX), take: hits(selectors, TAKE), anyoneMints: false, minter: null, freezer: null, ownerKind: null };
  const holders = [...new Set([owner, ...roles.map((r) => r.address)].filter((x): x is Address => !!x))];
  const supply: SimCall = { from: NOBODY, to: token, data: encodeFunctionData({ abi: fns, functionName: "totalSupply" }) };
  const mintData = p.mint.includes("issue(uint256)") && !p.mint.includes("mint(address,uint256)") ? encodeFunctionData({ abi: fns, functionName: "issue", args: [10n ** 18n] }) : encodeFunctionData({ abi: fns, functionName: "mint", args: [VICTIM, 10n ** 18n] });
  const calls: SimCall[] = [supply, { from: NOBODY, to: token, data: mintData }, supply, ...holders.flatMap((h) => [{ from: h, to: token, data: mintData }, supply])];
  const block = p.freeze.find((f) => /\(address(?:,bool)?\)$/.test(f) && !/wipe/i.test(f));
  const freezeCalls: SimCall[] = block ? [
    { from: VICTIM, to: token, data: encodeFunctionData({ abi: fns, functionName: "transfer", args: [NOBODY, 0n] }) },
    ...holders.map((h) => ({ from: h, to: token, data: concat([first(block), arg(VICTIM), ...(block.endsWith(",bool)") ? [`0x${"1".padStart(64, "0")}` as Hex] : [])]) })), { from: VICTIM, to: token, data: encodeFunctionData({ abi: fns, functionName: "transfer", args: [NOBODY, 0n] }) },
  ] : [];
  const [minted, frozen, kind] = await Promise.all([p.mint.length ? simulate(chain, [calls]) : null, freezeCalls.length ? simulate(chain, [freezeCalls]) : null, owner ? shape(chain, owner) : null]);
  p.ownerKind = kind?.kind ?? null;
  if (minted) {
    const r = minted.results[0]!, n = (i: number): bigint => (r[i]?.ok && r[i]!.returnData.length === 66 ? BigInt(r[i]!.returnData) : 0n);
    p.anyoneMints = r[1]!.ok && n(2) > n(0);
    p.minter = holders.find((_, i) => r[3 + i * 2]!.ok && n(4 + i * 2) > n(2 + i * 2)) ?? null;
  }
  if (frozen) { const r = frozen.results[0]!; if (r[0]?.ok && !r.at(-1)!.ok) p.freezer = holders.find((_, i) => r[1 + i]!.ok) ?? null; }
  return p;
}

/** A well-known symbol on a contract that is not the real one. Pure. */
export function imitates(chain: Chain, token: Address, symbol: string): { symbol: string; real: Address } | null {
  const plain = symbol.normalize("NFKD").replace(/₮/g, "T").replace(/[^\p{L}\p{N}]/gu, "").toUpperCase().replace(/0/g, "O"), own = tokenBySymbol(chain, plain) ?? chain.tokens.find((t) => t.symbol.replace(/0/g, "O") === plain) ?? null;
  return own && !same(own.address, token) ? { symbol: own.symbol, real: own.address } : null;
}

const AGE = 90;
export interface Verdict { level: Level; text: string }
/** The findings behind the grade, worst first. Pure. */
export function findingsOf(x: { known: boolean; powers: Powers; trade: Trade | null; moves: { could: number; couldNot: number; reason: string | null } | null; fake: { symbol: string; real: Address } | null; proxy: { upgradeable: boolean; kind: string } | null; flags: string[]; frozen?: string[]; canMint: boolean; canFreeze: boolean; aged: boolean | null }): Verdict[] {
  const f: Verdict[] = [], { powers: p, trade: t } = x, who = (a: Address): string => (p.owner && same(a, p.owner) ? `its owner (${p.ownerKind === "contract" ? "a contract" : "a single private wallet"}, ${a})` : `its ${p.roles.find((r) => same(r.address, a))?.role ?? "controller"} (${a})`);
  // Issuer powers over a listed token are disclosed by its issuer; over an unknown token they are the usual way holders lose.
  const power = (bad: Level): Level => (x.known ? "low" : p.ownerKind && p.ownerKind !== "contract" ? "high" : bad);
  for (const text of x.flags) f.push({ level: "critical", text });
  for (const text of x.frozen ?? []) f.push({ level: "medium", text: `${text} (${FREEZE_NOTE})` });
  if (x.fake) f.push({ level: "critical", text: `it calls itself ${x.fake.symbol} but the real ${x.fake.symbol} is ${x.fake.real}` });
  if (p.anyoneMints) f.push({ level: "critical", text: "anyone can mint new tokens: an unused address did so in a trial run" });
  if (t && !t.canSell) f.push({ level: "critical", text: `honeypot: bought on ${t.venue} and could not be sold again (${t.reason})${t.canTransfer === false ? "; it could not be transferred either" : ""}` });
  if (t?.canSell) {
    const most = Math.max(t.buyTax ?? 0, t.sellTax ?? 0);
    f.push({ level: most >= 50 ? "critical" : most >= 10 ? "high" : most >= 2 ? "medium" : "low", text: `bought and sold again in a trial run on ${t.venue}${t.buyTax !== null ? `, with a ${t.buyTax}% tax to buy and ${t.sellTax ?? "an unknown"}% to sell` : ` with no failed step and ${t.roundTrip}% lost to pool fees and price impact`}` });
  } else if (!t && x.moves) f.push(x.moves.could ? { level: x.known ? "low" : "medium", text: `no pool was found on the exchanges tried, so a sale was not tested; ${x.moves.could} of ${x.moves.could + x.moves.couldNot} recent holders could transfer it in a trial run` } : { level: "critical", text: `none of ${x.moves.couldNot} recent holders could transfer it in a trial run (${x.moves.reason})` });
  else if (!t) f.push({ level: x.known ? "low" : "high", text: "no pool was found on the exchanges tried and no recent holder was seen, so nobody is shown to be able to sell it" });
  if (x.canFreeze) f.push({ level: power("medium"), text: p.freezer ? `${who(p.freezer)} can freeze a holder, shown in a trial run` : `a holder can be frozen by an account with that role (${p.freeze[0] ?? p.take[0]} in the code)` });
  if (p.take.length) f.push({ level: power("high"), text: `its code can take or destroy a holder's tokens (${p.take[0]})` });
  if (x.canMint && !p.anyoneMints) f.push({ level: power("medium"), text: `${p.minter ? `${who(p.minter)} can mint new tokens, shown in a trial run` : `new tokens can be minted by an account with that role (${p.mint[0]} in the code)`}` });
  if (p.pause.length && !p.renounced) f.push({ level: power("medium"), text: `all transfers can be paused (${p.pause[0]})` });
  if (p.tax.length && !p.renounced) f.push({ level: power("medium"), text: `the trading tax can be changed (${p.tax[0]})` });
  if (x.proxy?.upgradeable) f.push({ level: power("medium"), text: `its code can be replaced (${x.proxy.kind})` });
  // A clean contract is not a sound token: a pool a few days old can be emptied by whoever made it.
  if (!x.known) f.push(x.aged ? { level: "low", text: `the contract has existed for more than ${AGE} days` } : { level: "medium", text: `${x.aged === false ? `the contract is less than ${AGE} days old` : "the contract's age could not be read"}, and whoever made its pool may be able to take the liquidity out` });
  if (p.renounced) f.push({ level: "low", text: "ownership is renounced" });
  const rank: Level[] = ["critical", "high", "medium", "low"];
  return f.sort((a, b) => rank.indexOf(a.level) - rank.indexOf(b.level));
}

export async function tokenSecurity(asked: string, text: string, chain: Chain): Promise<Record<string, unknown>> {
  const typed = addressesIn(asked)[0] ?? addressesIn(text)[0], sym = asked.match(/\$?([A-Za-z][A-Za-z0-9.]{1,9})\b/)?.[1] ?? "";
  const bySymbol = typed ? null : tokenBySymbol(chain, sym);
  if (!typed && !bySymbol) throw new BadInput(sym ? `"${sym}" can be the symbol of many tokens on ${chain.label}; give the contract address` : "give the token's contract address");
  const token = typed ?? bySymbol!.address, known = !!tokenByAddress(chain, token);
  const body = await shape(chain, token);
  if (body.kind !== "contract") {
    const elsewhere = (await Promise.all(Object.values(CHAINS).filter((c) => c.name !== chain.name).map(async (c) => ((await code(c, token).catch(() => "0x")) !== "0x" ? c.label : null)))).filter((x): x is string => !!x);
    throw new BadInput(`${token} is not a contract on ${chain.label}${elsewhere.length ? `; it is one on ${list(elsewhere)}` : ""}`);
  }
  const wrapped = same(token, chain.wrapped);
  const [proxy, m, l, trade] = await Promise.all([proxyOf(chain, token, body.code), meta(chain, token), listings(chain, token), wrapped ? null : tryTrade(chain, token)]);
  const [supply, aged] = await Promise.all([read(chain, token, "0x18160ddd"), known ? true : existedAgo(chain, token, AGE)]);
  if (!m || !supply) throw new BadInput(`${token} on ${chain.label} is a contract but not an ERC-20 token`);
  const logic = proxy ? await code(chain, proxy.implementation) : "0x", selectors = new Set([...selectorsIn(body.code), ...selectorsIn(logic)]);
  const [powers, moves] = await Promise.all([powersOf(chain, token, selectors), !trade && !wrapped ? holdersMove(chain, token).catch(() => null) : null]);
  const active = !powers.renounced || powers.roles.length > 0;
  const canMint = powers.anyoneMints || !!powers.minter || (powers.mint.length > 0 && active), canFreeze = !!powers.freezer || ((powers.freeze.length > 0 || powers.take.length > 0) && active);
  const fake = known ? null : imitates(chain, token, m.symbol);
  const honeypot = wrapped ? false : trade ? !trade.canSell : moves ? (moves.could ? false : true) : null;
  const findings = findingsOf({ known, powers, trade, moves, fake, proxy, ...(mildFreeze(l.flags, "contract") ? { flags: [], frozen: l.flags.map((f) => f.text) } : { flags: l.flags.map((f) => f.text) }), canMint, canFreeze, aged });
  if (wrapped) { const i = findings.findIndex((f) => f.text.startsWith("no pool")); if (i >= 0) findings[i] = { level: "low", text: `it is the wrapped ${chain.native} contract, which pays ${chain.native} back one for one` }; }
  const level = worst(findings.map((f) => f.level)), name = `${m.symbol} (${token})`;
  const yes = (v: boolean | null): string => (v === null ? "could not be tested" : v ? "yes" : "no");
  const top = findings.filter((f) => f.level === level && level !== "low").slice(0, 2).map((f) => f.text);
  const lead = `${capital(level)} risk: ${known ? `this is the real ${m.symbol} contract (${token}) on ${chain.label}` : `${name} on ${chain.label}`}. Honeypot: ${yes(honeypot)}. Mintable: ${yes(canMint)}. Holders can be frozen: ${yes(canFreeze)}.`;
  const summary = `${lead}${top.length ? ` ${capital(top.join("; "))}.` : known && (canMint || canFreeze) ? " Those powers belong to its issuer." : ""}`;
  return {
    answer: summary, can_freeze: canFreeze, can_mint: canMint, honeypot, risk_level: level.toUpperCase(), findings: findings.map((f) => `${f.level}: ${f.text}`), summary,
    token, symbol: m.symbol, decimals: m.decimals, listed_token: known, owner: powers.owner, owner_type: powers.ownerKind, ownership_renounced: powers.renounced, roles: powers.roles,
    buy_tax_percent: trade?.buyTax ?? null, sell_tax_percent: trade?.sellTax ?? null, tested_on: trade?.venue ?? null, proxy: proxy ? { kind: proxy.kind, implementation: proxy.implementation, upgradeable: proxy.upgradeable } : null,
    limits: "Tried with small amounts at the latest block. Locked liquidity, holder concentration and rules that start later are not checked, and a symbol's text is whatever its author wrote.",
  };
}
