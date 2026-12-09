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
const TIMEOUT_MS = 3_000;

const PRIZES: Array<[RegExp, string, string]> = [
  [/\bphysics\b/i, "Q38104", "Nobel Prize in Physics"],
  [/\bchemistry\b/i, "Q44585", "Nobel Prize in Chemistry"],
  [/\b(?:medicine|physiology|medical)\b/i, "Q80061", "Nobel Prize in Physiology or Medicine"],
  [/\bliterature\b/i, "Q37922", "Nobel Prize in Literature"],
  [/\bpeace\b/i, "Q35637", "Nobel Peace Prize"],
  [/\beconom(?:ics|ic\s+sciences?|y)\b/i, "Q47170", "Nobel Memorial Prize in Economic Sciences"],
];

export interface NobelAsked { item: string; prize: string; year: number | null }

/**
 * Which Nobel prize, and which year, a question asks the winners of ("Who won …", "… laureates"); null for anything else, so
 * "Has Elon Musk won the Nobel Prize in Physics?" is not answered with a list of physicists. Pure.
 */
export function nobelAsked(question: string): NobelAsked | null {
  const q = String(question ?? "");
  if (!/\bnobel\b/i.test(q) || !/^\s*(?:who|which\s+(?:\w+\s+)?(?:person|people|scientists?|writers?|authors?|economists?))\b|\b(?:winners?|laureates?)\b/i.test(q)) return null;
  const hit = PRIZES.filter(([re]) => re.test(q));
  if (hit.length !== 1) return null;
  const year = q.match(/\b(19\d\d|20\d\d)\b/)?.[1];
  return { item: hit[0]![1], prize: hit[0]![2], year: year ? Number(year) : null };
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

export async function nobelLaureates(question: string): Promise<Laureates | null> {
  const asked = nobelAsked(question);
  if (!asked) return null;
  const since = asked.year ?? new Date().getUTCFullYear() - 1;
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
