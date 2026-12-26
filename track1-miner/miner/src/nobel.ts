/**
 * Nobel laureates of a year, from Wikidata (CC0) through its query service.
 *
 * "Who won the 2026 Nobel Prize in Physics?" was answered "On the 2026 Nobel Prize in Physics and a lecture by Francis Halzen."
 * and Chemistry "was awarded to two scientists for their work" (production, 2026-12-09, GAPS G481): the headlines name the prize,
 * not always the laureate, and the Nobel Foundation's API terms could not be read. A prize has one item for all its years, and the
 * winners recorded on it are incomplete (Chemistry: none, 2026-12-09), so each laureate's own "award received" (P166) with its
 * "point in time" (P585) is read instead.
 */

const SPARQL = "https://query.wikidata.org/sparql";
const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";
// A cold query took 2.4 s (2026-12-09); the route's watchdog is 11 s.
const TIMEOUT_MS = 4_000;

const PRIZES: Array<[RegExp, string, string]> = [
  [/\bphysics\b/i, "Q38104", "Nobel Prize in Physics"],
  [/\bchemistry\b/i, "Q44585", "Nobel Prize in Chemistry"],
  [/\b(?:medicine|physiology|medical)\b/i, "Q80061", "Nobel Prize in Physiology or Medicine"],
  [/\bliterature\b/i, "Q37922", "Nobel Prize in Literature"],
  [/\bpeace\b/i, "Q35637", "Nobel Peace Prize"],
  [/\beconom(?:ics|ic\s+sciences?|y)\b/i, "Q47170", "Nobel Memorial Prize in Economic Sciences"],
];

export interface NobelAsked { item: string; prize: string; year: number | null }

/** Questions about laureates that are not "who won it that year": the first, the most, a death, a quote, a nomination, a range. */
const OTHER = /\b(?:first|most|youngest|oldest|only|ever|all|every|died|dies|death|dead|said|says|say|nominat\w*|how\s+many|woman|women|female|countr(?:y|ies)|university|before|after|since|until|between|history)\b/i;
const RECENT = /\b(?:this\s+year(?:['’]s)?|latest|most\s+recent|newest|recent)\b/i;

/**
 * Which Nobel prize, and which year, a question asks the winners of; null for anything else. Only "who won / got / received it"
 * or "winners / laureates", for one prize, in a year named or "this year" / "latest": "Who was the first woman to win the Nobel Prize
 * in Physics?" and "Has Elon Musk won …?" are other questions, and the latest laureates would answer them wrongly. Pure.
 */
export function nobelAsked(question: string, now = new Date()): NobelAsked | null {
  const q = String(question ?? "").replace(/^\s*resolve (?:the )?outcome of (?:the )?(?=.{0,30}\bnobel\b)/i, "Who won the ");
  if (!/\bnobel\b/i.test(q) || OTHER.test(q.replace(/\bmost\s+recent\b/i, ""))) return null;
  if (!/^\s*who\s+(?:won|got|received|was\s+awarded|were\s+awarded|are|is|were|was)\b|\b(?:winners?|laureates?)\b/i.test(q)) return null;
  const hit = PRIZES.filter(([re]) => re.test(q));
  const years = [...new Set(q.match(/\b(?:19|20)\d\d\b/g) ?? [])];
  if (hit.length !== 1 || years.length > 1 || (!years.length && !RECENT.test(q))) return null;
  // "Latest" can refer to last year's award. "This year" must never do so.
  const year = years.length ? Number(years[0]) : /\bthis\s+year\b/i.test(q) ? now.getUTCFullYear() : null;
  return { item: hit[0]![1], prize: hit[0]![2], year };
}

export interface Laureates { prize: string; year: number; names: string[]; urls: string[] }

interface Row { p?: { value?: string }; pLabel?: { value?: string }; t?: { value?: string } }

/** The laureates of the year asked, or of the latest year recorded when none is asked. Null when none is recorded. Pure. */
export function laureatesOf(asked: NobelAsked, rows: Row[]): Laureates | null {
  const read = rows.map((r) => ({ url: r.p?.value ?? "", name: r.pLabel?.value ?? "", year: Number(r.t?.value?.slice(0, 4)) }))
    .filter((r) => r.url && Number.isFinite(r.year));
  const year = asked.year ?? Math.max(...read.map((r) => r.year));
  const of = read.filter((r) => r.year === year);
  // A laureate without a name in any language read would be left out of the list, so the list is not given at all.
  if (!of.length || of.some((r) => !r.name || /^Q\d+$/.test(r.name))) return null;
  const urls = [...new Set(of.map((r) => r.url.replace(/^http:/, "https:")))];
  return { prize: asked.prize, year, names: [...new Set(of.map((r) => r.name))], urls };
}

export async function nobelLaureates(question: string, now = new Date()): Promise<Laureates | null> {
  const asked = nobelAsked(question, now);
  if (!asked) return null;
  const since = asked.year ?? now.getUTCFullYear() - 1;
  const query = `SELECT ?p ?pLabel ?t WHERE { ?p p:P166 ?s. ?s ps:P166 wd:${asked.item}; pq:P585 ?t. ` +
    `FILTER(YEAR(?t) >= ${since}${asked.year ? ` && YEAR(?t) <= ${asked.year}` : ""}) ` +
    `SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,de,fr,es". } }`;
  const r = await fetch(`${SPARQL}?${new URLSearchParams({ query, format: "json" })}`, {
    headers: { accept: "application/sparql-results+json", "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!r.ok) return null;
  const body = (await r.json()) as { results?: { bindings?: Row[] } };
  return laureatesOf(asked, body.results?.bindings ?? []);
}
