/**
 * Questions a single filed figure does not answer: a margin, a dividend yield, or which of two companies reports more.
 * Production, 2026-12-25: "What is the dividend yield of Coca-Cola?" and "What is Microsoft's profit margin?" got a day
 * range, and "higher revenue, Apple or Microsoft?" got Apple alone. Each is computed from SEC XBRL figures, with the
 * inputs named.
 */
import type { FinancialResult } from "./financial";
import { fiscalYearAsked, getFundamentals, knownCompanies, metricAsked, quarterAsked } from "./fundamentals";
import type { FundamentalFigures } from "./fundamentals";

/** The period words of the question, to read each figure for the same one. */
function periodWords(query: string): string {
  const q = quarterAsked(query);
  if (q) return ` Q${q.quarter} ${q.year}`;
  const y = fiscalYearAsked(query);
  return y ? ` fiscal ${y}` : "";
}

const usd = (v: number): string => {
  const a = Math.abs(v);
  return `${v < 0 ? "-" : ""}$${a >= 1e12 ? `${(a / 1e12).toFixed(2)} trillion` : a >= 1e9 ? `${(a / 1e9).toFixed(2)} billion` : a >= 1e6 ? `${(a / 1e6).toFixed(2)} million` : a.toFixed(2)}`;
};
const when = (f: FundamentalFigures): string => `fiscal ${f.fiscal_quarter ? `Q${f.fiscal_quarter} ` : ""}${f.fiscal_year}, ended ${f.period_end}`;

async function filed(label: string, query: string, ticker: string): Promise<{ f: FundamentalFigures; name: string } | "outage" | null> {
  const o = await getFundamentals(`${label}${periodWords(query)}`, ticker);
  if (o.status === "outage") return "outage";
  return o.status === "answer" && o.result.fundamentals ? { f: o.result.fundamentals, name: o.result.name ?? ticker } : null;
}

/** "Is Apple's revenue higher than Microsoft's?" is a yes or no; "Is revenue higher at Apple or Microsoft?" asks which. Pure. */
export const asksYesNo = (question: string): boolean =>
  /^\s*(?:is|are|was|were|does|did|do|has|have)\b/i.test(question) && (/\bthan\b/i.test(question) || !/\bor\b/i.test(question));

const MARGINS: Array<[RegExp, string, string]> = [
  [/\bgross\s+(?:profit\s+)?margin/i, "gross profit", "gross margin"],
  [/\boperating\s+(?:profit\s+)?margin/i, "operating income", "operating margin"],
  [/\b(?:net\s+|profit\s+)?margins?\b/i, "net income", "net profit margin"],
];

export async function marginAnswer(query: string, ticker: string): Promise<FinancialResult | null> {
  const kind = MARGINS.find(([re]) => re.test(query));
  if (!kind || /\bp\/?e\b|price[- ]to[- ]earnings|\bebitda\b|\bcash\s+flow\b|\bcontribution\s+margin|\bpre-?tax\b|\bmargin\s+(?:call|loan|debt|trading|account|requirement)s?\b/i.test(query)) return null;
  const [, label, name] = kind;
  const [top, sales] = await Promise.all([filed(label, query, ticker), filed("revenue", query, ticker)]);
  if (!top || !sales || top === "outage" || sales === "outage" || top.f.period_end !== sales.f.period_end || !(sales.f.value > 0)) return null;
  const pct = (top.f.value / sales.f.value) * 100;
  return {
    subject: "equity", name: sales.name, chain: null, verdict: "financial_data", confidence: 0.9, fundamentals: top.f,
    metrics: `${name} ${pct.toFixed(2)}%; ${label} ${usd(top.f.value)}; revenue ${usd(sales.f.value)}`,
    reason: `${sales.name}'s ${name} was ${pct.toFixed(1)}% for ${when(sales.f)}: ${label} of ${usd(top.f.value)} on revenue of ${usd(sales.f.value)}, ` +
      `computed from its ${sales.f.form} filed with the SEC.`,
  };
}

