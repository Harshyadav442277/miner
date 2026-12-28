/**
 * What settles, or says why nothing yet settles, an event that no market and no scoreboard covers: a recorded death, a
 * trial's own registry record, an approval that comes before a launch, a deadline still ahead. Until 2026-12-26 all of
 * these were answered "no prediction market matching this event was found", which says nothing about the event.
 */
import { approvalParts, fdaFactFor } from "./fda";
import { ownerAsk } from "./research-sponsor";
import { trialSentence, type Trial } from "./trial-record";
import { readTrials } from "./trial-search";

const API = "https://www.wikidata.org/w/api.php";
const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const TRIAL_MS = 4_000;

/** "Clint Eastwood died?", "Did X die?", "Is X dead / still alive?" → the person, and whether "yes" means dead. Pure. */
export function lifeAsked(question: string): { person: string; dead: boolean } | null {
  const q = question.trim().replace(/[?.!]+$/, "");
  const name = "((?:[A-Z][\\p{L}.'-]*\\s+){1,4}[A-Z][\\p{L}.'-]*)";
  const m = new RegExp(`^(?:Has\\s+|Did\\s+|Is\\s+)?${name}\\s+(?:has\\s+)?(?:(died|die|dead|passed\\s+away|pass\\s+away|deceased)|((?:still\\s+)?alive))$`, "u").exec(q);
  return m ? { person: m[1]!, dead: Boolean(m[2]) } : null;
}

interface Item { claims?: Record<string, Array<{ rank?: string; mainsnak: { datavalue?: { value?: { id?: string; time?: string } } } }>>; descriptions?: { en?: { value: string } }; sitelinks?: Record<string, unknown> }

