/**
 * The shape every answer leaves in (SEASON2_PLAN, next action 3).
 *
 * Season I's winners returned an `answer` sentence an app can show as is, then
 * the values as fields; ours returned a prose `reason` and little else, because
 * the scorer's converter rewarded lean payloads (S1_WINNERS_TEARDOWN §1). The
 * route's own fields are left exactly as they are. This only adds three:
 *
 * - `answer`, first: the lead sentence of `reason`. Every reason opens with its
 *   answer, so the lead sentence is the answer and not a summary of one.
 * - `checked_at`, always: when the answer was computed. Thirteen of thirty-five
 *   routes set it themselves; a route that already did keeps its own.
 * - `receipt`, last: the upstream reads the answer was made from (receipt.ts).
 */
import { MODEL_HOST } from "./llm-quota";
import type { Receipt } from "./receipt";
import { sanctionsAnswer, shortSanctions } from "./sanctions-answer";
import { shortAnswer } from "./short-answers";

/**
 * Words that end in a full stop without ending the sentence. Month abbreviations: "SpaceX sets Nov. 12 launch".
 * Legal forms and the words of company names: "Example Trading Pte. Ltd. is active" was answered "Example Trading Pte.".
 * Street abbreviations, also after a hyphen: the registry answered "…its registered address is Werner-von-Siemens-Str."
 * to routed buyers, the street number and city cut off (2026-12-09 feed).
 */
