/**
 * TOKEN_TOTAL_SUPPLY_VERIFY — an ERC-20's total supply and burned balance, read
 * with `eth_call` at one pinned block from two independent public RPCs.
 *
 * The site's row (read 2026-10-25): "Calling totalSupply() on an ERC-20/SPL
 * contract returns an exact integer"; miners "execute eth_call view functions
 * against token contracts via independent archive nodes"; target < 500 ms.
 *
 * Both providers are asked at the same block, so a difference between them is a
 * real disagreement and not two reads a block apart. The block sits a few blocks
 * behind the first provider's head, so a provider that lags slightly still has it.
 *
 * Burned supply is the balance held by the two conventional burn addresses
 * (0x…dEaD and the zero address). A token that burns by reducing totalSupply has
 * already removed it from the total. Circulating supply needs a list of treasury
 * and locked wallets that is not on-chain, so it is not computed, and the answer
 * says so. An SPL token on Solana is read by its mint (solana-supply.ts).
 */
import { chainIdIn as resolvedId } from "./chains";
import { dayBlock } from "./date-block";
import { addressForSymbol, chainLabel, contractAddress, resolveChain, tokenSymbol } from "./holders";
import { knownToken, nativeCoin, SOLANA_TOKENS, TABLE_NOTE, TOKEN_NAMES } from "./known-tokens";
import { pastRpcs } from "./archive-rpcs";
import { supplyWindow, SupplyReadError } from "./supply-window";
import { RPCS } from "./wallet";
import { solanaMint, solanaSupply } from "./solana-supply";

const TIMEOUT_MS = Number(process.env.TOKEN_SUPPLY_TIMEOUT_MS ?? 2_500);
const BURN_ADDRESSES = ["0x000000000000000000000000000000000000dEaD", "0x0000000000000000000000000000000000000000"];
/** Blocks behind the head, about ten seconds on each chain. */
const LAG: Record<string, number> = { ethereum: 1, base: 5, optimism: 5, polygon: 5, arbitrum: 40 };

/**
 * A symbol's contract does not move, and resolving it (GeckoTerminal, holders.ts)
 * took 2–3 s of a 500 ms target from India on 2026-10-26. Kept a day per instance.
 */
const SYMBOL_TTL_MS = 24 * 3600_000;
const symbolCache = new Map<string, { at: number; address: string }>();

/** Chain ids, as a number, in hex or after `eip155:`: a caller that sends 8453 has named its chain. */
const CHAIN_IDS: Record<string, string> = { "1": "ethereum", "0x1": "ethereum", "8453": "base", "0x2105": "base", "42161": "arbitrum", "0xa4b1": "arbitrum",
  "10": "optimism", "0xa": "optimism", "137": "polygon", "0x89": "polygon" };

const SEL = { totalSupply: "0x18160ddd", decimals: "0x313ce567", symbol: "0x95d89b41", balanceOf: "0x70a08231" };

export interface ProviderRead { provider: string; total_supply_raw: string | null; error?: string }

export interface TokenSupplyResult {
  window?: NonNullable<Awaited<ReturnType<typeof supplyWindow>>>;
  chain: string | null;
  token_address: string | null;
  symbol: string | null;
  decimals: number | null;
  total_supply: string | null;
  total_supply_raw: string | null;
  burned: string | null;
  burned_raw: string | null;
  burn_addresses: string[];
  supply_net_of_burn: string | null;
  block_number: number | null;
  providers: ProviderRead[];
  providers_agree: boolean | null;
  verdict: "verified" | "providers_disagree" | "not_a_token" | "ambiguous" | "not_found" | "insufficient_input" | "unknown";
  confidence: number;
  reason: string;
  source: string;
  error?: string;
}

