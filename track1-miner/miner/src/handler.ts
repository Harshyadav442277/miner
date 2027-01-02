import type { IncomingMessage, ServerResponse } from "node:http";
import { createHash } from "node:crypto";
import { Inflight } from "./inflight";
import { normalizeTarget, type SslResult } from "./ssl";
import { asksProtocols, certificateAnswer, compareCertificates, daysAsked, hostsAsked } from "./ssl-checks";
import { checkStorm, type StormResult } from "./storm";
import { alertAnswer, alertsFor, asksAlert, hazardSentence, officialAlertAnswer, wholeArea, withOfficialAlerts, type AlertCheckResult } from "./alertcheck";
import { translate, type TranslationResult } from "./translate";
import { academicAnswer, findPapers, type PaperResult } from "./papers";
import { cutBodies, envelope, leadSentence, served } from "./envelope";
import { OPENAPI } from "./openapi-spec";
import { fitPairs, scoredFields } from "./intent-fields";
import { currentReceipt, installRecorder, readsSoFar, replayFromCache, withReceipt, type UpstreamRead } from "./receipt";
import { MISSION_ROUTES, type MissionAnswer } from "./mission-routes";
import { impossibleCoords } from "./extract";
import { getForecast, type ForecastResult } from "./forecast";
import { asksCurrentConditions, asksTemperatureNow, getCurrentConditions } from "./currentweather";
import { temperatureThreshold, thresholdSentence } from "./threshold";
import { extremeSentence, kindsSentence } from "./weather-kinds";
import { geolocate, type GeoResult } from "./geo";
import { extractContent, fieldNames, namedFieldValues, quotedPayload } from "./content";
import { modelFieldValues } from "./extract-model";
import { embeddedRequest } from "./extract-lines";
import { liftRequest } from "./lift-request";
import { isUnset } from "./unset-value";
import { getHeadlines } from "./news";
import { searchNews, type NewsSearchResult } from "./newssearch";
import { convert, normalizeCurrency, notAnFxQuestion, parseDate as parseFxDate, parseQuery as parseCurrency, type CurrencyResult } from "./currency";
import { convertExtras, moneyComparison, plainAmounts, severalTargets } from "./convert-extras";
import { convertCrypto } from "./convert-crypto";
import { askedBlock, asksForFees, compareGas, severalChains, getGasAtBlock, getGasPrice, withUsage, withUsd, notAFeeQuestion, resolveChain as resolveGasChain, type GasResult } from "./gas";
import { getFinancialData, type FinancialResult } from "./financial";
import { fraudCheck, type FraudResult } from "./fraud-model";
import { checkBalance, type WalletResult } from "./wallet";
import { unreadChain, walletChain } from "./wallet-chain";
import { checkFact, type FactCheckResult } from "./factcheck";
import {
  lookupTransaction, malformedHash, readChainName, resolveChain, supportedChains, txHash, withParties,
  type TxResult,
} from "./onchain";
import { applyClaim, claimedTransfer, transferAnswer } from "./txclaim";
import { endsDangling, refersElsewhere } from "./dangling";
import { forQuestion } from "./cve-question";
import { askedCvssVersion, cveId, lookupCve, malformedCveId, type CveResult } from "./cve";
import { surveyCves, surveyRequest, type SurveyResult } from "./cvesurvey";
import { keywordRequest, lookupByKeyword, type CveKeywordResult } from "./cvekeyword";
import {
  activityAddress, asksActivity, lookupActivity, resolveChain as resolveActivityChain, walletQuestionIsActivity,
  type ActivityResult,
} from "./contractactivity";
import {
  chainLabel as holderChainLabel, lookupHolders, supportedChains as supportedHolderChains,
  type HolderResult,
} from "./holders";
import { answerResearch, type ResearchResult } from "./research";
import { directResearch } from "./research-direct";
import { extractFromPage, pageUrl } from "./extract-page";
import { researchBrief } from "./answer-brief";
import { lookupCryptoPrice, type CryptoPriceResult } from "./cryptoprice";
import { lookupStockPrice, type StockPriceResult } from "./stockprice";
import { asksProof, namedChains, refShape, verifyCrossChain, type CrossChainResult, chainsParam } from "./crosschain";
import { resolveEvent, type EventOutcomeResult } from "./eventoutcome";
import { scanUrl, type UrlScanResult } from "./urlscan";
import { webSearch, type WebSearchResult } from "./websearch";
import { analyseSentiment, type SentimentResult } from "./sentiment";
import { analyseSentimentPhrased } from "./prose-phrase";
import { securityReview, type SecurityReviewResult } from "./securityreview";
import { classifyText, type ClassifyResult } from "./classify";
import { synthesise, type SynthesisResult } from "./synthesis";
import { answerLicensing, ledger } from "./sources";
import { capture, captureEnabled, record } from "./capture";
import { chatMaxAge } from "./chat-keyless";
import { cdnMaxAge, MODEL_HOST } from "./llm-quota";

const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS ?? 60_000);
/** A gas reading's reuse window: under one Ethereum block. */
export const GAS_CACHE_MS = 5_000;
const MAX_CACHE = 500;
export const ENDPOINTS: readonly string[] = [
  "/ssl-check", "/storm-alert", "/weather-forecast",
  "/ip-geolocate", "/translate", "/papers",
  "/extract", "/headlines", "/wallet-balance",
  "/fact-check", "/tx-lookup", "/transfer-verify", "/cve", "/news-search", "/convert",
  "/gas-price", "/financial", "/fraud-check",
  "/token-holders", "/research",
  "/crypto-price", "/stock-price", "/cross-chain", "/event-outcome", "/url-scan", "/web-search", "/sentiment", "/classify", "/research-synthesis",
  "/security-review",
  ...Object.keys(MISSION_ROUTES),
];

/**
 * A one-minute cache matches miner.yaml, absorbs repeated spot checks, and
 * reduces dependence on free upstreams. Callers can lower it with CACHE_TTL_MS.
 */
type Answer =
  | SslResult | StormResult | ForecastResult | GeoResult | TranslationResult | PaperResult
  | WalletResult | FactCheckResult | TxResult | CveResult
  | NewsSearchResult | CurrencyResult
  | GasResult | FinancialResult | FraudResult | AlertCheckResult | CveKeywordResult
  | HolderResult | ResearchResult | SurveyResult
  | ActivityResult
  | CryptoPriceResult | StockPriceResult | CrossChainResult | EventOutcomeResult
  | UrlScanResult | WebSearchResult | SentimentResult
  | ClassifyResult | SynthesisResult | SecurityReviewResult | MissionAnswer;
/** `reads` are the upstream reads that produced the value, replayed into a cache hit's receipt. */
const cache = new Map<string, { at: number; value: Answer; ttl: number; reads: UpstreamRead[] }>();

/**
 * A per-entry TTL, because "how long is this still true" is a property of the
 * fact and not of the cache.
 *
 * The default hour is the one-minute window that absorbs repeated spot checks on
 * volatile answers. A PUBLISHED CVE RECORD is not volatile — it is a static
 * document — and NVD rate-limits anonymous callers to five requests per thirty
 * seconds, which the correctness gate alone is enough to trip. Spot checks run
 * roughly every twenty seconds, so a one-minute TTL means we go back to NVD
 * often enough to be throttled, and a throttled lookup answers "unavailable",
 * which is the inconsistency that costs a rank.
 */
function fromCache(key: string): Answer | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > hit.ttl) {
    cache.delete(key);
    return null;
  }
  replayFromCache(hit.reads);
  return hit.value;
}

function toCache(key: string, value: Answer, ttl: number = CACHE_TTL_MS): void {
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), value, ttl, reads: readsSoFar() });
}

/**
 * How long a published CVE record stays cached. Six hours: the record itself is
 * static, and NVD only revises one when the CVSS score or the CPE configuration
 * is amended, which is not a same-day event.
 */
const CVE_TTL_MS = Number(process.env.CVE_CACHE_TTL_MS ?? 6 * 60 * 60 * 1000);

/**
 * Our own deadline, set inside the platform's.
 *
 * Vercel kills the function at `maxDuration` — 15s in vercel.json — and returns
 * a 504. Telegraph records any non-2xx as `upstream error`, stores an empty
 * miner_answer, and the scorer sees nothing: a guaranteed 0 for the epoch,
 * costing exactly what a 400 costs. Several routes can reach that ceiling when
 * upstreams hang rather than fail — `/storm-alert` geocodes candidates
 * sequentially at 8s each before it even fetches a forecast, `/wallet-balance`
 * walks four RPC endpoints at 6s, `/translate` tries two providers at 8s.
 *
 * So the deadline has to be ours. At 11s we answer honestly that the upstream
 * did not respond in time, which is truthful, is a 200, and is scoreable text.
 * A provider that replies afterwards finds the response already sent and is
 * dropped, which is why `send` is idempotent rather than merely guarded here.
 *
 * Read per call rather than once at load, so it stays configurable and testable. 20 s since 2027-01-02, inside the function's 30 s: the
 * node waits 90 s for a validation answer and up to three minutes for a scoring one (docs/miners/miner-validation), so at 11 s a
 * research answer with a slow index was given up for an outage.
 */
function watchdogMs(): number {
  const v = Number(process.env.WATCHDOG_MS);
  return Number.isFinite(v) && v > 0 ? v : 20_000;
}
const pending = new WeakMap<ServerResponse, ReturnType<typeof setTimeout>>();
const answered = new WeakSet<ServerResponse>();
/** The endpoint each response answers, set at dispatch, so every answer can carry its licensing. */
const pathOf = new WeakMap<ServerResponse, string>();
/** Requests that asked for every field with `detail=full`. */
const fullOf = new WeakSet<ServerResponse>();
/** What a /chat request asked, for its cache rule. */
const chatOf = new WeakMap<ServerResponse, string>();
const inflight = new Inflight<ServerResponse>();

/** What each route is fetching, for the watchdog's sentence. */
const SUBJECT_OF: Record<string, string> = {
  "/ssl-check": "A TLS certificate check",
  "/storm-alert": "A storm risk forecast",
  "/weather-forecast": "A weather forecast",
  "/ip-geolocate": "An IP geolocation lookup",
  "/translate": "A translation",
  "/papers": "A paper search",
  "/extract": "A field extraction",
  "/headlines": "Current headlines",
  "/wallet-balance": "A wallet balance lookup",
  "/fact-check": "A fact check",
  "/tx-lookup": "A transaction lookup",
  "/cve": "A vulnerability lookup",
  "/news-search": "A news article search",
  "/convert": "A currency conversion",
  "/gas-price": "A gas price lookup",
  "/transfer-verify": "A transfer verification",
  "/financial": "A market data lookup",
  "/fraud-check": "A fraud risk assessment",
  "/token-holders": "A token holder count",
  "/research": "A cited research answer",
  "/crypto-price": "A cryptocurrency price",
  "/stock-price": "A share price",
  "/cross-chain": "A cross-chain message verification",
  "/event-outcome": "An event outcome resolution",
"/url-scan": "A URL safety scan",
"/web-search": "A web search",
"/sentiment": "A sentiment reading",
"/classify": "A text classification",
"/research-synthesis": "A research synthesis",
};

function armWatchdog(res: ServerResponse, path: string, question: string): void {
  const timer = setTimeout(() => {
    if (answered.has(res)) return;
    upstreamUnavailable(res, SUBJECT_OF[path] ?? MISSION_ROUTES[path]?.what ?? "This answer", question.trim() ? question.slice(0, 80) : "this request", question);
  }, watchdogMs());
  // Never keep a process alive for the watchdog alone.
  timer.unref?.();
  pending.set(res, timer);
}

