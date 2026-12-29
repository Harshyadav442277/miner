/**
 * The fields a V2 intent's response format scores, under the intent's own names.
 *
 * Registration 4829 declares no intent_mapping, so the node's parser model has
 * to find each scored value in the answer. SANCTIONS_SCREENING_MATCH_GENERAL
 * scores `matched` and CORPORATE_REGISTRY_LOOKUP_GENERAL scores `active`
 * (GET /engine/v1/intents/<id>, response.fields, read 2026-11-04 UTC); the answers
 * carried `verdict` and `entity_status` instead. Naming the fields exactly
 * removes the guess. REGULATORY_FILING_MONITOR_GENERAL's `filing_count` is
 * built in filings.ts, which holds the whole filing window. Pure.
 */
import { MODEL_HOST } from "./llm-quota";
import { clauseBrief, DANGLING } from "./clause";
import { leadSentence } from "./envelope";
import type { RegistryResult } from "./registry";
import type { SanctionsResult } from "./sanctions";
import { carrying } from "./sanctions-answer";

export interface SanctionsIntentFields {
  name: string | null;
  /** A near-match on spelling or transliteration is a match on the name; `null` when nothing could be screened. */
  matched: boolean | null;
  lists: string[];
  match_score: number | null;
}

export function sanctionsIntentFields(r: SanctionsResult): SanctionsResult & SanctionsIntentFields {
  const matched = r.verdict === "match" || r.verdict === "possible_match" ? true : r.verdict === "no_match" ? false : null;
  return {
    ...r,
    name: r.subject,
    matched,
    // "Sanctions lists checked or matched": all five beside a match on one read as five matches. `lists_checked` names every list read.
    lists: matched ? carrying(r.verdict, r.matches) : r.lists_checked.map((e) => e.list),
    // The score of the match reported, 0 when none is: "Microsoft Corporation" was served 0.85 beside matched false, for sharing one
    // word with a listing. The nearest name below the threshold, with its score, is `closest`.
    match_score: r.verdict === "unknown" ? null : r.matches[0]?.score ?? (matched ? r.closest?.score ?? null : 0),
  };
}

export interface RegistryIntentFields {
  answer: string;
  /** GLEIF's standing; `null` when no record was read or the record is lapsed or over a year old. */
  active: boolean | null;
  registration_id: string | null;
}

export function registryIntentFields(r: RegistryResult): RegistryResult & RegistryIntentFields {
  // An address holds stops too ("Jln. Example 5").
  const names = [r.subject, r.legal_name, r.registered_address, r.headquarters_address, r.register, r.us_filer?.name, r.direct_parent?.name, r.ultimate_parent?.name, ...(r.other_names ?? []), ...(r.other_candidates ?? []).map((c) => c.name)]
    .filter((n): n is string => typeof n === "string" && n.length > 2);
  return {
    answer: leadSentence(r.reason, names),
    ...r,
    // Never a confident yes from a record that is not kept up; a recorded winding-up is a no.
    active: !r.entity_status ? null : r.proceeding || r.entity_status !== "ACTIVE" ? false : r.record_current === false ? null : true,
    registration_id: r.company_number ?? r.lei ?? null,
  };
}

type Body = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const list = (v: unknown): Body[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Body[]) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim() : null);
/**
 * At most `n` characters of `text`, ending at a word boundary, with nothing appended. Release 1f43311 cut at the
 * first ": " and added a full stop, so briefs read "Recent coverage of OpenAI from the last 30 days includes."
 */
export function clip(text: string, n = 80): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const at = t.slice(0, n + 1).lastIndexOf(" ");
  let out = (at > n / 4 ? t.slice(0, at) : t.slice(0, n)).replace(/[\s,;:(\-–—“‘]+$/, "");
  // An opened, unclosed parenthesis is a fragment: "(the" (2026-11-23).
  if (/\([^)]*$/.test(out) && out.lastIndexOf("(") > n / 4) out = out.slice(0, out.lastIndexOf("(")).replace(/[\s,;:\-–—]+$/, "");
  while (DANGLING.test(out)) out = out.replace(DANGLING, "");
  return out;
}