/** `raw` in whole-token units, exact, without trailing zeros. Pure. */
export function units(raw: bigint, decimals: number): string {
  const neg = raw < 0n;
  const s = (neg ? -raw : raw).toString().padStart(decimals + 1, "0");
  const whole = decimals ? s.slice(0, -decimals) : s;
  const frac = decimals ? s.slice(-decimals).replace(/0+$/, "") : "";
  return `${neg ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

/** An exact unit string, rounded for a sentence. Pure. */
export function readable(exact: string): string {
  return Number(exact).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** An ABI-encoded string, or a bytes32 for the older tokens (MKR) that return one. Pure. */
export function abiString(hex: string | null): string | null {
  const h = String(hex ?? "").replace(/^0x/, "");
  if (h.length === 64) return Buffer.from(h, "hex").toString("utf8").replace(/\0+$/, "") || null;
  if (h.length < 128) return null;
  const len = parseInt(h.slice(64, 128), 16);
  if (!Number.isFinite(len) || len > 64) return null;
  return Buffer.from(h.slice(128, 128 + len * 2), "hex").toString("utf8") || null;
}

function word(hex: string | null): bigint | null {
  return hex && /^0x[\da-f]{64}$/i.test(hex) ? BigInt(hex) : null;
}

async function rpc(url: string, method: string, params: unknown[]): Promise<string | null> {
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) return null;
    const body = await r.json() as { result?: unknown };
    return typeof body.result === "string" ? body.result : null;
  } catch {
    return null;
  }
}

/** `responded`: some call came back at all. An address with no code answers "0x", which is an answer, not an outage. */
interface ContractRead { responded: boolean; totalSupply: bigint | null; decimals: bigint | null; symbol: string | null; burned: Array<bigint | null> }

async function readContract(url: string, token: string, block: string): Promise<ContractRead> {
  const call = (data: string): Promise<string | null> => rpc(url, "eth_call", [{ to: token, data }, block]);
  const pad = (a: string): string => a.slice(2).toLowerCase().padStart(64, "0");
  const [supply, decimals, symbol, ...burned] = await Promise.all([
    call(SEL.totalSupply), call(SEL.decimals), call(SEL.symbol),
    ...BURN_ADDRESSES.map((a) => call(`${SEL.balanceOf}${pad(a)}`)),
  ]);
  return { responded: [supply, decimals, symbol, ...burned].some((x) => x !== null),
    totalSupply: word(supply), decimals: word(decimals), symbol: abiString(symbol), burned: burned.map(word) };
}

const SOURCE = "eth_call totalSupply(), decimals(), symbol() and balanceOf(burn addresses) on two public RPCs";

function empty(verdict: TokenSupplyResult["verdict"], reason: string, extra: Partial<TokenSupplyResult> = {}): TokenSupplyResult {
  return {
    chain: null, token_address: null, symbol: null, decimals: null, total_supply: null, total_supply_raw: null,
    burned: null, burned_raw: null, burn_addresses: BURN_ADDRESSES, supply_net_of_burn: null, block_number: null,
    providers: [], providers_agree: null, verdict, confidence: 0, reason, source: SOURCE, ...extra,
  };
}

/** Two providers' reads at one block, stated. Pure. */
export function verdictFor(
  chain: string, token: string, block: number, names: string[], reads: ContractRead[], chainNamed: boolean,
): TokenSupplyResult {
  const providers = reads.map((r, i) => ({ provider: names[i]!, total_supply_raw: r.totalSupply?.toString() ?? null }));
  const base = { chain, token_address: token, block_number: block, providers };
  const ok = reads.filter((r) => r.totalSupply !== null);
  if (!ok.length) {
    const answered = reads.some((r) => r.responded);
    return empty(answered ? "not_a_token" : "unknown",
      answered
        ? `${token} on ${chainLabel(chain)} did not return a totalSupply() value at block ${block}, so it is not an ERC-20 token contract.`
        : `Unknown: neither RPC answered a totalSupply() call for ${token} on ${chainLabel(chain)}. This is an outage, not a missing token.`,
      { ...base, error: answered ? "not_a_token" : "upstream_unavailable" });
  }
  const first = ok[0]!;
  const agree = ok.length === reads.length ? ok.every((r) => r.totalSupply === first.totalSupply) : null;
  const decimals = first.decimals !== null && first.decimals <= 77n ? Number(first.decimals) : null;
  const symbol = first.symbol ?? reads.find((r) => r.symbol)?.symbol ?? null;
  const name = symbol ?? token;
  const fmt = (v: bigint): string => (decimals === null ? v.toString() : units(v, decimals));
  const burnedParts = first.burned.filter((b): b is bigint => b !== null);
  const burned = burnedParts.length === BURN_ADDRESSES.length ? burnedParts.reduce((a, b) => a + b, 0n) : null;
  const total = first.totalSupply!;
  const out = {
    ...base, symbol, decimals,
    total_supply: fmt(total), total_supply_raw: total.toString(),
    burned: burned === null ? null : fmt(burned), burned_raw: burned?.toString() ?? null,
    burn_addresses: BURN_ADDRESSES,
    supply_net_of_burn: burned === null ? null : fmt(total - burned),
    providers_agree: agree, source: SOURCE,
  };
  const where = `on ${chainLabel(chain)} at block ${block}${chainNamed ? "" : " (no chain was named, so Ethereum was read)"}`;
  if (agree === false) {
    const sides = providers.map((p) => `${p.provider}: ${p.total_supply_raw ?? "no answer"}`).join("; ");
    return { ...out, verdict: "providers_disagree", confidence: 0.5,
      reason: `The two RPCs disagree on ${name}'s total supply ${where}: ${sides} (raw units).` };
  }
  const unit = decimals === null ? " raw units (decimals() did not answer)" : ` ${symbol ?? "tokens"}`;
  const burn = burned === null ? " The burn-address balances could not be read."
    : burned === 0n ? " Nothing is held at the burn addresses."
    : ` ${readable(fmt(burned))} are held at the burn addresses, leaving ${readable(fmt(total - burned))} net of burns.`;
  const check = agree ? "Both RPCs return the same value at that block." : "Read from one RPC; the other did not answer.";
  return { ...out, verdict: "verified", confidence: agree ? 1 : 0.8,
    reason: `${name}'s total supply ${where} is ${readable(fmt(total))}${unit} (exact: ${fmt(total)}).${burn} ${check}` +
      " Circulating supply, which excludes treasury and locked wallets, is not computed: those wallets are not on-chain facts." };
}