function send(res: ServerResponse, status: number, body: unknown): void {
  // The first answer wins. Both the watchdog and the route itself can reach
  // here, and writing a second response to a closed socket throws.
  if (answered.has(res)) return;
  answered.add(res);
  // Release the group before replying, including on watchdog/error answers.
  // Each follower still has its own deadline and idempotent send guard.
  for (const follower of inflight.finish(res)) send(follower, status, body);
  const timer = pending.get(res);
  if (timer) {
    clearTimeout(timer);
    pending.delete(res);
  }
  const payload = JSON.stringify(body);
  const kept = pathOf.get(res) === "/chat" ? chatMaxAge(chatOf.get(res) ?? "", status, body) : cdnMaxAge(pathOf.get(res), status, body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    // The CDN keeps nothing marked no-store, whatever its own header says; that header is removed before the caller sees it.
    "cache-control": kept ? "max-age=0, must-revalidate" : "no-store",
    ...(kept ? { "vercel-cdn-cache-control": kept } : {}),
  });
  res.end(payload);
  // After the answer is written: a store that is slow or down never touches the response (capture.ts).
  const asked = requestOf.get(res);
  if (asked) void capture(record(asked.path, asked.params, status, body, asked.ua, asked.started));
}

/** What each request asked, kept only while request capture is configured (capture.ts). */
const requestOf = new WeakMap<ServerResponse, { path: string; params: URLSearchParams; ua: string | null; started: number }>();

/**
 * An answer exactly as the domain module produced it: every field the prose was
 * written from, and the prose itself.
 *
 * Until 2026-10-11 this restated the question at the head of `reason` and cut
 * the payload to verdict, confidence and reason, because both measured higher
 * under the intent scorers. Apps calling the miner got an echo of their own
 * question and had to parse figures out of prose. The owner set Season II's goal
 * as demand from apps, not rank (track1-miner/docs/S1_LOSS_ANALYSIS_2026-10-11.md),
 * so answers are now written for the caller. The measurements that justified the
 * old shape are in git history (`restate.ts`, `lean`).
 */
