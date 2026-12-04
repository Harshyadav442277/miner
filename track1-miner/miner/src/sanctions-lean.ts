/**
 * SANCTIONS_SCREENING_MATCH default answer: one sentence, the scored `matched`, the name, and when it was checked.
 *
 * Family adapter 48dc5cc9 (registration 780, live from epoch 110), run locally 2026-12-04 on 116 of our answers (58 from the
 * Daemon feed, 58 fresh from production): as served 0.105, this layout 0.78 before the listed-name wording below, which took listed names 0.51 to 0.85 (0.90 without `checked_at`, which the signed
 * manifest says every answer carries). The adapter reads the whole sorted JSON through a 512-token window; as served the
 * answer ran to ~1,000 tokens (licensing, lists_checked, reason, receipt, matches), so the verdict was cut off. The
 * sentence is repeated as `summary`, the way the top miner's is: without it 0.598, with it 0.865 on the feed rows.
 * `detail=full` returns every field and the original sentence; unknown and error answers are served whole.
 * Record: track1-miner/docs/evidence/release-2026-12-05-sanctions-lean/.
 */
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const CAVEAT_NO = "This does not rule out other sanctions or watch lists.";
const CAVEAT_MATCH = "A name match alone does not establish identity.";

/** The lists' own names, as the top miner's answers give them. */
const LONG: Record<string, string> = {
  "OFAC SDN": "US Treasury OFAC Specially Designated Nationals (SDN) list",
  "OFAC Consolidated (non-SDN)": "US Treasury OFAC Consolidated (non-SDN) list",
  "UN Security Council Consolidated": "UN Security Council Consolidated list",
  "UK Sanctions List": "UK Sanctions List (FCDO)",
};

function recordsScreened(b: Record<string, unknown>): number {
  const checked = Array.isArray(b.lists_checked) ? (b.lists_checked as { entries?: unknown }[]) : [];
  return checked.reduce((n, l) => n + (typeof l.entries === "number" ? l.entries : 0), 0);
}

interface Hit { list?: unknown; name?: unknown; matched_name?: unknown; type?: unknown; programs?: unknown; score?: unknown; dob_check?: unknown; dob_years?: unknown }

/** The UK and EU lists' licence notices (the full text is in `licensing.notices` under `detail=full`). */
const ATTRIBUTION = "UK Sanctions List: public sector information licensed under the Open Government Licence v3.0. EU financial sanctions list: (c) European Union, reused under CC BY 4.0.";

/** The sentence for a name screen: what matched what, or what was searched and not found. Pure. */
export function sanctionsSentence(b: Record<string, unknown>): string | null {
  const verdict = str(b.verdict);
  const subject = str(b.subject) || str(b.name);
  if (!subject) return null;
  const wallet = b.subject_type === "wallet";
  if (verdict === "no_match") {
    if (wallet) return `No match for wallet ${subject} was found among the digital currency addresses on the OFAC SDN list. ${CAVEAT_NO}`;
    const checked = Array.isArray(b.lists_checked) ? (b.lists_checked as { list?: unknown }[]) : [];
    const names = checked.map((l) => str(l.list)).filter(Boolean);
    const records = recordsScreened(b);
    if (!names.length || !records) return null;
    return `No match for "${subject}" was found on the ${names.join(", ")} lists, screened against ${records} records. ${CAVEAT_NO}`;
  }
  if ((verdict !== "match" && verdict !== "possible_match") || wallet) return null;
  const hit = (Array.isArray(b.matches) ? b.matches[0] : null) as Hit | null;
  const list = str(hit?.list);
  const listed = str(hit?.matched_name) || str(hit?.name);
  if (!hit || !list || !listed) return null;
  const score = typeof hit.score === "number" ? hit.score : null;
  const list_ = Array.isArray(hit.programs) ? hit.programs.map(str).filter(Boolean) : [];
  const programs = list_.join(", ");
  const type = str(hit.type);
  // Why a hit is only possible: the birth year given differs from the listed one, or only part of a listed name matched.
  const years = Array.isArray(hit.dob_years) ? hit.dob_years.join(" or ") : "";
  const why = hit.dob_check === "differs" && years ? `, but its listed birth year ${years} differs from ${String(b.dob_year)}`
    : score !== null && score < 0.9 ? ", on part of the listed name only" : "";
  const records = recordsScreened(b);
  // A fuzzy hit is a possible match, never "a match".
  const kind = verdict === "match" && (score ?? 0) >= 0.99 ? "a match" : "a possible match";
  return `"${subject}" is ${kind} for "${listed}"${type ? ` (${type})` : ""} on the ${LONG[list] ?? list}${programs ? ` under the program${list_.length > 1 ? "s" : ""} ${programs}` : ""}`
    + `${records ? `, screened against ${records} records` : ""}${score === null ? "" : `, match score ${score}`}${why}. ${CAVEAT_MATCH} ${CAVEAT_NO}`;
}

/** The default served answer; the original body when it has no screening result to restate. Pure. */
export function sanctionsLean(b: Record<string, unknown>): Record<string, unknown> {
  if (b.error || typeof b.matched !== "boolean" || typeof b.checked_at !== "string") return b;
  // A wallet match keeps its own sentence, which already names the listed owner.
  const sentence = sanctionsSentence(b) ?? (b.subject_type === "wallet" && b.matched ? str(b.answer) : null);
  if (!sentence) return b;
  const lists = Array.isArray(b.lists) ? (b.lists as unknown[]).map(str) : [];
  // A wallet screen reads the OFAC wallet list only, so the UK and EU notices do not apply to it.
  const licensed = b.subject_type !== "wallet" && lists.some((l) => /^(UK|EU) /.test(l));
  return { answer: sentence, ...(licensed ? { attribution: ATTRIBUTION } : {}), checked_at: b.checked_at, matched: b.matched, name: b.name, summary: sentence };
}