export async function lifeStatus(asked: { person: string; dead: boolean }, now = new Date()): Promise<{ yes: boolean; reason: string; source: string; at: string | null } | null> {
  const api = async (p: Record<string, string>): Promise<unknown> => {
    const r = await fetch(`${API}?${new URLSearchParams({ format: "json", ...p })}`, { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(4_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };
  const found = (await api({ action: "wbsearchentities", search: asked.person, language: "en", type: "item", limit: "7" })) as { search?: Array<{ id: string; label?: string }> };
  const ids = (found.search ?? []).filter((x) => x.label?.toLowerCase() === asked.person.toLowerCase()).map((x) => x.id);
  if (!ids.length) return null;
  const got = (await api({ action: "wbgetentities", ids: ids.join("|"), props: "claims|descriptions|sitelinks", languages: "en" })) as { entities?: Record<string, Item> };
  const links = (i: string): number => Object.keys(got.entities?.[i]?.sitelinks ?? {}).length;
  const people = ids.filter((i) => got.entities?.[i]?.claims?.["P31"]?.some((c) => c.mainsnak.datavalue?.value?.id === "Q5")).sort((a, b) => links(b) - links(a));
  // Two people of one name: only one far better known than the next is taken as the one meant.
  if (!people.length || (people[1] && links(people[0]!) < 3 * links(people[1]))) return null;
  const id = people[0]!, item = got.entities![id]!;
  const died = (item.claims?.["P570"] ?? []).find((c) => c.rank !== "deprecated")?.mainsnak.datavalue?.value?.time?.match(/^\+(\d{4})-(\d\d)-(\d\d)/);
  const at = died ? (died[2] === "00" ? died[1]! : died[3] === "00" ? `${died[1]}-${died[2]}` : `${died[1]}-${died[2]}-${died[3]}`) : null;
  if (at && at > now.toISOString().slice(0, 10)) return null;
  const who = `${asked.person}${item.descriptions?.en ? ` (${item.descriptions.en.value})` : ""}`;
  const source = `https://www.wikidata.org/wiki/${id}`;
  const yes = asked.dead === Boolean(at);
  return { yes, source, at, reason: `${yes ? "Yes" : "No"}: ${at ? `${who} died ${at.length === 10 ? "on" : "in"} ${at}, as recorded on Wikidata` : `Wikidata records no date of death for ${who} as of ${now.toISOString().slice(0, 10)}`} (${source}).` };
}

/** "by July 2027", "by March", "by 2027", "before 2028": the deadline as written, when it is still ahead. Pure. */
export function deadlineAhead(question: string, now = new Date()): string | null {
  const m = /\b(?:by|before)\s+(?:the\s+end\s+of\s+)?((?:(january|february|march|april|may|june|july|august|september|october|november|december)\s*)?(?:\d{1,2},?\s+)?(20\d\d)?)\b/i.exec(question);
  if (!m || (!m[2] && !m[3])) return null;
  const month = m[2] ? MONTHS.indexOf(m[2].toLowerCase()) : 11;
  // A rule writes the year once further on: "by September 30? … between June 24, 2025, and September 30, 2025" was read as
  // September 2027 and answered as not yet due (production, 2026-12-28).
  const later = !m[3] && m[2] ? new RegExp(`\\b${m[2]}\\s+(?:\\d{1,2}(?:st|nd|rd|th)?\\s*,?\\s*)?(20\\d\\d)\\b`, "i").exec(question)?.[1] : undefined;
  // A month with no year is the next one to come.
  const year = m[3] ? Number(m[3]) : later ? Number(later) : now.getUTCFullYear() + (month < now.getUTCMonth() ? 1 : 0);
  const end = Date.UTC(year, month + 1, 1);
  return end > now.getTime() ? `${m[2] ? `${m[2][0]!.toUpperCase()}${m[2].slice(1).toLowerCase()} ` : ""}${year}` : null;
}

/** Several studies fit what was named: how many, and where each stands. "No market found" said nothing about them (2026-12-26). Pure. */
export function severalTrials(label: string, total: number, trials: Trial[]): string {
  const by = new Map<string, number>();
  for (const t of trials) by.set(t.status, (by.get(t.status) ?? 0) + 1);
  const counts = total === trials.length ? `: ${[...by].sort((a, b) => b[1] - a[1]).map(([s, n]) => `${n} ${s}`).join(", ")}` : "";
  return `Not settled here: ClinicalTrials.gov lists ${total} studies ${label}${counts}, and the question does not say which one. ` +
    `They include ${trials.slice(0, 3).map((t) => `${t.id} (${t.status})`).join(", ")}; name the NCT number to have one settled.`;
}

/** The registry record of the one trial a question names, by its NCT number or by its owner and subject, or the several that fit. */
async function trialNamed(question: string): Promise<Trial | { several: string; source: string } | null> {
  if (!/\btrials?\b|\bstudy\b|\benroll?\b/i.test(question)) return null;
  const nct = /\bNCT\d{8}\b/i.exec(question)?.[0].toUpperCase();
  const owner = nct ? null : ownerAsk(question);
  const code = /\b(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9-]{4,}\b/.exec(question)?.[0];
  const about = (owner?.about ?? "").replace(/\b(?:trials?|stud(?:y|ies)|advance|conclude|enroll?\w*|start|finish|end|the|system|by|in|patients?|succeed)\b/gi, " ").replace(/\s+/g, " ").trim();
  if (!nct && !(owner && about) && !code) return null;
  const got = await readTrials(nct ? `query.term=${nct}&pageSize=3` : owner && about ? `query.spons=${encodeURIComponent(owner.sponsor)}&query.term=${encodeURIComponent(about)}&pageSize=20`
    : `query.term=${encodeURIComponent(code!)}&pageSize=20`, TRIAL_MS);
  if (got === "unavailable") return null;
  if (!nct && got.total > 1 && got.trials.length > 1) {
    const about2 = owner && about ? `sponsored by or with ${owner.sponsor} for "${about}"` : `naming ${code}`;
    return { several: severalTrials(about2, got.total, got.trials), source: `https://clinicaltrials.gov/search?${owner && about ? `spons=${encodeURIComponent(owner.sponsor)}&term=${encodeURIComponent(about)}` : `term=${encodeURIComponent(code!)}`}` };
  }
  const hits = nct ? got.trials.filter((t) => t.id === nct) : got.total === 1 ? got.trials : [];
  return hits.length === 1 ? hits[0]! : null;
}

/** `open`: the record says only that nothing here settles it yet, so what is already known may still answer. */
export interface EventContext { yes?: true; open?: true; reason: string; source: string; at?: string | null }

/** A record that bears on the event, or null. Only a trial the registry marks completed settles anything. */
export async function eventContext(question: string, now = new Date()): Promise<EventContext | null> {
  const ahead = deadlineAhead(question, now);
  const launch = /\b(?:launch|release|market|introduce)\b/i.test(question) ? question.match(/\b[A-Z]{5,}\b/g)?.find((w) => !/^(?:TRIAL|LAUNCH)$/.test(w)) ?? null : null;
  const [trial, fact] = await Promise.all([trialNamed(question), launch ? fdaFactFor([launch], launch) : null]);
  if (trial && "several" in trial) return { source: trial.source, reason: trial.several };
  if (trial) {
    const source = `https://clinicaltrials.gov/study/${trial.id}`;
    const said = trialSentence(trial, now);
    if (trial.status === "completed" && /\b(?:complet\w*|conclud\w*|finish\w*|end(?:s|ed)?)\b/i.test(question)) return { yes: true, source, at: trial.completion, reason: `Yes: the ${said}` };
    return { source, reason: `Not settled yet: the ${said}` };
  }
  const a = fact ? approvalParts(fact) : null;
  if (a && a.brand.toUpperCase().includes(launch!)) {
    return { open: true, source: a.url, reason: `Not settled here: the FDA approved ${a.brand} by ${a.sponsor} on ${a.date} (${a.application}), and no record read here says whether it has gone on sale.${ahead ? ` The deadline asked, ${ahead}, has not passed.` : ""}` };
  }
  return ahead ? { open: true, source: "the question's own deadline", reason: `Not settled yet: the deadline asked, ${ahead}, has not passed, and no market or record read here settles it earlier.` } : null;
}

/** "Bitcoin Up or Down" names a daily series of markets, not one: any single settlement would be another day's. Pure. */
export function undatedSeries(question: string): boolean {
  return /\bup\s+or\s+down\b/i.test(question) && !/\d|\b(?:today|yesterday|january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(question);
}
