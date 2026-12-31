/**
 * REGULATORY_FILING_MONITOR: has an issuer filed a 10-K, 10-Q, 8-K or other
 * statutory filing, when was it accepted, and what does it report?
 *
 * Read from SEC EDGAR (edgar.ts): the filer's own filing index gives the form,
 * filing date, acceptance time, period, accession number and 8-K items. For a
 * 10-Q, 10-K or 20-F the headline figures come from the XBRL facts tagged with
 * that filing's accession number (data.sec.gov companyconcept), so "what did
 * it disclose about margins" is answered from the filing, not from a feed.
 * Only EDGAR is read; exchange disclosures elsewhere are named as not covered.
 */
import { cyberFilings } from "./cyber-filings";
import { alikeFilers, olderFilings, relatedFiler, resolveCiks, submissions, type EdgarCompany, type Filing } from "./edgar";
import { federalRegisterFilings } from "./fedreg-filings";
import { alsoAsked, asOf, asksCyberFilers, cikGiven, dayRange, formsListed, periodEnded, withoutDates } from "./filings-question";
import { isLegalEntityName } from "./registry";

const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";
const TIMEOUT_MS = Number(process.env.EDGAR_TIMEOUT_MS ?? 5_000);
const MATERIAL = new Set(["10-K", "10-Q", "8-K", "20-F", "6-K", "40-F", "DEF 14A", "S-1", "S-4", "F-1", "10-KT"]);
const OTHER_REGULATOR = /\b(?:FCA|RNS|SEDAR|SEBI|BSE|NSE|LSE|ASX|HKEX|ESMA|Companies House|AMF|BaFin)\b/;

/**
 * fiscal_year is set only when the question or period names one: "its 10-K for fiscal 2026", "FY2026". `until`
 * closes a window that has an end: a calendar year ("2025") or quarter ("Q3 2025").
 */
export interface FilingAsk { company: string; form: string | null; since: string | null; until?: string; latest: boolean; fiscal_year?: number;
  /** A figure was asked for a year ("total revenue in fiscal 2024"): the annual report is the filing. */ annual?: boolean;
  /** "Annual report" in words: a 10-K, or the 20-F or 40-F a foreign issuer files instead. */ annual_report?: boolean;
  /** Several forms asked together; `form` is then null. */ forms?: string[];
  /** The day the period a filing covers ended. */ period_end?: string;
  /** Nothing filed after this day counts, and no window starts there. */ as_of?: string }

const QUARTER: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4 };
const QUARTER_END = ["03-31", "06-30", "09-30", "12-31"];
const YEAR = String.raw`((?:19|20)\d{2})(?![-/]\d)`;

/**
 * A named year or quarter: "FY2025" or "fiscal 2025" (the fiscal year), "Q3 2025" (1 July to 30 September),
 * "2025" (the calendar year). A period parameter may be the year alone; in a question the year needs a
 * preposition ("filings in 2025"), so "Apple's 2025 10-K" is not a window. Pure.
 */
const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const validDay = (d: string): boolean => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);

export function namedPeriod(text: string, bare: boolean): { since: string; until: string } | { fiscal_year: number } | null {
  const t = String(text ?? "");
  // An explicit range, "2026-08-01 to 2026-08-31", left filing_count null; only relative windows, years and quarters
  // were read (Codex review, 2026-11-22). Both ends are inclusive, as `within` counts them.
  const iso = t.match(/\b(\d{4}-\d{2}-\d{2})\s*(?:to|through|until|till|and|–|—|-|\/)\s*(\d{4}-\d{2}-\d{2})\b/i);
  if (iso && validDay(iso[1]!) && validDay(iso[2]!)) {
    const [a, b] = [iso[1]!, iso[2]!].sort();
    return { since: a!, until: b! };
  }
  // "submitted a 10-Q on July 28, 2023": the one day, not the whole month.
  const day = t.match(new RegExp(String.raw`\bon\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+${YEAR}`, "i"));
  if (day) {
    const d = `${day[3]}-${String(MONTH_NAMES.indexOf(day[1]!.toLowerCase()) + 1).padStart(2, "0")}-${day[2]!.padStart(2, "0")}`;
    if (validDay(d)) return { since: d, until: d };
  }
  const mon = t.match(new RegExp(String.raw`\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(?:of\s+)?${YEAR}`, "i"));
  if (mon && !/\bquarter\b/i.test(t)) {
    const m = MONTH_NAMES.indexOf(mon[1]!.toLowerCase()) + 1;
    const y = Number(mon[2]);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { since: `${y}-${String(m).padStart(2, "0")}-01`, until: `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}` };
  }
  const fy = t.match(new RegExp(String.raw`\b(?:fiscal(?:\s+year)?\s*|FY\s?)${YEAR}`, "i"))?.[1];
  if (fy) return { fiscal_year: Number(fy) };
  const qa = t.match(new RegExp(String.raw`\bQ([1-4])\s*(?:of\s+)?${YEAR}`, "i"));
  const qb = t.match(new RegExp(String.raw`\b${YEAR}\s*-?\s*Q([1-4])\b`, "i"));
  const qc = t.match(new RegExp(String.raw`\b(first|second|third|fourth)\s+quarter\s+(?:of\s+)?${YEAR}`, "i"));
  const [n, yr] = qa ? [Number(qa[1]), qa[2]!] : qb ? [Number(qb[2]), qb[1]!] : qc ? [QUARTER[qc[1]!.toLowerCase()]!, qc[2]!] : [0, ""];
  if (n) return { since: `${yr}-${String(3 * n - 2).padStart(2, "0")}-01`, until: `${yr}-${QUARTER_END[n - 1]}` };
  const y = (bare ? t.match(new RegExp(String.raw`^\s*(?:(?:in|during|for|calendar(?:\s+year)?|year)\s+)?${YEAR}\s*$`, "i")) : null)
    ?? t.match(new RegExp(String.raw`\b(?:in|during|throughout|over)\s+(?:calendar\s+(?:year\s+)?|the\s+year\s+)?${YEAR}`, "i"));
  return y ? { since: `${y[1]}-01-01`, until: `${y[1]}-12-31` } : null;
}

/** A figure from an annual report. */
const METRIC = /\b(?:revenues?|net\s+sales|net\s+income|profit|earnings|operating\s+(?:income|profit)|gross\s+(?:margin|profit))\b/i;
/** A captured "issuer" that is really a period: "for fiscal 2022", "in the last year", "2025". */
/** A captured "issuer" that is a figure word ("the", "total"), as in "What was the total revenue in 2024?". */
const METRIC_WORD = /^(?:the|a|total|net|annual|operating|gross|reported|quarterly|diluted)$/i;
const PERIODISH = /^(?:(?:the\s+)?(?:fiscal|FY|year|quarter|last|past|period|calendar|first|second|third|fourth)\b|\d{4}\b|Q[1-4]\b)/i;