/**
 * A `token` parameter written as a phrase, split into the token and the chain it names. The router sends
 * `token=UNI (0x1f98…) on Ethereum` (Daemon feed, 2026-11-25), and a phrase with no address — "Tether on
 * Arbitrum", "USD Coin" — used to answer no_token, where txlens and a1-preflight read the token. Pure.
 */
export function tokenPhrase(param: string): { symbol: string | null; chain: string | null } {
  const p = String(param ?? "").replace(/\s+/g, " ").trim();
  const on = p.match(/^(.*?)\s+on\s+(?:the\s+)?(.+)$/i);
  const head = on ? on[1]! : p;
  // A parenthesis holds the ticker ("Tether (USDT)") or the chain ("DAI (Ethereum)"), never both read as a ticker.
  const paren = head.match(/\(([^)]*)\)/)?.[1]?.trim() ?? "";
  const parenChain = paren && !/^0x/i.test(paren) ? resolveChain("", paren) : null;
  const chain = (on ? resolveChain("", on[2]!) : null) ?? parenChain;
  const inParens = parenChain ? undefined : paren.match(/^([A-Za-z][A-Za-z0-9]{1,9})$/)?.[1];
  const core = head.replace(/\([^)]*\)/g, " ").replace(/\b0x[a-fA-F0-9]{40}\b/g, " ").replace(/\s+/g, " ").trim();
  // Generic words dropped, so "the USDC token" is USDC. Any other multi-word name ("Lido DAO") stays unread
  // rather than guessed from one of its words.
  const bare = core.replace(/\b(?:the|token|tokens|contract|erc-?20|total|supply|of)\b/gi, " ").replace(/\s+/g, " ").trim();
  const fold = (s: string): string => s.replace(/[\s.-]+/g, "").toUpperCase();
  const symbol = TOKEN_NAMES[fold(core)] ?? TOKEN_NAMES[fold(bare)]
    ?? (inParens ? inParens.toUpperCase() : null)
    ?? (/^[A-Za-z][A-Za-z0-9]{1,9}$/.test(bare) ? bare.toUpperCase() : null);
  return { symbol, chain };
}

