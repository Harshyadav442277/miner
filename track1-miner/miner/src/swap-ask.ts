/** What a swap question asks for: the amount, the two tokens and the chain. Pure. */
import { CHAINS } from "./swap-quotes";

export interface SwapAsk { chain: string; from: string; to: string; /** Units of the sold token, as decimal text. */ amount: string; amountStated: boolean; /** An amount asked to be received, beside a different one sent to sell. */ notQuoted?: string }
export type SwapProblem = { problem: string; code: string };

const NAMES: Record<string, string> = {
  ETH: "WETH", ETHER: "WETH", ETHEREUM: "WETH", WETH: "WETH", USDC: "USDC", USDT: "USDT", TETHER: "USDT", DAI: "DAI", WBTC: "WBTC", BTC: "WBTC", BITCOIN: "WBTC",
  CBBTC: "CBBTC", LINK: "LINK", CHAINLINK: "LINK", UNI: "UNI", UNISWAP: "UNI", AAVE: "AAVE", ARB: "ARB",
  SHIB: "SHIB", PEPE: "PEPE", LDO: "LDO", LIDO: "LDO", MKR: "MKR", COMP: "COMP", CRV: "CRV", WSTETH: "WSTETH", ENS: "ENS", ENA: "ENA", ONDO: "ONDO", GRT: "GRT", USDE: "USDE", PYUSD: "PYUSD", EURC: "EURC", APE: "APE", SUSHI: "SUSHI", AERO: "AERO",
};
const CHAIN_NAMES: Record<string, string> = { ethereum: "ethereum", eth: "ethereum", mainnet: "ethereum", "1": "ethereum", base: "base", "8453": "base", arbitrum: "arbitrum", "arbitrum one": "arbitrum", arb: "arbitrum", "42161": "arbitrum" };
const OTHER_CHAIN = /\b(?:solana|polygon|optimism|bsc|bnb chain|avalanche|gnosis|linea|scroll|zksync|unichain|sui)\b/i;
const SCALE: Record<string, number> = { k: 3, thousand: 3, m: 6, mm: 6, million: 6 };

/** "250,000", "1.5k" or "2 million" as plain decimal text, or null. Pure. */
export function decimalText(digits: string, scale = ""): string | null {
  const d = digits.replace(/[,_]/g, "");
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(d)) return null;
  const [whole = "", part = ""] = d.split(".");
  const by = SCALE[scale.toLowerCase()] ?? 0;
  const shifted = `${whole}${part.padEnd(by, "0").slice(0, by)}`.replace(/^0+(?=\d)/, "") || "0";
  const rest = part.slice(by).replace(/0+$/, "");
  return rest ? `${shifted}.${rest}` : shifted;
}

/** Decimal text in a token's smallest unit, or null when it has more decimals than the token. Pure. */
export function baseUnits(amount: string, decimals: number): bigint | null {
  const [whole = "0", part = ""] = amount.split(".");
  return part.length > decimals ? null : BigInt(whole + part.padEnd(decimals, "0"));
}

const token = (s: string): string | undefined => NAMES[s.toUpperCase()];
const WORD = "([A-Za-z]{2,10})";
const AMOUNT = "\\$?((?:\\d[\\d,_]*)?\\.?\\d+)\\s*(k|m|mm|thousand|million)?";

const EXACT = "(?:exactly|precisely|about|around|at\\s+least|a\\s+total\\s+of|another)?\\s*";
const UNIT = `${AMOUNT}\\s+(?!(?:worth|of\\s+my)\\b)${WORD}\\b(?!\\s+worth\\b)`;
/** An amount beside a verb of getting ("buy exactly 2 ETH"), after the token sold ("swap USDC for 2 ETH"), or asked the price of. */
const RECEIVED = [
  `\\b(?:buy|buying|purchase|purchasing|get|getting|receive|receiving|obtain|acquire|acquiring|end\\s+up\\s+with|want|need)\\s+${EXACT}${UNIT}`,
  `\\b(?:swap|swapping|trade|convert|exchange|exchanging|sell|selling|turn|route|spend|pay|use|using)\\s+(?:my\\s+|some\\s+|enough\\s+)?(?:[A-Za-z]{2,10})\\s*(?:for|to|into|->|→)\\s*(?:get\\s+|buy\\s+|receive\\s+)?${EXACT}${UNIT}`,
  `\\bhow\\s+(?:much|many)\\s+[A-Za-z]{2,10}\\b[^?.]{0,40}\\b(?:need|needed|take|takes|cost|costs|pay|spend|require|required)\\b[^?.]{0,30}?${UNIT}`,
].map((p) => new RegExp(p, "i"));