/**
 * "name: value" pairs joined, at most `n` characters in all: whole pairs only, so a value is never cut
 * ("date: March 3" for March 3, 2025); a first pair longer than `n` is clipped. Pure.
 */
export function pairsBrief(pairs: string[], n = 80): string {
  let out = "";
  for (const p of pairs) {
    const next = out ? `${out}; ${p}` : p;
    if (next.length > n) break;
    out = next;
  }
  return out || clip(pairs[0] ?? "", n);
}

/**
 * Every requested field in at most `n` characters. Whole pairs with "; ", then with ";"; then the longest long value
 * (over 18 characters) is cut at a word, so a date or an amount stays whole; whole pairs only as the last resort. "merchant, date, total" was briefed "merchant: Acme Supplies Ltd; date: March 12, 2026" with
 * the total left out (epoch 43, 2026-11-23); the schema asks for "the values the request asks for". Pure.
 */
export function fitPairs(pairs: Array<[string, string]>, n = 80): string {
  const ps = pairs.map(([k, v]) => [k, v.replace(/\s+/g, " ").replace(/;/g, ",").trim()] as [string, string]).filter(([, v]) => v);
  const join = (sep = "; "): string => ps.map(([k, v]) => `${k}: ${v}`).join(sep);
  // Tighter separators before any value is cut: cutting first served "job title: Senior Data" for "Senior Data
  // Engineer", a wrong title (production, 2026-11-23, G358).
  if (join().length <= n) return join();
  if (join(";").length <= n) return join(";");
  const tight = ps.map(([k, v]) => `${k}:${v}`).join(";");
  if (tight.length <= n) return tight;
  // Then a long field name by its last word, while that still tells the fields apart: the phone number was dropped so that
  // "meeting date" could be spelled out (2026-12-26). A value is worth more than its label.
  const last = (k: string): string => ({ reference: "ref", number: "no", quantity: "qty" })[k.toLowerCase()] ?? k;
  const short = ps.map(([k]) => (/^due date$/i.test(k) ? "due" : last(k.split(/\s+/).pop()!)));
  if (new Set(short).size === short.length) {
    const named = ps.map(([, v], i) => `${short[i]}: ${v}`);
    for (const sep of ["; ", ";"]) if (named.join(sep).length <= n) return named.join(sep);
    const packed = ps.map(([, v], i) => `${short[i]}:${v}`).join(";");
    if (packed.length <= n) return packed;
  }
  for (let guard = 0; guard < 40 && join(";").length > n; guard++) {
    let i = -1;
    ps.forEach(([, v], j) => { if (v.length > 18 && (i < 0 || v.length > ps[i]![1].length)) i = j; });
    if (i < 0) break;
    const v = ps[i]![1];
    const target = Math.max(18, v.length - (join(";").length - n));
    const cut = clip(v, target);
    ps[i] = [ps[i]![0], cut.length < v.length && cut.length >= 4 ? cut : v.slice(0, target).trim()];
  }
  if (join(";").length <= n) return join(";");
  return pairsBrief(ps.map(([k, v]) => `${k}: ${v}`), n);
}

/**
 * The answer's lead sentence (envelope.ts, which knows "et al." and "Nov."), at most `n` characters, cut at a clause
 * and ended as a sentence: "The latest stable Node.js release is 26.13.1, released on 11 November 2026 (the" was the
 * scored brief, which the schema defines as "one plain sentence of at most 80 characters" (2026-11-22).
 */
const brief = (reason: unknown, n = 80): string | null => {
  const s = str(reason);
  return s ? sentenceBrief(leadSentence(s), n) : null;
};

/**
 * One sentence in at most `n` characters. An attribution lead ("From Wikipedia's "X": ", "According to X: "), quote
 * marks and [n] markers are dropped first, so "Pride and Prejudice is a novel by English author Jane Austen." fits
 * whole. A clause cut is kept only when it keeps most of the room: cutting at the first comma served "Compared with
 * exercise alone." and "From Wikipedia's "Pride and Prejudice"." in testing (2026-11-22); the word clip is used then. Pure.
 */