const FORM = /\b(10-K|10-Q|8-K|20-F|6-K|40-F|S-1|S-3|S-4|F-1|DEF\s?14A|13F-HR|11-K|10-KT|SCHEDULE\s+13[DG])(\/A)?s?\b/i;
const FORM_D = /\bform\s+D(\/A)?(?![\w-])/i;
/** Forms 3, 4 and 5 (insider holdings and trades), filed under the issuer as well. A digit, so read only as "Form 4". */
const FORM_INSIDER = /\bform\s+([345])(\/A)?(?![\w-])/i;
/** "A 10-K amendment", "an amended 10-Q": the /A form, which a plain 10-K does not satisfy (2026-12-31). Pure. */
export function amendmentAsked(form: string, q: string): boolean {
  const f = form.replace(/\s+/g, "\\s?");
  return new RegExp(`\\b${f}\\s+amendments?\\b|\\bamended\\s+${f}\\b|\\bamendments?\\s+(?:to|of)\\s+(?:(?:a|an|the|its)\\s+)?(?:\\d{4}\\s+)?${f}\\b`, "i").test(q);
}

/** A filing of the form asked. Form D counts its amendments: a fund files one D, then a D/A each year. Pure. */
export const isForm = (filed: string, asked: string): boolean => filed === asked || (/^[D345]$/.test(asked) && filed === `${asked}/A`);

const COUNT: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, eighteen: 18, "twenty-four": 24 };