/** At most `n` characters of whole sentences from the reason: the brief first, then the evidence. Pure. */
export function researchParagraph(reason: string, n = 700): string {
  const s = String(reason ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return end > 0 ? cut.slice(0, end + 1) : leadSentence(s);
}

/**
 * Adds the model's one-sentence answer as `brief` (answer-brief.ts) to a research answer that found evidence. A "none
 * found" answer claims nothing, so it gets no model sentence either; nor does an outage.
 */
export function withResearchBrief(q: string, paragraph = false) {
  return async <T extends { verdict: string; reason: string; error?: string }>(r: T): Promise<T & { brief?: string; brief_basis?: string; answer?: string }> => {
    // An index outage still gets a knowledge brief: Europe PMC took 6.5 s against a 6 s timeout and the scored brief
    // read "Neither the trial registry nor the literature index answered." (production, 2026-11-23; RESEARCH_QUERY
    // scored 0 in epochs 41 and 43). The answer still reports the outage.
    const outage = r.error === "upstream_unavailable";
    if (r.error && !outage) return r;
    // single_source: one study found; its quote alone served "rIIS additively extends late-life reproduction" for a
    // question about fasting and ageing in humans (production, 2026-11-22).
    const found = /^(?:evidence|synthesis|single_source|papers)$/.test(r.verdict);
    // With no study found the scored brief was empty (RESEARCH_SYNTHESIS `no_sources`, epoch 39). The answer still
    // says no study was found; the brief states established knowledge and says where it came from.
    if (!found && !outage && !/^(?:no_evidence|no_sources|no_papers)$/.test(r.verdict)) return r;
    const b = await researchBrief(q, r.reason, undefined, found).catch(() => null);
    if (!b || endsDangling(b) || refersElsewhere(b)) return r;
    // The answer leads with the direct sentence, as the leaders' do; it opened with a registered trial's title
    // ("COVID-19 is the subject of one registered trial, NCT05972993, a Phase 1 study…", production 2026-11-23).
    const reason = found ? `${b} ${r.reason}` : `${b} That is from general scientific knowledge. ${r.reason}`;
    // RESEARCH_QUERY and RESEARCH_SYNTHESIS define `answer` as "the one-paragraph research answer" (read 2026-11-26);
    // the envelope's lead sentence made it the one-line brief again.
    return { ...r, reason, brief: b, ...(paragraph ? { answer: researchParagraph(reason) } : {}), brief_basis: found
      ? `one sentence written by a language model (${MODEL_HOST}) from the cited evidence, with general scientific knowledge where the evidence is indirect`
      : outage ? `one sentence written by a language model (${MODEL_HOST}) from general scientific knowledge: the trial registry and literature index did not answer`
      : `one sentence written by a language model (${MODEL_HOST}) from general scientific knowledge: no study was retrieved for this question` };
  };
}

function sendAnswer(res: ServerResponse, _question: string, body: unknown): void {
  const now = new Date();
  const path = pathOf.get(res) ?? "";
  const scored = scoredFields(path, body);
  if (process.env.LOG_QUERY === "on") process.stdout.write(`${resultLine(path, { ...(body as object), ...scored })}\n`);
  const full = fullOf.has(res);
  const wrapped = served(path, envelope(Object.keys(scored).length ? { ...(body as object), ...scored } : body, now, currentReceipt(now)), full);
  // A short answer carries its own credit line; the licensing block would run past the judge's window.
  const licensing = wrapped && typeof wrapped === "object" && cutBodies.has(wrapped) ? null : answerLicensing(path);
  send(res, 200, licensing && wrapped && typeof wrapped === "object" && !Array.isArray(wrapped) ? { ...wrapped, licensing } : wrapped);
}

/**
 * The whole API surface as a plain (req, res) handler.
 *
 * Kept separate from the server so the same code runs two ways: behind
 * http.createServer locally and on a long-lived host, and as a serverless
 * function on platforms that hand you (req, res) directly. Neither deployment
 * target gets a divergent copy of the routing.
 */

/**
 * First parameter that actually carries a value.
 *
 * Telegraph's engine builds the call from our input_schema and will send a
 * declared parameter as an EMPTY STRING when it cannot fill it. `??` only falls
 * through on null/undefined, so `get("location") ?? get("query")` stopped at the
 * empty string and never looked at the question — a real scored request failed
 * this way with `{"location":"", ... "error":"invalid_location"}` and scored 0,
 * because the scorer receives the converted answer and there was none.
 *
 * Treating empty and whitespace-only as absent is the whole fix.
 */
/**
 * An honest "could not determine" answer, sent as 200.
 *
 * Telegraph's engine treats any 4xx from a miner as a failed call: it records
 * `upstream error 400`, stores an empty miner_answer, produces no converted
 * answer, and the scorer therefore sees nothing and scores 0. A well-shaped 400
 * body buys nothing because the body is never read.
 *
 * So a request we cannot answer returns 200 with a truthful statement that we
 * could not determine it. That is not a liar-200 in the sense ARCHITECTURE A5
 * warns about — we are the upstream here, and "I could not establish this" is a
 * real answer to the question rather than a false success.
 */
function firstValue(url: URL, ...names: string[]): string {
  for (const n of names) {
    const v = url.searchParams.get(n);
    // Typographic quotes are read as plain ones: "Brazil’s GDP" named no country (2026-12-31).
    if (v !== null && v.trim().length > 0) return v.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
  }
  return "";
}

/** `firstValue`, with the engine's own placeholders counted as absent. */
function firstRealValue(url: URL, ...names: string[]): string {
  for (const n of names) {
    const v = url.searchParams.get(n);
    if (v === null) continue;
    const trimmed = v.trim();
    if (trimmed.length > 0 && !isUnset(trimmed)) return v;
  }
  return "";
}

/**
 * The question text, guaranteed to still contain the subject the engine parsed out.
 *
 * `firstValue` returns the FIRST populated parameter, so a route that lists
 * `query` ahead of its declared subject silently discards that subject whenever
 * both arrive. That is fine while `query` is the verbatim question — it contains
 * the subject already — and catastrophic when it is a paraphrase: the engine
 * fills the required parameter from the question and sends a `query` that refers
 * back to it as "this wallet", "there", "this subject".
 *
 * Measured against production on 2026-08-30, six of the ten routes failed this
 * way. Four refused outright (a guaranteed 0 for the epoch, the same shape as
 * epoch 288's weather refusal), and two answered CONFIDENTLY WRONG: `/papers`
 * returned neuroimaging papers for a CRISPR topic, and `/storm-alert` asked
 * about Chennai reported the risk for Teresópolis, Brazil.
 *
 * Restoring the subject only when it is ABSENT is what makes this safe to ship
 * onto intents we lead: when the engine sends the verbatim question the result
 * is byte-identical, so no scored surface moves.
 */
function withSubject(question: string, subject: string): string {
  const q = question.trim();
  const s = subject.trim();
  if (!s) return q;
  if (!q) return s;
  return q.toLowerCase().includes(s.toLowerCase()) ? q : `${q} ${s}`;
}


/**
 * An upstream failure, reported as an answer rather than a 502.
 *
 * Any non-2xx from a miner is recorded by the engine as `upstream error`, stores
 * an empty miner_answer, produces no converted answer, and scores 0. A transient
 * rate limit from a weather provider therefore cost the whole question. Saying
 * "this could not be retrieved right now" is truthful and at least scoreable.
 */
function upstreamUnavailable(res: ServerResponse, what: string, subject: string, question = ""): void {
  // Many callers pass a slice of the question as the subject, which produced "A storm
  // risk forecast for Is there a storm risk in Miami…" (GAPS G251). A subject that is
  // just the question's own words is not named; a parsed subject (a host, a hash) is.
  const echo = !subject.trim() || (question.trim() !== "" && question.trim().startsWith(subject.trim()));
  const forWhat = echo ? "" : ` for ${subject}`;
  const about = echo ? "the subject asked about" : subject;
  sendAnswer(res, question, {
    verdict: "unknown",
    confidence: 0,
    reason:
      `${what}${forWhat} could not be retrieved right now because the upstream data ` +
      `provider did not respond successfully. This is a temporary data availability problem, ` +
      `not a statement about ${about}. Retrying shortly should succeed.`,
    error: "upstream_unavailable",
  });
}


/**
 * Coordinates supplied as separate parameters.
 *
 * Telegraph's engine fills the parameters a miner *declares* in its input_schema
 * and drops the rest of the question. The rank-1 storm miner declares lat/lon and
 * receives coordinate questions; we declared only `location` and received an
 * empty string for "latitude 37.7749 and longitude -122.4194", then answered
 * "no location was provided". Accepting the pair costs nothing and is ready for
 * the schema change.
 */
/**
 * The forecast window the request asked for, as "48-hour", or "" if none was
 * given. Used when we cannot answer: the engine fills only the parameters it
 * chooses, and when it sends a window but no location that window is the only
 * piece of the question we have to echo back.
 */
function requestedWindow(url: URL): string {
  const hours = Number(firstValue(url, "hours", "forecast_hours", "window_hours"));
  if (Number.isFinite(hours) && hours > 0) return `${Math.floor(hours)}-hour`;
  const days = Number(firstValue(url, "days", "forecast_days"));
  if (Number.isFinite(days) && days > 0) return `${Math.floor(days) * 24}-hour`;
  return "";
}

function coordsFromParams(url: URL): string {
  const lat = firstValue(url, "latitude", "lat");
  const lon = firstValue(url, "longitude", "lon", "lng");
  if (!lat || !lon) return "";
  const a = Number(lat);
  const b = Number(lon);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return "";
  if (Math.abs(a) > 90 || Math.abs(b) > 180) return "";
  return `${a},${b}`;
}

/**
 * The refusal for a weather request whose coordinates are nowhere on Earth, or null. A place named in the location parameter is
 * read instead of numbers in the question.
 */
function offTheMap(url: URL): Record<string, unknown> | null {
  const place = firstRealValue(url, "location", "place", "city").trim();
  const lat = firstValue(url, "latitude", "lat").trim(), lon = firstValue(url, "longitude", "lon", "lng").trim();
  const given = impossibleCoords(place || (lat && lon ? `${lat},${lon}` : firstValue(url, "query", "q", "question", "text", "input")));
  return given ? { location: null, verdict: "unknown", confidence: 0, error: "invalid_coordinates",
    reason: `The coordinates ${given} are not a place on Earth, so no weather was read: latitude, given first, runs from -90 to 90 and longitude from -180 to 180. No other place is answered for instead.` } : null;
}

/** The place a weather request declares: its location parameter, else its coordinates. 0,0 is an unfilled pair, not a place. */
const declaredPlace = (url: URL): string => firstRealValue(url, "location", "place", "city").trim() || coordsFromParams(url).replace(/^0,0$/, "");

/**
 * The last line between a bug and a scored zero.
 *
 * Every asynchronous path already ends in a `.catch()` that answers honestly,
 * but the synchronous ones had nothing: `new URL()` on a malformed request line,
 * a parser in extractContent or detectAiText, a regex on hostile input. Any
 * throw there becomes a 500, and Telegraph scores a 500 exactly as it scores a
 * 400 — upstream error, empty miner_answer, nothing for the scorer to read.
 *
 * 180 hostile inputs across all ten routes found nothing that throws today.
 * This exists so that a future parser change cannot quietly cost an epoch, and
 * because an honest 200 is always worth more here than a correct-looking 500.
 */
installRecorder();

export function handleRequest(req: IncomingMessage, res: ServerResponse): void {
  withReceipt(() => handleInContext(req, res));
}

function handleInContext(req: IncomingMessage, res: ServerResponse): void {
  try {
    route(req, res);
  } catch {
    sendAnswer(res, "", {
      verdict: "unknown",
      confidence: 0,
      reason:
        "This request could not be processed because of an internal error while parsing it. " +
        "This is a fault in this service, not a statement about the subject of the question, " +
        "and retrying shortly may succeed.",
      error: "internal_error",
    });
  }
}

/**
 * Parameters whose values are a route or a choice from a short list, never a person's text: logged with their
 * value, so a score of 0 can be read against what the node actually sent (GAS_PRICE, GAPS G310). Pure.
 */
// Asset and identifier params (a ticker, coin name or CVE id) are public names, not a person's text: FINANCIAL_DATA
// scored 0 in epochs 35–38 with no record of which asset was asked (2026-11-22).
const LOGGED_VALUES = new Set(["__path", "chain", "record_type", "type", "period", "form", "target_language", "window_hours", "metric", "block",
  "symbol", "ticker", "asset", "cve_id", "indicator", "country",
  // A window, a token pair, a chain list and a label set are choices too: half of the empty answers of 31 December to 2 January could
  // not be explained without them (2027-01-02).
  "hours", "pair", "chains", "categories", "labels"]);

/** Parameters that can hold anything, a person's words included: what kind of thing was sent and how long it is, never the thing. */
const KIND_ONLY = new Set(["target", "subject", "reference", "token", "query", "location"]);

/** What a free value is, for the log: one fixed word and a rough size. The archive is public, so no part of the value is kept. Pure. */
export function valueKind(v: string): string {
  const s = v.trim(), words = s.split(/\s+/).length;
  const kind = /^0x[0-9a-f]{64}$/i.test(s) ? "hash" : /^0x[0-9a-f]{40}$/i.test(s) ? "address" : /^(?:GHSA-|CVE-\d)/i.test(s) ? "advisory"
    : /^https?:\/\//i.test(s) ? (/github\.com/i.test(s) ? "repo-url" : "url") : /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(s) ? "host" : /^@?[\w./-]+(?:@|==)v?\d/.test(s) ? "package"
    : /[{};]|=>|\bfunction\b|\bdef\b/.test(s) ? "code" : words === 1 ? "word" : "prose";
  const dated = /\b(?:19|20)\d\d-\d\d-\d\d\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d/i.test(s) ? "+date" : "";
  return `${kind}${words > 1 ? (words > 40 ? "-long" : words > 10 ? "-mid" : "-short") : ""}${/0x[0-9a-f]{40}/i.test(s) && !/^(?:hash|address)$/.test(kind) ? "+0x" : ""}${dated}`;
}

const ASSET_PARAMS = new Set(["symbol", "ticker", "asset", "indicator", "country"]);

/** One line per answer: the verdict, the error code and the names of the top-level fields that are null or empty, never a value. Pure. */
export function resultLine(path: string, body: unknown): string {
  const b = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  // A verdict word only: /wallet-balance's verdict is the balance itself ("5.79956412 ETH", GAPS G349).
  const verdict = typeof b.verdict !== "string" ? "-" : /^[A-Za-z][A-Za-z _-]{0,29}$/.test(b.verdict) ? b.verdict : "value";
  const empty = Object.keys(b).filter((k) => b[k] === null || (Array.isArray(b[k]) && !(b[k] as unknown[]).length) || b[k] === "");
  return `RES ${path} verdict=${verdict}${typeof b.error === "string" ? ` error=${b.error.slice(0, 30)}` : ""}${empty.length ? ` empty=${empty.join(",").slice(0, 300)}` : ""}`;
}
export function logParam(name: string, raw: string): string {
  const v = raw.trim();
  if (!v) return `${name}=EMPTY`;
  if (KIND_ONLY.has(name)) return `${name}~${valueKind(v)}`;
  if (!LOGGED_VALUES.has(name)) return name;
  // A list of labels is short words; anything longer may be the text itself.
  if (/^(?:categories|labels)$/.test(name)) return v.split(/[,|;\n]/).some((x) => x.trim().split(/\s+/).length > 5) ? `${name}=TEXT` : `${name}=${v.slice(0, 120).replace(/[^\w .:/|;-]/g, "_")}`;
  // A ticker or a coin name is at most four words; anything longer is a sentence and is not logged (GAPS G349).
  if (ASSET_PARAMS.has(name) && (v.length > 40 || v.split(/\s+/).length > 4)) return `${name}=TEXT`;
  return `${name}=${v.slice(0, 40).replace(/[^\w .:/-]/g, "_")}`;
}

function route(req: IncomingMessage, res: ServerResponse): void {
  // Off by default. When enabled, record parameter names, and values only for route and short-list params
  // (logParam)—never user text.
  // An empty value is marked, because "the engine sent text=" and "the engine
  // sent nothing" are different diagnoses (epoch 290's translate refusal).
  if (process.env.LOG_QUERY === "on") {
    const u = new URL(req.url ?? "/", "http://localhost");
    const names = [...new Set(u.searchParams.keys())]
      .map((k) => logParam(k, u.searchParams.get(k) ?? ""))
      .join(",");
    const line = names ? `${u.pathname}?[${names}]` : u.pathname;
    process.stdout.write(`REQ ${req.method ?? "?"} ${line}\n`);
  }

  // Base is only needed so URL can parse a path-relative request line.
  const url = new URL(req.url ?? "/", "http://localhost");

  // Vercel's rewrite sends every path to /api/index. Until 2026-09-04 the
  // platform still handed the function the ORIGINAL request line, so req.url
  // read "/ssl-check" and the routing below worked. It no longer does: a
  // deployment made with CLI 59.5.0 receives req.url = "/api/index?query=…",
  // so every declared endpoint fell through to the 404 here. That is a total
  // outage of a registered miner — every routed request and every validator
  // spot check — and it is triggered by redeploying, not by any code change.
  //
  // vercel.json therefore passes the original path explicitly as __path, and it
  // is preferred whenever it is present and well formed. req.url stays the
  // fallback so `npm start` and the tests, which never set __path, are
  // unaffected. The parameter is removed before anything downstream reads the
  // query, so a handler can never see it as user input.
  const passed = url.searchParams.get("__path");
  url.searchParams.delete("__path");
  const pathname = passed && passed.startsWith("/") ? passed : url.pathname;
  // Lowercased as well as trailing-slash tolerant. The engine builds this URL
  // from our manifest, but any mismatch at all — a trailing slash, a capital
  // letter — falls through to the 404 below, and a non-2xx is recorded as an
  // upstream error with an empty answer, which scores 0 for the whole epoch. In
  // epoch 293, 8 of 36 scored rows across the field carried an infrastructure
  // failure of exactly this family. Being permissive here costs nothing.
  const path = (pathname.replace(/\/+$/, "") || "/").toLowerCase();
  // Full input, including case, repeated fields and structured scope. A short prefix
  // or a ticker alone can silently reuse a different answer (e.g. two fiscal years).
  // Hash the tuple to keep raw prompts out of the keys. Preserve the narrower
  // normalized keys of endpoints that cache a record before composing the answer.
  const requestKey = () => createHash("sha256").update(JSON.stringify([path, ...url.searchParams])).digest("hex");

  // Answer CORS/capability preflights rather than 405ing them. Telegraph's sandbox
  // probes endpoints before pinning and a bare 405 reads as a broken endpoint even
  // though real GET traffic is fine.
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      allow: "GET, HEAD, OPTIONS",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, HEAD, OPTIONS",
      "access-control-max-age": "86400",
    });
    res.end();
    return;
  }

  // Any method is answered as a GET, so there is no 405 branch at all. The
  // manifest declares GET and that is what the engine sends today, but a 405 is
  // a guaranteed zero for the epoch, and this service has nothing to protect:
  // every route is a pure read with no side effects, so serving a POST the same
  // answer is safe. `skywire-storm-alert` and `iplocate` both lost epoch 293 to
  // endpoint-shape errors of this family.

  // Liveness. Deliberately does no outbound work so it can never fail for a
  // reason outside this process.
  if (path === "/" || path === "/health") {
    send(res, 200, { status: "ok", service: "livecert", uptime_s: Math.floor(process.uptime()) });
    return;
  }

  // The licence ledger: what each upstream's terms allow, and each endpoint's
  // weakest upstream. Static, so like /health it makes no outbound call.
  if (path === "/sources") {
    send(res, 200, ledger());
    return;
  }
  // The OpenAPI description, generated from miner.yaml. The manifest and README pointed here and it answered 404.
  if (path === "/openapi.json") {
    send(res, 200, OPENAPI);
    return;
  }

  // Every route below reaches an upstream, so every route below can hang. Armed
  // once here rather than in ten places; a route that answers normally clears it
  // through `send`.
  if (ENDPOINTS.includes(path)) {
    liftRequest(path, url.searchParams);
    pathOf.set(res, path);
    if (url.searchParams.get("detail")?.toLowerCase() === "full") fullOf.add(res);
    if (path === "/chat") chatOf.set(res, [...url.searchParams.values()].join(" "));
    if (captureEnabled()) {
      const ua = req.headers["user-agent"];
      requestOf.set(res, { path, params: new URLSearchParams(url.searchParams), ua: typeof ua === "string" ? ua : null, started: Date.now() });
    }
    armWatchdog(res, path, firstValue(url, "query", "q", "question", "text", "input"));
    // Preserve values and duplicate-parameter ordering: these can affect parsing.
    // Sorting parameter names allows equivalent engine requests to share work.
    const params = new URLSearchParams(url.searchParams);
    params.sort();
    if (inflight.join(`${path}?${params.toString()}`, res)) return;
  }

  const nowhere = path === "/weather-forecast" || path === "/storm-alert" ? offTheMap(url) : null;
  if (nowhere) {
    sendAnswer(res, "", nowhere);
    return;
  }

  if (path === "/weather-forecast") {
    const asked = firstValue(url, "query", "q", "question", "text", "input");
    const place = declaredPlace(url);
    const q = withSubject(asked, place);
    if (!q.trim()) {
      // The engine sometimes fills `location` with an empty string and sends no
      // coordinates and no question — that is what happened in epoch 288, on a
      // question that named latitude 37.7749 and longitude -122.4194. We cannot
      // invent a location, but we can answer with the part of the request we did
      // receive: naming the window it asked for is the question's own vocabulary,
      // and throwing it away was leaving the only available overlap on the table.
      const w = requestedWindow(url);
      sendAnswer(res, q, {
        location: null,
        verdict: "unknown",
        confidence: 0,
        reason:
          // "A hourly" when no window was named. The article has to follow the
          // window word, not precede a fixed "A".
          `${w ? `A ${w}` : "An"} hourly weather forecast could not be produced because no location was ` +
          "supplied with this request. Supply a place name such as London, or a latitude and longitude, " +
          `and the hourly temperature in Celsius, precipitation probability and wind speed${w ? ` over the next ${w.replace("-hour", " hours")}` : ""} ` +
          "can be returned.",
        error: "invalid_location",
      });
      return;
    }
    const days = Number(firstValue(url, "days", "forecast_days"));
    const daysRequested = Number.isFinite(days) && days > 0 ? Math.floor(days) : null;
    // `hours=0` means the current hour — our own input_schema says so — but a
    // falsy-zero `||` here silently turned it into the 24-hour default, so a
    // "what is it right now" question was answered with a day-long range. An
    // absent parameter is an empty string, which is what separates the two. WEATHER_FORECAST_GENERAL names
    // its window `window_hours` (GET /engine/v1/intents/WEATHER_FORECAST_GENERAL, read 2026-11-08 UTC).
    const hoursRaw = firstValue(url, "hours", "window_hours");
    const hoursNum = Number(hoursRaw);
    const hours =
      hoursRaw !== "" && Number.isFinite(hoursNum)
        ? hoursNum
        : daysRequested
          ? daysRequested * 24
          : 24;
    const window = Number.isFinite(hours) ? hours : 24;

    /**
     * WEATHER_CHECK's dominant question, before the forecast path.
     *
     * "Is there an active storm alert or severe weather warning for X right
     * now?" is 21 of the 33 routed WEATHER_CHECK questions, and a temperature
     * range does not answer it. Answered from the same graded risk STORM_ALERT
     * reports, so the two intents cannot contradict each other. No routed
     * WEATHER_FORECAST question contains these words, so the forecast path is
     * not diverted.
     */
    if (asksAlert(q)) {
      /**
       * The restatement is skipped here, and that is measured rather than
       * stylistic. This answer already opens by restating the subject — "No.
       * There is no active storm alert or severe weather warning for Chennai
       * …" — so the prefix repeats it and spends fifteen of the roughly
       * thirty-two words Telegraph converts before the answer begins. It is the
       * same budget effect the IP special-range answers were measured on.
       */
      const alertKey = `wcalert:${place.toLowerCase()}:${q.trim().toLowerCase()}`;
      const alertHit = fromCache(alertKey);
      if (alertHit) {
        sendAnswer(res, q, alertHit);
        return;
      }
      checkStorm(q, undefined, undefined, place)
        .then(async (storm) => {
          const answer = await officialAlertAnswer(storm, q).then((official) => official ?? alertAnswer(storm));
          if (storm.verdict !== "unknown" && answer.verdict !== "unknown") toCache(alertKey, answer);
          sendAnswer(res, q, answer);
        })
        .catch(() => upstreamUnavailable(res, "A weather alert check", q.slice(0, 80), q));
      return;
    }

    /**
     * WEATHER_CHECK's other question: conditions NOW. An explicit hours=0 asks for
     * it, and so does a present-tense question that names no window — which is
     * how the engine actually sends "What is the current temperature in Cairo?",
     * and which used to fall through to a 24-hour range.
     *
     * The restatement is skipped for the reason the alert path skips it: the
     * answer opens by naming the subject and the reading, so the prefix would
     * spend the start of a ~32-word budget repeating the question.
     */
    // A place and nothing else is WEATHER_CHECK_TEMPERATURE's whole request (its one param is `location`;
    // WEATHER_FORECAST_GENERAL requires `window_hours`): it asks for the temperature now. It was answered with a
    // 24-hour range, so temperature_c was null (2026-11-08).
    const placeOnly = !asked.trim() && hoursRaw === "" && !daysRequested;
    if (hoursRaw === "0" || placeOnly || (hoursRaw === "" && !daysRequested && (asksCurrentConditions(q) || asksTemperatureNow(q)))) {
      const nowKey = `wcnow:${place.toLowerCase()}:${q.trim().toLowerCase()}`;
      const nowHit = fromCache(nowKey);
      if (nowHit) {
        sendAnswer(res, q, nowHit);
        return;
      }
      getCurrentConditions(q, undefined, place)
        .then((read) => {
          // A location alone gives the reading now, and says so.
          const current = placeOnly && read.verdict !== "unknown"
            ? { ...read, reason: `${read.reason} No time window was named, so these are current conditions; send hours or days for a forecast.` } : read;
          if (current.verdict !== "unknown") toCache(nowKey, current);
          sendAnswer(res, q, current);
        })
        .catch(() => upstreamUnavailable(res, "A current weather reading", q.slice(0, 80), q));
      return;
    }

    const key = `fc:${place.toLowerCase()}:${q.trim().toLowerCase()}:${Math.floor(window)}:${daysRequested ?? ""}`;
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    getForecast(q, window, undefined, daysRequested, place)
      .then((result) => {
        // A yes/no threshold question gets yes or no first (audit replay row 14).
        const t = temperatureThreshold(q);
        const span = result.span_days ? `the next ${result.span_days} day${result.span_days > 1 ? "s" : ""}` : `the next ${result.window_hours} hours`;
        // "Tomorrow" starts later than now, so its window is named by date and not as "the next 24 hours".
        const from = Date.parse(result.start_time ?? ""), later = Number.isFinite(from) && from - Date.now() > 2 * 3_600_000;
        const when = later ? `${new Date(from).toISOString().slice(0, 10)}${result.window_hours > 24 ? ` to ${result.end_time!.slice(0, 10)}` : ""} (UTC)` : span;
        const place = result.location.split(",")[0]!.trim();
        const covered = result.verdict !== "unknown" && result.coverage_complete;
        // "Will it rain and stay above 20 °C?" asks for both.
        const direct = !covered ? [] : [t ? thresholdSentence(t, place, when, result.temp_min_c, result.temp_max_c) : extremeSentence(q, place, when, result.temp_min_c, result.temp_max_c),
          kindsSentence(q, place, when, result.verdict, result.total_precipitation_mm, result.by_kind)].filter((s): s is string => s !== null).map((s) => s.replace(/ over (?=\d{4}-)/, " on "));
        const said = direct.length ? { ...result, ...(direct.length > 1 ? { answer: direct.join(" ") } : {}), reason: `${direct.join(" ")} ${result.reason}` } : result;
        // "Weather in Paris last week" was answered with tomorrow's forecast and no word of it.
        const answer = /\byesterday\b|\blast\s+(?:week|month|year|night|weekend)\b/i.test(q)
          ? { ...said, reason: `Past weather is not available here, only current conditions and forecasts; the forecast from now is given instead. ${said.reason}` } : said;
        if (result.verdict !== "unknown") toCache(key, answer);
        sendAnswer(res, q, answer);
      })
      .catch(() => upstreamUnavailable(res, "A weather forecast", q.slice(0, 80), q));
    return;
  }

  if (path === "/ip-geolocate") {
    const q = firstValue(url, "ip", "address", "query", "q", "question", "text", "input");
    if (!q.trim()) {
      sendAnswer(res, q, {
        ip: null,
        verdict: "unknown",
        confidence: 0,
        reason:
          "No IP address was supplied with this request, so its geographic location could not be " +
          "determined. Supply an address such as 8.8.8.8 and the country, city, coordinates and " +
          "network operator can be returned.",
        error: "invalid_ip",
      });
      return;
    }
    // Special-range answers (private, TEST-NET, loopback…) skip the restatement:
    // their substance is range semantics, and the prefix pushed exactly those
    // words past the ~32-word conversion budget (0.99 raw vs ~0.01 clipped,
    // measured on the recorded TEST-NET questions). Public-IP answers keep it —
    // they cross the same budget with it on.
    const key = `geo:${q.trim().toLowerCase()}`;
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    geolocate(q)
      .then((result) => {
        toCache(key, result);
        sendAnswer(res, q, result);
      })
      .catch(() => {
        upstreamUnavailable(res, "IP geolocation", q.slice(0, 80), q);
      });
    return;
  }

  if (path === "/storm-alert") {
    const place = declaredPlace(url);
    const q = withSubject(firstValue(url, "query", "q", "question", "text", "input"), place);
    if (!q.trim()) {
      sendAnswer(res, q, {
        location: null,
        verdict: "unknown",
        confidence: 0,
        risk_score: 0,
        reason:
          `Storm risk${requestedWindow(url) ? ` over the next ${requestedWindow(url).replace("-hour", " hours")}` : ""} ` +
          "could not be assessed because no location was supplied with this request. " +
          "Supply a place name such as Chennai, or a latitude and longitude, and the wind speed, " +
          "gusts, precipitation and an overall risk between 0 and 1 can be returned.",
        error: "invalid_location",
      });
      return;
    }
    const stormDays = Number(firstValue(url, "days", "forecast_days"));
    // STORM_ALERT_GENERAL names its window `window_hours` (GET /engine/v1/intents/STORM_ALERT_GENERAL, read
    // 2026-11-08 UTC); it was ignored, so every window was the route's own default.
    const stormHoursRaw = firstValue(url, "hours", "forecast_hours", "window_hours");
    const stormHours = stormHoursRaw !== "" && Number.isFinite(Number(stormHoursRaw))
      ? Number(stormHoursRaw)
      : Number.isFinite(stormDays) && stormDays > 0 ? stormDays * 24 : undefined;
    const key = `storm:${place.toLowerCase()}:${q.trim().toLowerCase()}:${stormHours ?? "auto"}`;
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    // Positive explicit hours force a window; zero names the current hour.
    checkStorm(q, undefined, stormHours, place)
      .then(async (forecast) => {
        // A US point is raised to what the National Weather Service has issued there (audit 2026-12-05).
        const alerts = await alertsFor(forecast, q);
        const raised = withOfficialAlerts(forecast, alerts, q);
        const direct = hazardSentence(q, forecast.location ?? "", alerts);
        const result = direct ? { ...raised, reason: `${direct} ${raised.reason}` } : raised;
        // A state whose alerts were not read is asked again next time.
        if (!(alerts === null && wholeArea(forecast.location ?? "", q))) toCache(key, result);
        sendAnswer(res, q, result);
      })
      .catch(() => upstreamUnavailable(res, "A storm risk forecast", q.slice(0, 80), q));
    return;
  }

  if (path === "/fact-check") {
    const q = withSubject(
      firstValue(url, "query", "q", "question", "input"),
      firstValue(url, "claim", "statement", "text"),
    );
    if (!q.trim()) {
      sendAnswer(res, q, {
        verdict: "unknown",
        confidence: 0,
        reason:
          "No claim was supplied with this request, so nothing could be fact-checked. State a " +
          "checkable claim, for example: Is it true that the Eiffel Tower is in Paris?",
        error: "invalid_input",
      });
      return;
    }
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    checkFact(q)
      .then((r) => {
        toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A fact check", q.slice(0, 60), q));
    return;
  }

  if (path === "/wallet-balance") {
    // The engine fills `address` with the ZERO address when the question names
    // no wallet — its own leaked upstream calls show
    // `address=0x0000000000000000000000000000000000000000` being sent in epochs
    // 281, 292 and 295. Injecting that filler as the subject made this route
    // report the burn address's real holdings (25.99 ETH on Arbitrum, measured
    // live) as though they were the wallet asked about. The zero address is the
    // EVM null marker — the convention resolveEns already treats as "unset" —
    // so the filler is dropped; a question whose own text names 0x000…0 is
    // unaffected, because the text path still reads it.
    const addressParam = firstValue(url, "address", "wallet");
    const q = withSubject(
      firstValue(url, "query", "q", "question", "text", "input"),
      /^0x0{40}$/.test(addressParam) ? "" : addressParam,
    );
    if (!q.trim()) {
      sendAnswer(res, q, {
        verdict: "unknown",
        confidence: 0,
        reason:
          (/^0x0{40}$/.test(addressParam)
            ? "The zero address in the address parameter is read as no wallet named; to read its balance, name it in the query. "
            : "No wallet address was supplied with this request, so no balance could be read. ") +
          "Supply a 20-byte EVM address such as 0x742d35Cc6634C0532925a3b844Bc454e4438f44e, " +
          "and name a chain such as Base or Arbitrum.",
        error: "invalid_address",
      });
      return;
    }
    // The routed "deployment date and total transactions" question is an activity read, not a balance (heldout H071).
    // One on a network that is not read falls through to checkBalance, which refuses it.
    const chainParam = firstValue(url, "chain", "network");
    if (walletQuestionIsActivity(q) && !unreadChain(q, chainParam).refuse) {
      const addr = activityAddress(q)!;
      const chain = walletChain(q, chainParam);
      lookupActivity(addr, chain, { recency: false })
        .then((r) => sendAnswer(res, q, r))
        .catch(() => upstreamUnavailable(res, "A contract activity lookup", addr, q));
      return;
    }
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    // The structured `chain` parameter is read here, not just out of the prose:
    // a request carrying address + chain=base used to return the Ethereum
    // balance labelled `ethereum`.
    checkBalance(q, undefined, chainParam, firstValue(url, "token", "token_address"))
      .then((r) => {
        toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A wallet balance", q.slice(0, 60), q));
    return;
  }

  // CRYPTO_TRANSFER_VERIFY is the same read; its own path keeps the registered
  // /tx-lookup endpoint unchanged (tools/manifest-diff.mjs).
  if (path === "/tx-lookup" || path === "/transfer-verify") {
    // Structured `hash` and free text are both accepted, and the question is
    // kept alongside the parameter so chain words in the prose are still read.
    // `searchParams.get` is case-sensitive, so the camelCase spellings are
    // listed rather than assumed: `txHash` is the exact name another miner's
    // manifest in this intent uses, and a request carrying it used to be
    // answered "No transaction hash was supplied with this request" — 0.0072
    // against the epoch leader, where reading the hash scores 0.9962.
    const hashParam = firstValue(url, "hash", "tx_hash", "txhash", "txHash",
      "transaction_hash", "transactionHash", "transaction", "tx");
    const q = withSubject(firstValue(url, "query", "q", "question", "text", "input"), hashParam);
    const hash = txHash(hashParam) ?? txHash(q);

    if (!hash) {
      /**
       * Before any of the refusals: is this a CONTRACT ACTIVITY question?
       *
       * One of the two routed questions this intent has received asks for a
       * contract's deployment date and transaction count. That is not a hash
       * lookup, and the address redirect below sent it to the balance intent,
       * which does not answer it either. Only a question that actually names a
       * deployment, a creation or a transaction count takes this path; an
       * address with a transaction question about it still gets the redirect.
       */
      // The manifest's `hash` may hold a contract or account address: sent alone it was refused (audit 2026-12-25).
      const bare = path === "/tx-lookup" && /^0x[a-fA-F0-9]{40}$/.test(hashParam.trim());
      if (bare || asksActivity(q)) {
        const addr = activityAddress(q);
        const asked = resolveChain(firstValue(url, "chain", "network"), q);
        // The activity index covers five chains; another named one is not read as Ethereum.
        if (addr && asked.explicit && (asked.chain === "bsc" || asked.chain === "avalanche")) {
          sendAnswer(res, q, { hash: null, chain: asked.chain, verdict: "unknown", confidence: 0, error: "unsupported_chain",
            reason: `Address activity is not read on ${asked.chain}: it covers Ethereum, Base, Arbitrum, Optimism and Polygon. No other chain was read instead.` });
          return;
        }
        const chain = resolveActivityChain(firstValue(url, "chain", "network"), q) ?? (asked.explicit ? asked.chain : "ethereum");
        if (addr) {
          // "in the last hour", "most recent", "latest" — the extra dated read
          // is only worth its latency when the question actually asks when.
          const recency = bare || /\b(?:last|latest|recent|recently|past|within|ago|since|still|currently|now|today|yesterday|hour|hours|minute|minutes|day|days|week|weeks|month|months)\b/i.test(q);
          // A question that calls a 20-byte address a transaction hash is
          // answered, not refused — but the mislabel is corrected first, because
          // silently treating one as the other is how the wrong subject gets a
          // confident answer.
          const mislabelled = /\b(?:transaction|tx)\s+hash\b/i.test(q)
            ? `${addr} is a 20-byte account address, not a 32-byte transaction hash, so it was read ` +
              `as an address. `
            : "";
          const key = `activity:${chain}:${addr.toLowerCase()}:${recency ? "r" : "-"}:${mislabelled ? "m" : "-"}`;
          const hit = fromCache(key);
          if (hit) {
            sendAnswer(res, q, hit);
            return;
          }
          lookupActivity(addr, chain, { recency })
            .then((r) => {
              const answer = mislabelled ? { ...r, reason: `${mislabelled}${r.reason}` } : r;
              if (!r.error) toCache(key, answer);
              sendAnswer(res, q, answer);
            })
            .catch(() => upstreamUnavailable(res, "A transaction lookup", addr, q));
          return;
        }
      }
      // Three different failures, told apart rather than merged into one
      // refusal: nothing supplied, something that was meant to be a hash and
      // is not, and an address sent to the wrong intent.
      const malformed = malformedHash(hashParam) ?? malformedHash(q);
      const address = q.match(/\b0x[a-fA-F0-9]{40}\b/)?.[0];
      // A TON or Tron hash carries no 0x: "no transaction hash was supplied" was said of one that was (2026-12-29).
      const foreign = /\b(TON|Tron|Solana|Bitcoin|Cardano|Stellar|XRP|Sui|Aptos)\b/i.exec(q)?.[1];
      const theirs = foreign ? /\b[0-9a-fA-F]{64}\b/.exec(q)?.[0] : undefined;
      if (foreign && theirs) {
        sendAnswer(res, q, { hash: theirs, chain: null, verdict: "unknown", confidence: 0, error: "unsupported_chain",
          reason: `${foreign} is not a network this endpoint reads, so transaction ${theirs} was not looked up, and nothing is said of whether the payment arrived. It reads ${supportedChains().join(", ")}.` });
        return;
      }
      const detail = malformed
        ? `The value ${malformed} is not a valid transaction hash: an EVM transaction hash is ` +
          `exactly 32 bytes, written as 0x followed by 64 hexadecimal characters.`
        : address
          ? `The value ${address} is a 20-byte account address, not a transaction hash. A balance ` +
            `question about an account is answered by /wallet-balance.`
          : "No transaction hash was supplied with this request.";
      sendAnswer(res, q, {
        hash: null,
        chain: null,
        verdict: "unknown",
        confidence: 0,
        reason:
          `${detail} Supply a hash such as ` +
          `0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060 and the status, ` +
          `gas used, effective gas price, total fee, value moved, sender, recipient and block ` +
          `number can be returned.`,
        error: "invalid_hash",
      });
      return;
    }

    const chainParam = firstValue(url, "chain", "network");
    // A chain we cannot read is said so plainly. Silently falling back to
    // Ethereum would answer a Solana or BSC question with a different chain's
    // reading of the same hash, which is the confidently-wrong failure.
    //
    // `readChainName` rather than a bare non-empty check, because the engine
    // fills this parameter with an LLM: `eth` and `1` name a chain we read, and
    // `unknown` names no chain at all. Both used to take this refusal, which
    // scores 0.0056 against the epoch leader where the same lookup scores 0.9962.
    if (readChainName(chainParam).kind === "unreadable") {
      sendAnswer(res, q, {
        hash,
        chain: null,
        verdict: "unknown",
        confidence: 0,
        reason:
          `Transaction ${hash} could not be looked up because the chain "${chainParam.trim()}" is ` +
          `not one this endpoint reads. Supported chains are ${supportedChains().join(", ")}. The ` +
          `lookup was not attempted against a different chain, because the same hash can exist on ` +
          `more than one network and answering from the wrong one would be misleading.`,
        error: "unsupported_chain",
      });
      return;
    }

    const { chain, conflict, explicit } = resolveChain(chainParam, q);
    // Keyed on the requested chain plus whether it was the caller’s choice: a
    // defaulted lookup may resolve to a different chain than the key names.
    const key = `tx:${chain}:${explicit ? "x" : "d"}:${hash}`;
    // The claim in the question (an amount, a sender, a recipient) is compared after the cache: the cached result is the
    // chain's, the same for every question about this hash.
    const claim = claimedTransfer(q);
    const checked = (r: TxResult): unknown => (path === "/transfer-verify" ? transferAnswer(applyClaim(r, claim)) : withParties(applyClaim(r, claim), q));
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, checked(hit as TxResult));
      return;
    }
    lookupTransaction(hash, chain, conflict, explicit)
      .then((r) => {
        // A mined receipt is immutable, so it is safe to cache; a pending or
        // unavailable answer is not, and caching either would keep serving a
        // stale "pending" after the transaction had been mined.
        if (r.verdict === "confirmed" || r.verdict === "reverted") toCache(key, r);
        sendAnswer(res, q, checked(r));
      })
      .catch(() => upstreamUnavailable(res, "A transaction lookup", hash.slice(0, 20), q));
    return;
  }

  if (path === "/cve") {
    const idParam = firstValue(url, "cve_id", "cve", "id");
    const q = withSubject(firstValue(url, "query", "q", "question", "text", "input"), idParam);
    const id = cveId(idParam) || cveId(q);
    /**
     * No identifier does not mean no question. "CVE 2015", "Criticial CVE 2025"
     * and "Look up for latest CVEs" are all real routed questions this intent
     * exists to answer, and all three were refused into the 1e-11 band.
     */
    if (!id) {
      const survey = surveyRequest(q) ?? surveyRequest(idParam);
      if (survey) {
        const key = `cvesurvey:${survey.year ?? "now"}:${survey.severity ?? "any"}`;
        const hit = fromCache(key);
        if (hit) {
          sendAnswer(res, q, hit);
          return;
        }
        surveyCves(survey)
          .then((r) => {
            if (!r.error) toCache(key, r, CVE_TTL_MS);
            sendAnswer(res, q, r);
          })
          .catch(() => upstreamUnavailable(res, "A vulnerability lookup", "that period", q));
        return;
      }
      /**
       * Before the refusal: a vulnerability named by product and type.
       *
       * "Will Forgejo fix RCE vulnerability?" carries no identifier and is not
       * a year survey, so it was refused. NVD's keyword search answers it. Both
       * halves must be present, which is what keeps a fictional vulnerability
       * ("Will Apple patch the 'Deathray' vulnerability?") on the refusal path.
       */
      const byKeyword = keywordRequest(q) ?? keywordRequest(idParam);
      if (byKeyword) {
        const key = `cvekw:${byKeyword.product.toLowerCase()}:${byKeyword.klass}`;
        const hit = fromCache(key);
        if (hit) {
          sendAnswer(res, q, hit);
          return;
        }
        lookupByKeyword(byKeyword)
          .then((r) => {
            if (!r.error) toCache(key, r, CVE_TTL_MS);
            sendAnswer(res, q, r);
          })
          .catch(() => upstreamUnavailable(res, "A vulnerability lookup", byKeyword.product, q));
        return;
      }
      const malformed = malformedCveId(idParam) || malformedCveId(q);
      sendAnswer(res, q, {
        cve_id: null,
        verdict: "unknown",
        confidence: 0,
        reason:
          `${malformed
            ? `The value ${malformed} is not a complete CVE identifier, which has the form ` +
              `CVE-YYYY-NNNN with a four-digit year and a sequence number of at least four digits.`
            : "No CVE identifier was supplied with this request."} ` +
          `Supply an identifier such as CVE-2024-3094 and its severity, CVSS base score and ` +
          `affected versions can be returned. This endpoint answers questions about one named ` +
          `vulnerability; it does not search for vulnerabilities by product or by year.`,
        error: "invalid_cve_id",
      });
      return;
    }
    // A published CVE record changes rarely, so the answer is cached like any
    // other; an unavailable upstream is not cached, so a rate-limit window does
    // not pin a non-answer for the rest of the TTL.
    const wanted = askedCvssVersion(q);
    const key = `cve:${id}:${wanted ?? ""}:${q.trim().toLowerCase()}`;
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, forQuestion(hit as CveResult, q));
      return;
    }
    lookupCve(id, wanted, q)
      .then((r) => {
        // Only a real record is cached long. An unavailable answer keeps the
        // default TTL so a rate-limit window does not pin a non-answer for six
        // hours.
        if (!r.error) toCache(key, r, CVE_TTL_MS);
        sendAnswer(res, q, forQuestion(r, q));
      })
      .catch(() => upstreamUnavailable(res, "A vulnerability lookup", id, q));
    return;
  }

  if (path === "/news-search") {
    /**
     * Article coverage, not a headline list. NEWS_HEADLINES already has
     * /headlines; the canonical description separates the two itself, and this
     * one returns articles with their publishers and publication dates.
     *
     * Measured against champion 3165: a relevant answer crosses at ~0.99 and an
     * irrelevant one scores 1.2e-4, the same as returning nothing. So the
     * endpoint would rather report honestly that it found nothing on the
     * subject than pad the list with articles that are merely nearby.
     */
    const subjectParam = firstValue(url, "topic", "subject", "entity", "keywords", "search");
    const q = withSubject(firstValue(url, "query", "q", "question", "text", "input"), subjectParam);
    const daysParam = firstValue(url, "days", "window_days", "since_days");
    const parsedDays = Number(daysParam);
    const days = daysParam.trim() && Number.isFinite(parsedDays) && parsedDays > 0
      ? Math.min(Math.floor(parsedDays), 3650)
      : null;

    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    searchNews(q, subjectParam, days)
      .then((r) => {
        // Only a real result is cached. Caching "no results" would keep serving
        // it for the rest of the TTL after the story broke.
        if (r.verdict === "articles") toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A news article search", (subjectParam || q).slice(0, 40), q));
    return;
  }

  if (path === "/convert") {
    /**
     * The scorer is an exact match on the number: 0.1% out scores 2e-7, which
     * is the same as being wrong. Wording is worth about one part in a hundred
     * thousand. So the only decision that matters is the SOURCE, and the
     * primary is the ECB's daily reference rate because two answers derived
     * from it are identical all day, where two live quotes never are.
     */
    /**
     * The spellings this intent's own field uses, because those are the ones
     * the engine's request-builder has seen. `fxex-frankfurter`, `-jpy` and
     * `-hist` all declare `base` + `symbols`; we read `base` and not `symbols`,
     * so `base=USD&symbols=JPY` answered with the USD/EUR rate — the wrong pair
     * for a question that named both currencies. `source` was the same shape
     * one parameter over: `target` was read, `source` was not, and
     * `source=USD&target=JPY` answered "JPY and JPY are the same currency".
     * Both verified against production on 2026-09-19.
     */
    const fromParam = firstValue(url, "from", "from_currency", "currency_from", "base", "source", "source_currency", "base_currency");
    const toParam = firstValue(url, "to", "to_currency", "currency_to", "target", "target_currency", "quote", "symbols", "quote_currency");
    const amountParam = firstValue(url, "amount", "value", "quantity");
    /**
     * A pair written as one value, which is how an FX quote is usually spelled.
     * Split only on a separator, so nothing is invented from a single token.
     */
    const pairParam = firstValue(url, "pair", "currency_pair", "symbol_pair").match(/^\s*([A-Za-z]{3})\s*[\/\-_ ]\s*([A-Za-z]{3})\s*$/);
    const fromCode = normalizeCurrency(fromParam) ?? (pairParam ? normalizeCurrency(pairParam[1]!) : null);
    const toCode = normalizeCurrency(toParam) ?? (pairParam ? normalizeCurrency(pairParam[2]!) : null);
    const q = withSubject(
      firstValue(url, "query", "q", "question", "text", "input"),
      [amountParam, fromCode, toCode].filter(Boolean).join(" "),
    );

    const notFx = !fromCode && !toCode ? notAnFxQuestion(q) : null;
    if (notFx) {
      const declined: CurrencyResult = { from: null, to: null, amount: null, rate: null, converted: null, kind: null, as_of: null,
        verdict: "unknown", confidence: 0, reason: notFx, error: "not_an_fx_question" };
      sendAnswer(res, q, declined);
      return;
    }
    const parsed = parseCurrency(plainAmounts(q));
    /**
     * A name is resolved to its code before the three-letter shape is trusted.
     * `from=Dollar&to=Yen` used to pass "YEN" through as if it were ISO 4217 and
     * then report that no feed had a rate for it.
     */
    const from = fromCode ?? parsed.from;
    const to = toCode ?? parsed.to;
    const declaredAmount = Number(amountParam.replace(/,/g, ""));
    const amount = amountParam.trim() && Number.isFinite(declaredAmount) ? declaredAmount : parsed.amount;
    // A dated question is answered with that date's reference rate, never today's.
    const dateParam = firstValue(url, "date", "as_of", "on").trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : parseFxDate(q);

    // Cached on the pair, amount and date. A daily reference rate is stable, but
    // the shared one-minute TTL is kept rather than lengthened: a market-rate
    // fallback is not stable, and one cache cannot hold both truths.
    const key = `fx:${from}:${to}:${amount ?? "-"}:${date ?? "-"}${moneyComparison(q) || severalTargets(q).length > 1 ? `:${q.toLowerCase()}` : ""}`;
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    const one = (a: string | null, b: string | null, n: number | null) => convertCrypto(a, b, n, date).then((c) => c ?? convert(a, b, n, date));
    (toCode ? Promise.resolve(null) : convertExtras(q, from, amount, one)).then((x) => x ?? one(from, to, amount))
      .then((r) => {
        if (r.verdict === "converted" || r.verdict === "rate") toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A currency conversion", `${from ?? "?"} to ${to ?? "?"}`, q));
    return;
  }

  if (path === "/token-holders") {
    /**
     * A HEADCOUNT of addresses, never a balance and never pool liquidity — the
     * canonical description rules both out by name, and they are the two
     * neighbouring intents this miner already serves.
     */
    // TOKEN_HOLDER_COUNT's `token` is "Token contract address or name": an address in it is an address.
    const tokenParam = firstValue(url, "token");
    const tokenIsAddress = /^0x[0-9a-fA-F]{40}$/.test(tokenParam);
    const addressParam = firstValue(url, "address", "contract", "token_address") || (tokenIsAddress ? tokenParam : "");
    const symbolParam = firstValue(url, "symbol") || (tokenIsAddress ? "" : tokenParam) || firstValue(url, "ticker");
    const chainParam = firstValue(url, "chain", "network", "blockchain");
    const q = withSubject(
      firstValue(url, "query", "q", "question", "text", "input"),
      addressParam || symbolParam,
    );
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    lookupHolders(q, { address: addressParam, symbol: symbolParam, chain: chainParam })
      .then((r) => {
        if (r.verdict === "holder_count") toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(
        res, "A token holder count",
        addressParam || symbolParam || `a token on ${supportedHolderChains().map(holderChainLabel)[0]}`, q,
      ));
    return;
  }

  if (path === "/research") {
    /**
     * A cited answer to one research question. The routed questions are almost
     * all forward-looking ("Will X be approved?"), and nothing here predicts an
     * outcome — it reports the registered trial record and the literature, and
     * says when the outcome is not yet decided.
     */
    const q = withSubject(
      firstValue(url, "query", "q", "question", "text", "input"),
      firstValue(url, "topic", "subject"),
    );
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    answerResearch(q)
      .then((r) => directResearch(q, r))
      .then((r) => {
        if (r.verdict === "evidence" || r.verdict === "no_evidence") toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A cited research answer", q.slice(0, 60), q));
    return;
  }

  if (path === "/crypto-price") {
    /**
     * One asset's price, never market statistics (FINANCIAL_DATA) and never a
     * holding (WALLET_BALANCE_CHECK). The venue and the UTC quote time are in the
     * prose, because a live price without them cannot be checked.
     */
    const symbolParam = firstValue(url, "symbol", "asset", "coin", "token", "ticker");
    const q = withSubject(firstValue(url, "query", "q", "question", "text", "input"), symbolParam);
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    lookupCryptoPrice(q)
      .then((r) => {
        // A live quote is held for 15 s: enough to absorb a burst of spot checks
        // and spare CoinGecko's keyless tier, short enough that "current" stays true.
        if (r.verdict === "price") toCache(key, r, 15_000);
        else if (r.verdict === "historical_price" || r.verdict === "no_market_price") toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A cryptocurrency price", (symbolParam || q).slice(0, 40) || "this request", q));
    return;
  }

  if (path === "/stock-price") {
    /**
     * One listed equity's share price, with the exchange-local quote time and
     * whether the regular session is open, so a last close is never read as live.
     * "Will X stock rise?" gets the price and an explicit no-forecast.
     */
    const symbolParam = firstValue(url, "symbol", "ticker", "company");
    const q = withSubject(firstValue(url, "query", "q", "question", "text", "input"), symbolParam);
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    lookupStockPrice(q, symbolParam)
      .then((r) => {
        if (r.verdict === "price") toCache(key, r, 15_000);
        else if (r.verdict === "historical_price" || r.verdict === "not_found") toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A share price", (symbolParam || q).slice(0, 40) || "this request", q));
    return;
  }

  if (path === "/cross-chain") {
    /**
     * A LayerZero V2 message verified on both chains' own receipts. State roots,
     * Merkle-Patricia proofs and block headers are never claimed as verified.
     */
    // `reference` and `chains` are the intent's own request names (GET /engine/v1/intents/CROSS_CHAIN_STATE_VERIFY_GENERAL,
    // read 2026-11-26); the YAML's names come first.
    const refParam = firstValue(url, "tx_hash", "hash", "guid", "message_id", "reference", "address", "contract");
    const route = [firstValue(url, "source_chain", "from_chain"), firstValue(url, "destination_chain", "to_chain")]
      .filter(Boolean).join(" to ") || chainsParam(url.searchParams.getAll("chains").join(","));
    const q = withSubject(withSubject(firstValue(url, "query", "q", "question", "text", "input"), refParam), route);
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    verifyCrossChain(q)
      .then((r) => {
        // An in-flight message becomes deliverable at any moment, so only settled
        // verdicts are cached.
        if (!r.states && !r.header && (r.verdict === "verified" || r.verdict === "mismatch" || r.verdict === "insufficient_input")) toCache(key, r);
        // Shapes and counts only, never the values (GAPS G369).
        if (r.error === "no_reference") {
          console.log(`XCHAIN no_reference ref=${refShape(refParam)} chains=${namedChains(q).length} proof=${asksProof(q) ? 1 : 0}`);
        }
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A cross-chain message verification", (refParam || q).slice(0, 66) || "this request", q));
    return;
  }

  if (path === "/event-outcome") {
    /**
     * The settled outcome of a named event's prediction market, or a plain
     * statement that it has not settled. Odds are never reported as an outcome
     * and nothing is predicted.
     */
    const q = withSubject(
      firstValue(url, "query", "q", "question", "text", "input"),
      firstValue(url, "event", "market"),
    );
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    resolveEvent(q)
      .then((r) => {
        if (r.verdict === "resolved" || r.verdict === "recalled") toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "An event outcome resolution", q.slice(0, 60) || "this request", q));
    return;
  }

  if (path === "/url-scan") {
    /**
     * A safe or unsafe verdict on one URL, with the evidence named: Cloudflare's
     * malware-and-phishing resolver against an unfiltered one, URLhaus, the TLS
     * certificate and the redirect chain, every hop through guard.ts. Only an
     * answer with no error is cached, so a shed resolver does not pin "could not
     * be judged" for the rest of the TTL, and a blocklist hit is re-read within
     * the minute like any other answer.
     */
    // `website`, `target` and `target_url` are the spellings the request-builder
    // reaches for when the schema says "the URL to scan"; production refused all
    // three with "No URL was supplied with this request" on 2026-09-19.
    const urlParam = firstRealValue(url, "url", "link", "domain", "host", "website", "target_url", "target", "site", "page");
    const q = withSubject(firstValue(url, "query", "q", "question", "text", "input"), urlParam);
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    scanUrl(q)
      .then((r) => {
        if (!r.error) toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A URL safety scan", (urlParam || q).slice(0, 60) || "this request", q));
    return;
  }

  if (path === "/web-search") {
    /**
     * Current, externally sourced information, answered extractively: the most
     * relevant dated reports from Google News, or one Wikipedia sentence when no
     * report exists. Forward-looking questions are answered with coverage and
     * never with a prediction. Only a real answer is cached.
     */
    const asked = firstValue(url, "query", "q", "question", "text", "input");
    const topic = firstValue(url, "topic", "subject", "search");
    const q = withSubject(asked, topic);
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    webSearch(asked, topic)
      .then((r) => {
        if (r.verdict === "answered") toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A web search", q.slice(0, 60) || "this request", q));
    return;
  }

  if (path === "/security-review") {
    /**
     * SECURITY_REVIEW_GENERAL: the schema's `target` (code, a package with its version, a contract or a site).
     * Only an answer with no error is cached, so an OSV outage or a model miss is not pinned for the minute.
     */
    const targetParam = firstValue(url, "target", "code", "package", "url", "site");
    const asked = firstValue(url, "query", "q", "question", "input");
    const q = targetParam || asked;
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    securityReview(asked, targetParam)
      .then((r) => {
        if (!r.error) toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A security review", q.slice(0, 60) || "this request", q));
    return;
  }

  if (path === "/sentiment") {
    /**
     * The reading is computed from the request alone; only its wording is
     * phrased by the model, and without a key that step returns at once and the
     * answer is byte-identical to the word-list one (src/prose-phrase.ts).
     * The declared `text` wins; otherwise the passage is read out of the
     * question. Cached like the other phrased route, because a repeated
     * question must not repeat the call.
     */
    const asked = firstValue(url, "query", "q", "question", "input");
    const textParam = firstValue(url, "text", "content", "passage");
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, asked || textParam, hit);
      return;
    }
    analyseSentimentPhrased(asked, textParam)
      .then((r) => {
        if (!r.error) toCache(key, r);
        sendAnswer(res, asked || textParam, r);
      })
      .catch(() => sendAnswer(res, asked || textParam, analyseSentiment(asked, textParam)));
    return;
  }

  if (path === "/classify") {
    /**
     * The label set comes from the request, never from a hidden taxonomy, and a
     * text that clears no label by a margin is reported as ambiguous.
     */
    const asked = firstValue(url, "query", "q", "question", "input");
    const textParam = firstValue(url, "text", "content", "passage");
    const labelsParam = firstValue(url, "labels", "categories");
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, asked, hit);
      return;
    }
    classifyText(asked, textParam, labelsParam)
      .then((r) => {
        if (!r.error) toCache(key, r);
        sendAnswer(res, asked, r);
      })
      .catch(() => upstreamUnavailable(res, "A text classification", "the supplied text", asked));
    return;
  }

  if (path === "/research-synthesis") {
    /**
     * Findings combined across sources, every one quoted from a named study's
     * abstract, or a supplied set of notes restated with their attributions.
     * The findings are quoted, not generated (src/synthesis.ts); only the one-sentence brief is model-written (answer-brief.ts).
     */
    const q = withSubject(
      firstValue(url, "query", "q", "question", "text", "input"),
      firstValue(url, "topic", "subject"),
    );
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    synthesise(q, firstValue(url, "topic", "subject"))
      .then((r) => (r.verdict === "no_sources" ? directResearch(q, r) : withResearchBrief(q, true)(r)))
      .then((r) => {
        // An outage is never cached; an honest "nothing quotable" is.
        if (!r.error) toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A research synthesis", q.slice(0, 60), q));
    return;
  }

  if (path === "/gas-price") {
    /**
     * A FEE, never the chain's token price — the canonical description calls
     * that confusion out by name, and the measured cost of it is 1.4e-11.
     */
    const chainParam = firstValue(url, "chain", "network", "blockchain");
    const q = withSubject(firstValue(url, "query", "q", "question", "text", "input"), chainParam);
    if (!chainParam && !asksForFees(q)) {
      sendAnswer(res, q, notAFeeQuestion(q));
      return;
    }
    const { chain, unread } = resolveGasChain(chainParam, q);
    const height = unread ? null : askedBlock(q);
    // A test network is refused before anything else, and a block height belongs to one chain.
    const asked = /\(a test network\)$/.test(unread ?? "") ? null : severalChains(chainParam, firstValue(url, "query", "q", "question", "text", "input"));
    const several = height === null ? asked : null;
    const others = height === null || !asked ? [] : [...asked.read.filter((c) => c !== (chain ?? "ethereum")), ...asked.unread];
    const oneOnly = (r: GasResult): GasResult => (others.length ? { ...r, reason: `${r.reason} It was read on ${chain ?? "ethereum"} only: the same height is another block on ${others.join(" and ")}, so ask for each with its own block.` } : r);

    // Gas moves every block: Ethereum's eth_gasPrice moved 7.5% within one minute on 2026-11-16 (publicnode, sampled
    // every 6 s), and GAS_PRICE_GENERAL scored 0 in epoch 2103 against RPC miners at 0.79-1.0 while this route kept a
    // one-minute cache. A reading is reused for 5 s, under one 12 s block.
    const key = `gas:${several ? [...several.read, ...several.unread].join("+") : chain ?? unread ?? "-"}${height === null ? "" : `@${height}${others.length ? `-${others.join("+")}` : ""}`}`;
    const hit = fromCache(key);
    if (hit) {
      void withUsd(height === null ? withUsage(q, hit as GasResult) : hit as GasResult, height !== null).then((r) => sendAnswer(res, q, r));
      return;
    }
    (height !== null ? getGasAtBlock(chain ?? "ethereum", height).then(oneOnly) : several ? compareGas(several.read, several.unread) : getGasPrice(chain, unread))
      .then((r) => {
        if (r.verdict === "gas_price") toCache(key, r, GAS_CACHE_MS);
        return withUsd(height === null ? withUsage(q, r) : r, height !== null).then((priced) => sendAnswer(res, q, priced));
      })
      .catch(() => upstreamUnavailable(res, "A gas price lookup", chain ?? "the network", q));
    return;
  }

  if (path === "/financial") {
    /**
     * Statistics BEYOND a single price. A bare price is the wrong answer here
     * even when it is the right number — that question is CRYPTO_PRICE or
     * STOCK_PRICE, and the description says so explicitly.
     */
    const addressParam = firstValue(url, "address", "contract", "token", "token_address");
    // `asset` is the intent's own request field: /financial?asset=AAPL answered no_subject (production 2026-11-25).
    const symbolParam = firstValue(url, "symbol", "ticker", "company", "asset");
    const q = withSubject(
      firstValue(url, "query", "q", "question", "text", "input"),
      addressParam || symbolParam,
    );

    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    getFinancialData(q, addressParam, symbolParam)
      .then((r) => {
        if (r.verdict === "financial_data") toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A market data lookup", (addressParam || symbolParam || q).slice(0, 40), q));
    return;
  }

  if (path === "/fraud-check") {
    /**
     * The whole subject is in the text, so the question itself is the input —
     * an address, a link, or the message being asked about. Nothing here is
     * cached: a sanctions listing and a threat feed are exactly the things that
     * should be re-read, and a stale "no indicators" is the answer a caller
     * would act on.
     */
    const subjectParam = firstValue(url, "address", "text", "message", "url", "subject");
    const q = withSubject(firstValue(url, "query", "q", "question", "input"), subjectParam);
    fraudCheck(`${subjectParam} ${q}`.trim(), subjectParam || q)
      .then((r) => sendAnswer(res, q, r))
      .catch(() => upstreamUnavailable(res, "A fraud risk assessment", (subjectParam || q).slice(0, 40), q));
    return;
  }

  if (path === "/headlines") {
    const q = withSubject(
      firstValue(url, "query", "q", "question", "text", "input"),
      firstValue(url, "topic"),
    );
    if (!q.trim()) {
      sendAnswer(res, q, {
        verdict: "unknown",
        confidence: 0,
        reason:
          "No topic was supplied with this request, so no headlines could be retrieved. " +
          "Name a subject and optionally a region, for example: current technology headlines in Japan.",
        error: "invalid_input",
      });
      return;
    }
    // The declared `topic` parameter is passed on its own as well as folded into
    // the question: the engine fills it from the question, and a subject outside
    // the fixed topic list was being dropped in favour of generic top stories.
    getHeadlines(q, 6, undefined, firstValue(url, "topic"))
      .then((r) => sendAnswer(res, q, r))
      .catch(() => upstreamUnavailable(res, "Current headlines", q.slice(0, 60), q));
    return;
  }

  if (path === "/extract") {
    // CONTENT_EXTRACTION questions carry their payload inline, so the whole
    // question text is the input — there is nothing to fetch.
    const q = withSubject(
      firstValue(url, "query", "q", "question", "input"),
      firstValue(url, "text", "content"),
    );
    if (!q.trim()) {
      sendAnswer(res, q, {
        verdict: "unknown",
        confidence: 0,
        reason:
          "No text was supplied with this request, so no fields could be extracted. " +
          "Supply the text to extract from, for example: Extract the contact details from: " +
          "\"Reach us at support@example.com or call 555-0192.\"",
        error: "invalid_input",
      });
      return;
    }
    // One sentence can carry both the text and the instruction, and is then sent as each (extract-lines.ts).
    const sent = firstValue(url, "text", "content");
    const embedded = embeddedRequest(sent || firstValue(url, "query", "q", "question", "input"));
    const suppliedText = embedded?.source ?? sent;
    const instruction = embedded ? `Extract ${embedded.names.join(", ")}.` : firstValue(url, "query", "q", "question", "input");
    // CONTENT_EXTRACTION_GENERAL's `fields` ("merchant, date, total") names what to extract, and was ignored:
    // the invoice in the audit was answered with a sweep of its values (2026-11-08).
    const listed = firstValue(url, "fields").replace(/\s+/g, " ").trim().slice(0, 200);
    const fieldList = embedded && (!listed || embeddedRequest(firstValue(url, "fields")) || listed.length > 120) ? embedded.names.join(", ") : listed;
    const asked = fieldList ? `Extract ${fieldList}.` : "";
    const e = asked ? extractContent(asked, suppliedText || quotedPayload(q))
      : suppliedText ? extractContent(instruction, suppliedText) : extractContent(q);
    // brief, as the schema asks: the values asked for as name: value pairs, at most 80 characters in all. The
    // names are the `fields` parameter as sent. A model value the text bears out comes first (extract-model.ts);
    // else the extraction's, else the field's own pattern.
    const page = pageUrl(suppliedText);
    if (page && fieldList) {
      extractFromPage(page, fieldList).then((r) => sendAnswer(res, q, r), () => sendAnswer(res, q, { verdict: "unknown", confidence: 0, error: "upstream_unavailable", reason: "The page could not be read." }));
      return;
    }
    const names = fieldList ? fieldNames(fieldList) : [];
    const source = suppliedText || quotedPayload(q);
    const byPattern = namedFieldValues(names, source);
    const finish = (byModel: Array<string | null> | null): void => {
      let modelled = 0;
      const pairs = names.flatMap((n, i): Array<[string, string]> => {
        const key = n.toLowerCase().replace(/\s+/g, "_");
        const m = byModel?.[i] ?? null;
        // The value beside the field's own label outranks the sweep's first value of that kind.
        const v = m ?? byPattern[i] ?? e.fields[key]?.[0];
        if (m) modelled++;
        if (v) e.fields[key] = [v];
        return v ? [[n, v]] : [];
      });
      // With a model value in it, the answer is the named fields themselves: the patterns' summary may say
      // "No structured values could be extracted" about a text whose sentiment and rating were just read.
      const named = pairs.map(([n, v]) => `${n.charAt(0).toUpperCase()}${n.slice(1)}: ${v}.`).join(" ");
      // Not one named field is in the text: say so, with each field empty, rather than serve a reworded sentence of
      // the text as its "values" at confidence 1 (email, phone and total asked of "Please call Maria…", 2026-12-03 audit).
      if (names.length && !pairs.length && byModel) {
        const none = `None of the requested fields (${names.join(", ")}) appear in the supplied text.`;
        sendAnswer(res, q, { answer: none, verdict: "not_found", fields_requested: fieldList, confidence: 0.6, reason: none, method: "patterns",
          extracted: Object.fromEntries(names.map((n) => [n.toLowerCase().replace(/\s+/g, "_"), []])) });
        return;
      }
      // Every asked field was found: the values are the answer. "Amount on the line TAX" was answered with the whole receipt.
      const summary = named && (modelled || pairs.length === names.length) ? named : e.summary;
      sendAnswer(res, q, {
        // The whole extraction is the answer. Its lead sentence alone dropped the dates and amounts that came
        // after "Organization: … Place: …" (audit replay 2026-11-04, row 30).
        answer: summary,
        verdict: e.want,
        extracted: e.fields,
        ...(fieldList ? { fields_requested: fieldList } : {}),
        confidence: modelled ? 0.9 : 1,
        reason: summary,
        ...(names.length ? { method: modelled ? "patterns, and a model for fields the text bears out word for word" : "patterns" } : {}),
        ...(pairs.length ? { brief: fitPairs(pairs) } : {}),
      });
    };
    if (!names.length) { finish(null); return; }
    modelFieldValues(names, source, undefined, byPattern.some((v) => !v)).then(finish, () => finish(null));
    return;
  }

  if (path === "/papers") {
    const topic = firstValue(url, "topic", "text", "input");
    const q = withSubject(firstValue(url, "query", "q", "question"), topic);
    if (!q.trim()) {
      sendAnswer(res, q, {
        verdict: "unknown",
        confidence: 0,
        reason: "No research topic was supplied with this request, so no papers could be found. Name a subject to search for.",
        error: "invalid_input",
      });
      return;
    }
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, academicAnswer(hit as PaperResult));
      return;
    }
    // ACADEMIC_SEARCH's on-chain field is the brief, "the answer to the request in one plain sentence"; "Top paper:
    // <title cut at 80>" scored 0.44-0.50 against 0.96 at the top (epochs 36-37).
    findPapers(q, undefined, undefined, topic)
      .then(withResearchBrief(q))
      .then((r) => {
        toCache(key, r);
        sendAnswer(res, q, academicAnswer(r));
      })
      .catch(() => upstreamUnavailable(res, "A paper search", q.slice(0, 50), q));
    return;
  }

  if (path === "/translate") {
    const text = firstValue(url, "text", "input");
    const language = firstValue(url, "target_language", "language", "target");
    const asked = firstValue(url, "query", "q", "question");
    const composed = text && language ? `Translate ${JSON.stringify(text)} into ${language}.` : text;
    // Unlike the other routes this one cannot simply append the subject: the
    // request has two halves and a paraphrasing query ("Translate it.") loses
    // both. So the query is used only while it still carries the declared text,
    // and the composed form takes over when it does not.
    const q = asked && (!text || asked.toLowerCase().includes(text.toLowerCase()))
      ? asked
      : (composed || asked);
    if (!q.trim()) {
      sendAnswer(res, q, {
        verdict: "unknown",
        confidence: 0,
        reason:
          "No text was supplied to translate. Quote the text and name a target language, " +
          "for example: Translate \"Good morning\" into French.",
        error: "invalid_input",
      });
      return;
    }
    const key = requestKey();
    // No restatement on translation answers: the recorded ground truths are
    // bare translations, and under the current champion every English word
    // wrapped around a non-Latin translation dilutes the one string being
    // compared (bare 9/10 crossings vs 4/10 through the restating pipeline —
    // measured 2026-08-30 over the ten distinct real recorded questions).
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit as TranslationResult);
      return;
    }
    translate(q, undefined, firstValue(url, "source_language", "source_lang", "from_language"))
      .then((r) => {
        toCache(key, r);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, "A translation", "the supplied text", q));
    return;
  }

  const mission = MISSION_ROUTES[path];
  if (mission) {
    const subject = mission.params.map((n) => firstValue(url, n).trim()).filter(Boolean).join(" ");
    const q = firstValue(url, "query", "q", "question", "text", "input");
    const key = requestKey();
    const hit = fromCache(key);
    if (hit) {
      sendAnswer(res, q, hit);
      return;
    }
    mission.run(q, (...names) => firstValue(url, ...names))
      .then((r) => {
        if (!r.error) toCache(key, r, mission.ttlMs);
        sendAnswer(res, q, r);
      })
      .catch(() => upstreamUnavailable(res, mission.what, subject || "this request", q));
    return;
  }

  if (!ENDPOINTS.includes(path)) {
    send(res, 404, {
      error: "not_found",
      message: "Use one of the six endpoints declared in miner.yaml.",
    });
    return;
  }

  const raw = firstValue(url, "domain", "host", "hostname", "url", "query", "q", "question", "text", "input");

  // The question text itself, when the engine delivered it. `raw` may be a bare
  // hostname, which is not a sentence to restate.
  const question = firstValue(url, "query", "q", "question", "text", "input");

  // Several hosts in one request: which expires first, and which within the days asked.
  const several = hostsAsked(raw);
  if (several.length && (/\b(?:compare|which\b[^?]*\b(?:first|sooner|expir\w*)|expir\w*[^?]*\b(?:first|sooner)|each|both|any of)\b/i.test(question) || /^[^\s]+(?:\s*,\s*[^\s,]+)+$/.test(raw))) {
    compareCertificates(several, question)
      .then((result) => sendAnswer(res, question, result))
      .catch(() => upstreamUnavailable(res, "A TLS certificate check", several.join(", "), question));
    return;
  }

  const target = normalizeTarget(raw);
  if (!target) {
    // Shaped like an answer, not a bare error. semantics.signal_mapping points at
    // verdict/confidence/reason, and a body without those fields resolves to
    // nothing at all — a scorer comparing text finds no vocabulary in
    // {"error":"invalid_domain"}. Saying "I could not determine this" in the
    // schema's own words is both honest and legible. The status is 200 and must
    // stay 200: a non-2xx makes the engine record `upstream error`, store an
    // empty answer and never read this body, which is a guaranteed 0. Being
    // explicit that we could not determine the answer is not a liar-200 (A5).
    sendAnswer(res, question, {
      domain: raw ? raw.slice(0, 200) : null,
      verdict: "unknown",
      confidence: 0,
      reason:
        `No hostname was supplied with this request, so the TLS/SSL certificate could not be ` +
        `analyzed. Certificate chain completeness and hostname validation cannot be verified ` +
        `without a domain. Supply a domain such as example.com.`,
      error: "invalid_domain",
    });
    return;
  }

  const key = `ssl:${target.host}:${target.port}:${asksProtocols(question)}:${daysAsked(question)}`;
  const cached = fromCache(key);
  if (cached) {
    sendAnswer(res, question, cached);
    return;
  }

  certificateAnswer(target.host, target.port, question)
    .then((result) => {
      if (result.verdict !== "unreachable") toCache(key, result); // a timeout is not a finding to keep for a minute (2026-12-05)
      sendAnswer(res, question, result);
    })
    .catch(() => upstreamUnavailable(res, "A TLS certificate check", target.host, question));
}