export function sentenceBrief(sentence: string, n = 80): string {
  const t = sentence.replace(/^(?:From|According to)\s[^:]{1,120}?:\s+/i, "").replace(/\s*\[\d{1,2}\]/g, "")
    .replace(/^["“]|["”]$/g, "").replace(/^["“]([^"”]+)["”]\s*$/, "$1").replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  // A parenthesis goes before any word: "…released on 25 October 2026 (the 3.15 release cycle)." was served as
  // "…25 October 2026 (the" (production, 2026-11-23).
  const bare = t.replace(/\s*\([^()]*\)/g, "").replace(/\s+([.,;:!?])/g, "$1").trim();
  if (bare.length <= n && bare.split(/\s+/).length >= 4) return bare;
  const cut = clauseBrief(bare, n);
  return cut.length >= Math.min(45, n * 0.55) ? cut : clip(bare, n);
}
/** A headline with its publisher when both fit, else the headline alone. */
const headline = (a: Body | undefined): string | null => {
  const title = str(a?.title);
  if (!title) return null;
  const src = str(a?.source);
  const both = src ? `${title} (${src})` : title;
  return both.length <= 80 ? both : clip(title);
};
/** Of the three most relevant, the first headline that fits whole: one cut at "Woolworths online, ASIC" says less. */
const wholeHeadline = (a: Body[]): string | null => headline(a.slice(0, 3).find((x) => (str(x.title)?.length ?? 99) <= 80) ?? a[0]);
/** The first sentence quoted in `reason`: a synthesis quotes each finding from its study's abstract. */
const firstQuote = (reason: unknown): string | null => {
  const q = str(reason)?.match(/"([^"]{12,})"/)?.[1];
  return q ? sentenceBrief(q) : null;
};
/**
 * An event outcome that answers: settled by a market or a record ("resolved"), or recalled by the model when
 * neither exists ("recalled", stated as such in its reason and source, at lower confidence).
 */
const eventAnswered = (b: Body): boolean => b.verdict === "resolved" || b.verdict === "recalled";
const amount = (v: unknown): number | null => (typeof v === "string" && /^\d+(?:\.\d+)?$/.test(v) ? Number(v) : num(v));

/**
 * Every other route's scored field, by path, under the intent's own name (the same read, 2026-11-05 UTC; the
 * audit is in docs/evidence/scored-fields-2026-11-05/). Each copies a value the route already states under its
 * own name, in the intent's unit, or is `null`: nothing is derived that the route did not say. FRAUD_DETECTION's
 * `risk_score` and FINANCIAL_DATA's `market_cap_usd` are left out: the first has no number behind its verdict,
 * and the second is refused on its licence.
 */