const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|approx|est|cf|al|Fig|No|Nos|St|Mt|Mr|Mrs|Ms|Dr|Prof|Jr|Sr|Inc|Ltd|Co|Corp|Pte|Pty|Pvt|Sdn|Bhd|Tbk|Ltda|Cia|Cie|Bros|Assn|Intl|Mfg|U\.S|U\.K|U\.N|E\.U|(?:[A-Z]\.(?:p\.)?)+[A-Z]|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|Ave|Blvd|Rd|Bldg|Ste|[A-Z])$|[Ss]tr$|(?:^|[\s(-])Pl$/;

/**
 * The first sentence of `text`, or the whole of it when it has only one.
 * Linear: a reason can quote caller text, so only the first 2,000 characters
 * are scanned and each stop tests the ten characters before it, which is
 * longer than any abbreviation above.
 */
/** Is a stop at `at` inside a double-quoted title or phrase that closes within 200 characters? */
function insideQuote(s: string, at: number, stop: string): boolean {
  const before = s.slice(0, at);
  const straight = (before.split('"').length - 1) % 2 === 1, curly = before.lastIndexOf("“") > before.lastIndexOf("”");
  if (!straight && !curly) return false;
  const close = straight ? '"' : "”";
  // The quote ends with the sentence, unless the source follows in brackets: "Was Kmart hacked?" (Nacionale, 18 December).
  if (stop.includes(close)) return /^\s*\(/.test(s.slice(at + stop.trimEnd().length));
  const end = s.indexOf(close, at);
  return end !== -1 && end - at <= 200;
}

export function leadSentence(text: string, names: string[] = []): string {
  if (names.length) {
    // No stop inside a name ends the sentence, whatever its abbreviation: each is masked, one character for one.
    const whole = String(text ?? "").trim();
    const masked = names.filter((n) => n.includes(".")).sort((a, b) => b.length - a.length).reduce((t, n) => t.split(n).join(n.replace(/\./g, "\uE000")), whole);
    return whole.slice(0, leadSentence(masked).length);
  }
  const s = String(text ?? "").trim();
  const end = /[.!?]["'”’)\]]*\s+(?=["'“‘(\[]?[A-Z0-9])/g;
  for (let m = end.exec(s); m && m.index < 2_000; m = end.exec(s)) {
    const before = s.slice(Math.max(0, m.index - 10), m.index);
    if (m[0][0] === "." && ABBREVIATION.test(before)) continue;
    // A headline of two sentences: "Was Kmart hacked? Customer names … exposed" was answered with its first three words (2026-12-26).
    if (insideQuote(s, m.index, m[0])) continue;
    // "Here are 5 papers on X: 1) … 2) …": a numbered item continues the sentence that introduced the list.
    // Breaking there answered "Here are 5 papers" with one paper (audit replay 2026-11-04, rows 25 and 27).
    if (/^\d{1,2}[).]\s/.test(s.slice(end.lastIndex))) continue;
    // "… headlines, as of November 7, are: 1. Title …": the stop after a list number is not a sentence end.
    // Breaking there answered "are: 1." with no headline (preview of fc041f4, 2026-11-07).
    if (m[0][0] === "." && /(?:^|[\s:])\d{1,2}$/.test(before)) continue;
    return s.slice(0, m.index + m[0].trimEnd().length);
  }
  return s;
}

/** Bodies `served` returned cut, so the handler does not put the licensing block back behind the judge's window. */
export const cutBodies = new WeakSet<object>();

/**
 * The served answer on `path`: the whole enveloped body, except sanctions (`shortSanctions`) and the four routes of
 * short-answers.ts, both of which `detail=full` turns off. Until 2026-12-05 six routes were served trimmed
 * (receipt, confidence, licensing, verdict and detail fields left to `detail=full`) because local runs of the judge
 * adapters scored the trimmed shapes higher. That fitted the answer to one scorer and took fields a paying caller needs
 * (owner's decision 2026-12-05: quality for buyers over the leaderboard), so every field is served by default and
 * `detail=full` is accepted on every route. Two additions are made, both of which add:
 * - SANCTIONS_SCREENING_MATCH: the one sentence that names the list, programme and records screened, as `answer` and `summary`.
 * - SMART_CONTRACT_AUDIT: `source`, because the findings are written by a language model and the manifest says so.
 */
const noteCut = <T extends object>(whole: object, short: T): T => {
  if (short !== whole) cutBodies.add(short);
  return short;
};

export function served(path: string, wrapped: unknown, full = false): unknown {
  if (!wrapped || typeof wrapped !== "object" || Array.isArray(wrapped)) return wrapped;
  const b = wrapped as Record<string, unknown>;
  if (path === "/sanctions-screen") {
    const whole = sanctionsAnswer(b);
    // A body returned as it came had no result to restate, so it is not cut either.
    return full || whole === b ? whole : noteCut(whole, shortSanctions(whole));
  }
  if (!full) {
    const short = shortAnswer(path, b);
    if (short !== b) return noteCut(b, short);
  }
  // The lead sentence of a translation is only its first sentence: "Bring your own lunch" was left out of `answer`.
  if (path === "/translate" && !b.error && typeof b.translation === "string" && b.translation) return { ...b, answer: b.translation };
  // "Fraudulent: the second use is not covered." dropped the reason from the answer; the leaders give it (2026-12-28).
  if (path === "/fraud-check" && !b.error && typeof b.reason === "string" && b.reason) return { ...b, answer: wholeSentences(b.reason, 500) };
  if (path === "/contract-audit" && !b.error && b.source === undefined) return { ...b, source: `language model (${MODEL_HOST})` };
  return wrapped;
}

/** At most `n` characters of whole sentences. Pure. */
export function wholeSentences(text: string, n: number): string {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return end > 0 ? cut.slice(0, end + 1) : leadSentence(s);
}

export function envelope(body: unknown, now = new Date(), receipt?: Receipt): unknown {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return body;
  const b = body as Record<string, unknown>;
  const reason = typeof b.reason === "string" ? b.reason : "";
  return {
    ...(reason ? { answer: leadSentence(reason) } : {}),
    ...b,
    checked_at: typeof b.checked_at === "string" && b.checked_at ? b.checked_at : now.toISOString(),
    ...(receipt ? { receipt } : {}),
  };
}