/**
 * The amount a request asks to receive, or null when its amount is one to sell. Every quote here is for an amount sold: "buy exactly
 * 2 ETH with USDC" was quoted as a sale of 1 USDC (2026-12-29). An amount written in the bought token is one too. Pure.
 */
export function receivedAmount(question: string, amountParam: string, to: string | undefined): string | null {
  const own = new RegExp(`^\\s*${AMOUNT}\\s+${WORD}\\s*$`, "i").exec(amountParam);
  if (own && to && token(own[3]!) === to) return `${own[1]}${own[2] ?? ""} ${own[3]}`;
  for (const re of RECEIVED) {
    const m = re.exec(question);
    if (!m || !token(m[3]!)) continue;
    const said = decimalText(m[1]!, m[2]), param = /^\s*([\d,_.]+)/.exec(amountParam)?.[1];
    // An amount parameter that names another figure is the amount to sell, as it is described.
    if (param && decimalText(param) !== said) continue;
    return `${m[1]}${m[2] ? ` ${m[2]}` : ""} ${m[3]}`;
  }
  return null;
}

const exactOutput = (received: string): SwapProblem => ({ code: "exact_output_unsupported",
  problem: `An exact amount to receive (${received}) cannot be quoted here: every route is quoted for an amount to sell, so no quote is given in place of the one asked for. Send how much you would sell, such as "swap 5,000 USDC into ETH".` });

/** A token as its issuer writes it. */
const WRITTEN: Record<string, string> = { WETH: "ETH", CBBTC: "cbBTC", WSTETH: "wstETH", USDE: "USDe" };