const SCORED: Record<string, (b: Body) => Body> = {
  // SSL_VERIFICATION_CERT
  "/ssl-check": (b) => ({ certificate_valid: typeof b.valid === "boolean" ? b.valid : null }),
  // GAS_PRICE_GENERAL, in gwei
  "/gas-price": (b) => ({ gas_price_gwei: num(b.gwei) }),
  // CURRENCY_EXCHANGE_CONVERT: only when an amount was converted, never a rate standing in for one
  "/convert": (b) => ({ converted_amount: num(b.converted) }),
  // TOKEN_HOLDER_COUNT_GENERAL
  "/token-holders": (b) => ({ holders_count: num(b.holders) }),
  // CRYPTO_PRICE_USD: the price itself when quoted in dollars, else the dollar price a derived quote was built from
  "/crypto-price": (b) => ({ price_usd: b.quote === "USD" ? num(b.price) : num(b.usd_price) }),
  // ONCHAIN_TX_LOOKUP_GENERAL: the block lives inside `transaction`
  "/tx-lookup": (b) => ({ block_number: num((b.transaction as Body | undefined)?.block_number) }),
  // WALLET_BALANCE_CHECK_GENERAL, in whole units: the one token asked for, else the native coin
  "/wallet-balance": (b) => {
    const tokens = Array.isArray(b.token_balances) ? (b.token_balances as Body[]) : [];
    return { balance: tokens.length === 1 ? amount(tokens[0]!.amount) : num(b.balance_eth) };
  },
  // EVENT_OUTCOME_RESOLUTION_GENERAL: a Yes or No from a market, a record or the model's recall; a named winner is not a yes/no
  "/event-outcome": (b) => ({
    resolved_yes: eventAnswered(b) ? (b.outcome === "Yes" ? true : b.outcome === "No" ? false : null) : null,
  }),
  // URL_SCAN_VERDICT
  "/url-scan": (b) => ({
    safe: b.verdict === "safe" ? true : b.verdict === "unsafe" || b.verdict === "suspicious" ? false : null,
  }),
  // URL_SAFE_GENERAL: how many of the threat sources that answered list the URL
  "/url-reputation": (b) => {
    const sources = Array.isArray(b.sources) ? (b.sources as Body[]) : [];
    const answered = sources.filter((s) => s.result === "listed" || s.result === "not_listed");
    return { detections: answered.length ? answered.filter((s) => s.result === "listed").length : null };
  },
  // WEATHER_CHECK_TEMPERATURE: a current reading has a zero-hour window, and its min and max are that reading.
  // WEATHER_FORECAST_GENERAL: the window and the peak chance of rain under its own names.
  "/weather-forecast": (b) => ({
    temperature_c: b.window_hours === 0 && num(b.temp_max_c) !== null && b.temp_min_c === b.temp_max_c ? num(b.temp_max_c) : null,
    when: typeof b.start_time === "string" && typeof b.end_time === "string" ? `${b.start_time} to ${b.end_time}` : null,
    precipitation_probability_pct: num(b.precipitation_probability_max_pct),
  }),

  // Format version 3 (GET /engine/v1/intents/<id>, re-read 2026-11-07 UTC; tools/schema-sweep.mjs): 22 intents
  // scored a field the answer did not carry under that name. Each below copies a value the route already states.
  // ACADEMIC_SEARCH_GENERAL
  "/papers": (b) => {
    const papers = list(b.papers);
    const top = str(papers[0]?.title);
    return { paper_titles: papers.map((p) => p.title).filter(Boolean), dois: papers.map((p) => p.doi ?? null),
      total_matches: num(b.count), brief: top && !/^(?:Yes|No|It has|Crossref records)\b/.test(str(b.reason) ?? "") ? clip(`Top paper: ${top}`) : brief(b.reason) };
  },
  // LANGUAGE_TRANSLATION_GENERAL: the translation itself, its first 80 characters when longer
  "/translate": (b) => {
    const t = str(b.translation);
    return { brief: t ? clip(t) : null };
  },
  // CONTENT_EXTRACTION_GENERAL: the values asked for as name: value pairs, and every value as an entity
  "/extract": (b) => {
    const ex = b.extracted && typeof b.extracted === "object" && !Array.isArray(b.extracted) ? (b.extracted as Record<string, unknown>) : {};
    const pairs = Object.entries(ex).filter(([, v]) => Array.isArray(v) && v.length).map(([k, v]) => `${k}: ${(v as unknown[]).join(", ")}`);
    // The route's brief names the fields as asked; this one, built from every extracted key, overwrote it with
    // internal keys such as "values:" (2026-11-23). It stands only when the route wrote none.
    const own = str(b.brief);
    return { entities: Object.values(ex).flatMap((v) => (Array.isArray(v) ? v : [])), brief: own ?? (pairs.length ? pairsBrief(pairs) : brief(b.reason)) };
  },
  // NEWS_HEADLINES_GENERAL
  "/headlines": (b) => ({ top_headline: (list(b.headlines)[0]?.title as string | undefined) ?? null }),
  // NEWS_SEARCH_GENERAL
  "/news-search": (b) => {
    const a = list(b.articles);
    return { result_count: num(b.count) ?? a.length, sources: a.map((x) => x.url ?? x.source).filter(Boolean), brief: wholeHeadline(a) ?? brief(b.reason) };
  },
  // FINANCIAL_DATA_GENERAL: a coin's or token's dollar figures as the route read them
  "/financial": (b) => {
    const d = (b.data ?? {}) as Body;
    const usd = !d.currency || d.currency === "USD";
    return { asset: b.name ?? d.name ?? null, market_cap_usd: usd ? num(d.market_cap) : null,
      volume_24h_usd: usd ? num(d.volume_24h) : null,
      // The other figures as the answer words them, where the route set none of its own.
      metrics: brief(b.reason, 400), as_of: typeof d.observed_at === "string" ? d.observed_at : null };
  },
  // RESEARCH_QUERY_GENERAL
  "/research": (b) => {
    const c = list(b.citations);
    const trials = list(b.trials);
    const first = str(c[0]?.title) ?? str(trials[0]?.title);
    // Registered trials are sources too: an answer citing 5 trials said source_count 0 (2026-11-08).
    const trialUrls = trials.map((t) => (typeof t.id === "string" && /^NCT\d{8}$/.test(t.id) ? `https://clinicaltrials.gov/study/${t.id}` : t.title)).filter(Boolean);
    const sources = [...c.map((x) => x.url ?? x.title).filter(Boolean), ...trialUrls];
    // research.ts writes the brief; this stands in only where a path wrote none.
    return { source_count: sources.length, sources, brief: first ? clip(first) : brief(b.reason) };
  },
  // STOCK_PRICE_US_EQUITY: a dollar quote only
  "/stock-price": (b) => ({ price_usd: b.currency === "USD" ? num(b.price) : null }),
  // WEB_SEARCH_GENERAL
  "/web-search": (b) => {
    const a = list(b.articles);
    return { sources: a.map((x) => x.url ?? x.source).filter(Boolean), brief: brief(b.direct_answer) ?? headline(a[0]) ?? brief(b.background) ?? brief(b.reason) };
  },
  // SENTIMENT_ANALYSIS_GENERAL: the label in the schema's case, and the compound score (-1 to 1)
  "/sentiment": (b) => ({
    sentiment: typeof b.verdict === "string" && /^(positive|negative|neutral|mixed)$/.test(b.verdict) ? b.verdict[0]!.toUpperCase() + b.verdict.slice(1) : null,
    score: num(b.compound),
  }),
  // TEXT_CLASSIFICATION_GENERAL
  "/classify": (b) => ({ category: typeof b.label === "string" ? b.label : null }),
  // RESEARCH_SYNTHESIS_GENERAL: the brief is the first finding quoted, or absent when none was
  "/research-synthesis": (b) => {
    const q = firstQuote(b.reason);
    return { source_count: Array.isArray(b.sources) ? b.sources.length : null, ...(q ? { brief: q } : {}) };
  },
  // FACT_CHECK_GENERAL
  // reasoning is the explanation in short: the reason's lead sentence, not the whole reason with its caveats
  // A rating from general knowledge names the model first: the article consulted did not state it.
  // The rating word opens the reason, and as a sentence of its own it was the whole reasoning: "True." (2026-12-26).
  "/fact-check": (b) => ({ reasoning: brief(str(b.reason)?.replace(RATING_WORD, "") || b.reason, 240), sources: [
    ...(b.rating_basis === "knowledge" ? [`${MODEL_HOST}-hosted language model (general knowledge)`] : []),
    ...(typeof b.source_url === "string" ? [b.source_url] : []),
  ] }),
  // MACRO_ECONOMIC_INDICATOR_GENERAL: the first percentage reported
  "/macro": (b) => ({ rate_pct: num(list(b.indicators).find((i) => i.unit === "%")?.value) }),
  // DNS_RECORD_LOOKUP_GENERAL: at least one record, or none (NXDOMAIN or an empty answer); null when unread
  "/dns": (b) => ({ has_record: Array.isArray(b.records) && b.verdict !== "unknown" ? b.records.length > 0 : null }),
  // ONCHAIN_METRIC_VERIFY_GENERAL scores a native balance in gwei, to the schema's 6 decimals, whichever `metric` was
  // asked: a tx_count answer reads the balance alongside the nonce.
  "/onchain-metric": (b) => {
    const wei = b.metric === "native_balance" ? b.value_raw : b.metric === "tx_count" ? b.balance_wei : null;
    return typeof wei === "string" && /^\d+$/.test(wei)
      ? { balance_gwei: Number(BigInt(wei) / 1000n) / 1e6, block: b.block_number === null ? null : String(b.block_number) }
      : {};
  },
  // STORM_ALERT_GENERAL. risk_level is the grade the route states in its reason (storm.ts gradeRisk: none and low
  // are LOW). A separate cut-off rule on risk_score served "graded low" beside MODERATE for Miami at 0.27
  // (production 2026-11-15). precipitation_mm is the window's total, as the schema states, not one step's peak.
  "/storm-alert": (b) => {
    const grade: Record<string, string> = { none: "LOW", low: "LOW", moderate: "MODERATE", high: "HIGH", severe: "SEVERE" };
    const asked = num(b.requested_window_hours);
    const covered = num(b.window_hours);
    return { risk_level: typeof b.verdict === "string" ? grade[b.verdict] ?? null : null,
      risk_level_rule: "the route's grade: risk_score from 0.2 low, 0.4 moderate, 0.65 high, 0.85 severe; none and low are LOW",
      peak_gust_kmh: num(b.max_wind_gust_kmh), precipitation_mm: num(b.total_precipitation_mm),
      window: asked !== null ? `${asked} hours${covered !== null && covered !== asked ? ` (forecast steps cover ${covered} hours)` : ""}`
        : covered === null ? null : `${covered} hours` };
  },
};

