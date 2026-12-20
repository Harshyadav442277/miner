/**
 * SANCTIONS_SCREENING_MATCH answer sentence: what matched what, on which list and programme, against how many records.
 *
 * Until 2026-12-05 the default reply was cut to this sentence, `matched`, the name and the time, because a judge adapter
 * (48dc5cc9) read only the first 512 tokens. That hid `verdict`, `confidence`, `matches` and the lists that were not read
 * from callers who need them (owner's decision 2026-12-05: quality for buyers over the leaderboard). The sentence stays
 * because it is the more informative one; the fields are all served again (see `sanctionsAnswer`).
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

/**
 * The served answer: the whole body, with `answer` replaced by the one sentence that names the list, the programme, the
 * records screened and the identity caveat, repeated as `summary` (the signed manifest says so), and the UK and EU licence
 * notices as `attribution`. Nothing is removed: `verdict`, `confidence`, `match_score`, `matches`, `lists_checked` and
 * `lists_not_checked` are what a compliance caller acts on, and a screen that hides which lists were not read is unsafe.
 * The body itself when it has no screening result to restate. Pure.
 */
export function sanctionsAnswer(b: Record<string, unknown>): Record<string, unknown> {
  if (b.error || typeof b.matched !== "boolean" || typeof b.checked_at !== "string") return b;
  // A wallet match keeps its own sentence, which already names the listed owner.
  const sentence = sanctionsSentence(b) ?? (b.subject_type === "wallet" && b.matched ? str(b.answer) : null);
  if (!sentence) return b;
  const lists = Array.isArray(b.lists) ? (b.lists as unknown[]).map(str) : [];
  // A wallet screen reads the OFAC wallet list only, so the UK and EU notices do not apply to it.
  const licensed = b.subject_type !== "wallet" && lists.some((l) => /^(UK|EU) /.test(l));
  const incomplete = Array.isArray(b.missing_requested_lists) && b.missing_requested_lists.length
    ? " Requested coverage missing for " + b.missing_requested_lists.join(", ") + "." : "";
  return { ...b, answer: sentence + incomplete, summary: sentence + incomplete, ...(licensed ? { attribution: ATTRIBUTION } : {}) };
}
