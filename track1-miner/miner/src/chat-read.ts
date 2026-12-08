/**
 * Two readings /chat makes of a message before the model sees it. On production 2026-12-08 a Spanish and a Hindi question were
 * answered in English although the prompt says to reply in the user's language, and a plot was invented for a novel nobody
 * wrote although the prompt says to report no record (G463). Neither is left to the prompt alone.
 */

/** An English word of asking, or a request about languages: the user wrote in English, or says which language they want. */
const ENGLISH = /\b(?:the|what|why|how|who|when|where|which|is|are|does|do|can|translate|mean[st]?|please|explain|write|english|ingl[eé]s|anglais)\b/i;

const SCRIPTS: Array<[RegExp, string]> = [
  [/\p{Script=Devanagari}/u, "Hindi"], [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, "Japanese"], [/\p{Script=Hangul}/u, "Korean"],
  [/\p{Script=Han}/u, "Chinese"], [/\p{Script=Tamil}/u, "Tamil"], [/\p{Script=Telugu}/u, "Telugu"], [/\p{Script=Bengali}/u, "Bengali"],
];

const WORDS: Array<[RegExp, string]> = [
  [/¿|(?<!\p{L})(?:cuál|cómo|dónde|cuándo|quién|por qué)(?!\p{L})/iu, "Spanish"],
  [/(?<!\p{L})(?:quelle?s? (?:est|sont)|pourquoi|comment (?:ça|puis|fonctionne)|où est|est-ce que)(?!\p{L})/iu, "French"],
  [/(?<!\p{L})(?:warum|wieso|welche[rs]? ist|wie (?:viele?|heißt|funktioniert)|was ist (?:der|die|das))(?!\p{L})/iu, "German"],
  [/(?<!\p{L})(?:qual é|por que o|como é que|o que é)(?!\p{L})/iu, "Portuguese"],
];

/** The language of a message written wholly in it, or null when it is English, mixed or unrecognised. */
export function writtenIn(message: string): string | null {
  const s = String(message ?? "").slice(0, 600);
  if (ENGLISH.test(s)) return null;
  return SCRIPTS.find(([re]) => re.test(s))?.[1] ?? WORDS.find(([re]) => re.test(s))?.[1] ?? null;
}

/** The titled work whose contents a message asks for: "summarise the plot of the novel 'X'". The title must be quoted. */
export function titledWork(message: string): { kind: string; title: string } | null {
  const s = String(message ?? "").slice(0, 600);
  if (!/\b(?:plot|summar\w+|synopsis|ending|characters?)\b/i.test(s)) return null;
  const m = s.match(/\b(novel|book|film|movie|play|poem)\s+(?:called\s+|titled\s+)?["“'‘]([^"”’]{4,100}?)["”'’](?!\p{L})/iu);
  return m ? { kind: m[1]!.toLowerCase(), title: m[2]!.trim() } : null;
}

const HEADERS = { "user-agent": "livecert-miner/1.0 (+https://miner-wine.vercel.app)" };

/** True only when Wikidata and Wikipedia both answered and neither names the title. An outage is not an absence. */
export async function unrecorded(title: string): Promise<boolean> {
  const get = async (url: string): Promise<unknown> => {
    const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(2_500) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };
  const t = encodeURIComponent(title);
  const phrase = encodeURIComponent(`"${title.replace(/"/g, " ")}"`);
  try {
    const [items, pages] = await Promise.all([
      get(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&limit=1&search=${t}`),
      get(`https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=1&srsearch=${phrase}`),
    ]);
    return (items as { search?: unknown[] }).search?.length === 0 && (pages as { query?: { search?: unknown[] } }).query?.search?.length === 0;
  } catch {
    return false;
  }
}
