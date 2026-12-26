/**
 * FINANCIAL_DATA — market data and statistics, deliberately *beyond* one price.
 *
 * The canonical description draws the line itself:
 *
 *   "Query asks for market data, company fundamentals, or financial statistics
 *    beyond a single quoted price. Example: 'Give the market cap and 24h trading
 *    volume for token X on base.' or 'What is Apple's P/E ratio and revenue
 *    growth this quarter?' … Not: 'What is the price of token X?' or 'What is
 *    Apple's share price?' alone (single quoted price) → CRYPTO_PRICE or
 *    STOCK_PRICE."
 *
 * So a bare price is the WRONG answer here even when it is the right number, and
 * the two worked examples are different asset classes. This file therefore
 * answers two subjects from two sources:
 *
 *   token   — GeckoTerminal: price, market cap, fully diluted valuation, 24h
 *             volume and supply, keyed by contract address and chain. The same
 *             provider tvl.ts already uses.
 *   equity  — Yahoo's chart endpoint: last price, day range, volume, 52-week
 *             range and change on the day, with the ticker resolved from a
 *             company name through Yahoo's search endpoint.
 *
 *   filings — SEC EDGAR's XBRL API (fundamentals.ts): revenue, net income, EPS
 *             and the other 10-K line items, with year-over-year growth. Added
 *             for rank-loss report F8 (2026-09-15), where a revenue question
 *             was answered with a trading range.
 *
 * WHAT IS HONESTLY NOT COVERED. P/E and margins sit behind Yahoo's
 * `quoteSummary`, which returns HTTP 401 "Invalid Crumb" without a session
 * (verified 2026-09-10), and are not 10-K line items. A question asking for a
 * P/E ratio is answered with the data we do hold and an explicit statement that
 * the ratio was not retrieved, rather than a number derived from something else
 * and presented as the ratio.
 */

import { dilutedCapValue, getFundamentals, knownCompany, lookupCik, marketCapValue, metricAsked } from "./fundamentals";
import type { FundamentalFigures } from "./fundamentals";
import { knownAsset, lookupCryptoPrice, requestedDate, type Asset } from "./cryptoprice";
import { notLicensedReason, permitted } from "./sources";
import { compareAnswer, dividendAnswer, marginAnswer } from "./filed-ratios";
import { leadSentence } from "./envelope";

const TIMEOUT_MS = Number(process.env.FINANCIAL_TIMEOUT_MS ?? 5_000);
// Yahoo returns 401 to an unfamiliar user-agent, in the same way ESPN does.
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const GECKO = "https://api.geckoterminal.com/api/v2/networks";
const COINGECKO_MARKETS = "https://api.coingecko.com/api/v3/coins/markets";
const COINGECKO_SIMPLE = "https://api.coingecko.com/api/v3/simple/price";
const COINGECKO_SEARCH = "https://api.coingecko.com/api/v3/search";
const NASDAQ_QUOTE = "https://api.nasdaq.com/api/quote";
const PAPRIKA = "https://api.coinpaprika.com/v1";
const YAHOO_CHART = "https://query1.finance.yahoo.com/v8/finance/chart";
const YAHOO_SEARCH = "https://query1.finance.yahoo.com/v1/finance/search";

/** Chain words to GeckoTerminal network ids. Ethereum last, as in tvl.ts and gas.ts. */
const NETWORKS: Array<[RegExp, string, string]> = [
  [/\bbase\b/i, "base", "base"],
  [/\barbitrum\b|\barb\b/i, "arbitrum", "arbitrum"],
  [/\boptimism\b|\bop\s+mainnet\b/i, "optimism", "optimism"],
  [/\bpolygon\b|\bmatic\b/i, "polygon_pos", "polygon"],
  [/\bbsc\b|\bbnb\b|\bbinance smart chain\b/i, "bsc", "bsc"],
  [/\bavalanche\b|\bavax\b/i, "avax", "avalanche"],
  [/\bsolana\b/i, "solana", "solana"],
  [/\bethereum\b|\bmainnet\b|\beth\b|\bl1\b/i, "eth", "ethereum"],
];

export type FinancialSubject = "token" | "coin" | "equity";
export type FinancialVerdict = "financial_data" | "not_found" | "unknown";

export interface FinancialResult {
  subject: FinancialSubject | null;
  name: string | null;
  chain: string | null;
  verdict: FinancialVerdict;
  confidence: number;
  reason: string;
  error?: string;
  /** Set when the answer came from a 10-K rather than from market data. */
  fundamentals?: FundamentalFigures;
  /** The figures the prose was written from, for a caller that reads fields. */
  data?: MarketFigures;
  /** FINANCIAL_DATA's `metrics`: the other figures the answer reports, as written. */
  metrics?: string;
}

/** Every figure is the provider's own value, unrounded; null means not published. */
export type MarketFigures = Record<string, string | number | null>;

const num = (n: number): number | null => (Number.isFinite(n) ? n : null);
/** A provider value as a field: null stays null rather than becoming Number(null) === 0. */
const field = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : num(Number(v)));

/**
 * The declared `symbol`, as a ticker. FINANCIAL_DATA's `asset` ("Company, token or market") is mapped onto it, so
 * it often holds a name. Any word of one to six letters passed the ticker check, so "Apple", "Tesla", "NVIDIA" and
 * "Solana" were looked up as tickers and found nothing (production, 2026-11-17), while "Bitcoin" worked only because
 * it has seven letters. A name in the company or coin table becomes that ticker or coin symbol; anything else
 * is upper-cased as before. Pure.
 */
export function declaredSymbol(raw: string): string {
  const s = String(raw ?? "").trim();
  const upper = s.toUpperCase();
  if (!s || /^[A-Z][A-Z.-]{0,5}$/.test(s) && s === upper && s.length <= 4) return upper; // already a ticker: AAPL, BTC
  const company = knownCompany(s);
  if (company) return company;
  const coin = knownAsset(s);
  if (coin) return coin.symbol;
  return upper;
}

/** An EVM contract address makes the question a token question outright. */
export function contractAddress(text: string): string | null {
  return String(text ?? "").match(/\b0x[a-fA-F0-9]{40}\b/)?.[0]?.toLowerCase() ?? null;
}

export function resolveNetwork(text: string): { gecko: string; label: string } | null {
  const hit = NETWORKS.find(([re]) => re.test(String(text ?? "")));
  return hit ? { gecko: hit[1], label: hit[2] } : null;
}

/** Words that look like tickers but are ordinary English, so they are not treated as one. */
const NOT_A_TICKER = new Set([
  "THE", "AND", "FOR", "WHAT", "IS", "ARE", "PE", "P", "E", "USD", "EUR", "GBP", "CEO", "IPO",
  "ETF", "API", "USA", "US", "UK", "EU", "Q1", "Q2", "Q3", "Q4", "YOY", "TTM", "EPS", "GIVE",
  "THIS", "THAT", "WITH", "FROM", "DATA", "CAP", "24H", "VS", "ON", "IN", "OF", "TO", "A", "AN",
]);

