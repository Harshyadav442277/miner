/**
 * Names inside a question. The screen read one stretch of a sentence as "the name" and cleared it: "Vladimir Putin currently",
 * "our client Oleg Deripaska", "there any sanction" were all no_match at 0.85 (production, 2026-12-08). These readers split a
 * sentence at the words no name has, so every run left over can be screened as well. screenSanctions uses a run to find a listing
 * or to put the right name on a clearance it already gave, never to clear a request it had not read a name from.
 */
import { PLACE_ROWS } from "./places-data";

/** Words of the question around a name. "of" is not one ("Bank of China"); "and" is, so that two names are screened apart. */
const AROUND = new Set(("a about actually added against all allowed already also am american an and any anymore apply applies applicant are as at " +
  "banned be been being beneficiary birth blacklist blacklisted blocked born british business but buyer by called can check checks " +
  "chinese client company concern concerns contract contractor could counterparty currently customer date deal dealing delisted " +
  "deliver designated designation did dob do does ear employee entity ever european export exporting firm from funds goods " +
  "government had has have he her here his how i if imo in individual iranian is it its june legal legally like list listed " +
  "listing lists look may might money must my name named need new no nor not now number ofac officially ok okay on onboard " +
  "onboarding or organisation organization our partner pay payee paying payment person please really recipient remain remains " +
  "removed russian run safe sale sanction sanctioned sanctioning sanctions screen screening sdn search seller selling send " +
  "sending shall she ship should some status still subject supplier that the their there these they this those to today " +
  "trade transact transfer treasury true u.s uk un under up us usa vendor vessel want wants was we week were what when where " +
  "whether which who why will wire with work working would yet you your").split(" "));

/** Joining words that are part of many listed names, so one of them in a subject does not make it a sentence. */
const JOINERS = new Set(["and", "or", "the", "of", "for"]);

const PLACES = new Set([...PLACE_ROWS.map((r) => r[2].toLowerCase()), "russia", "america", "britain", "cuba", "iran", "syria",
  "north korea", "south korea", "belarus", "venezuela", "myanmar", "crimea", "europe", "london"]);

const ASKING = /[?]|\b(?:sanction(?:s|ed)?|blacklist(?:ed)?|designat(?:ed|ion)|sdn|ofac|please|currently|whether|onboard)\b/i;
const OPENING = /^(?:(?:is|are|has|have|can|could|do|does|should)\s|(?:screen|check|run|search|look\s+up)\s+(?:the|a|an|our|my|this|vessel|customer|client|name)\b)/i;

/** A question or an instruction, not a name. Two words are always a name ("Do Kwon", "SCREEN Holdings"). */
export function asksInSentence(text: string): boolean {
  const t = text.trim();
  return !t.startsWith("{") && t.split(/\s+/).length >= 3 && (ASKING.test(t) || OPENING.test(t));
}

const bare = (w: string): string => w.toLowerCase().replace(/^[.'’-]+|[.'’-]+$/g, "");

/** Does what was read as a name still carry words of the sentence it came from? */
export const carriesSentence = (name: string): boolean => name.split(/\s+/).some((w) => { const b = bare(w); return AROUND.has(b) && !JOINERS.has(b); });

const MOST = 5;

/** The runs of a sentence that could each be a name, in order. A single word must be capitalised (where the text has capitals). */
export function proseNames(text: string): string[] {
  const t = text.slice(0, 500);
  const cased = /\p{Lu}/u.test(t.slice(1));
  const runs: string[][] = [[]];
  const cut = (): void => { if (runs[runs.length - 1]!.length) runs.push([]); };
  for (const raw of t.split(/\s+/)) {
    const possessive = /['’]s[,.;:?!]*$/i.test(raw);
    const word = raw.replace(/['’]s(?=[,.;:?!]*$)/i, "").replace(/^[("“‘']+|[)"”’'?!,;:.]+$/g, "");
    if (!word || AROUND.has(bare(word)) || /^\d+$/.test(word)) { cut(); continue; }
    runs[runs.length - 1]!.push(word);
    if (possessive || /[?!,;:.)]$/.test(raw)) cut();
  }
  const names = runs.map((run) => {
    let r = run.slice(0, 8);
    while (r.length && /^(?:of|for|de|the)$/i.test(r[0]!)) r = r.slice(1);
    while (r.length && /^(?:of|for|de|the)$/i.test(r[r.length - 1]!)) r = r.slice(0, -1);
    return r;
  }).filter((r) => {
    const joined = r.join(" ");
    if (!r.length || PLACES.has(joined.toLowerCase())) return false;
    return r.length > 1 || (joined.length >= 4 && (!cased || /^\p{Lu}/u.test(joined)));
  }).map((r) => r.join(" "));
  return [...new Set(names)].slice(0, MOST);
}

/** The IMO number of a request that names a vessel by number alone. The lists are screened by name, and no IMO number is read. */
export function vesselNumberOnly(text: string): string | null {
  const found = text.match(/\bIMO\b\W{0,3}(?:(?:number|no\.?)\W{0,3})?(\d{7})\b/i);
  if (!found) return null;
  const rest = text.replace(found[0], " ").split(/[^\p{L}\p{N}.]+/u).filter((w) => w && !AROUND.has(bare(w)));
  return rest.length ? null : found[1]!;
}
