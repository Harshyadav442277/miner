/**
 * A drug's approval, read today from the FDA's own register (openFDA Drugs@FDA, public domain), for a question
 * that asks whether a drug or product will be approved, launched or released.
 *
 * Why: chat answered "Will Alembic Lurasidone Hydrochloride be approved?" with "has not received FDA approval",
 * while Drugs@FDA lists ANDA213248, approved 2021-05-13; MYDRIACYL (1974) and SCANDONEST PLAIN (1984) got "no
 * official announcement" (2026-12-03 audit). The network asks these every hour.
 */
const API = "https://api.fda.gov/drug/drugsfda.json";
const TIMEOUT_MS = 2_500;
const STOP = new Set(["will", "the", "inc", "labs", "llc", "ltd", "limited", "corp", "corporation", "company", "pharma",
  "pharmaceutical", "pharmaceuticals", "tablets", "tablet", "capsules", "injection", "solution", "plain", "usp", "new",
  "drug", "fda", "get", "receive", "approval", "approved", "launch", "release", "its", "their", "and", "for", "with",
  // Salt and form words name thousands of products: "hydrochloride" matched benazepril for a lurasidone question.
  "hydrochloride", "hcl", "sodium", "potassium", "calcium", "magnesium", "acetate", "sulfate", "sulphate", "phosphate",
  "maleate", "citrate", "tartrate", "mesylate", "besylate", "succinate", "fumarate", "bromide", "chloride", "extended",
  "delayed", "oral", "topical", "ophthalmic", "generic", "biosimilar", "suspension", "cream", "ointment"]);

/** The words of the product phrase in "Will X be approved / launch Y / release Y?", or null. Pure. */
export function approvalAsk(message: string): { words: string[]; phrase: string } | null {
  const s = String(message ?? "").slice(0, 300);
  // A new use or form of an approved drug ("…be approved for Alzheimer's") is not its first approval: no fact.
  if (/\bapprov\w*\s+(?:for|in|as)\s+\w/i.test(s)) return null;
  const passive = s.match(/\bwill\s+(.{3,120}?)\s+(?:be\s+(?:fda[-\s])?approved|get\s+(?:fda\s+)?approv\w*|receive\s+(?:fda\s+)?approv\w*|win\s+(?:fda\s+)?approv\w*|be\s+launched|be\s+released)\b/i);
  const active = passive ? null : s.match(/\bwill\s+(.{2,80}?)\s+(?:launch|release|market|introduce)\s+(.{2,80}?)\s*\??$/i);
  if (!passive && !active) return null;
  const phrase = (passive ? passive[1]! : `${active![1]} ${active![2]}`).replace(/[?.!]+$/, "").trim();
  const words = [...new Set(phrase.toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) ?? [])].filter((w) => !STOP.has(w));
  return words.length ? { words: words.slice(0, 4), phrase } : null;
}

interface Submission { submission_type?: string; submission_status?: string; submission_status_date?: string }
interface Application {
  application_number?: string; sponsor_name?: string; submissions?: Submission[];
  products?: Array<{ brand_name?: string; marketing_status?: string; active_ingredients?: Array<{ name?: string }> }>;
}

const day = (d: string): string => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

/** The one-line register fact for the best-matching approved application, or null. Pure. */
export function approvalFact(apps: Application[], words: string[]): string | null {
  const scored = apps.flatMap((a) => {
    const orig = (a.submissions ?? []).filter((x) => x.submission_type === "ORIG" && x.submission_status === "AP" && /^\d{8}$/.test(x.submission_status_date ?? ""));
    if (!orig.length) return [];
    const names = (a.products ?? []).flatMap((p) => [p.brand_name ?? "", ...(p.active_ingredients ?? []).map((i) => i.name ?? "")]).join(" ").toLowerCase();
    const sponsor = (a.sponsor_name ?? "").toLowerCase();
    const hit = words.filter((w) => names.includes(w));
    const named = hit.length;
    if (!named) return [];
    // One short ordinary word is not a drug: "intermittent fasting extend human lifespan" matched the ingredient of
    // HUMULIN ("insulin human") and answered with an insulin approval (production audit, 2026-12-05). A single word
    // counts only as a brand named exactly, or as a name long enough to be specific (an INN such as "belantamab").
    // A brand is named by its first word too: "Humulin" is the brand of "HUMULIN R PEN".
    const brandExact = (a.products ?? []).some((p) => hit.includes((p.brand_name ?? "").toLowerCase().split(/\s+/)[0] ?? ""));
    if (named < 2 && !brandExact && !hit.some((w) => w.length >= 8)) return [];
    const score = named + (words.some((w) => sponsor.includes(w)) ? 2 : 0);
    return [{ a, names, sponsor, orig: orig.map((x) => x.submission_status_date!).sort()[0]!, score }];
  });
  // Ties: a brand named exactly, then the first approval (KEYTRUDA, not KEYTRUDA QLEX, for "Keytruda").
  const exact = (a: Application): number => (a.products ?? []).some((p) => words.includes((p.brand_name ?? "").toLowerCase())) ? 1 : 0;
  const best = scored.sort((x, y) => y.score - x.score || exact(y.a) - exact(x.a) || x.orig.localeCompare(y.orig))[0];
  if (!best) return null;
  const p = best.a.products?.[0];
  const brand = p?.brand_name ?? "the product";
  const status = p?.marketing_status ? `; marketing status ${p.marketing_status}` : "";
  // A sponsor's absence is never claimed: the search does not read sponsors, and "Alembic's generic Latuda" was told
  // Alembic had none while its lurasidone ANDA213248 exists (review, 2026-12-03). The fact names whose product it is.
  return `FDA Drugs@FDA (openFDA): ${brand} by ${best.a.sponsor_name ?? "an unnamed sponsor"}, application ${best.a.application_number}, was approved on ${day(best.orig)}${status}.`;
}

/** The register fact for an approval question, or null when the question is not one or nothing matches. */
export async function fdaApprovalFact(message: string): Promise<string | null> {
  const ask = approvalAsk(message);
  return ask ? fdaFactFor(ask.words) : null;
}

/**
 * The register fact for any of these names that is an approved product, or null. Research reads it for the drugs a
 * question names: "Will GSK's belantamab trial show efficacy?" was answered "no decision has been recorded" while
 * Drugs@FDA lists BLENREP, approved 2025-10-23 (2026-12-03 audit).
 */
export async function fdaFactFor(names: string[]): Promise<string | null> {
  const words = [...new Set(names.flatMap((n) => n.toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) ?? []))].filter((w) => !STOP.has(w)).slice(0, 4);
  if (!words.length) return null;
  const q = words.flatMap((w) => [`products.brand_name:"${w}"`, `products.active_ingredients.name:"${w}"`]).join("+");
  try {
    const r = await fetch(`${API}?search=${encodeURIComponent(q).replace(/%2B/g, "+")}&limit=50`, {
      headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { results?: Application[] };
    return approvalFact(j.results ?? [], words);
  } catch {
    return null;
  }
}