/**
 * A ticker written explicitly, e.g. "AAPL" or "$TSLA".
 *
 * A bare uppercase run is ambiguous with ordinary words in a sentence, so this
 * only accepts a `$`-prefixed symbol or an uppercase token that is not common
 * English. A miss here falls through to the company-name search, which is the
 * safer resolver.
 */
export function explicitTicker(text: string): string | null {
  const s = String(text ?? "");
  const dollar = s.match(/\$([A-Za-z][A-Za-z.-]{0,5})\b/);
  if (dollar?.[1]) return dollar[1].toUpperCase();
  for (const m of s.matchAll(/\b([A-Z][A-Z.]{1,5})\b/g)) {
    const t = m[1] ?? "";
    if (!NOT_A_TICKER.has(t.replace(/\./g, ""))) return t;
  }
  return null;
}

/**
 * Words that open a question rather than name a company. A capitalised run is
 * matched greedily, so "Will Sandoz's Fidaxomicin sales exceed expectations?"
 * yielded the name "Will Sandoz" — and Yahoo's search resolves "Sandoz" to
 * SDZ.SW and "Will Sandoz" to nothing at all. This is the "Will Dubai" defect
 * that refused fourteen WEATHER_CHECK questions, in a second intent.
 */
const NOT_A_COMPANY = new Set([
  "will", "is", "are", "was", "were", "do", "does", "did", "can", "could",
  "should", "would", "has", "have", "had", "what", "when", "why", "how",
  "which", "who", "the", "a", "an", "give", "show", "tell", "report",
  "provide", "and", "for", "of", "about", "in", "on", "to",
]);

/** Stop words trimmed off both ends of a capitalised run, never from the middle. */
function trimName(run: string): string | null {
  let words = run.split(/\s+/).filter(Boolean);
  while (words.length && NOT_A_COMPANY.has(words[0]!.toLowerCase())) words = words.slice(1);
  while (words.length && NOT_A_COMPANY.has(words[words.length - 1]!.toLowerCase())) words = words.slice(0, -1);
  return words.length ? words.join(" ") : null;
}

/**
 * The company name for the ticker search.
 *
 * A possessive or an "of X" phrase is the strongest signal, and a leading
 * capitalised run is the fallback: twelve of the fourteen routed FINANCIAL_DATA
 * questions are "Will <subject> ...?" and named no company by either of the
 * first two patterns, so every one was refused. Yahoo's search stays the
 * arbiter — "Zepbound", "YESAFILI" and "Novitium Pharma" resolve to nothing
 * there and are still refused rather than answered with a guess.
 */