const BNB = /\b(?:bsc|bnb(?:\s+smart)?\s+chain|binance\s+smart\s+chain)\b/i;
/** Binance-Peg tokens on BNB Chain: issued by Binance, not by Circle or Tether, and with 18 decimals. */
const BSC_PEG: Record<string, string> = { USDC: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", USDT: "0x55d398326f99059fF775485246999027B3197955" };

/** A question that names a day is read at that day's first block (date-block.ts). */
export async function verifyTokenSupply(question: string, tokenParam = "", chainParam = "", blockParam = ""): Promise<TokenSupplyResult> {
  const scope = `${chainParam} ${tokenParam} ${question}`;
  const onBnb = BNB.test(scope) || /^(?:56|0x38|bsc|bnb)$/i.test(chainParam.trim()) || resolvedId(question) === "bsc";
  if (!blockParam.trim() && !/\bblocks?\s*(?:number\s*|height\s*)?#?\s*\d/i.test(question) && !/\b(?:solana|tron|bitcoin)\b/i.test(scope)) {
    const chain = onBnb ? "bsc" : resolveChain(chainParam, question) ?? "ethereum";
    const day = await dayBlock(question, chain, onBnb ? "BNB Chain" : chainLabel(chain));
    if (day && "fail" in day) return empty("unknown", day.fail, { chain, error: day.error });
    if (day) {
      const r = await readAsked(question.replace(day.text, " "), tokenParam, chainParam, String(day.block), onBnb);
      return r.total_supply === null ? r : { ...r, reason: `${day.lead}: ${r.reason} ${day.note}` };
    }
  }
  return readAsked(question, tokenParam, chainParam, blockParam, onBnb);
}

async function readAsked(question: string, tokenParam: string, chainParam: string, blockParam: string, onBnb: boolean): Promise<TokenSupplyResult> {
  const text = `${tokenParam} ${question}`;
  const scope = `${chainParam} ${text}`;
  const aggregate = /\b(?:(?:all|multiple|every|different)\s+(?:block)?(?:chains?|networks?)|(?:multi|cross)[-\s]?chain|across\s+(?:the\s+)?(?:chains|networks))\b/i;
  if (aggregate.test(scope)) {
    const symbol = tokenPhrase(tokenParam.replace(aggregate, "").replace(/\b(?:across|on|over|combined)\b/gi, " ")).symbol ?? tokenSymbol(text);
    return empty("insufficient_input", (symbol ? symbol + " supply" : "Supply") +
      " across chains cannot be verified from one contract. Specify one chain and token. Adding bridged balances can count the same units twice.",
      { error: "multiple_chains", symbol });
  }
  const phrase = /\s/.test(tokenParam.trim()) ? tokenPhrase(tokenParam) : { symbol: null, chain: null };
  const network = (s: string) => CHAIN_IDS[s.trim().toLowerCase().replace(/^eip155:/, "")] ?? CHAIN_IDS[s.match(/\bchain(?:\s*id)?\s*[:=#]?\s*(0x[0-9a-f]+|\d+)\b/i)?.[1]?.toLowerCase() ?? ""] ?? resolveChain(s.replace(/\b(base|arbitrum|polygon|optimism)\s+mainnet\b/gi, "$1"), "");
  const explicit = tokenParam.match(/\bon\s+(?:the\s+)?(.+)$/i)?.[1]?.trim();
  const networks = [chainParam, explicit ?? "", question].map(network).filter(Boolean);
  if (!explicit && phrase.chain) networks.push(phrase.chain);
  const named = onBnb ? "bsc" : networks[0] ?? null;
  if (new Set(onBnb ? [...networks, "bsc"] : networks).size > 1 || /\b(?:ethereum|base|arbitrum|optimism|polygon)\s*(?:and|or|,|\/)\s*(?:ethereum|base|arbitrum|optimism|polygon)\b/i.test(scope)) {
    return empty("ambiguous", "Conflicting networks were specified. Request one chain at a time.", { error: "multiple_chains" });
  }
  // A mint address names Solana by its form; any other named chain keeps the refusals below.
  const mintAsked = solanaMint(text);
  if (mintAsked && !named && !blockParam.trim() && !/\b(?:block|slot|yesterday|last\s+(?:week|month|year)|\d{4}-\d{2}-\d{2})\b/i.test(question)
      && !/\b(?:tron|bitcoin|cardano|aptos|sui|sepolia|testnet|devnet)\b/i.test(scope) && (!chainParam.trim() || /^solana$/i.test(chainParam.trim()))) {
    return solanaSupply(mintAsked, empty("unknown", ""));
  }
  // A chain that is named and is not EVM is not Ethereum: "total supply of USDC on Solana" read Ethereum's USDC and said no
  // chain was named (audit 2026-12-05).
  const networkText = [chainParam, question, /\s/.test(tokenParam.trim()) ? tokenParam : ""].join(" ");
  const foreign = networkText.match(/\b(solana|tron|bitcoin|cardano|aptos|algorand|stellar|xrp|polkadot|dogecoin|litecoin|sui|ton)\b/i)?.[1];
  if (foreign && /^solana$/i.test(foreign)) {
    const written = phrase.symbol ?? (tokenParam.trim() && !/\s/.test(tokenParam.trim()) ? tokenParam.trim().toUpperCase() : tokenSymbol(question));
    const symbol = written ? TOKEN_NAMES[written] ?? written : null;
    const mint = symbol ? SOLANA_TOKENS[symbol] : undefined;
    const past = blockParam.trim() || /\b(?:block|slot|yesterday|last\s+(?:week|month|year)|\d{4}-\d{2}-\d{2}|(?:19|20)\d\d)\b/i.test(question);
    if (mint && !past) return solanaSupply(mint, empty("unknown", ""), symbol);
    if (!past) {
      return empty(nativeCoin(symbol ?? "") ? "not_a_token" : "insufficient_input", nativeCoin(symbol ?? "")
        ? `${symbol} is the native coin of ${nativeCoin(symbol!)!.of}, not an SPL token, so it has no mint supply to read.`
        : `${symbol ? `The mint of ${symbol} on Solana is not known here` : "No Solana token was named"}, so no supply is given. Send the token's mint address.`,
        { chain: "solana", symbol, error: nativeCoin(symbol ?? "") ? "native_coin" : "mint_needed" });
    }
  }
  if (foreign) {
    return empty("unknown", `${foreign[0]!.toUpperCase()}${foreign.slice(1).toLowerCase()} is not an EVM chain. Only EVM chains (Ethereum, Base, Arbitrum, Optimism, Polygon and the like) are read here, so no supply is given for it and Ethereum was not read instead.`, { error: "unsupported_chain" });
  }
  if ((!onBnb && chainParam.trim() && !network(chainParam)) || (!onBnb && explicit && !network(explicit)) ||
      /\b(?:sepolia|testnet|goerli|holesky|avalanche|zksync|linea|scroll|fantom)\b/i.test(scope)) {
    return empty("unknown", "This network is unsupported. Specify Ethereum, Base, Arbitrum, Optimism or Polygon.", { error: "unsupported_chain" });
  }
  const chain = named ?? "ethereum";
  const urls = (RPCS[chain] ?? []).slice(0, 2);
  const token = contractAddress(text);
  // "USDC supply at block 24807458" was answered with today's supply at confidence 1 (production, 2026-12-25).
  const stated = question.match(/\bblock(?:\s+(?:number|height))?\s*#?\s*(\d[\d,]*)\b/i)?.[1];
  const given = /^\s*(?:\d[\d,_]*|0x[\da-f]{1,12})\s*$/i.test(blockParam) ? blockParam.replace(/[,_\s]/g, "") : null;
  const past = given ? Number(given) : stated ? Number(stated.replace(/,/g, "")) : null;
  const when = question.match(/\b(?:(?:in|on|during|as of|at the end of|end of)\s+(?:[A-Z][a-z]+\s+)?(?:\d{1,2},?\s+)?(?:19|20)\d\d|\d{4}-\d{2}-\d{2}|yesterday|(?:last|a)\s+(?:week|month|year)(?:\s+ago)?)\b/i)?.[0];
  // The current month or year is not a past date.
  const now = new Date(), year = when?.match(/\b(?:19|20)\d\d\b/)?.[0], month = when?.match(/\b([A-Z][a-z]{2})[a-z]*\b/)?.[1];
  const current = year === String(now.getUTCFullYear()) && !/\d{4}-\d{2}/.test(when!) && (!month || month === now.toUTCString().slice(8, 11));
  const dated = when && !current && when !== now.toISOString().slice(0, 10) ? when : undefined;
  const interval = question.match(/\b(?:between|from)\s+(?:(?:ethereum|base|arbitrum|polygon|optimism|mainnet)\s+)?blocks?\s+(\d[\d,]*)\s+(?:and|to|through|until)\s+(?:block\s+)?(\d[\d,]*)/i);
  if (interval) {
    const from = Number(interval[1]!.replace(/,/g, "")), to = Number(interval[2]!.replace(/,/g, ""));
    // "USDC supply change between blocks …" names no address: the listed contract is the one meant.
    const written = tokenParam.trim() && !/\s/.test(tokenParam.trim()) ? tokenParam.trim().toUpperCase() : phrase.symbol ?? tokenSymbol(question.replace(/\bblocks?\b/gi, " ")) ?? "";
    const address = token ?? knownToken(chain, TOKEN_NAMES[written] ?? written);
    if (!address || !Number.isSafeInteger(to) || to <= from) {
      return empty("insufficient_input", "A supply change needs a token (a contract address or a listed symbol such as USDC) and two ascending block numbers.",
        { chain, error: "invalid_supply_window" });
    }
    return supplyChange(chain, address, from, to, urls, named !== null);
  }
  if (past === null && /\b(?:how\s+much|did|has|have)\b[^?]{0,100}\b(?:chang(?:e|ed)|differ(?:ed)?|grow|grown|grew|increased?|decreased?|rise|risen|rose|fall|fallen|fell|shrink|shrank|shrunk)\b|\b(?:change|difference)\s+(?:in|of)\b|\bsupply\s+change\b/i.test(question)) {
    return empty("insufficient_input", "A change in supply is read between two blocks, and two block numbers were not read from this request, so no change is given; the current supply would be a different figure. Ask, for example, how much it changed between blocks 21000000 and 21000100.",
      { chain, token_address: token, error: "invalid_supply_window" });
  }
  if (dated && past === null) {
    return empty("unknown", `Supply is read at a block, and "${dated}" was not turned into one, so no figure is given; the current supply would be a different figure. Name the block number, or ask for the current supply.`,
      { chain, token_address: token, error: "date_without_block" });
  }
  if (!token) {
    const supplyOf = question.match(/\bsupply\s+of\s+(?:the\s+)?([a-z][a-z0-9]{1,9})\b/i)?.[1];
    const asked = tokenParam.trim() && !/\s/.test(tokenParam.trim()) ? tokenParam.trim().toUpperCase()
      : phrase.symbol ?? tokenSymbol(question) ?? (supplyOf && !/^tokens?$/i.test(supplyOf) ? supplyOf.toUpperCase() : null);
    // A Solana mint (base58, 32–44 characters) was refused as "no address supplied": 3 of 8 paid supply questions on
    // 2026-12-03 were Solana. Only EVM chains are read, and the answer now says so.
    const mint = `${tokenParam} ${question}`.match(/(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/)?.[0];
    if (mint && !/^0x/i.test(mint)) {
      return empty("unknown", `${mint} is not an EVM address (it looks like a Solana mint or a Tron address). Only EVM chains (Ethereum, Base, Arbitrum, Polygon and the like) are read here, so no supply is given for it.`, { error: "unsupported_chain" });
    }
    if (!asked) {
      return empty("insufficient_input", "No token contract address or symbol was supplied, so no supply could be read. Supply a contract address (0x…) or a symbol, and the chain.", { error: "no_token" });
    }
    const coin = nativeCoin(asked);
    if (coin) {
      return empty("not_a_token",
        `${coin.symbol} is the native coin of ${coin.of}, not an ERC-20 token contract, so it has no totalSupply() to read and no figure is given. ` +
          `${coin.note}${coin.wrapped ? ` For the wrapped token ${coin.wrapped}, whose supply is a contract value, ask for ${coin.wrapped}.` : ""}`,
        { chain: named, symbol: coin.symbol, error: "native_coin" });
    }
    const symbol = TOKEN_NAMES[asked] ?? asked;
    const peg = chain === "bsc" ? BSC_PEG[symbol] : undefined;
    if (peg) {
      const r = await readSupply(chain, peg, urls, true, past);
      return r.verdict === "verified" ? { ...r, reason: `${r.reason} This is Binance-Peg ${symbol}, a token Binance issues on BNB Chain with 18 decimals, not the issuer's own ${symbol}.` } : r;
    }
    const listed = knownToken(chain, symbol);
    if (listed) {
      const r = await readSupply(chain, listed, urls, named !== null, past);
      const note = TABLE_NOTE[symbol];
      return r.verdict === "verified" && note ? { ...r, reason: `${r.reason} ${note}` } : r;
    }
    const cacheKey = `${chain}:${symbol}`;
    const cached = symbolCache.get(cacheKey);
    const found = cached && Date.now() - cached.at < SYMBOL_TTL_MS ? cached.address : await addressForSymbol(chain, symbol);
    if (found && found !== "ambiguous" && found !== "unavailable") symbolCache.set(cacheKey, { at: Date.now(), address: found });
    if (found === "ambiguous") {
      return empty("ambiguous", `More than one ${chainLabel(chain)} contract trades as ${symbol} with comparable liquidity, so which one is meant is unclear. Supply the contract address.`, { chain, symbol, error: "ambiguous_symbol" });
    }
    if (found === "unavailable") {
      return empty("unknown", `Unknown: the symbol ${symbol} could not be resolved to a contract because the token index did not answer. Supply the contract address.`, { chain, symbol, error: "upstream_unavailable" });
    }
    if (!found) {
      return empty("not_found", `No ${chainLabel(chain)} token trading as ${symbol} was found. Supply the contract address.`, { chain, symbol, error: "not_found" });
    }
    // A resolved contract is used only when its own symbol() is the one asked for: anything else is a guess.
    const r = await readSupply(chain, found, urls, named !== null, past);
    if (r.verdict === "verified" && r.symbol && r.symbol.toUpperCase() !== symbol) {
      return empty("ambiguous", `The ${chainLabel(chain)} contract found for ${symbol} reports its symbol as ${r.symbol}, so it is not certain to be the token meant, and no figure is given. Supply the contract address.`,
        { chain, symbol, token_address: found, error: "symbol_mismatch" });
    }
    return r;
  }
  return readSupply(chain, token, urls, named !== null, past);
}

const COUNTED = 100;

/** The change stated first, in whole tokens when decimals() answered, with both snapshots and what confirms them. Pure. */
export function changeSentence(name: string, decimals: number | null, start: bigint, end: bigint, from: number, to: number, where: string): string {
  const show = (v: bigint): string => (decimals === null ? v.toString() : units(v, decimals));
  const unit = decimals === null ? "raw units" : name;
  const delta = end - start;
  const moved = delta === 0n ? "did not change" : `${delta > 0n ? "rose" : "fell"} by ${show(delta > 0n ? delta : -delta)} ${unit}`;
  return `${name}'s total supply on ${where} ${moved} between block ${from} and block ${to}: it was ${show(start)} at block ${from} and ${show(end)} at block ${to}.`;
}

/**
 * totalSupply() at both blocks. Up to 100 blocks the zero-address Transfer events are counted against the difference
 * as well; a longer span, or nodes that refuse the logs, give the two snapshots alone and say so.
 */
async function supplyChange(chain: string, token: string, from: number, to: number, urls: string[], chainNamed: boolean): Promise<TokenSupplyResult> {
  const where = `${chainLabel(chain)}${chainNamed ? "" : " (no chain was named, so Ethereum was read)"}`;
  const source = "eth_call totalSupply and eth_getLogs Transfer events";
  const meta = async (): Promise<{ decimals: number | null; symbol: string | null }> => {
    const r = await readContract(urls[0]!, token, "latest");
    return { decimals: r.decimals !== null && r.decimals <= 77n ? Number(r.decimals) : null, symbol: r.symbol };
  };
  let providers: ProviderRead[] = [];
  if (to - from <= COUNTED) {
    const reads = await Promise.allSettled(urls.map(url => supplyWindow(url, token, from, to)));
    const results = reads.map(read => read.status === "fulfilled" ? read.value : null);
    providers = reads.map((read, i) => {
      const error = read.status === "rejected" ? (read.reason instanceof SupplyReadError ? read.reason.message : "network_error")
        : !read.value ? "incomplete_data" : undefined;
      return { provider: new URL(urls[i]!).hostname, total_supply_raw: results[i]?.end_raw ?? null, ...(error ? { error } : {}) };
    });
    const [a, b] = results;
    if (a && b) {
      const base = { chain, token_address: token, block_number: to, providers, source };
      if (JSON.stringify(a) !== JSON.stringify(b)) return empty("providers_disagree", "The RPCs disagree about supply or event totals.",
        { ...base, providers_agree: false });
      const m = await meta();
      return empty(a.reconciled ? "verified" : "unknown",
        `${changeSentence(m.symbol ?? token, m.decimals, BigInt(a.start_raw), BigInt(a.end_raw), from, to, where)} ` +
        `Two RPCs agree (change of ${a.delta_raw} raw units); ` +
        (a.reconciled ? "the net zero-address transfers reconcile with it." : "zero-address transfers do not explain the change.") +
        " Transfers to other burn addresses do not by themselves reduce total supply.",
        { ...base, symbol: m.symbol, decimals: m.decimals, window: a, total_supply_raw: a.end_raw, confidence: a.reconciled ? 0.95 : 0, providers_agree: true });
    }
  }
  const snap = async (url: string): Promise<{ url: string; start: bigint; end: bigint } | null> => {
    const [start, end] = await Promise.all([from, to].map(async (n) => word(await rpc(url, "eth_call", [{ to: token, data: SEL.totalSupply }, `0x${n.toString(16)}`]))));
    return start === null || start === undefined || end === null || end === undefined ? null : { url, start, end };
  };
  const snaps = (await Promise.all(pastRpcs(chain).map(snap))).filter((x): x is NonNullable<typeof x> => x !== null).slice(0, 2);
  const [first, second] = snaps;
  if (!first) {
    return empty("unknown", `Two complete historical reads were unavailable for blocks ${from} and ${to} on ${where}, so no supply change is confirmed.`,
      { chain, token_address: token, block_number: to, providers, source, error: "incomplete_history" });
  }
  const read = snaps.map((x) => ({ provider: new URL(x.url).hostname, total_supply_raw: x.end.toString() }));
  if (second && (second.start !== first.start || second.end !== first.end)) {
    return empty("providers_disagree", `The RPCs disagree about ${token}'s supply at block ${from} or ${to} on ${where}.`,
      { chain, token_address: token, block_number: to, providers: read, providers_agree: false, source });
  }
  const m = await meta();
  const name = m.symbol ?? token;
  const fmt = (v: bigint): string => (m.decimals === null ? v.toString() : units(v, m.decimals));
  return empty("verified",
    `${changeSentence(name, m.decimals, first.start, first.end, from, to, where)} ` +
    `${second ? `${read.map((r) => r.provider).join(" and ")} return the same two values.` : `Read from one RPC (${read[0]!.provider}).`} ` +
    `Mint and burn events between the blocks were not counted${to - from > COUNTED ? ` (that is done for spans of up to ${COUNTED} blocks)` : ""}.`,
    { chain, token_address: token, block_number: to, symbol: m.symbol, decimals: m.decimals, total_supply: fmt(first.end), total_supply_raw: first.end.toString(),
      providers: read, providers_agree: second ? true : null, confidence: second ? 0.95 : 0.8, source: "eth_call totalSupply() at both blocks" });
}

async function readSupply(chain: string, token: string, urls: string[], chainNamed: boolean, past: number | null): Promise<TokenSupplyResult> {
  const head = await rpc(urls[0]!, "eth_blockNumber", []) ?? await rpc(urls[1] ?? urls[0]!, "eth_blockNumber", []);
  if (!head || !/^0x[\da-f]+$/i.test(head)) {
    return empty("unknown", `Unknown: the ${chainLabel(chain)} RPCs did not report a block height, so nothing could be read.`, { chain, token_address: token, error: "upstream_unavailable" });
  }
  const latest = Number(BigInt(head)) - (LAG[chain] ?? 1);
  if (past !== null && past > latest) {
    return empty("unknown", `Block ${past} on ${chainLabel(chain)} has not been produced yet (the latest read is ${latest}), so it has no supply to read.`, { chain, token_address: token, error: "future_block" });
  }
  const block = past ?? latest;
  const tag = `0x${block.toString(16)}`;
  const asked = past === null ? urls : pastRpcs(chain);
  const all = await Promise.all(asked.map((u) => readContract(u, token, tag)));
  // At a past block the nodes that hold its state are the two compared.
  const picked = past === null ? all.map((_, i) => i) : [...all.keys()].sort((a, b) => Number(all[b]!.totalSupply !== null) - Number(all[a]!.totalSupply !== null)).slice(0, 2);
  const reads = picked.map((i) => all[i]!);
  urls = picked.map((i) => asked[i]!);
  // A public node that keeps only recent state answers an old block with an error, or with nothing. Neither says that the
  // contract is not a token, and neither is replaced with today's figure.
  if (past !== null && reads.every((r) => r.totalSupply === null)) {
    const codes = await Promise.all(asked.map((u) => rpc(u, "eth_getCode", [token, tag])));
    if (codes.includes("0x")) {
      return empty("not_a_token", `${token} had no contract code on ${chainLabel(chain)} at block ${past} (not yet deployed, or not a contract), so it had no token supply there.`,
        { chain, token_address: token, block_number: past, error: "no_contract_at_block" });
    }
    return empty("unknown", `The public nodes returned no state for block ${past} on ${chainLabel(chain)}, so the supply at that block is not known here. The current supply would be a different figure and is not given instead.`,
      { chain, token_address: token, block_number: past, error: "history_unavailable" });
  }
  return verdictFor(chain, token, block, urls.map((u) => new URL(u).hostname), reads, chainNamed);
}
