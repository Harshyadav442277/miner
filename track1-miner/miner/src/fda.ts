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
  "delayed", "oral", "topical", "ophthalmic", "generic", "biosimilar", "suspension", "cream", "ointment",
  // What a product is for or like, not its name: "Haleon's new pediatric pain medication" matched INFANT'S ADVIL (2026-12-26).
  "syrup", "pediatric", "paediatric", "pain", "medication", "medicine", "reliever", "vaccine", "cancer", "disease", "therapy",
  "treatment", "product", "system", "device", "service",
  // Elements that are ingredients and also names elsewhere: "Will Google release Chromium 150?" is not about a drug.
  "chromium", "selenium", "platinum", "hydrogen", "nitrogen", "oxygen", "helium", "carbon", "mercury", "water"]);

/** The words of the product phrase in "Will X be approved / launch Y / release Y?", or null. Pure. */
export function approvalAsk(message: string): { words: string[]; phrase: string } | null {
  const s = String(message ?? "").slice(0, 300);
  // A new use or form of an approved drug ("…be approved for Alzheimer's") is not its first approval: no fact.
  if (/\bapprov\w*\s+(?:for|in|as)\s+\w/i.test(s)) return null;
  // Another form of a drug has its own application: "Wegovy oral tablet" is not the injection approved in 2021.
  if (/\b(?:oral|pill|nasal|subcutaneous|injectable|inhaled)\b/i.test(s)) return null;
  // The FDA's register says nothing about another regulator's decision or another market.
  if (/\b(?:EMA|EU|Europe(?:an)?|MHRA|UK|NMPA|China|Chinese|Japan(?:ese)?|India|Canad\w+|Australia\w*)\b/i.test(s)) return null;
  const passive = s.match(/\bwill\s+(.{3,120}?)\s+(?:be\s+(?:fda[-\s])?approved|get\s+(?:fda\s+)?approv\w*|receive\s+(?:fda\s+)?approv\w*|(?:win|gain)\s+(?:fda\s+)?approv\w*|approved(?=\s*\?)|be\s+launched|be\s+released)\b/i);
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

/** The brand of an application that `phrase` writes in full, the longest first: "XELJANZ XR" before "XELJANZ". Pure. */
function brandIn(a: Application, phrase: string): string | null {
  const said = ` ${phrase.toLowerCase().replace(/[^a-z0-9/]+/g, " ")} `;
  return (a.products ?? []).map((p) => p.brand_name ?? "").filter((b) => b.length >= 4 && said.includes(` ${b.toLowerCase().replace(/[^a-z0-9/]+/g, " ").trim()} `))
    .sort((x, y) => y.length - x.length)[0] ?? null;
}

/** The one-line register fact for the best-matching approved application, or null. `phrase`: the product as asked. Pure. */
export function approvalFact(apps: Application[], words: string[], phrase = ""): string | null {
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
    // A brand of two words written in full outweighs the sponsor: XELJANZ XR is its own application.
    const whole = brandIn(a, phrase);
    const score = named + (words.some((w) => sponsor.includes(w)) ? 2 : 0) + (whole && /\s/.test(whole.trim()) ? 3 : 0);
    return [{ a, names, sponsor, orig: orig.map((x) => x.submission_status_date!).sort()[0]!, score }];
  });
  // Ties: a brand named exactly, then the first approval (KEYTRUDA, not KEYTRUDA QLEX, for "Keytruda").
  const exact = (a: Application): number => (a.products ?? []).some((p) => words.includes((p.brand_name ?? "").toLowerCase())) ? 1 : 0;
  const best = scored.sort((x, y) => y.score - x.score || exact(y.a) - exact(x.a) || x.orig.localeCompare(y.orig))[0];
  if (!best) return null;
  const p = best.a.products?.[0];
  const brand = brandIn(best.a, phrase) ?? p?.brand_name ?? "the product";
  const status = p?.marketing_status ? `; marketing status ${p.marketing_status}` : "";
  // A sponsor's absence is never claimed: the search does not read sponsors, and "Alembic's generic Latuda" was told
  // Alembic had none while its lurasidone ANDA213248 exists (review, 2026-12-03). The fact names whose product it is.
  return `FDA Drugs@FDA (openFDA): ${brand} by ${best.a.sponsor_name ?? "an unnamed sponsor"}, application ${best.a.application_number}, was approved on ${day(best.orig)}${status}.`;
}

export interface Approval { brand: string; sponsor: string; application: string; date: string; status: string | null; url: string }

/** The parts of a register fact line, with the application's own page. Pure. */
export function approvalParts(fact: string): Approval | null {
  const m = fact.match(/^FDA Drugs@FDA \(openFDA\): (.+) by (.+?), application ((?:NDA|ANDA|BLA)(\d+)), was approved on (\d{4}-\d\d-\d\d)(?:; marketing status (.+))?\.$/);
  return m ? { brand: m[1]!, sponsor: m[2]!, application: m[3]!, date: m[5]!, status: m[6] ?? null,
    url: `https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=${m[4]}` } : null;
}

/** The register fact for an approval question, or null when the question is not one or nothing matches. */
export async function fdaApprovalFact(message: string): Promise<string | null> {
  const ask = approvalAsk(message);
  return ask ? fdaFactFor(ask.words, ask.phrase) : null;
}

/**
 * The register fact for any of these names that is an approved product, or null. Research reads it for the drugs a
 * question names: "Will GSK's belantamab trial show efficacy?" was answered "no decision has been recorded" while
 * Drugs@FDA lists BLENREP, approved 2025-10-23 (2026-12-03 audit).
 */
export async function fdaFactFor(names: string[], phrase = ""): Promise<string | null> {
  const words = [...new Set(names.flatMap((n) => n.toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) ?? []))].filter((w) => !STOP.has(w)).slice(0, 4);
  if (!words.length) return null;
  const q = words.flatMap((w) => [`products.brand_name:"${w}"`, `products.active_ingredients.name:"${w}"`]).join("+");
  try {
    const r = await fetch(`${API}?search=${encodeURIComponent(q).replace(/%2B/g, "+")}&limit=50`, {
      headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { results?: Application[] };
    return approvalFact(j.results ?? [], words, phrase);
  } catch {
    return null;
  }
}