export function askedSwap(asked: string, pairParam: string, fromParam: string, toParam: string, amountParam: string, chainParam: string): SwapAsk | SwapProblem {
  const supported = (chain: string): string => Object.keys(CHAINS[chain]!.tokens).map((t) => WRITTEN[t] ?? t).join(", ");
  // "10 ETH to USDC on Arbitrum" sent as the pair is a sentence, and is read as the question is.
  const question = pairParam.trim().split(/\s+/).length > 3 || /\d/.test(pairParam) ? `${asked} swap ${pairParam}`.trim() : asked;
  const named = chainParam.trim() || (/\b(?:on|via|at)\s+(arbitrum one|arbitrum|base|ethereum|mainnet)\b/i.exec(question)?.[1] ?? "");
  const chain = named ? CHAIN_NAMES[named.toLowerCase()] : "ethereum";
  if (!chain || (!chainParam.trim() && OTHER_CHAIN.test(question))) {
    return { code: "unsupported_chain", problem: `Routes are quoted on Ethereum, Base and Arbitrum only${named ? `, not ${named.slice(0, 30)}` : ""}. Name one of those.` };
  }
  let from = token(fromParam.trim()), to = token(toParam.trim());
  let unknown = [fromParam, toParam].map((s) => s.trim()).find((s) => s && !token(s));
  // "ETHUSDC", the way exchanges write a pair, is split where the end is a token quoted here.
  const joined = /^\s*([A-Za-z]{2,6}?)(USDC|USDT|DAI|WETH|ETH|WBTC)\s*$/i.exec(pairParam);
  const pair = /^\s*([A-Za-z]{2,10})\s*(?:\/|-|_|>|→|\s+to\s+)+\s*([A-Za-z]{2,10})\s*$/i.exec(pairParam) ?? (joined && token(joined[1]!) ? joined : null);
  if (pair && !from && !to) {
    [from, to] = [token(pair[1]!), token(pair[2]!)];
    unknown = !from ? pair[1] : !to ? pair[2] : undefined;
  }
  const received = receivedAmount(question, amountParam, to);
  if (received) return exactOutput(received);
  const amountOnly = new RegExp(`^\\s*${AMOUNT}\\b`, "i").exec(amountParam);
  let amount = amountOnly ? decimalText(amountOnly[1]!, amountOnly[2]) : null;
  if (amountParam.trim() && !amount) return { code: "invalid_amount", problem: `"${amountParam.slice(0, 40)}" is not an amount. Send the number of units to sell, such as 1 or 250000.` };
  // "250,000 USDC into WETH", "1.5k USDC for ETH", "10 ETH -> USDC"
  const said = new RegExp(`${AMOUNT}\\s+(?:of\\s+|worth of\\s+)?${WORD}\\s*(?:to|into|for|in|->|→|/)\\s*(?:the\\s+)?${WORD}\\b`, "i").exec(question);
  const buy = said ? null : new RegExp(`\\bbuy(?:ing)?\\s+${WORD}\\s+(?:with|using|for)\\s+${AMOUNT}\\s+${WORD}\\b`, "i").exec(question);
  if (buy && !from && !to) {
    from = token(buy[4]!); to = token(buy[1]!);
    unknown ??= !from ? buy[4] : !to ? buy[1] : undefined;
    amount ??= decimalText(buy[2]!, buy[3]);
  } else if (said) {
    if (!from && !to) { from = token(said[3]!); to = token(said[4]!); unknown ??= !from ? said[3] : !to ? said[4] : undefined; }
    amount ??= decimalText(said[1]!, said[2]);
  } else if (!from || !to) {
    // "best route to swap ETH for USDC": a pair with no size.
    const bare = new RegExp(`\\b(?:swap|sell|selling|trade|convert|exchange|exchanging|route)\\s+(?:for\\s+|from\\s+)?${WORD}\\s*(?:to|into|for|->|→|/)\\s*${WORD}\\b`, "i").exec(question);
    if (bare && !from && !to) { from = token(bare[1]!); to = token(bare[2]!); if (!from || !to) unknown ??= !from ? bare[1] : bare[2]; }
  }
  // "How much ETH can I get selling 120 USDC?": the token bought is named before the amount sold.
  if (!from && !to) {
    const sale = /\bhow\s+(?:much|many)\s+([A-Za-z]{2,10})\s+(?:can|could|would|will|do|does)\s+(?:i|we|you|one)\s+(?:get|receive)\s+(?:by\s+|if\s+(?:i|we)\s+)?(?:selling|sell|swapping|swap|trading|for|from)\s+(\d[\d,_]{0,19}(?:\.\d{1,18})?)\s+([A-Za-z]{2,10})\b/i.exec(question);
    if (sale && token(sale[1]!) && token(sale[3]!)) { from = token(sale[3]!); to = token(sale[1]!); amount ??= decimalText(sale[2]!); unknown = undefined; }
  }
  // "How much USDC would I get for 2 ETH?" beside pair=ETH/USDC: the amount is there, in the token sold.
  if (from && to && amount === null) {
    const said = [...question.matchAll(new RegExp(`(?<![\\w.])${AMOUNT}\\s+${WORD}\\b`, "gi"))];
    const sold = said.find((m) => token(m[3]!) === from), bought = said.find((m) => token(m[3]!) === to);
    if (sold) amount = decimalText(sold[1]!, sold[2]);
    else if (bought) return exactOutput(bought[0].trim());
  }
  if (!from || !to) {
    return { code: unknown ? "unsupported_token" : "no_pair", problem: unknown
      ? `${unknown.slice(0, 20)} is not one of the tokens quoted on ${chain} here: ${supported(chain)}.`
      : `No token pair was found. Name what to sell, how much and what to buy, such as "swap 250,000 USDC into ETH on Base". Tokens on ${chain}: ${supported(chain)}.` };
  }
  if (from === to) return { code: "same_token", problem: "The two tokens are the same asset, so there is nothing to route: ETH and WETH convert one to one by wrapping." };
  const missing = [from, to].find((t) => !CHAINS[chain]!.tokens[t]);
  if (missing) return { code: "unsupported_token", problem: `${WRITTEN[missing] ?? missing} is not one of the tokens quoted on ${chain} here: ${supported(chain)}.` };
  if (amount !== null && !/[1-9]/.test(amount)) return { code: "invalid_amount", problem: "The amount to sell is zero. Send a positive amount." };
  const wanted = receivedAmount(question, "", to);
  const notQuoted = wanted && token(wanted.split(" ").pop()!) === to ? { notQuoted: wanted } : {};
  return { chain, from, to, amount: amount ?? "1", amountStated: amount !== null, ...notQuoted };
}
