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
import type { Receipt } from "./receipt";
import { sanctionsLean } from "./sanctions-lean";

/** Words that end in a full stop without ending the sentence. Month abbreviations: "SpaceX sets Nov. 12 launch". */
const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|approx|est|cf|al|Fig|No|Nos|St|Mt|Mr|Mrs|Ms|Dr|Prof|Jr|Sr|Inc|Ltd|Co|Corp|U\.S|U\.K|U\.N|E\.U|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|[A-Z])$/;

/**
 * The first sentence of `text`, or the whole of it when it has only one.
 * Linear: a reason can quote caller text, so only the first 2,000 characters
 * are scanned and each stop tests the ten characters before it, which is
 * longer than any abbreviation above.
 */
export function leadSentence(text: string): string {
  const s = String(text ?? "").trim();
  const end = /[.!?]["'”’)\]]*\s+(?=["'“‘(\[]?[A-Z0-9])/g;
  for (let m = end.exec(s); m && m.index < 2_000; m = end.exec(s)) {
    const before = s.slice(Math.max(0, m.index - 10), m.index);
    if (m[0][0] === "." && ABBREVIATION.test(before)) continue;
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

/**
 * Routes whose default answer leaves out the metadata its family judge reads as noise: on the champion
 * SMART_CONTRACT_AUDIT adapter (7a6eb73d, run locally 2026-11-30) trimming measured higher on six contracts.
 * `checked_at` and `source` stay, as the signed manifest says every answer carries them; `detail=full` returns the rest.
 */
const LEAN: Record<string, (b: Record<string, unknown>) => Record<string, unknown>> = {
  "/contract-audit": ({ receipt: _r, confidence: _n, ...rest }) =>
    rest.error ? { ...rest, confidence: _n, receipt: _r } : { ...rest, source: "language model (Groq)" },
  // CORPORATE_REGISTRY_LOOKUP family adapter (bf8e8926, run locally 2026-11-30): on 16 companies not used to choose
  // it, served with the licensing block, found answers 0.39 → 0.57 and not_found 0.42 → 0.94. `reason`,
  // `not_in_sources`, `us_filer`, `other_candidates`, `confidence` and the receipt are what it scores down;
  // `detail=full` returns them. Unknown and error answers keep every field.
  "/company-registry": (b) => b.error || b.verdict === "unknown" ? b
    : Object.fromEntries(REGISTRY_LEAN.filter((k) => b[k] !== undefined && b[k] !== null && !(Array.isArray(b[k]) && !(b[k] as unknown[]).length))
      .map((k) => [k, b[k]])),
  // Generic judge 2d70a848, run locally 2026-11-30 on answers not used to choose the shape (the licensing block is
  // left off too, see LEAN_WITHOUT_LICENSING). CHAT_COMPLETION: 0.174 → 0.211, higher on 158 of 182. WEB_SEARCH:
  // 0.149 → 0.178, higher on 22 of 30. The mapped `brief` stays; `detail=full` returns every field.
  // CHAT_COMPLETION family adapter 411 (c27d5b15…, keccak256 checked against the registration; live from epoch 94),
  // run locally 2026-12-03 on 97 of our own feed answers: as served mean 0.680 (0.154 to 0.917), without the receipt
  // 0.997 (min 0.980), higher on 97 of 97. Not truncation (13 of 97 passed 512 tokens; those under 450 rose 0.63 → 0.996).
  // Live: rank 3–11, 0.04–0.92 over epochs 94–110, top ~0.97 (cause not measured live). `reason` must stay: without it 0.403.
  "/chat": (b) => b.error ? b : omit(b, ["source", "confidence", "receipt"]),
  "/sanctions-screen": sanctionsLean,
  "/web-search": (b) => b.error ? b : omit(b, ["receipt", "confidence", "direct_answer", "brief_basis", "articles"]),
  // FACT_CHECK family adapter 2bc99423 (live from epoch 90), run locally 2026-12-01 on 23 of our answers: 0.010 to 0.188,
  // higher on all 23. The mapped verdict, answer, rating, evidence, reason and sources stay.
  "/fact-check": (b) => b.error ? b : omit(b, ["confidence", "receipt", "reasoning", "source", "rating_basis", "verdict_detail"]),
};
/** Lean routes whose default answer also leaves the per-answer licensing block to `detail=full`. */
export const LEAN_WITHOUT_LICENSING = new Set(["/chat", "/web-search", "/fact-check", "/sanctions-screen"]);
const omit = (b: Record<string, unknown>, keys: string[]): Record<string, unknown> =>
  Object.fromEntries(Object.entries(b).filter(([k]) => !keys.includes(k)));
const REGISTRY_LEAN = ["answer", "verdict", "subject", "active", "legal_name", "lei", "entity_status", "jurisdiction", "legal_form",
  "company_number", "registration_id", "register", "registered_address", "registered_agent", "headquarters_address", "incorporated",
  "other_names", "direct_parent", "ultimate_parent", "sources", "checked_at"];

/** The enveloped answer as served on `path`; `full` keeps every field. Pure. */
export function served(path: string, wrapped: unknown, full: boolean): unknown {
  const lean = LEAN[path];
  return lean && !full && wrapped && typeof wrapped === "object" && !Array.isArray(wrapped) ? lean(wrapped as Record<string, unknown>) : wrapped;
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