/** The start of a window such as "in the last 12 months", "past two quarters" or "over the past year". */
function windowStart(w: string, now: Date): string | null {
  const rel = w.match(/\b(?:last|past)\s+(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|eighteen|twenty-four)\s+(day|week|month|quarter|year)s?\b/i)
    // Without a number only after a preposition: "versus the last quarter" compares, it is not a window.
    ?? w.match(/\b(?:in|over|during|within|for)\s+the\s+(?:last|past)\s+()(day|week|month|quarter|year)\b/i);
  if (rel) {
    const d = new Date(now);
    const n = !rel[1] ? 1 : /^\d+$/.test(rel[1]) ? Number(rel[1]) : COUNT[rel[1].toLowerCase()] ?? 1;
    const unit = rel[2]!.toLowerCase();
    if (unit === "day") d.setUTCDate(d.getUTCDate() - n);
    else if (unit === "week") d.setUTCDate(d.getUTCDate() - 7 * n);
    else if (unit === "month") d.setUTCMonth(d.getUTCMonth() - n);
    else if (unit === "quarter") d.setUTCMonth(d.getUTCMonth() - 3 * n);
    else d.setUTCFullYear(d.getUTCFullYear() - n);
    return d.toISOString().slice(0, 10);
  }
  if (/\btoday\b/i.test(w)) return now.toISOString().slice(0, 10);
  if (/\bthis\s+week\b/i.test(w)) return new Date(now.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
  // "This month" is the calendar month: Nvidia's September 8-K was answered
  // "Yes" to "Has Nvidia filed an 8-K this month?" on 2026-10-21.
  if (/\bthis\s+month\b/i.test(w)) return `${now.toISOString().slice(0, 7)}-01`;
  if (/\bthis\s+year\b/i.test(w)) return `${now.toISOString().slice(0, 4)}-01-01`;
  return w.match(/\bsince\s+(\d{4}-\d{2}-\d{2})\b/i)?.[1] ?? null;
}

// Where a question names the issuer, tried in order. The node's request builder may send only `query`, so
// "How many filings did Apple make in the last 12 months?" must find Apple on its own (GAPS G257).
const ISSUER: RegExp[] = [
  // "QuantumScape Corp (QS) submitted a 10-Q": the name in front of its ticker.
  /\b((?:(?:(?:Inc|Corp|Co|Ltd)\.|[A-Z](?:[\w&'-]|\.(?=\w))*),?\s+){1,5})\([A-Z]{1,5}\)\s+(?:has\s+)?(?:submitted|filed)\b/,
  // "What was the revenue of Apple in fiscal 2023?", "What is the net income for Tesla in 2024?"
  /\b(?:what|how\s+much)\s+(?:was|were|is|are)\s+(?:the\s+)?(?:(?:total|net|annual|operating|gross|reported)\s+)*(?:revenues?|sales|net\s+income|profit|earnings|operating\s+(?:income|profit)|gross\s+(?:margin|profit))\s+(?:of|for|at|by)\s+(.+?)(?:[?,]|\s+(?:in|for|during|over)\b|$)/i,
  // "How much revenue did Apple report in fiscal 2023?"
  /\bhow\s+much\s+(?:(?:total|net|annual|operating|gross)\s+)*(?:revenues?|sales|net\s+income|profit|earnings)\s+(?:did|has|have)\s+(.+?)\s+(?:report|earn|make|made|record|post|generate|book|have)\b/i,
  // A figure asked of an issuer: "What was Microsoft total revenue in fiscal 2024?"
  /\b(?:what|how\s+much)\s+(?:was|were|is|are)\s+(?:the\s+)?(.+?)(?:'s|’s)?\s+(?:(?:total|net|annual|operating|gross|reported)\s+)*(?:revenues?|sales|net\s+income|profit|earnings|operating\s+(?:income|profit)|gross\s+(?:margin|profit))\b/i,
  // "What is Meta Platforms most recent 10-K?": no possessive, and no verb to stop at.
  /\b(?:[Ww]hat|[Ww]hen|[Ww]hich)\s+(?:is|was)\s+(?:the\s+)?([A-Z][\w&.'-]*(?:\s+[A-Z][\w&.'-]*){0,3}?)(?:'s|’s)?\s+(?:most\s+recent|latest|last|newest)\s+(?:SEC\s+|EDGAR\s+)?(?:10-K|10-Q|8-K|20-F|6-K|annual|quarterly|current|filing|proxy)/,
  /\b(?:has|have|did|when\s+did|when\s+was)\s+(.+?)\s+(?:filed|file|submit(?:ted)?|publish(?:ed)?|release[sd]?|make|made|had)\b/i,
  /\b(?:filings?|10-K|10-Q|8-K|20-F|6-K|annual\s+report|quarterly\s+report|current\s+report)s?\s+(?:made\s+|filed\s+|submitted\s+)?(?:for|from|of|by)\s+(.+?)(?:[?,]|\s+(?:on|in|with|and|since|this|last|past|filed|over|during|within|between)\b|$)/i,
  /\b([A-Z][\w&.'-]*(?:,?\s+[A-Z][\w&.'-]*){0,4})(?:'s|’s)\s+(?:latest|last|most\s+recent|recent|newest|new)?\s*(?:SEC\s+|EDGAR\s+|regulatory\s+)?(?:10-K|10-Q|8-K|20-F|6-K|annual|quarterly|current|filing|proxy)/,
  /\b(?:made|filed|submitted|published)\s+by\s+(.+?)(?:[?,]|\s+(?:on|in|with|and|since|this|last|past|over|during|within|between)\b|$)/i,
  // A name in front of the form: "Microsoft 8-K filings in the last 6 months", "How many Tesla filings…".
  /(?:^|\b(?:[Ll]ist|[Ss]how|[Cc]ount|[Gg]et|[Ff]ind|[Hh]ow\s+many)\s+(?:all\s+|the\s+|of\s+)?)(?!(?:SEC|EDGAR|US|U\.S\.|List|Show|Count|Get|Find|How|What|Which|Recent|Latest|New|All|Any|Total|Regulatory|Annual|Quarterly|Current|The)\b)([A-Z][\w&.'-]*(?:,?\s+[A-Z][\w&.'-]*){0,4})\s+(?:(?:latest|last|most\s+recent|recent|newest)\s+)?(?:SEC\s+|EDGAR\s+|regulatory\s+)?(?:10-K|10-Q|8-K|20-F|6-K|40-F|S-1|DEF\s?14A|filings?|annual\s+reports?|quarterly\s+reports?)/,
  // "Tesla's total revenue in 2023", "Microsoft's net income for 2024": the possessive names the issuer (audit 2026-12-05).
  /\b([A-Z][\w&.'-]*(?:\s+[A-Z][\w&.'-]*){0,3})(?:'s|’s)\s+(?:total\s+|net\s+|annual\s+|quarterly\s+|diluted\s+|operating\s+|gross\s+)*(?:revenues?|sales|net\s+income|profit|earnings|EPS|operating\s+income|cash\s+flow)\b/,
  // "What did Tesla report in its latest 10-Q?" named no issuer (production, 2026-12-25). Last: the verb is a common one.
  /\b(?:did|does|has|have)\s+(.+?)\s+(?:report(?:ed)?|disclosed?|say|said|announced?|stated?|post(?:ed)?)\b/i,
];

/**
 * The issuer, the form and the time window, read from the declared parameters and the question. `periodParam` is
 * the intent's own `period` ("last 12 months"); when given it sets the window instead of the question.
 */
export function filingAsk(question: string, companyParam = "", formParam = "", now = new Date(), periodParam = ""): FilingAsk {
  const asked = String(question ?? "").slice(0, 600);
  const q = withoutDates(asked);
  // The intent's `period` may carry the form: "10-Q in 2026".
  const fm = (formParam.match(FORM) ?? q.match(FORM) ?? periodParam.match(FORM));
  const forms = formParam.trim() ? [] : formsListed(q);
  const ended = periodEnded(asked) ?? periodEnded(periodParam);
  const until_day = asOf(asked);
  const named = forms.length ? null : fm ? `${fm[1]!.toUpperCase().replace(/\s+/g, " ").replace(/^DEF\s?14A$/, "DEF 14A")}${fm[2] || amendmentAsked(fm[1]!, q) ? "/A" : ""}` : null;
  // Form D (exempt offerings) is a single letter, so it is read only as "form D" or a bare "D" parameter.
  const dm = fm ? null : formParam.match(/^\s*D(\/A)?\s*$/i) ?? `${companyParam} ${q}`.match(FORM_D);
  const insider = fm ? null : formParam.match(/^\s*([345])(\/A)?\s*$/i) ?? `${companyParam} ${q}`.match(FORM_INSIDER);
  const spelled = named ?? (insider ? `${insider[1]}${insider[2] ? "/A" : ""}` : null) ?? (dm ? `D${dm[1] ? "/A" : ""}` : null);
  const annualReport = !spelled && !forms.length && /\bannual\s+reports?\b/i.test(`${formParam} ${q}`);
  const form = spelled ?? (annualReport ? "10-K" : /\bquarterly report\b/i.test(q) ? "10-Q"
    : /\bcurrent report\b/i.test(q) ? "8-K" : /\bproxy\b/i.test(q) ? "DEF 14A" : null);
  const period = periodParam.trim().slice(0, 200);
  const periodRel = period ? windowStart(`in the ${period.replace(/^(?:(?:in|over|during|within|for)\s+)?(?:the\s+)?/i, "")}`, now) : null;
  // "2025", "FY2025" and "Q3 2025" as the period left filing_count null: only relative phrases were read (2026-11-08).
  // The period parameter wins over the question, and a relative window in the question over a year in it.
  const periodSpan = !periodRel && period ? namedPeriod(period, true) : null;
  const qRel = periodRel || (periodSpan && "since" in periodSpan) ? null : windowStart(q, now);
  const qSpan = namedPeriod(q, false);
  const range = periodRel ? null : dayRange(period) ?? (periodSpan ? null : dayRange(q));
  const span = range ?? periodSpan ?? (qRel && qSpan && "since" in qSpan ? null : qSpan);
  let since = range ? range.since : periodRel || qRel || (span && "since" in span ? span.since : null);
  let until = range ? range.until : !periodRel && !qRel && span && "until" in span ? span.until : undefined;
  let fy = span && "fiscal_year" in span ? span.fiscal_year : undefined;
  // "Total revenue in 2024" asks for the year's figure, not for filings made in 2024.
  const annual = !form && METRIC.test(q) && !/\b(?:file|filed|filing|filings)\b/i.test(q);
  if (annual && !fy && since && until && since.endsWith("-01-01") && until === `${since.slice(0, 4)}-12-31`) { fy = Number(since.slice(0, 4)); since = null; until = undefined; }
  let m: RegExpMatchArray | null = null;
  for (const re of ISSUER) { const hit = q.match(re); if (hit && !PERIODISH.test((hit[1] ?? "").trim()) && !METRIC_WORD.test((hit[1] ?? "").trim())) { m = hit; break; } }
  const company = (companyParam.trim() || (m?.[1] ?? forecastSubject(asked))).replace(/\s*\bform\s+(?:D|[345]|10-K|10-Q|8-K|20-F|6-K|40-F|S-[134]|F-1|DEF\s?14A|13F-HR|11-K|10-KT)(?:\/A)?(?![\w-])/i, "")
    // "When was Alphabet's last proxy statement filed?" searched for a registrant of that whole phrase.
    .replace(/(?:'s|’s)\s+(?:(?:latest|last|most\s+recent|recent|newest)\s+)?(?:(?:SEC|EDGAR)\s+)?(?:proxy(?:\s+statement)?|10-K|10-Q|8-K|20-F|6-K|annual\s+report|quarterly\s+report|filing)s?$/i, "")
    .replace(/^(?:the|a)\s+/i, "").replace(/(?:'s|’s)$/, "")
    .replace(/[?!]+$/, "").replace(/\s*\([^)]*\)$/, "")
    // "Summarize Apple's most recent annual report" looked up "Summarize Apple", and "When did Meta last file" "Meta last".
    .replace(/^(?:please\s+)?(?:summari[sz]e|show(?:\s+me)?|give\s+me|get|find|list|describe|explain|check|review|tell\s+me\s+about)\s+(?=\S)/i, "")
    .replace(/\s+(?:last|recently|just|already|ever|most\s+recently)$/i, "").trim();
  return { company, form: forms.length ? null : form, since, ...(until ? { until } : {}), latest: !since && !fy && !ended, ...(forms.length ? { forms } : {}),
    ...(ended ? { period_end: ended } : {}), ...(until_day ? { as_of: until_day } : {}), ...(fy ? { fiscal_year: fy } : {}), ...(annual && fy ? { annual: true } : {}), ...(annualReport ? { annual_report: true } : {}) };
}

/**
 * The company in a forecast about its own act: "Will Bristol-Myers Squibb launch CAMZYOS in Japan by 2027?", "Will Dizal
 * Pharmaceuticals' DZD9008 trial complete by 2027?". Both were answered "No issuer was named" (production, 2026-12-28). Pure.
 */
export function forecastSubject(question: string): string {
  const m = /^\s*(?:Will|Did|Has|Does)\s+((?:[A-Z][\w&.-]*(?:\s+(?:of|and|&))?\s+){0,4}?[A-Z][\w&.-]*)(?:['’]s?\s+|\s+(?:launch|release|complete|announce|file|report|receive|obtain|acquire|merge|approve|start|begin|publish|restate|pay|cut|raise|close|submit)e?s?\b)/.exec(question);
  const name = m?.[1]?.trim() ?? "";
  return /^(?:The|A|An|It|They|He|She|This|That|FDA|SEC)$/i.test(name) ? "" : name;
}

/** The 8-K item an event is reported under, when the question is about such an event. */
const EVENT_ITEMS: Array<[RegExp, string, string]> = [
  [/\b(?:CEO|CFO|COO|chief\s+\w+\s+officer|director|executive|leadership|management)\b[^?]*\b(?:change\w*|resign\w*|appoint\w*|depart\w*|step\w*\s+down|replac\w*|hire[ds]?)\b|\b(?:change\w*|resign\w*|appoint\w*|depart\w*|new)\b[^?]*\b(?:CEO|CFO|COO|chief\s+\w+\s+officer)\b/i, "5.02", "departures or appointments of directors and officers"],
  [/\bcyber(?:security)?\s*(?:incident|attack|breach)|\bdata\s+breach|\bhack(?:ed)?\b/i, "1.05", "material cybersecurity incidents"],
  [/\bbankruptcy\b|\breceivership\b/i, "1.03", "bankruptcy or receivership"],
  [/\b(?:completed?\b[^?]*\b(?:acquisition|disposition)|acquisition\b[^?]*\bcomplet\w+)/i, "2.01", "completed acquisitions or dispositions"],
];

/** The item asked about, as [number, what it covers]; null when the question names no such event. Pure. */
export function askedItem(question: string): [string, string] | null {
  const hit = EVENT_ITEMS.find(([re]) => re.test(String(question ?? "")));
  return hit ? [hit[1], hit[2]] : null;
}

export interface Figures {
  period_start: string; period_end: string;
  revenue: number | null; gross_profit: number | null; gross_margin_pct: number | null;
  operating_income: number | null; net_income: number | null;
}

interface Fact { start?: string; end: string; val: number; accn: string }

async function concept(cik: number, tag: string): Promise<Fact[]> {
  const r = await fetch(`https://data.sec.gov/api/xbrl/companyconcept/CIK${String(cik).padStart(10, "0")}/us-gaap/${tag}.json`,
    { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) return [];
  return usdFacts(await r.json());
}

/**
 * A concept's USD facts, or none. SEC answers some filers with `"USD": {}` rather
 * than a list (Coca-Cola's Revenues, 2026-10-25), which crashed the route and was
 * reported as the provider being down (G210). Pure.
 */
export function usdFacts(body: unknown): Fact[] {
  const usd = (body as { units?: { USD?: unknown } } | null)?.units?.USD;
  return Array.isArray(usd) ? (usd as Fact[]) : [];
}

/** The filing's own facts for its period: the shortest span ending on it, and the same span a year earlier. Pure. */
export function figuresFor(facts: Record<string, Fact[]>, accession: string, period: string): { current: Figures; prior: Figures | null } | null {
  // A year earlier ends within a week of the same date: 52/53-week fiscal
  // years (NVIDIA's ends on the last Sunday of January) never repeat exactly.
  const pick = (tag: string, end: string, days: number | null, slack = 0): Fact | null => {
    const near = (e: string): boolean => Math.abs(Date.parse(e) - Date.parse(end)) <= slack * 86_400_000;
    const own = (facts[tag] ?? []).filter((f) => f.accn === accession && near(f.end) && f.start);
    const span = (f: Fact): number => (Date.parse(f.end) - Date.parse(f.start!)) / 86_400_000;
    const fit = days === null ? own : own.filter((f) => Math.abs(span(f) - days) < 10);
    return fit.sort((a, b) => span(a) - span(b))[0] ?? null;
  };
  const build = (end: string, days: number | null, slack = 0): Figures | null => {
    const rev = pick("Revenues", end, days, slack) ?? pick("RevenueFromContractWithCustomerExcludingAssessedTax", end, days, slack);
    if (!rev) return null;
    const span = (Date.parse(rev.end) - Date.parse(rev.start!)) / 86_400_000;
    const at = rev.end;
    const g = pick("GrossProfit", at, span)?.val ?? null;
    return {
      period_start: rev.start!, period_end: rev.end, revenue: rev.val, gross_profit: g,
      gross_margin_pct: g !== null && rev.val ? Number(((g / rev.val) * 100).toFixed(1)) : null,
      operating_income: pick("OperatingIncomeLoss", at, span)?.val ?? null,
      net_income: pick("NetIncomeLoss", at, span)?.val ?? null,
    };
  };
  const current = build(period, null);
  if (!current) return null;
  const d = new Date(`${period}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - 1);
  const days = (Date.parse(current.period_end) - Date.parse(current.period_start)) / 86_400_000;
  return { current, prior: build(d.toISOString().slice(0, 10), days, 7) };
}

/** "an 8-K", "an S-1", "a 10-Q". */
/** "Form 4" for a form type that is only a number (insider reports 3, 4 and 5, notices 144). */
const formName = (form: string): string => (/^\d+(?:\/A)?$/.test(form) ? `Form ${form}` : form);
const article = (form: string): string => /^(?:8|11|18|S(?!CHEDULE)|F)/i.test(form) ? `an ${form}` : `a ${formName(form)}`;

const money = (v: number | null): string =>
  v === null ? "not tagged" : `${v < 0 ? "-" : ""}$${(Math.abs(v) / 1e9 >= 1 ? `${(Math.abs(v) / 1e9).toFixed(2)} billion` : `${(Math.abs(v) / 1e6).toFixed(1)} million`)}`;

/** Match only within one issuer's index. A missing fact is never a zero delta. */
export function amendmentComparison(f: Filing, index: Filing[], facts: Record<string, Fact[]>) {
  if (!f.period || !f.form.endsWith("/A")) return null;
  const originals = index.filter(x => x.form === f.form.slice(0, -2) && x.period === f.period &&
    x.filed <= f.filed && (!x.accepted || !f.accepted || x.accepted < f.accepted));
  if (originals.length !== 1) return null;
  const original = originals[0]!;
  const before = figuresFor(facts, original.accession, f.period)?.current;
  const after = figuresFor(facts, f.accession, f.period)?.current;
  const fields = ["revenue", "gross_profit", "operating_income", "net_income"] as const;
  const comparable = before && after && before.period_start === after.period_start;
  const changes = fields.flatMap(field => {
    const a = before?.[field], b = after?.[field];
    if (!comparable || a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return [];
    return [{ field, original_usd: a, amended_usd: b, delta_usd: b - a }];
  });
  return { original_accession: original.accession, original_url: original.url, amended_accession: f.accession,
    period_end: f.period, changes };
}

export interface FilingResult {
  amendment?: ReturnType<typeof amendmentComparison>;
  company: string | null;
  verdict: "filed" | "not_filed" | "not_found" | "unknown";
  confidence: number;
  reason: string;
  error?: string;
  cik?: number;
  tickers?: string[];
  form_asked?: string | null;
  since?: string | null;
  filing?: Filing | null;
  recent_filings?: Filing[];
  figures?: Figures | null;
  prior_year_figures?: Figures | null;
  source_url?: string;
  not_covered?: string;
  /**
   * REGULATORY_FILING_MONITOR_GENERAL's response format, under its own names:
   * `filing_count` is the scored field. It counts the form asked, or every
   * material form, filed on or after `counted_since`; `null` when EDGAR could not
   * be read. `filings` and `urls` list the same filings newest first, up to 100.
   */
  entity?: string | null;
  filing_count?: number | null;
  filings?: string[];
  urls?: string[];
  counted_since?: string | null;
  /** The last filing date counted, when the window has an end (a calendar year or quarter). */
  counted_until?: string;
  /** False when the window reaches past the 1,000 filings EDGAR's index returns, so the count is a lower bound. */
  count_complete?: boolean;
  /** Which register the count is from: SEC EDGAR for a registrant, the Federal Register for a product or concern. */
  register?: "SEC EDGAR" | "Federal Register";
}

/** EDGAR's submissions index returns at least a year of filings, or the newest 1,000. */
const INDEX_CAP = 1_000;
const LISTED = 100;
/** The forms an annual report is filed on, by US and foreign issuers. */
const ANNUAL = ["10-K", "20-F", "40-F", "10-KT"];
/** A filer with nothing in the years before the day asked about is not taken for the company named. */
const SILENT_YEARS = 2;
const yearsBefore = (day: string, n: number): string => `${Number(day.slice(0, 4)) - n}${day.slice(4)}`;

/** "10-Q filed 2026-10-31 for the period ended 2026-09-27", "8-K filed 2026-10-30, items 2.02, 9.01". Pure. */
export function filingTitle(f: Filing): string {
  const when = f.period ? (f.form === "8-K" || f.form === "6-K" ? `, event dated ${f.period}` : ` for the period ended ${f.period}`) : "";
  const items = f.items.length ? `, item${f.items.length > 1 ? "s" : ""} ${f.items.map((i) => i.item).join(", ")}` : "";
  return `${formName(f.form)} filed ${f.filed}${when}${items}`;
}

/**
 * The intent's count fields over the filings in the window, newest first. Pure. `windowed` is false when the
 * question gave no period or fiscal year: the count is then null, because a count of the whole index answers
 * no question that was asked.
 */
export function countFields(inWindow: Filing[], index: Filing[], since: string | null, windowed = since !== null): Pick<FilingResult, "filing_count" | "filings" | "urls" | "counted_since" | "count_complete"> {
  const oldest = index.at(-1)?.filed ?? null;
  const complete = !(index.length >= INDEX_CAP && oldest !== null && (since === null || since < oldest));
  return {
    filing_count: windowed ? inWindow.length : null,
    filings: inWindow.slice(0, LISTED).map(filingTitle),
    urls: inWindow.slice(0, LISTED).map((f) => f.url),
    counted_since: since,
    ...(complete || !windowed ? {} : { count_complete: false }),
  };
}

/** Whether the question asks what a filing says, not whether or when it was filed. Pure. */
export function asksContents(question: string): boolean {
  const q = String(question ?? "");
  if (/^\s*(?:has|have|did|is|was|when)\b(?![^?]*\b(?:revenue|net income|profit|earnings)\b)/i.test(q)) return false;
  return /\b(?:report(?:ed|s)?\s+(?:in|on)|what\b[^?]*\b(?:report(?:ed)?|disclos\w+|say|said|announc\w+|contain\w*|show\w*|in)\b|revenues?|net (?:income|loss|sales)|earnings|profit\w*|results|figures|financials|summari[sz]e)\b/i.test(q);
}

/** "revenue of $28.05 billion", "a net loss of $1.20 billion", or that the figure is not tagged. */
const result = (label: string, v: number | null): string =>
  v === null ? `${label} that is not tagged` : label === "net income" && v < 0 ? `a net loss of ${money(-v)}` : `${label} of ${money(v)}`;

const series = (items: string[], word: string): string => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${word} ${items[items.length - 1]}`);

/** "Which US public companies recently disclosed a material cybersecurity incident in an 8-K?": the filers, newest first. */
async function cyberAnswer(base: Pick<FilingResult, "company" | "form_asked"> & Partial<FilingResult>, ask: FilingAsk, now: Date): Promise<FilingResult> {
  const until = ask.until ?? now.toISOString().slice(0, 10);
  const since = ask.since ?? new Date(now.getTime() - 90 * 86_400_000).toISOString().slice(0, 10);
  const found = await cyberFilings(since, until);
  const concern = "Item 1.05 material cybersecurity incidents, all SEC registrants";
  const shared = { ...base, company: null, form_asked: "8-K", since, entity: concern, counted_since: since, counted_until: until, register: "SEC EDGAR" as const };
  if (!found) {
    return { ...shared, verdict: "unknown", confidence: 0, error: "upstream_unavailable", filing_count: null,
      reason: "SEC EDGAR's full-text search did not answer, so Item 1.05 filings could not be listed. This is an availability problem, not a finding that none was filed." };
  }
  const row = (x: { company: string; filed: string; url: string }): string => `${x.company}, filed ${x.filed}, ${x.url}`;
  return { ...shared, verdict: found.length ? "filed" : "not_filed", confidence: 0.9, filing_count: found.length,
    filings: found.slice(0, LISTED).map((x) => `8-K item 1.05, ${x.company}, filed ${x.filed}`), urls: found.slice(0, LISTED).map((x) => x.url),
    source_url: "https://www.sec.gov/edgar/search/",
    reason: found.length
      ? `${found.length} 8-K filing${found.length === 1 ? "" : "s"} reported a material cybersecurity incident under Item 1.05 between ${since} and ${until}: ${found.slice(0, 8).map(row).join("; ")}${found.length > 8 ? `; and ${found.length - 8} more, listed in filings` : ""}. Source: SEC EDGAR full-text search, kept to filings EDGAR records under item 1.05.`
      : `No 8-K filed between ${since} and ${until} was found under Item 1.05 (material cybersecurity incidents) in SEC EDGAR's full-text search.` };
}

export async function monitorFilings(question: string, companyParam = "", formParam = "", now = new Date(), periodParam = ""): Promise<FilingResult> {
  const ask = filingAsk(question, companyParam, formParam, now, periodParam);
  const given = cikGiven(companyParam) ?? cikGiven(question);
  // The number names the filer exactly, whatever words stand around it.
  if (given && !companyParam.trim()) ask.company = `CIK ${given}`;
  const other = `${question ?? ""} ${companyParam}`.match(OTHER_REGULATOR)?.[0];
  const notCovered = other ? `Only SEC EDGAR is read; ${other} disclosures are not covered.` : undefined;
  const base = {
    company: ask.company || null, form_asked: ask.form, since: ask.since, ...(notCovered ? { not_covered: notCovered } : {}),
    entity: ask.company || null, filing_count: null,
  };
  if (!companyParam.trim() && !given && asksCyberFilers(question)) return cyberAnswer(base, ask, now);
  if (!ask.company && other) {
    return { ...base, verdict: "unknown", confidence: 0, error: "register_not_covered",
      reason: `${other} disclosures are not covered: only SEC EDGAR and the US Federal Register are read, so no count is given.` };
  }
  if (!ask.company) {
    return { ...base, verdict: "unknown", confidence: 0, error: "no_subject",
      reason: "No issuer was named, so no filing was looked up. Name the company or ticker, for example: Has Tesla filed its latest 10-Q on SEC EDGAR?" };
  }
  // "Companies House:09039178" was searched as a name and answered "0 US Federal Register documents name Companies
  // House:09039178" to a routed buyer (2026-12-09 feed). A register's company number is not a filer name.
  const regId = /^([A-Za-z][A-Za-z .'&-]{1,40}?)\s*[:#]\s*([A-Z]{0,3}\d{5,12})$/.exec(ask.company.trim());
  if (regId) {
    return { ...base, verdict: "unknown", confidence: 0, error: "register_number_not_name",
      reason: `${ask.company} is a ${regId[1]!.trim()} company number, not a company name. SEC EDGAR and the US Federal Register are searched by name or ticker, so no filings were looked up; ask with the company's registered name.` };
  }
  let ciks = await resolveCiks(ask.company, true);
  // "Kraken (Payward, Inc.)": the bracketed name is the registrant. A subsidiary's listed parent is read, and named as such.
  let stoodIn = "";
  const bracketed = `${companyParam}`.match(/\(([^()]{3,60})\)\s*$/)?.[1];
  if (ciks === null && bracketed && !OTHER_REGULATOR.test(bracketed)) {
    ciks = await resolveCiks(bracketed, true);
    if (ciks?.length) stoodIn = `${companyParam.trim()} files as ${ciks[0]!.title.replace(/\.$/, "")}. `;
  }
  if (ciks === null && !other) {
    const parent = await relatedFiler(ask.company);
    if (parent) { ciks = [parent]; stoodIn = `No registrant is named ${ask.company}; ${parent.title} is the only listed one whose name begins the same, and its filings are counted: `; }
  }
  if (ciks === undefined) {
    return { ...base, verdict: "unknown", confidence: 0, error: "upstream_unavailable",
      reason: `${ask.company}'s filings could not be checked because SEC EDGAR did not answer. This is an availability problem, not a finding that nothing was filed.` };
  }
  if (ciks === null && other) {
    return { ...base, verdict: "unknown", confidence: 0, error: "register_not_covered",
      reason: `${other} disclosures are not covered: only SEC EDGAR and the US Federal Register are read, and no SEC registrant matching ${ask.company} was found, so no count is given.` };
  }
  if (ciks === null) {
    const alike = await alikeFilers(ask.company);
    if (alike.length > 1 || (alike.length && (ask.form || ask.forms))) {
      return { ...base, verdict: "unknown", confidence: 0, error: "ambiguous_company",
        reason: `No SEC registrant is named just ${ask.company}, and listed companies whose names begin with it include ${series(alike.map((a) => a.title.replace(/\.$/, "")), "and")}. None was assumed: ask with the full name, the ticker or the CIK.` };
    }
    // A product, drug or concern rather than an SEC registrant: count the Federal Register documents that name it.
    // A company that is no registrant has no filings; documents that merely name it are not its own ("OpenAI"
    // was answered "filed", 5, from Federal Register mentions, 2026-12-25). A question about mentions still gets them.
    const fr = ask.form || ask.forms ? undefined : await federalRegisterFilings(ask, other);
    if (fr && !/\b(?:mention\w*|nam(?:e|es|ing)|about|concerning|regarding)\b/i.test(question) && await isLegalEntityName(ask.company)) {
      return { ...base, verdict: "not_found", confidence: 0.7, filing_count: 0, filings: [], urls: [], counted_since: ask.since,
        reason: `0 SEC filings by ${ask.company} were found${ask.since ? ` ${ask.until ? `between ${ask.since} and ${ask.until}` : `since ${ask.since}`}` : ""}: it is a company but no SEC registrant of that name was found on EDGAR. ` +
          "Federal Register documents that mention it are published by federal agencies and are not its filings." };
    }
    if (fr) return { ...base, ...fr };
    // Not a count of 0: the intent covers any regulator's filings, and neither register could be read for it.
    return { ...base, verdict: "not_found", confidence: 0.6, filings: [], urls: [], counted_since: ask.since,
      reason: `No SEC registrant matching ${ask.company} was found, so it has no EDGAR filings to report.${notCovered ? ` ${notCovered}` : " Issuers that file only with regulators outside the US are not covered."}` };
  }
  // "Did Intel file an 8-K about a CEO change?" was a yes on its count of every 8-K (2026-12-25).
  const named = ask.form === null || ask.form === "8-K" ? askedItem(question) : null;
  // "8-Ks in the last 12 months, including any Item 1.05": every 8-K is asked for, and which of them carry the item.
  const beside = named && alsoAsked(question) ? named : null;
  const item = beside ? null : named;
  const hasItem = (f: Filing): boolean => !item || (f.form.startsWith("8-K") && f.items.some((i) => i.item === item[0]));
  const ofForm = (f: Filing): boolean => hasItem(f) &&
    (ask.forms ? ask.forms.includes(f.form) : ask.annual_report ? ANNUAL.includes(f.form) : ask.form ? isForm(f.form, ask.form) : item ? true : ask.annual ? ANNUAL.includes(f.form) : MATERIAL.has(f.form));
  // A name can be two registrants ("Siemens AG": an investor filing 13Fs, and the issuer that filed 20-Fs until it
  // deregistered): the one with the newest filing of the form asked is the answer.
  const read = await Promise.all(ciks.map(async (c) => ({ c, co: await submissions(c.cik) })));
  const readable = read.filter((r): r is { c: typeof r.c; co: EdgarCompany } => Boolean(r.co));
  // Best name match first; a lower one only when the best has none of the form asked and another does.
  const chosen = readable.find((r) => r.co.filings.some(ofForm)) ?? readable[0];
  const co: EdgarCompany | null | undefined = chosen?.co;
  if (!co) {
    return { ...base, verdict: "unknown", confidence: 0, error: "upstream_unavailable",
      reason: `${ciks[0]!.title}'s filing index could not be read from SEC EDGAR. This is an availability problem, not a finding that nothing was filed.` };
  }
  const newest = co.filings[0]?.filed ?? "";
  const asOfDay = ask.until ?? ask.period_end ?? ask.as_of ?? (ask.fiscal_year ? `${ask.fiscal_year}-12-31` : now.toISOString().slice(0, 10));
  // COSTCO CO INC last filed in 1999 and is not the Costco asked about today: a namesake long silent is named, not answered for.
  if (!given && !readable.some((r) => (r.co.filings[0]?.filed ?? "") >= yearsBefore(asOfDay, SILENT_YEARS))) {
    return { ...base, verdict: "not_found", confidence: 0.6, filings: [], urls: [], counted_since: ask.since,
      reason: `No registrant named ${ask.company} files with the SEC now. EDGAR's only match, ${co.name} (CIK ${co.cik}), ${newest ? `made its last filing of any kind on ${newest}` : "lists no filings"}; it may be another company of that name, so nothing is reported for it. To read it all the same, ask with CIK ${co.cik}.` };
  }
  // "Annual report" is the form this issuer files: ASML's is a 20-F (it was answered "has filed no 10-K", 2026-12-28).
  if (ask.annual_report) { ask.form = co.filings.find((f) => ANNUAL.includes(f.form))?.form ?? "10-K"; base.form_asked = ask.form; }
  const readAs = chosen?.c.read_as ? ` "${ask.company}" was read as ${co.name}, the large listed company whose name contains it.` : "";
  // The recent index holds at least a year or 1,000 filings; a fiscal year or window older than its oldest entry is
  // read from the older index files, so an old year is not "not filed" for being out of range.
  const windowStart = ask.since ?? (ask.fiscal_year ? `${ask.fiscal_year}-01-01` : null);
  if (windowStart && co.filings.length >= INDEX_CAP && windowStart < (co.filings.at(-1)?.filed ?? "")) {
    const older = await olderFilings(co, windowStart);
    if (older === undefined) {
      return { ...base, verdict: "unknown", confidence: 0, error: "upstream_unavailable",
        reason: `${co.name}'s older EDGAR filing index could not be read, so ${windowStart.slice(0, 4)} could not be checked. This is an availability problem, not a finding that nothing was filed.` };
    }
    co.filings = [...co.filings, ...older];
  }
  // A fiscal year is matched on the period the filing covers, which ends inside
  // that year for every issuer (Apple's FY2026 ends in September 2026, NVIDIA's
  // in January 2026). Apple's FY2025 10-K was answered "Yes" to "Has Apple
  // filed its 10-K for fiscal 2026?" on 2026-10-21.
  const inYear = (f: Filing): boolean => (!ask.period_end || f.period === ask.period_end) && (!ask.as_of || f.filed <= ask.as_of) && (!ask.fiscal_year || (f.period ?? "").startsWith(String(ask.fiscal_year)));
  const all = co.filings.filter((f) => ofForm(f) && inYear(f));
  const fiscal = ask.period_end ? ` for the period ended ${ask.period_end}` : ask.fiscal_year ? ` for fiscal ${ask.fiscal_year}` : "";
  const within = (f: Filing): boolean => (!ask.since || f.filed >= ask.since) && (!ask.until || f.filed <= ask.until);
  const inWindow = all.filter(within);
  const span = ask.until ? (ask.until === ask.since ? `on ${ask.since}` : `between ${ask.since} and ${ask.until}`) : `since ${ask.since}`;
  const asksCount = /\bhow\s+many\b|\bnumber\s+of\b/i.test(String(question ?? ""));
  const asksDates = /\bdates\b|\b(?:which|list|what)\b[^?.]*\bfilings\b/i.test(String(question ?? ""));
  // "No:" answers a yes-or-no question or a named form. "Qantas, last 24 months" asked neither (2026-12-26).
  const no = ask.form || ask.forms || item || /^\s*(?:has|have|did|is|was|were|does)\b/i.test(String(question ?? "")) ? "No: " : "";
  // `filing_count` counts every form in the window unless a form was asked, as zk-filing does ("defaults to all
  // forms"). Counting material forms only, we scored 0.8145 and 0.8749 against zk-filing's 0.9975 (epochs 2019,
  // 2021; GAPS G263). The answer's own filing is still the latest material one.
  const counted = co.filings.filter((f) => hasItem(f) && (ask.forms ? ask.forms.includes(f.form) : ask.form ? isForm(f.form, ask.form) : true) && inYear(f) && within(f));
  // A form asked with no period ("form=10-Q") left the count null: it is the count of that form in the index read,
  // and the window is from the index's oldest filing.
  const windowed = Boolean(ask.since || ask.fiscal_year || ask.period_end);
  const oldest = !windowed && ask.form ? co.filings.at(-1)?.filed ?? null : null;
  const covered = oldest ? ` EDGAR's index read here lists ${counted.length} ${ask.form} filing${counted.length === 1 ? "" : "s"} since ${oldest}${co.filings.length >= INDEX_CAP ? "; older ones are not counted" : ""}.` : "";
  const ident = {
    company: co.name, cik: co.cik, tickers: co.tickers, source_url: co.source_url, recent_filings: inWindow.slice(0, 5),
    ...(ask.until ? { counted_until: ask.until } : {}),
    // A fiscal year's filings are all filed on or after 1 January of that year: the bound for completeness.
    entity: co.name, ...countFields(counted, co.filings, ask.since ?? (ask.fiscal_year ? `${ask.fiscal_year}-01-01` : null),
      windowed),
    ...(oldest ? { filing_count: counted.length, counted_since: oldest, ...(co.filings.length >= INDEX_CAP ? { count_complete: false } : {}) } : {}),
  };
  const what = item ? `8-K with item ${item[0]} (${item[1]})` : ask.forms ? series(ask.forms, "or") : ask.form ? formName(ask.form) : "material filing";
  const f = inWindow[0];
  // Filings of other kinds were made: `filing_count` counts them, so "has filed no" beside a count of 1 contradicted it.
  if (!f && !ask.form && !ask.forms && !item && ask.since && counted.length && !/^\s*(?:has|have|did)\b/i.test(String(question ?? ""))) {
    const c = counted[0]!;
    return { ...base, ...ident, verdict: "filed", confidence: 0.9, filing: c,
      reason: `${stoodIn}${co.name} has made ${counted.length} EDGAR filing${counted.length === 1 ? "" : "s"} ${span}, none of them material (10-K, 10-Q, 8-K and the like); the latest, ${article(c.form)}, was filed on ${c.filed}, accession ${c.accession}. Filing: ${c.url}${notCovered ? ` ${notCovered}` : ""}` };
  }
  if (!f) {
    const last = co.filings.find(ofForm);
    const foreign = ask.form === "10-K" || ask.form === "10-Q" ? co.filings.find((x) => x.form === "20-F" || x.form === "40-F") : undefined;
    const instead = foreign && !last ? ` It is a foreign issuer: its annual report is ${article(foreign.form)}, the latest filed on ${foreign.filed}, and its interim reports are 6-Ks.` : "";
    // Without a window too: Siemens AG has no 10-K or 8-K but filed a 13F-HR on 2026-11-10, and "filed anything" is yes (audit 2026-12-05).
    const others = !ask.form && !ask.forms && counted.length
      ? `; it made ${counted.length} other EDGAR filing${counted.length === 1 ? "" : "s"}${ask.since ? " in that window" : " among its recent filings"}, the latest ${article(counted[0]!.form)} on ${counted[0]!.filed}` : "";
    return { ...base, ...ident, verdict: "not_filed", confidence: 0.85, filing: last ?? null,
      reason: `${stoodIn}${no}${co.name} has filed no ${what === "material filing" ? "material filing" : what}${fiscal}${ask.since ? ` ${span}` : " among its recent EDGAR filings"}` +
        `${others}${last ? `; its last${ask.form || ask.forms ? "" : " material"} one was filed on ${last.filed}${last.period ? ` for the period ended ${last.period}` : ""}` : ""}.${instead}${covered}${readAs}${notCovered ? ` ${notCovered}` : ""}` };
  }
  let figures: { current: Figures; prior: Figures | null } | null = null;
  const amended = f.form.endsWith("/A");
  let amendment: FilingResult["amendment"];
  if (["10-Q", "10-K", "20-F", "10-KT"].includes(f.form.replace(/\/A$/, "")) && f.period) {
    const tags = ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "GrossProfit", "OperatingIncomeLoss", "NetIncomeLoss"];
    const facts = Object.fromEntries(await Promise.all(tags.map(async (t) => [t, await concept(co.cik, t).catch(() => [])] as const)));
    figures = figuresFor(facts, f.accession, f.period);
    if (amended) amendment = amendmentComparison(f, co.filings, facts);
  }
  const comparison = amendment === undefined ? "" : amendment === null ? " No unique original filing was identified."
    : " Original accession " + amendment.original_accession + ". " + (amendment.changes.length
      ? "Comparable changes in USD: " + amendment.changes.map(x => x.field + " " + x.delta_usd).join(", ") + "."
      : "No comparable figures were tagged in both filings.");
  const accepted = f.accepted ? ` and accepted by EDGAR at ${f.accepted.slice(11, 16)} UTC` : "";
  const dated = f.period ? (f.form === "8-K" || f.form === "6-K" ? `, reporting an event dated ${f.period}` : `, for the period ended ${f.period}`) : "";
  const items = f.items.length ? ` It reports ${f.items.map((i) => `item ${i.item} (${i.name})`).join(", ")}.` : "";
  const c = figures?.current;
  const p = figures?.prior;
  const numbers = c
    ? ` For ${c.period_start} to ${c.period_end} it reports revenue of ${money(c.revenue)}` +
      `${c.gross_margin_pct !== null ? `, a gross margin of ${c.gross_margin_pct.toFixed(1)}%` : ""}` +
      `${p?.gross_margin_pct != null ? ` against ${p.gross_margin_pct.toFixed(1)}% a year earlier` : ""}` +
      `, operating income of ${money(c.operating_income)} and net income of ${money(c.net_income)}, as tagged in the filing's XBRL.`
    : "";
  const yes = !item && /^\s*(?:has|have|did|is|was|were|does)\b/i.test(String(question ?? "")) ? "Yes: " : "";
  // A figure asked for a year leads the answer: its first sentence is what a reader takes as the answer.
  const figureLead = ask.annual && c ? `${co.name} reported revenue of ${money(c.revenue)} and net income of ${money(c.net_income)} for fiscal ${ask.fiscal_year} (${c.period_start} to ${c.period_end}), in its ${f.form} filed on ${f.filed}. ` : "";
  // A window is a count question as well: "how many filings in the last 12 months". The count leads, and it is
  // the same number as `filing_count`.
  const byForm = ask.forms?.map((x) => [x, inWindow.filter((y) => y.form === x).length] as const).filter(([, n]) => n).map(([x, n]) => `${n} ${x}`) ?? [];
  const lead = ask.forms && ask.since
    ? `${co.name} has made ${inWindow.length} ${series(ask.forms, "or")} filing${inWindow.length === 1 ? "" : "s"} ${span} (${byForm.join(", ")}); the latest, ${article(f.form)}, was filed`
    : ask.period_end && !ask.since
    ? `${co.name}'s ${ask.form ? formName(ask.form) : f.form} for the period ended ${ask.period_end} was filed`
    : item
    ? `${co.name} filed ${inWindow.length} 8-K${inWindow.length === 1 ? "" : "s"} with item ${item[0]} (${item[1]})${ask.since ? ` ${span}` : ` among its recent filings`}. ` +
      "The item does not say which person or event it is, so read the filing for that; the latest was filed"
    : ask.fiscal_year && !ask.since
    ? ask.form ? `${co.name}'s ${ask.form} for fiscal ${ask.fiscal_year} was filed`
      : `${co.name}'s ${ask.annual ? "annual report" : "latest filing"} for fiscal ${ask.fiscal_year} is ${article(f.form)}, filed`
    : asksCount && ask.form && !windowed && oldest
    ? `${co.name} has filed ${counted.length} ${formName(ask.form)}${counted.length === 1 ? "" : "s"} since ${oldest}, as far back as the EDGAR index read here goes; the latest was filed`
    : ask.latest
    ?`${co.name}'s latest ${ask.form ? `${formName(ask.form)} was filed` : `filing is ${article(f.form)}, filed`}`
    : ask.form
      ? inWindow.length === 1 && ask.since === ask.until ? `${co.name}'s ${formName(ask.form)} was filed`
        : inWindow.length === 1 ? `${co.name} has filed ${asksCount ? `1 ${formName(ask.form)}` : article(f.form)} ${span}; ${asksCount ? "it" : "the latest"} was filed`
        : `${co.name} has filed ${inWindow.length} ${formName(ask.form)}s ${span}; the latest was filed`
      : `${co.name} has made ${counted.length} EDGAR filing${counted.length === 1 ? "" : "s"} ${span}, ` +
        `${inWindow.length} of them material (10-K, 10-Q, 8-K and the like); the latest material one, ${article(f.form)}, was filed`;
  // "List the filing dates": all of them, when they are few enough to read.
  const dates = (ask.form || ask.forms) && ask.since && inWindow.length > 1 && inWindow.length <= 20
    ? ` Filing dates: ${inWindow.map((x) => (ask.forms ? `${x.filed} (${x.form})` : x.filed)).join(", ")}.` : "";
  // "Which filings, on what dates?" got the latest one in its first sentence and the dates in a later one.
  const dated1 = asksDates && dates ? `${co.name} has ${ask.forms ? `made ${inWindow.length} ${series(ask.forms, "or")} filings ${span} (${byForm.join(", ")})` : `filed ${inWindow.length} ${formName(ask.form!)}s ${span}`}: ${inWindow.map((x) => (ask.forms ? `${x.filed} (${x.form})` : x.filed)).join(", ")}` +
    `${beside ? ((n) => `; ${n ? `${n} of them report${n === 1 ? "s" : ""}` : "none of them reports"} item ${beside[0]} (${beside[1]})`)(inWindow.filter((x) => x.items.some((i) => i.item === beside[0])).length) : ""}. ` : "";
  const besides = beside && !dated1 ? ((n) => ` ${n ? `${n} of them report${n === 1 ? "s" : ""}` : "None of them reports"} item ${beside[0]} (${beside[1]}).`)(inWindow.filter((x) => x.items.some((i) => i.item === beside[0])).length) : "";
  // "What did Tesla report in its latest 10-Q?" got the filing record first and its figures third (2026-12-25).
  const reportLead = !figureLead && c && asksContents(question)
    ? `${co.name} reported ${result("revenue", c.revenue)} and ${result("net income", c.net_income)} for ${c.period_start} to ${c.period_end}, in its ${formName(f.form)} filed on ${f.filed}. `
    : "";
  // An 8-K tags no figures: what it reports is its items.
  const itemLead = !figureLead && !c && f.items.length && asksContents(question)
    ? `${co.name}'s ${formName(f.form)} filed on ${f.filed} reports ${f.items.map((i) => `${i.name.replace(/\.$/, "")} (item ${i.item})`).join(", ")}. `
    : "";
  return {
    ...base, ...ident, verdict: "filed", confidence: 0.95, filing: f, figures: c ?? null, prior_year_figures: p ?? null,
    ...(amendment !== undefined ? { amendment } : {}),
    reason: `${stoodIn}${dated1}${reportLead}${itemLead}${figureLead}${yes}${dated1 ? `The latest, ${article(f.form)}, was filed` : lead} on ${f.filed}${accepted}${ask.period_end && !ask.since ? "" : dated}, accession ${f.accession}.${besides}${dated1 ? "" : dates}${items}${numbers}` +
      comparison + `${covered}${readAs} Filing: ${f.url}${notCovered ? ` ${notCovered}` : ""}`,
  };
}