export function companyName(text: string): string | null {
  const s = String(text ?? "").replace(/[?!.]+\s*$/, "");
  const poss = s.match(/\b([A-Z][\w&.-]*(?:\s+[A-Z][\w&.-]*){0,3})['’]s\b/);
  if (poss?.[1]) {
    const trimmed = trimName(poss[1]);
    if (trimmed) return trimmed;
  }
  const of = s.match(/\b(?:for|of|about)\s+([A-Z][\w&.-]*(?:\s+[A-Z][\w&.-]*){0,3})/);
  if (of?.[1]) {
    const trimmed = trimName(of[1]);
    if (trimmed) return trimmed;
  }
  for (const m of s.matchAll(/\b[A-Z][\w&.-]*(?:\s+[A-Z][\w&.-]*){0,3}/g)) {
    const trimmed = trimName(m[0]);
    // One capitalised letter is an initial, not a searchable name.
    if (trimmed && trimmed.length > 1) return trimmed;
  }
  return null;
}

async function getJson(url: string): Promise<unknown> {
  const r = await fetch(url, {
    headers: { accept: "application/json", "user-agent": UA },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

const money = (n: number): string => `$${Math.round(n).toLocaleString("en-US")}`;
const human = (n: number): string =>
  Math.abs(n) >= 1e12 ? `$${(n / 1e12).toFixed(2)} trillion`
    : Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)} billion`
      : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(2)} million`
        : money(n);
/** Prices need more precision than totals; a sub-cent token price must not round to $0. */
const price = (n: number): string =>
  n >= 1 ? `$${n.toFixed(2)}` : `$${n.toPrecision(4).replace(/0+$/, "").replace(/\.$/, "")}`;

/** Whether the question asked for fundamentals we cannot retrieve. */
export function asksFundamentals(text: string): string[] {
  const s = String(text ?? "");
  const found: string[] = [];
  if (/\bp\/?e\b|price[- ]to[- ]earnings/i.test(s)) found.push("price-to-earnings ratio");
  if (/\brevenue growth\b|\brevenue\b/i.test(s)) found.push("revenue growth");
  if (/\bmargin/i.test(s)) found.push("margins");
  if (/\beps\b|earnings per share/i.test(s)) found.push("earnings per share");
  if (/\bdividend\s+yield\b/i.test(s)) found.push("dividend yield");
  return found;
}

export async function tokenData(address: string, network: string, label: string): Promise<FinancialResult> {
  const base = { subject: "token" as const, name: null, chain: label };
  // GeckoTerminal's API is under CoinGecko's API terms, which bar redistribution (GAPS G230).
  if (!permitted(GECKO)) {
    return { ...base, verdict: "unknown", confidence: 0, error: "not_licensed",
      reason: `No market data is given for the token ${address} on ${label}: ${notLicensedReason(GECKO)}` };
  }
  let a: Record<string, unknown>;
  try {
    const j = (await getJson(`${GECKO}/${network}/tokens/${encodeURIComponent(address)}`)) as {
      data?: { attributes?: Record<string, unknown> };
    };
    if (!j.data?.attributes) {
      return {
        ...base, verdict: "not_found", confidence: 0.5,
        reason:
          `No market data is tracked for the token at ${address} on ${label}. The contract was not ` +
          `found in the indexed markets, so no figures are reported for it.`,
      };
    }
    a = j.data.attributes;
  } catch (e) {
    if (String((e as Error).message) === "HTTP 404") {
      return {
        ...base, verdict: "not_found", confidence: 0.5,
        reason: `No market data is tracked for the token at ${address} on ${label}.`,
      };
    }
    return {
      ...base, verdict: "unknown", confidence: 0,
      reason:
        `Market data for the token at ${address} on ${label} could not be retrieved because the ` +
        `market data provider did not respond. This is an availability problem here, not a ` +
        `statement that the token has no market.`,
      error: "provider_unavailable",
    };
  }

  const sym = String(a.symbol ?? "") || "the token";
  const nm = String(a.name ?? "") || sym;
  const p = Number.parseFloat(String(a.price_usd ?? ""));
  const mcap = Number.parseFloat(String(a.market_cap_usd ?? ""));
  const fdv = Number.parseFloat(String(a.fdv_usd ?? ""));
  const vol = Number.parseFloat(String((a.volume_usd as { h24?: string } | undefined)?.h24 ?? ""));

  // At least one statistic beyond the price must exist, or this is a
  // CRYPTO_PRICE answer wearing the wrong hat.
  const stats: string[] = [];
  if (Number.isFinite(mcap) && mcap > 0) stats.push(`a market capitalisation of ${money(mcap)} (${human(mcap)})`);
  if (Number.isFinite(vol) && vol > 0) stats.push(`24-hour trading volume of ${money(vol)} (${human(vol)})`);
  if (Number.isFinite(fdv) && fdv > 0) stats.push(`a fully diluted valuation of ${money(fdv)} (${human(fdv)})`);

  if (stats.length === 0) {
    return {
      ...base, name: nm, verdict: "not_found", confidence: 0.4,
      reason:
        `The token at ${address} on ${label} is ${nm} (${sym}), but no market capitalisation, ` +
        `volume or valuation figures are published for it, so no financial statistics are reported.`,
    };
  }

  const priced = Number.isFinite(p) ? ` It last traded at ${price(p)}.` : "";
  return {
    ...base, name: nm, verdict: "financial_data", confidence: 0.9,
    reason:
      `${nm} (${sym}) at ${address} on ${label} has ${stats.join(", ")}.${priced} ` +
      `These are market statistics for the token, not a single quoted price.`,
    data: {
      symbol: sym, name: nm, chain: label, address, currency: "USD", price: field(a.price_usd),
      market_cap: field(a.market_cap_usd), fully_diluted_valuation: field(a.fdv_usd),
      volume_24h: field((a.volume_usd as { h24?: string } | undefined)?.h24),
      source: "geckoterminal", observed_at: new Date().toISOString(),
    },
  };
}

/**
 * A coin named in words ("the market cap and 24h volume of Solana"), read from
 * CoinGecko's market listing — the provider cryptoprice.ts already resolves
 * these names against. Yahoo's chart, the other path a name can reach, carries
 * no market capitalisation for a coin and reports its volume in dollars, which
 * the equity wording called "shares".
 */
export async function coinData(asset: Asset): Promise<FinancialResult | null> {
  // A coin's market statistics came from CoinGecko, which bars redistribution
  // (GAPS G230). Its price alone is still answered by CRYPTO_PRICE (Bitstamp).
  if (!permitted(COINGECKO_MARKETS)) {
    return { subject: "coin", name: asset.name, chain: null, verdict: "unknown", confidence: 0, error: "not_licensed",
      reason: `No market statistics are given for ${asset.name} (${asset.symbol}): ${notLicensedReason(COINGECKO_MARKETS)}` };
  }
  let c: Record<string, unknown> | undefined;
  try {
    const j = (await getJson(`${COINGECKO_MARKETS}?vs_currency=usd&ids=${encodeURIComponent(asset.gecko)}`)) as unknown[];
    c = (Array.isArray(j) ? j[0] : undefined) as Record<string, unknown> | undefined;
  } catch {
    // CoinGecko's simple-price endpoint carries the market cap and volume too: one refused call on Vercel sent
    // "Bitcoin (BTC)" to the equity search, which answered a Bitcoin ETF's $3.7 billion (2026-11-22).
    c = await simpleCoin(asset.gecko);
  }
  // CoinGecko's free tier refuses after about 20 calls a minute, and Vercel's addresses are shared: CoinPaprika is
  // the second source (2026-11-22, "bitcoin" went unknown after a burst).
  if (!c) c = await paprikaCoin(asset);
  if (!c) return null;
  const p = Number(c.current_price);
  const mcap = Number(c.market_cap);
  const vol = Number(c.total_volume);
  const fdv = Number(c.fully_diluted_valuation);
  const hi = Number(c.high_24h);
  const lo = Number(c.low_24h);
  const pct = Number(c.price_change_percentage_24h);
  const stats: string[] = [];
  if (mcap > 0) stats.push(`a market capitalisation of ${money(mcap)} (${human(mcap)})`);
  if (vol > 0) stats.push(`24-hour trading volume of ${money(vol)} (${human(vol)})`);
  if (fdv > 0) stats.push(`a fully diluted valuation of ${money(fdv)} (${human(fdv)})`);
  if (lo > 0 && hi > 0) stats.push(`a 24-hour range of ${price(lo)} to ${price(hi)}`);
  if (field(c.price_change_percentage_24h) !== null) {
    stats.push(`a 24-hour change of ${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`);
  }
  if (!stats.length) return null;
  const priced = p > 0 ? ` It last traded at ${price(p)}.` : "";
  return {
    subject: "coin", name: asset.name, chain: null, verdict: "financial_data", confidence: 0.9,
    reason: `${asset.name} (${asset.symbol}) has ${stats.join(", ")}.${priced} These are market statistics for the coin, not a single quoted price.`,
    data: {
      symbol: asset.symbol, name: asset.name, currency: "USD", price: field(c.current_price),
      market_cap: field(c.market_cap), fully_diluted_valuation: field(c.fully_diluted_valuation),
      volume_24h: field(c.total_volume), low_24h: field(c.low_24h), high_24h: field(c.high_24h),
      change_pct_24h: field(c.price_change_percentage_24h), circulating_supply: field(c.circulating_supply),
      source: typeof c.source === "string" ? c.source : "coingecko", observed_at: typeof c.last_updated === "string" ? c.last_updated : new Date().toISOString(),
    },
  };
}

/** The markets row's fields from CoinGecko's simple-price endpoint, or undefined when it fails too. */
async function simpleCoin(gecko: string): Promise<Record<string, unknown> | undefined> {
  try {
    const j = (await getJson(`${COINGECKO_SIMPLE}?ids=${encodeURIComponent(gecko)}&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true&include_24hr_change=true&include_last_updated_at=true`)) as Record<string, Record<string, number>>;
    const r = j?.[gecko];
    if (!r || !(Number(r.usd) > 0)) return undefined;
    return { current_price: r.usd, market_cap: r.usd_market_cap, total_volume: r.usd_24h_vol, price_change_percentage_24h: r.usd_24h_change,
      last_updated: r.last_updated_at ? new Date(r.last_updated_at * 1000).toISOString() : undefined };
  } catch {
    return undefined;
  }
}

/** The markets row's fields from CoinPaprika: its search finds the coin by name, matched on the symbol. */
async function paprikaCoin(asset: Asset): Promise<Record<string, unknown> | undefined> {
  if (!permitted(PAPRIKA)) return undefined;
  try {
    const s = (await getJson(`${PAPRIKA}/search?q=${encodeURIComponent(asset.name)}&c=currencies&limit=5`)) as { currencies?: Array<{ id?: string; symbol?: string; rank?: number }> };
    const hit = (s.currencies ?? []).find((c) => c.id && c.symbol?.toUpperCase() === asset.symbol.toUpperCase() && Number(c.rank) > 0);
    if (!hit) return undefined;
    const t = (await getJson(`${PAPRIKA}/tickers/${encodeURIComponent(hit.id!)}`)) as { last_updated?: string; quotes?: { USD?: Record<string, number> } };
    const q = t.quotes?.USD;
    if (!q || !(Number(q.price) > 0)) return undefined;
    return { current_price: q.price, market_cap: q.market_cap, total_volume: q.volume_24h, price_change_percentage_24h: q.percent_change_24h,
      last_updated: t.last_updated, source: "coinpaprika" };
  } catch {
    return undefined;
  }
}

/**
 * A coin the asset table does not hold ("TRON", "Uniswap", "Toncoin"), from CoinGecko's search: the top hit, when it
 * is a top-300 coin whose name or symbol is the asset asked. "TRON" was answered as the stock Tron Inc. (2026-11-22).
 * MetaDAO (rank 302) is not "META", and Apple xStock is not "Apple". Null on a miss or an outage.
 */
export async function searchCoin(name: string): Promise<(Asset & { by: "name" | "symbol"; rank: number }) | null> {
  const n = String(name ?? "").trim();
  // CoinGecko names Polygon's coin "POL (ex-MATIC)", so its search does not match the name asked.
  if (/^(?:polygon|matic|pol)$/i.test(n)) return { name: "Polygon", symbol: "POL", gecko: "polygon-ecosystem-token", by: "name", rank: 1 };
  if (!n || n.split(/\s+/).length > 4 || !permitted(COINGECKO_SEARCH)) return null;
  try {
    const j = (await getJson(`${COINGECKO_SEARCH}?query=${encodeURIComponent(n)}`)) as { coins?: Array<{ id?: string; name?: string; symbol?: string; market_cap_rank?: number | null }> };
    return pickCoin(n, j.coins ?? []);
  } catch {
    // Rate-limited: CoinPaprika's search, by the same rule. Its id is not a CoinGecko id, so coinData reads it there.
    if (!permitted(PAPRIKA)) return null;
    try {
      const s = (await getJson(`${PAPRIKA}/search?q=${encodeURIComponent(n)}&c=currencies&limit=3`)) as { currencies?: Array<{ id?: string; name?: string; symbol?: string; rank?: number }> };
      return pickCoin(n, (s.currencies ?? []).map((c) => ({ id: c.id, name: c.name, symbol: c.symbol, market_cap_rank: c.rank })));
    } catch {
      return null;
    }
  }
}

/** The search hit that is the asset asked, by the rule above. Pure. */
export function pickCoin(asked: string, coins: Array<{ id?: string; name?: string; symbol?: string; market_cap_rank?: number | null }>): (Asset & { by: "name" | "symbol"; rank: number }) | null {
  const a = asked.trim().toLowerCase();
  const top = coins[0];
  if (!top?.id || !top.name || !top.symbol || !(Number(top.market_cap_rank) > 0 && Number(top.market_cap_rank) <= 300)) return null;
  const name = top.name.toLowerCase();
  const by = name === a || name.includes(`(prev. ${a})`) ? "name" : a.length >= 3 && top.symbol.toLowerCase() === a ? "symbol" : null;
  return by ? { name: top.name, symbol: top.symbol.toUpperCase(), gecko: top.id, by, rank: Number(top.market_cap_rank) } : null;
}

/** Market capitalisation from Nasdaq's quote summary, for a company whose SEC cover gives no current share count. */
async function nasdaqCap(ticker: string): Promise<number | null> {
  if (!permitted(NASDAQ_QUOTE)) return null;
  try {
    const j = (await getJson(`${NASDAQ_QUOTE}/${encodeURIComponent(ticker.replace("-", "."))}/summary?assetclass=stocks`)) as { data?: { summaryData?: { MarketCap?: { value?: string } } } };
    const v = Number(String(j.data?.summaryData?.MarketCap?.value ?? "").replace(/[$,]/g, ""));
    return v > 0 ? Math.round(v) : null;
  } catch {
    return null;
  }
}

/**
 * @param filingsOutage the fundamental asked for, when SEC EDGAR did not answer
 *   for it — so the market data is not read as a claim that the figure is absent.
 */
export async function equityData(query: string, ticker: string, filingsOutage?: string): Promise<FinancialResult> {
  const base = { subject: "equity" as const, name: null, chain: null };
  // Yahoo bars resale (GAPS G230). Figures from a company's SEC filings are
  // still answered on the path above; trading data is not.
  if (!permitted(YAHOO_CHART)) {
    return { ...base, verdict: "unknown", confidence: 0, error: "not_licensed",
      reason: `No trading data is given for ${ticker}: ${notLicensedReason(YAHOO_CHART)} ` +
        `Figures from its SEC filings, such as revenue or earnings per share, are answered when the question names one.` };
  }
  let meta: Record<string, unknown>;
  try {
    const j = (await getJson(`${YAHOO_CHART}/${encodeURIComponent(ticker)}?range=5d&interval=1d`)) as {
      chart?: { result?: Array<{ meta?: Record<string, unknown>; indicators?: { quote?: Array<{ close?: Array<number | null> }> } }> };
    };
    const m = j.chart?.result?.[0]?.meta;
    // chartPreviousClose is the close BEFORE the 5-day range, so "the previous close" was four sessions old and every
    // change figure was wrong (MSFT -8.69% against -3.66%, audit 2026-12-05). The previous close is the bar before the last.
    const closes = (j.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? []).filter((c): c is number => typeof c === "number" && Number.isFinite(c));
    if (m && closes.length >= 2) m.chartPreviousClose = closes[closes.length - 2];
    if (!m) {
      return {
        ...base, verdict: "not_found", confidence: 0.5,
        reason: `No market data was found for the symbol ${ticker}.`,
      };
    }
    meta = m;
  } catch (e) {
    if (/^HTTP (404|400)$/.test(String((e as Error).message))) {
      return {
        ...base, verdict: "not_found", confidence: 0.5,
        reason: `No market data was found for the symbol ${ticker}.`,
      };
    }
    return {
      ...base, verdict: "unknown", confidence: 0,
      reason:
        `Market data for ${ticker} could not be retrieved because the market data provider did not ` +
        `respond. This is an availability problem here, not a statement about the company.`,
      error: "provider_unavailable",
    };
  }

  const nm = String(meta.longName ?? meta.shortName ?? ticker);
  const cur = String(meta.currency ?? "USD");
  const last = Number(meta.regularMarketPrice);
  const prev = Number(meta.chartPreviousClose);
  const hi = Number(meta.regularMarketDayHigh);
  const lo = Number(meta.regularMarketDayLow);
  const vol = Number(meta.regularMarketVolume);
  const wkHi = Number(meta.fiftyTwoWeekHigh);
  const wkLo = Number(meta.fiftyTwoWeekLow);
  // Yahoo lists coins as "SOL-USD"; their volume is in the quote currency, not shares.
  const coin = meta.instrumentType === "CRYPTOCURRENCY";

  const stats: string[] = [];
  if (Number.isFinite(lo) && Number.isFinite(hi)) stats.push(`a day range of ${lo.toFixed(2)} to ${hi.toFixed(2)} ${cur}`);
  if (Number.isFinite(vol) && vol > 0) {
    stats.push(coin
      ? `24-hour trading volume of ${cur === "USD" ? `${money(vol)} (${human(vol)})` : `${vol.toLocaleString("en-US")} ${cur}`}`
      : `volume of ${vol.toLocaleString("en-US")} shares`);
  }
  if (Number.isFinite(wkLo) && Number.isFinite(wkHi)) stats.push(`a 52-week range of ${wkLo.toFixed(2)} to ${wkHi.toFixed(2)} ${cur}`);
  if (Number.isFinite(last) && Number.isFinite(prev) && prev > 0) {
    const pct = ((last - prev) / prev) * 100;
    stats.push(`a change of ${pct >= 0 ? "+" : ""}${pct.toFixed(2)}% against the previous close of ${prev.toFixed(2)} ${cur}`);
  }

  if (stats.length === 0) {
    return {
      ...base, name: nm, verdict: "not_found", confidence: 0.4,
      reason: `${nm} (${ticker}) was found, but no market statistics beyond the last price are published for it.`,
    };
  }

  // Fundamentals are behind an authenticated endpoint. Say so rather than
  // letting the caller read the market data as an answer to a P/E question.
  const wanted = asksFundamentals(query);
  const gap = filingsOutage
    ? ` The ${filingsOutage} was not retrieved because SEC EDGAR, the source for company filings, did not ` +
      `respond. This is an availability problem here, not a statement about the company.`
    : wanted.length
      ? ` The ${wanted.join(" and ")} ${wanted.length > 1 ? "were" : "was"} not retrieved: company ` +
        `fundamentals are not available from this data source, so ${wanted.length > 1 ? "they are" : "it is"} ` +
        `not reported here.`
      : "";
  const priced = Number.isFinite(last) ? ` It last traded at ${last.toFixed(2)} ${cur}.` : "";
  const noCap = coin && /\bmarket\s*cap/i.test(query)
    ? " The market capitalisation was not retrieved: this data source does not publish it for a coin."
    : "";
  const at = Number(meta.regularMarketTime);

  return {
    ...base, ...(coin ? { subject: "coin" as const } : {}), name: nm, verdict: "financial_data", confidence: 0.9,
    reason: `${nm} (${ticker}) has ${stats.join(", ")}.${priced}${gap}${noCap}`,
    data: {
      symbol: ticker, name: nm, currency: cur, price: field(meta.regularMarketPrice),
      previous_close: field(meta.chartPreviousClose), day_low: field(meta.regularMarketDayLow),
      day_high: field(meta.regularMarketDayHigh), volume: field(meta.regularMarketVolume),
      volume_unit: coin ? cur : "shares", week52_low: field(meta.fiftyTwoWeekLow),
      week52_high: field(meta.fiftyTwoWeekHigh), source: "yahoo",
      observed_at: at > 0 ? new Date(at * 1000).toISOString() : new Date().toISOString(),
    },
  };
}

/**
 * Whether a search hit is actually the company that was asked about.
 *
 * Yahoo's search is fuzzy, and fuzzy is dangerous here: "Iran" returns the
 * Brazilian paper company IRANI, and reporting its market data as the answer to
 * "Will Iran's inflation rate decrease?" would be exactly the confidently-wrong
 * answer this miner refuses everywhere else. The first word of the asked name
 * therefore has to appear as a WHOLE word in the hit's own name or symbol —
 * which "SUN PHARMACEUTICAL IND L" satisfies for "Sun Pharma" and "IRANI ON NM"
 * does not satisfy for "Iran".
 */
export function nameMatchesQuote(name: string, quote: { symbol?: string; shortname?: string; longname?: string }): boolean {
  const head = name.split(/\s+/).filter(Boolean)[0] ?? "";
  if (head.length < 3) return false;
  const haystack = [quote.symbol, quote.shortname, quote.longname].filter(Boolean).join(" ").toUpperCase();
  const escaped = head.toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Z0-9])${escaped}([^A-Z0-9]|$)`).test(haystack);
}

/** One Yahoo search, filtered to hits that really name the company asked about. */
async function searchTicker(name: string): Promise<string | null> {
  return (await searchTickerChecked(name)) ?? null;
}

/** Like searchTicker, but `undefined` when the search itself failed, which is not "no such company". */
async function searchTickerChecked(name: string): Promise<string | null | undefined> {
  // Yahoo's search is barred with its quotes (GAPS G230): a name outside the
  // built-in company table resolves to no ticker, and the caller says why.
  if (!permitted(YAHOO_SEARCH)) return null;
  let j: { quotes?: Array<{ symbol?: string; quoteType?: string; shortname?: string; longname?: string }> };
  try {
    j = (await getJson(`${YAHOO_SEARCH}?q=${encodeURIComponent(name)}&quotesCount=5&newsCount=0`)) as typeof j;
  } catch {
    return undefined;
  }
  const quotes = (j.quotes ?? []).filter((q) => q.symbol && nameMatchesQuote(name, q));
  const eq = quotes.find((q) => q.quoteType === "EQUITY" && !q.symbol!.includes("."));
  return eq?.symbol ?? quotes[0]?.symbol ?? null;
}

/**
 * resolveTicker for callers that must tell an outage from an absence. The same
 * up-to-three leading-word attempts, run concurrently so three 5 s searches cost
 * 5 s rather than 15 s of the route's watchdog budget; the longest phrase that
 * resolves wins, as in the sequential version. `outage` is true only when no
 * attempt resolved and at least one attempt failed to get an answer at all.
 */
export async function resolveTickerChecked(name: string): Promise<{ ticker: string | null; outage: boolean }> {
  const words = String(name ?? "").split(/\s+/).filter(Boolean);
  if (!words.length) return { ticker: null, outage: false };
  const lengths: number[] = [];
  for (let length = words.length; length >= 1 && length > words.length - 3; length--) lengths.push(length);
  const hits = await Promise.all(lengths.map((n) => searchTickerChecked(words.slice(0, n).join(" "))));
  const ticker = hits.find((h): h is string => typeof h === "string") ?? null;
  return { ticker, outage: !ticker && hits.some((h) => h === undefined) };
}

/**
 * Company name to ticker, through Yahoo's own search, shortening on a miss.
 *
 * "Will Apple AirPods 5 sell well?" and "Will Hitachi CO2 heat pumps sell well?"
 * name a product after the company, and Yahoo resolves neither phrase; it
 * resolves "Apple" and "Hitachi". So the leading words are tried in turn once
 * the full phrase misses. Yahoo stays the arbiter: "Zepbound", "YESAFILI" and
 * "Novitium Pharma" resolve to nothing at any length and are still refused.
 */
export async function resolveTicker(name: string, shorten = true): Promise<string | null> {
  const words = String(name ?? "").split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  // Shortening a whole SENTENCE is not the same as shortening a name. The
  // fallback that hands this function the raw question would otherwise trim
  // "market data please" down to "market", which Yahoo happily resolves to
  // Vanguard's total-market ETF — a confident answer to a question that named
  // no subject at all. Only a name the extractor actually found is shortened.
  if (!shorten) return searchTicker(words.join(" "));
  // At most three attempts: the search is a network round-trip inside the
  // route's budget, and a name is not made more findable by a fourth trim.
  for (let length = words.length; length >= 1 && length > words.length - 3; length--) {
    const hit = await searchTicker(words.slice(0, length).join(" "));
    if (hit) return hit;
  }
  return null;
}

const DAY_FIGURE = /\b(?:daily\s+(high|low|open|close)|(high|low|open(?:ing)?|clos(?:e|ing))(?:\s+price)?\s+(?:of|for)\b)/i;

/** One day's high, low, open or close of a listed coin, from Bitstamp's daily candle; null when that is not asked. */
async function dayCandle(query: string): Promise<FinancialResult | null> {
  const asked = DAY_FIGURE.exec(query);
  const asset = asked && knownAsset(query);
  const date = asked && requestedDate(query, new Date());
  if (!asked || !asset || !date) return null;
  const r = await lookupCryptoPrice(`${asset.name} price on ${date}`, asset.symbol);
  const word = (asked[1] ?? asked[2]!).toLowerCase().replace("opening", "open").replace("closing", "close") as "high" | "low" | "open" | "close";
  const value = r[word];
  if (r.verdict !== "historical_price" || typeof value !== "number") {
    return { subject: "coin", name: asset.name, chain: null, verdict: "unknown", confidence: 0, error: "upstream_unavailable",
      reason: `The daily ${word} of ${asset.symbol}/USD on ${date} could not be read from Bitstamp, so no figure is given.` };
  }
  return { subject: "coin", name: asset.name, chain: null, verdict: "financial_data", confidence: 0.9,
    data: { date, open: r.open ?? null, high: r.high ?? null, low: r.low ?? null, close: r.close ?? null },
    reason: `The daily ${word} of ${asset.symbol}/USD on Bitstamp on ${date} (UTC) was ${value.toLocaleString("en-US", { maximumFractionDigits: value < 1 ? 6 : 2 })} US dollars.` };
}

export async function getFinancialData(query: string, addressParam = "", symbolParam = ""): Promise<FinancialResult> {
  const address = contractAddress(addressParam) ?? contractAddress(query);
  if (address) {
    const net = resolveNetwork(`${addressParam} ${query}`) ?? { gecko: "eth", label: "ethereum" };
    return tokenData(address, net.gecko, net.label);
  }

  // "the daily high of ETH-USD on Bitstamp on 2026-07-29" was answered with today's market capitalisation (2026-12-26).
  const day = await dayCandle(query);
  if (day) return day;

  const compared = await compareAnswer(query);
  if (compared) return compared;

  // "Establish the depeg risk of USDC and USDT" named a company called Establish, so the coin was passed over for USDATA Corp.,
  // an over-the-counter share whose ticker is also USDC (2026-12-26).
  const read = companyName(query);
  const named = read && /^(?:establish|assess|determine|report|state|provide|compare|analy[sz]e|check|confirm|verify|give|find|show|tell|evaluate|summari[sz]e)$/i.test(read) ? null : read;
  const declared = declaredSymbol(symbolParam);
  const declaredOk = /^[A-Z][A-Z.-]{0,5}$/.test(declared);
  // A margin or a dividend yield is computed from filed figures; the market statistics below answer neither.
  const filer = knownCompany(query) ?? (declaredOk ? declared : null);
  if (filer) {
    const ratio = await marginAnswer(query, filer) ?? await dividendAnswer(query, filer, async () => {
      const p = Number((await equityData("stock price", filer)).data?.["price"]);
      return p > 0 ? p : null;
    });
    if (ratio) return ratio;
  }

  // A coin named in words. The asset table also matches ordinary words ("etc" is
  // Ethereum Classic), so a company named in the question, or a different
  // declared ticker, keeps the question on the equity path.
  const tabled = knownAsset(`${declaredOk ? declared : ""} ${query}`);
  const sameCoin = !named || knownAsset(named)?.gecko === tabled?.gecko;
  const tableCoin = tabled && sameCoin && !knownCompany(query) && (!declaredOk || declared === tabled.symbol) ? tabled : null;
  // A bare asset outside the table (the node sends the asset alone) is looked up as a coin before any ticker search.
  // When a listed company has the ticker asked, only a top-50 coin wins it: TRON (rank 8) is the coin, but DASH is
  // DoorDash, STX Seagate and CAKE the Cheesecake Factory.
  let coin: Asset | null = tableCoin;
  if (!coin && !tabled && !knownCompany(query)) {
    const hit = await searchCoin(named ?? query);
    const listed = hit && hit.rank > 50 ? await lookupCik(declaredOk ? declared : hit.symbol).catch(() => undefined) : null;
    if (hit && listed === null) coin = hit;
  }
  if (coin) {
    const c = await coinData(coin);
    if (c) return c;
    // A named coin is never answered with a stock's figures: the equity search reads "Bitcoin" as a Bitcoin ETF.
    return { subject: "coin", name: coin.name, chain: null, verdict: "unknown", confidence: 0, error: "provider_unavailable",
      reason: `Market statistics for ${coin.name} (${coin.symbol}) could not be retrieved because the market data provider did not respond. ` +
        `This is an availability problem here, not a statement about the coin.` };
  }

  // Rank-loss report F8 (2026-09-15): a revenue question got a trading range.
  // A question naming a 10-K metric is answered from the filing first; an
  // embedded company name needs no search, and NVIDIA is not read as a ticker.
  const wantsFiling = metricAsked(query) !== null;
  const known = wantsFiling ? knownCompany(query) ?? (declaredOk ? declared : null) : null;
  let filingsOutage: string | undefined;
  if (known) {
    const f = await getFundamentals(query, known);
    if (f.status === "answer") return withUnfiledGaps(f.result, query, known);
    if (f.status === "outage") filingsOutage = f.label;
  }

  // The embedded company table resolves a name for market data too: "What is
  // NVIDIA's P/E ratio?" read NVIDIA as a ticker and found no market data.
  const ticker = declaredOk
    ? declared
    : known ?? knownCompany(query) ?? explicitTicker(query) ?? (await (named ? resolveTicker(named) : resolveTicker(query, false)));

  if (!ticker && named && !permitted(YAHOO_SEARCH)) {
    return {
      subject: null, name: named, chain: null, verdict: "unknown", confidence: 0, error: "not_licensed",
      reason: `${named} is not in the built-in company table, and the ticker search that would resolve it is not used: ` +
        `${notLicensedReason(YAHOO_SEARCH)} Name its ticker, for example (AAPL), and figures from its SEC filings can be answered.`,
    };
  }
  if (!ticker) {
    return {
      subject: null, name: null, chain: null, verdict: "unknown", confidence: 0,
      reason:
        "No company, ticker symbol or token contract was identified in this request, so no market " +
        "data could be looked up. Name a listed company or ticker, or a token contract address with " +
        "its chain, and the market statistics for it can be returned.",
      error: "no_subject",
    };
  }
  // A company outside the embedded table, resolved by search, may still be a filer.
  if (wantsFiling && !known) {
    const f = await getFundamentals(query, ticker);
    if (f.status === "answer") return withUnfiledGaps(f.result, query, ticker);
    if (f.status === "outage") filingsOutage = f.label;
  }
  let eq = await equityData(query, ticker, filingsOutage);
  if (eq.verdict === "financial_data" && eq.subject === "equity") {
    // Read alongside the market cap, so the filings cost no extra wall time.
    const filed = filingsOutage ? Promise.resolve([]) : filedSnapshot(ticker);
    const capped = await withMarketCap(eq, ticker, query);
    const snapshot = await filed;
    // Both branches fall through to the P/E below: the market-cap branch used to return first, so a P/E asked of a company whose cap
    // was read was never computed and the answer opened with a day range (held-out H055, 2026-12-06).
    eq = capped ? withFiled(capped, snapshot) : withFiled(eq, snapshot);
  }
  // A P/E asked on its own: the market data already holds the price, so only the EPS is fetched.
  if (eq.verdict === "financial_data" && asksFundamentals(query).includes("price-to-earnings ratio")) {
    const pe = await trailingPE(ticker, eq.reason);
    if (pe) return { ...eq, reason: leadWithPE(eq.reason, pe, String(eq.name ?? ticker)) };
  }
  return eq;
}

/**
 * A computed P/E sentence first, and the "not retrieved" notice it replaces removed: asked for the ratio, the answer's first sentence
 * is the ratio (it was the day range). Pure.
 */
export function leadWithPE(reason: string, pe: string, who: string): string {
  const rest = reason.replace(/ The price-to-earnings ratio (?:and [^.]*?)?was not retrieved:[^.]*\./, "").replace(/ The price-to-earnings ratio and /, " The ");
  return `${pe.replace(/^Its /, `${who}'s `)} ${rest}`;
}

/**
 * Every stock answer carries its market cap: FINANCIAL_DATA scores `market_cap_usd`, and the node sends the asset
 * alone, never the words "market cap". Null when none was found and none was asked for.
 */
/** The market-cap sentence placed in a reason: first when the market cap was the question, else after the statistics. Pure. */
export function placeCap(reason: string, capText: string, asked: boolean, who: string): string {
  return asked ? `${capText.replace(/^Its /, `${who}'s `)} ${reason}` : `${reason} ${capText}`;
}

async function withMarketCap(eq: FinancialResult, ticker: string, query: string): Promise<FinancialResult | null> {
  const price = Number(eq.data?.["price"]);
  const cap = await marketCapValue(ticker, price, String(eq.data?.["currency"] ?? "")).catch(() => null);
  const asked = /\bmarket\s*cap(?:itali[sz]ation)?\b/i.test(query);
  // The answer is the reason's first sentence. Asked for the market capitalisation, the figure leads; it used to follow the
  // day range and volume, so "What is Nvidia's market capitalisation?" was answered with a day range (audit, 2026-12-05).
  const join = (text: string): string => placeCap(eq.reason, text, asked, String(eq.name ?? ticker));
  if (cap) return { ...eq, data: { ...(eq.data ?? {}), market_cap: cap.usd }, reason: join(cap.text) };
  // Alphabet, Meta and Visa tag their shares by class only, so the SEC cover has no current total (2026-11-22).
  const nq = await nasdaqCap(ticker);
  if (nq) return { ...eq, data: { ...(eq.data ?? {}), market_cap: nq }, reason: join(`Its market capitalisation is about ${human(nq)} (${money(nq)}), as Nasdaq's quote summary states it.`) };
  const dil = await dilutedCapValue(ticker, price, String(eq.data?.["currency"] ?? "")).catch(() => null);
  if (dil) return { ...eq, data: { ...(eq.data ?? {}), market_cap: dil.usd }, reason: join(dil.text) };
  if (asked) return { ...eq, reason: `${eq.reason} The market capitalisation was not retrieved: the shares outstanding could not be read from its SEC filings.` };
  return null;
}

/**
 * The latest annual revenue and net income from the company's 10-K, for a stock answer. Asked "NVIDIA" alone, the
 * miners that scored FINANCIAL_DATA in epochs 47-55 (txlens, finwire, a1-preflight) all reported these filed figures
 * (observed 2026-11-25 ~19:25 UTC); this route reported trading ranges and a market cap only. Whether that caused
 * its zeros is not established. Empty when SEC did not answer.
 */
async function filedSnapshot(ticker: string): Promise<FinancialResult[]> {
  const outs = await Promise.all(["revenue", "net income"].map((m) => getFundamentals(m, ticker).catch(() => null)));
  return outs.flatMap((o) => (o?.status === "answer" && o.result.verdict === "financial_data" && o.result.fundamentals ? [o.result] : []));
}

/** A market data answer with its filed figures appended, and `metrics` listing every figure the answer reports. Pure. */
export function withFiled(r: FinancialResult, filed: FinancialResult[]): FinancialResult {
  const d = r.data ?? {};
  const n = (k: string): number | null => (typeof d[k] === "number" && Number.isFinite(d[k]) ? (d[k] as number) : null);
  const cur = String(d["currency"] ?? "USD");
  const parts: string[] = [];
  const price = n("price"), prev = n("previous_close"), lo = n("day_low"), hi = n("day_high"), vol = n("volume");
  const wkLo = n("week52_low"), wkHi = n("week52_high"), cap = n("market_cap");
  if (price !== null) parts.push(`last price ${price.toFixed(2)} ${cur}`);
  if (cap !== null) parts.push(`market capitalisation ${human(cap)}`);
  if (lo !== null && hi !== null) parts.push(`day range ${lo.toFixed(2)} to ${hi.toFixed(2)} ${cur}`);
  if (vol !== null && vol > 0) parts.push(`volume ${vol.toLocaleString("en-US")} ${d["volume_unit"] === "shares" ? "shares" : cur}`);
  if (wkLo !== null && wkHi !== null) parts.push(`52-week range ${wkLo.toFixed(2)} to ${wkHi.toFixed(2)} ${cur}`);
  if (price !== null && prev !== null && prev > 0) {
    const pct = ((price - prev) / prev) * 100;
    parts.push(`change ${pct >= 0 ? "+" : ""}${pct.toFixed(2)}% against the previous close of ${prev.toFixed(2)} ${cur}`);
  }
  for (const f of filed.map((x) => x.fundamentals!)) {
    // A negative net income is a net loss, as the reason sentence says, never "$-5.00 billion".
    const label = f.value < 0 && f.metric.endsWith("income") ? f.metric.replace(/income$/, "loss") : f.metric;
    parts.push(`${label} ${f.value < 0 && label === f.metric ? "-" : ""}${human(Math.abs(f.value))} for fiscal year ${f.fiscal_year}, ended ${f.period_end} (${f.form})`);
  }
  return {
    ...r,
    reason: filed.length ? `${r.reason} ${filed.map((x) => x.reason).join(" ")}` : r.reason,
    ...(parts.length ? { metrics: parts.join("; ") } : {}),
  };
}

/** "Its trailing price-to-earnings ratio is 44.65, from …", or null when either input is missing. */
async function trailingPE(ticker: string, quoteReason?: string): Promise<string | null> {
  const [eps, quote] = await Promise.all([
    getFundamentals("What is the diluted EPS?", ticker).catch(() => null),
    quoteReason ? Promise.resolve({ reason: quoteReason }) : equityData("stock price", ticker).catch(() => null),
  ]);
  const e = eps?.status === "answer" ? eps.result.fundamentals : undefined;
  const price = Number(quote?.reason.match(/last traded at ([\d,]+(?:\.\d+)?) USD/)?.[1]?.replace(/,/g, ""));
  if (!e || !(e.value > 0) || !Number.isFinite(price) || !(price > 0)) return null;
  return `Its trailing price-to-earnings ratio is ${(price / e.value).toFixed(2)}, from the last traded price of ` +
    `${price.toFixed(2)} USD and fiscal year ${e.fiscal_year} diluted earnings per share of $${e.value.toFixed(2)}.`;
}

/**
 * A 10-K answer to "P/E and revenue growth" must still address the ratio.
 *
 * The ratio is not filed, but both of its parts are available: the last traded
 * price (the market-data path) and the latest annual diluted EPS (the 10-K). So
 * a trailing P/E is computed and its inputs named; only when either part is
 * missing is the ratio declared not retrieved.
 */
/**
 * The product a sales question names, when it is not the company itself:
 * "Pfizer's ZAVZPRET sales", "sales of the iPhone 17 at Apple". Null otherwise.
 */
export function productAsked(query: string): string | null {
  // [a-z]? admits names like iPhone and eBay.
  const possessive = query.match(/\b([A-Z][\w.&-]*)'s\s+((?:the\s+)?[a-z]?[A-Z][\w-]*(?:\s+[A-Z0-9][\w-]*){0,2})\s+(?:sales|unit sales|revenue|shipments|units sold)\b/);
  const of = query.match(/\b(?:sales|unit sales|revenue|shipments) (?:of|from) (?:the\s+)?([a-z]?[A-Z][\w-]*(?:\s+[A-Z0-9][\w-]*){0,2})\b/);
  const product = possessive?.[2]?.replace(/^the\s+/i, "") ?? of?.[1] ?? null;
  if (!product) return null;
  // "Apple's revenue", "Microsoft's Q3 revenue": a company or period, not a product.
  if (possessive && possessive[1] && product.toLowerCase().startsWith(possessive[1].toLowerCase())) return null;
  if (/^(?:Q[1-4]|FY\d*|Fiscal|Annual|Quarterly|Total|Net|Gross|Operating|Latest|Last|Recent|Inc|Corp)$/i.test(product.split(/\s+/)[0]!)) return null;
  if (knownCompany(product)) return null;
  return product;
}

async function withUnfiledGaps(r: FinancialResult, query: string, ticker: string): Promise<FinancialResult> {
  const notes: string[] = [];
  let unfiled = asksFundamentals(query).filter((f) => f === "price-to-earnings ratio" || f === "margins" || f === "dividend yield");
  if (unfiled.includes("price-to-earnings ratio") && r.verdict === "financial_data") {
    const pe = await trailingPE(ticker);
    if (pe) {
      notes.push(pe);
      unfiled = unfiled.filter((f) => f !== "price-to-earnings ratio");
    }
  }
  if (r.verdict === "financial_data" && /\bquarter(?:ly)?\b|\bq[1-4]\b/i.test(query) && r.fundamentals?.fiscal_quarter === undefined) {
    notes.push("Quarterly figures were not retrieved; this is the annual figure.");
  }
  // A requested figure that is missing belongs in the first sentence, which is the
  // answer field; as a later sentence, "Apple's revenue and P/E" read as revenue
  // alone (GAPS G270).
  let reason = r.reason;
  // "Pfizer's ZAVZPRET sales" asks for one product; the filings figure is the whole
  // company's, so the answer says that before giving it (GAPS G200, audit row 108).
  const product = productAsked(query);
  const productNote = product && r.verdict === "financial_data"
    ? `Sales of ${product} on their own are not given: the SEC filing figures read here cover the whole company, so what follows is company-wide.` +
      `${/\b(will|forecast|expect|outlook|beat|exceed)\b/i.test(query) ? " Whether they will meet a forecast is not settled by filed figures either." : ""} `
    : "";
  if (unfiled.length) {
    const why = unfiled.map((f) => f === "price-to-earnings ratio"
      ? "the price-to-earnings ratio was not retrieved, because share prices come only from sources that do not license resale"
      : `the ${f} ${f.endsWith("s") ? "were" : "was"} not retrieved, because ${f.endsWith("s") ? "they are" : "it is"} not filed as a figure`);
    const lead = leadSentence(reason);
    reason = lead.endsWith(".") && reason.startsWith(lead)
      ? `${lead.slice(0, -1)}; ${why.join("; ")}.${reason.slice(lead.length)}`
      : `${reason} ${why.join("; ")}.`;
  }
  reason = `${productNote}${reason}`;
  return notes.length || reason !== r.reason ? { ...r, reason: notes.length ? `${reason} ${notes.join(" ")}` : reason } : r;
}
