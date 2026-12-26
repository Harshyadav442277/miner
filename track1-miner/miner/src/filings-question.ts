/**
 * What a filing question says beyond issuer, form and a simple window (filings.ts reads those).
 *
 * Found by asking /sec-filings the 32 distinct filing questions the network sent from 20 to 26 December 2026: a CIK given in the
 * question was not read ("Microsoft (CIK 789019)" was "No issuer was named"), "between 1 July and 30 September 2026" was read as
 * September and answered "No: Apple Inc. has filed no 8-K", "the fiscal year ended 31 December 2025" was read as filed in December
 * 2025 and answered "No" for a 10-K filed on 20 February 2026, and "10-K, 10-Q and 8-K filings" counted 10-Ks alone. All pure.
 */
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const M = MONTHS.join("|");
const DAY = String.raw`(?:\d{4}-\d{2}-\d{2}|\d{1,2}(?:st|nd|rd|th)?\s+(?:${M})(?:,?\s+20\d\d)?|(?:${M})\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+20\d\d)?)`;

/** The day, or null when the calendar has none such (30 February). */
const real = (d: string): string | null => (Number.isNaN(Date.parse(`${d}T00:00:00Z`)) || new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) !== d ? null : d);

/** "1 July", "July 1, 2026" or "2026-07-01" as YYYY-MM-DD; `year` is used when none is written. */
function iso(text: string, year: string | null): string | null {
  const t = text.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return real(t);
  const y = t.match(/20\d\d$/)?.[0] ?? year;
  const m = MONTHS.indexOf(t.match(new RegExp(M, "i"))?.[0].toLowerCase() ?? "");
  const d = t.replace(/20\d\d$/, "").match(/\d{1,2}/)?.[0];
  if (!y || m < 0 || !d) return null;
  return real(`${y}-${String(m + 1).padStart(2, "0")}-${d.padStart(2, "0")}`);
}

/** The filer number a question gives: "(CIK 789019)", "CIK: 0000021344". */
export function cikGiven(text: string): number | null {
  const n = Number(String(text ?? "").match(/\bCIK\s*(?:(?:no\.?|number|#)\s*)?[:#]?\s*(\d{1,10})\b/i)?.[1]);
  return n > 0 ? n : null;
}

/** "between 1 July and 30 September 2026", "1 January to 30 June 2026", "the first half of 2026": both ends inclusive. */
export function dayRange(text: string): { since: string; until: string } | null {
  const t = String(text ?? "");
  const m = t.match(new RegExp(String.raw`\b(${DAY})\s*(?:to|through|until|till|and|–|—|-)\s*(${DAY})(?![\w-])`, "i"));
  if (m) {
    const b = iso(m[2]!, null);
    const a = iso(m[1]!, b?.slice(0, 4) ?? null);
    if (a && b && a <= b) return { since: a, until: b };
  }
  const half = t.match(/\b(first|second)\s+half\s+of\s+(20\d\d)\b|\bH([12])\s*(20\d\d)\b/i);
  if (!half) return null;
  const y = half[2] ?? half[4]!;
  return half[3] === "1" || /first/i.test(half[1] ?? "") ? { since: `${y}-01-01`, until: `${y}-06-30` } : { since: `${y}-07-01`, until: `${y}-12-31` };
}

/** The period a filing covers, when the question names the day it ended: "for the period ended June 27, 2026". */
export function periodEnded(text: string): string | null {
  const m = String(text ?? "").match(new RegExp(String.raw`\b(?:fiscal\s+year|year|quarter|period|months|half)\s+(?:that\s+)?end(?:ed|ing|s)\s+(?:on\s+)?(${DAY})`, "i"));
  return m ? iso(m[1]!, null) : null;
}

/** "the most recent 10-Q filed as of 24 December 2026": nothing filed later counts, and no window starts there. */
export function asOf(text: string): string | null {
  const m = String(text ?? "").match(new RegExp(String.raw`\bas\s+(?:of|at)\s+(${DAY})`, "i"));
  return m ? iso(m[1]!, null) : null;
}

/** Every form a question lists, when it lists more than one: "10-K, 10-Q and 8-K filings". */
export function formsListed(text: string): string[] {
  const found = [...String(text ?? "").matchAll(/\b(10-K|10-Q|8-K|20-F|6-K|40-F|S-1|S-3|S-4|F-1|DEF\s?14A|13F-HR|11-K)s?\b(?!\/A)/gi)].map((m) => m[1]!.toUpperCase().replace(/^DEF\s?14A$/, "DEF 14A"));
  const forms = [...new Set(found)];
  return forms.length > 1 ? forms : [];
}

/** An event named as one among the filings asked for, not as the only ones wanted: "8-Ks in 12 months, including any Item 1.05". */
export const alsoAsked = (text: string): boolean => /\b(?:including|and|with)\s+any\b[^?]{0,40}\bitem\s+\d\.\d\d/i.test(String(text ?? ""));

/** A question about every company's cybersecurity 8-Ks, naming none. */
export function asksCyberFilers(text: string): boolean {
  const q = String(text ?? "");
  return /\b(?:which|what|list|any)\b[^?]{0,40}\b(?:compan(?:y|ies)|registrants|issuers|filers)\b/i.test(q) && (/\bitem\s*1\.05\b/i.test(q) || /\bcyber(?:security)?\s*(?:incident|attack|breach)/i.test(q))
    && /\b(?:8-K|SEC|EDGAR|filing|filed|disclos\w+)\b/i.test(q);
}

/** The text without the phrases read above, so that a window reader does not read them again. */
export const withoutDates = (text: string): string => String(text ?? "")
  .replace(new RegExp(String.raw`\bas\s+(?:of|at)\s+${DAY}`, "gi"), " ")
  .replace(new RegExp(String.raw`\b(?:for\s+(?:the|its)\s+)?(?:fiscal\s+year|year|quarter|period|months|half)\s+(?:that\s+)?end(?:ed|ing|s)\s+(?:on\s+)?${DAY}`, "gi"), " ");