/** Fields added alongside an existing route's own map. */
const MORE: Record<string, (b: Body) => Body> = {
  // The one token asked for, else the chain's coin: the symbol of the balance the scored field carries
  "/wallet-balance": (b) => {
    const tokens = Array.isArray(b.token_balances) ? (b.token_balances as Body[]) : [];
    const sym = tokens.length === 1 ? tokens[0]!.symbol : b.symbol;
    return { token_symbol: typeof sym === "string" ? sym : null };
  },
  "/token-holders": (b) => ({ token: b.address ?? b.name ?? null, token_symbol: b.symbol ?? null }),
  "/tx-lookup": (b) => {
    const t = (b.transaction ?? {}) as Body;
    const status = b.verdict === "not_found" ? "not_found" : b.verdict === "pending" ? "pending"
      : t.receipt_status === "failed" || t.status === "failed" ? "reverted" : b.verdict === "confirmed" ? "confirmed" : null;
    return { tx_hash: b.hash ?? null, status, from: t.from ?? null, to: t.to ?? null,
      value_eth: typeof t.value === "string" && /^\d+(?:\.\d+)?$/.test(t.value) ? Number(t.value) : null };
  },
  "/event-outcome": (b) => ({ sources: typeof b.source === "string" ? [b.source] : [] }),
  "/url-reputation": (b) => ({ summary: brief(b.reason, 400) }),
  "/fraud-check": (b) => ({ signals: Array.isArray(b.evidence) ? b.evidence : [], summary: brief(b.reason, 400) }),
};