/** Yield = the last full fiscal year's filed dividends per share over the last traded price. */
export async function dividendAnswer(query: string, ticker: string, lastPrice: () => Promise<number | null>): Promise<FinancialResult | null> {
  // A date is not in these filings' figures: the yield is no answer to "When is the next dividend?".
  if (!/\bdividends?\b/i.test(query) || /^\s*when\b|\bex-?dividend\b|\b(?:next|upcoming)\b|\bdates?\b/i.test(query)) return null;
  const [d, price] = await Promise.all([filed("dividends per share", "", ticker), lastPrice().catch(() => null)]);
  if (d === "outage") return null;
  const base = { subject: "equity" as const, chain: null, verdict: "financial_data" as const };
  const wantsYield = /\byield\b/i.test(query);
  if (!d) {
    return { ...base, name: ticker, verdict: "not_found", confidence: 0.6,
      reason: `No dividend per share was found in ${ticker}'s annual SEC XBRL data, so ${wantsYield ? "no dividend yield is given" : "no dividend can be confirmed"}; ` +
        `that alone does not prove it pays none.` };
  }
  const paid = `$${d.f.value.toFixed(2)} a share for ${when(d.f)} (${d.f.form} filed with the SEC)`;
  if (Date.now() - Date.parse(d.f.period_end) > 460 * 86_400_000) {
    return { ...base, name: d.name, confidence: 0.6, fundamentals: d.f,
      reason: `No current dividend figure was found for ${d.name}: the latest annual one is ${paid}, too old to state a yield from.` };
  }
  const yieldPct = price && price > 0 ? (d.f.value / price) * 100 : null;
  const reason = yieldPct === null
    ? `The dividend yield of ${d.name} could not be computed because no share price was read; it reported dividends of ${paid}.`
    : `${d.name}'s dividend yield is about ${yieldPct.toFixed(2)}%: dividends of ${paid}, divided by the last traded price of ${price!.toFixed(2)} USD.`;
  const yes = /^\s*(?:does|is|do)\b/i.test(query) && !wantsYield && d.f.value > 0 ? `Yes: ${d.name} paid dividends of ${paid}. ` : "";
  return {
    ...base, name: d.name, confidence: 0.85, fundamentals: d.f,
    metrics: `annual dividends per share $${d.f.value.toFixed(2)}${yieldPct === null ? "" : `; dividend yield ${yieldPct.toFixed(2)}%; last price ${price!.toFixed(2)} USD`}`,
    reason: `${yes}${reason}`,
  };
}

/** Two named companies and one filed figure: which reports more. */
export async function compareAnswer(query: string): Promise<FinancialResult | null> {
  const metric = metricAsked(query);
  const [a, b] = knownCompanies(query);
  // "Whose revenue grew more" is about growth, which the two levels do not answer.
  if (!metric || !a || !b || /\bgr[eo]w\w*|\bincreas\w+|\bdecreas\w+|\bdeclin\w+|\bfaster\b|\bmargins?\b/i.test(query) || !/\b(?:or|vs\.?|versus|than|compared?|between|higher|more|bigger|larger|greater)\b/i.test(query)) return null;
  const [x, y] = await Promise.all([filed(metric.label, query, a), filed(metric.label, query, b)]);
  if (!x || !y || x === "outage" || y === "outage") return null;
  const [hi, lo] = x.f.value >= y.f.value ? [x, y] : [y, x];
  // "Is Apple's revenue higher than Microsoft's?" is a yes or no about the first company named.
  const less = /\b(?:lower|less|smaller)\b/i.test(query);
  const yesNo = asksYesNo(query) ? ((less ? lo : hi) === x ? "Yes: " : "No: ") : "";
  const one = (v: { f: FundamentalFigures; name: string }): string => `${usd(v.f.value)} (${when(v.f)})`;
  return {
    subject: "equity", name: `${x.name}; ${y.name}`, chain: null, verdict: "financial_data", confidence: 0.9, fundamentals: x.f,
    metrics: `${x.name} ${metric.label} ${usd(x.f.value)}; ${y.name} ${metric.label} ${usd(y.f.value)}`,
    reason: `${yesNo}${hi.name} reported the higher ${metric.label}, ${one(hi)}, against ${lo.name}'s ${one(lo)}, from their SEC filings.`,
  };
}