/**
 * Where the schema contradicts a field the route already sets, by value or by type. The route's own word is kept
 * under `verdict_detail` (or `total_supply_exact`), so nothing it said is lost.
 */
const RATING_WORD = /^(?:True|Mostly True|Mixed|Misleading|Mostly False|False|Unverified)\.\s+(?=\S)/;
const FACT_RATINGS = ["True", "Mostly True", "Mixed", "Misleading", "Mostly False", "False", "Unverified"];

const OVERRIDE: Record<string, (b: Body) => Body> = {
  // FACT_CHECK_GENERAL: True | Mostly True | Mixed | Misleading | Mostly False | False | Unverified
  // The reason and the answer open with that word ("False. The claim ..."), as the schema's verdict reads.
  "/fact-check": (b) => {
    // The model's seven-way rating when it gave one (factcheck.ts), else the word rules' three-way verdict.
    const rated = typeof b.rating === "string" && FACT_RATINGS.includes(b.rating) ? { verdict: b.rating, verdict_detail: b.verdict } : null;
    const m = rated ?? mapped(b, { supported: "True", contradicted: "False", unverified: "Unverified", unknown: "Unverified" });
    const word = m.verdict as string | undefined;
    const reason = str(b.reason);
    if (!word || !reason) return m;
    const why = reason.startsWith(`${word}.`) ? reason.slice(word.length + 1).trim() : reason;
    return { ...m, ...(why === reason ? { reason: `${word}. ${why}` } : {}), answer: why ? `${word}. ${leadSentence(why)}` : `${word}.` };
  },
  // URL_SAFE_GENERAL: Safe | Suspicious | Malicious | Unknown
  "/url-reputation": (b) => mapped(b, { safe: "Safe", suspicious: "Suspicious", unsafe: "Malicious", unknown: "Unknown" }),
  // FRAUD_DETECTION_GENERAL: the grade, and risk_score as that grade's stated midpoint, not a calibrated probability
  "/fraud-check": (b) => {
    const grade: Record<string, [string, number | null]> = { high_risk: ["HIGH", 0.85], elevated_risk: ["ELEVATED", 0.5],
      low_risk: ["LOW", 0.15], no_indicators: ["LOW", 0.05], insufficient_evidence: ["INCONCLUSIVE", 0.5], unknown: ["INCONCLUSIVE", null] };
    // A subject assessed with nothing pointing either way: the route answers verdict "unknown", error
    // "insufficient_evidence" (fraud.ts). risk_score is a required number (0-1); null left the scored field empty, and
    // the calls before epochs 58 and 59's zeros answered exactly this while the top miner scored 0.9995 (2026-11-26).
    // The scale's midpoint says "no evidence either way". No subject at all (no_subject) stays null.
    const open = b.verdict === "insufficient_evidence" || (b.verdict === "unknown" && b.error === "insufficient_evidence");
    const g = open ? grade.insufficient_evidence : typeof b.verdict === "string" ? grade[b.verdict] : undefined;
    const basis = open ? "no evidence either way: the midpoint of the scale, not an assessment"
      : "the grade's stated midpoint, not a calibrated probability";
    return g ? { verdict: g[0], verdict_detail: b.verdict, risk_score: g[1], risk_score_basis: basis } : {};
  },
  // EVENT_OUTCOME_RESOLUTION_GENERAL: yes | no | unresolved; a named winner stays in `winner`
  "/event-outcome": (b) => ({
    outcome: eventAnswered(b) ? (b.outcome === "No" ? "no" : "yes") : "unresolved",
    // Kept in step with outcome: a resolved event with a named winner happened, so it resolved YES (2026-11-07).
    resolved_yes: eventAnswered(b) ? b.outcome !== "No" : null,
    ...(typeof b.outcome === "string" && !/^(?:Yes|No)$/.test(b.outcome) ? { winner: b.winner ?? b.outcome } : {}),
  }),
  // TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL: a number in whole tokens; the exact decimal string is kept beside it
  "/token-supply": (b) => (typeof b.total_supply === "string" && /^\d+(?:\.\d+)?$/.test(b.total_supply)
    ? { total_supply: Number(b.total_supply), total_supply_exact: b.total_supply } : {}),
};

function mapped(b: Body, to: Record<string, string>): Body {
  const v = typeof b.verdict === "string" ? to[b.verdict] : undefined;
  return v ? { verdict: v, verdict_detail: b.verdict } : {};
}

/**
 * The scored fields `path` adds to `body`, leaving any field the route already sets as it is, and then the
 * overrides where the schema contradicts one. Pure.
 */
export function scoredFields(path: string, body: unknown): Body {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return {};
  const b = body as Body;
  const add = { ...(SCORED[path]?.(b) ?? {}), ...(MORE[path]?.(b) ?? {}) };
  return { ...Object.fromEntries(Object.entries(add).filter(([k]) => !(k in b))), ...(OVERRIDE[path]?.(b) ?? {}) };
}
