/**
 * Names inside a question. The screen read one stretch of a sentence as "the name" and cleared it: "Vladimir Putin currently",
 * "our client Oleg Deripaska", "there any sanction" were all no_match at 0.85 (production, 2026-12-08). These readers split a
 * sentence at the words no name has, so every run left over can be screened as well. screenSanctions uses a run to find a listing
 * or to put the right name on a clearance it already gave, never to clear a request it had not read a name from.
 */
import { PLACE_ROWS } from "./places-data";
import { TITLES } from "./sanctions-names";

/** Words of the question around a name. "of" is not one ("Bank of China"); "and" is, so that two names are screened apart. */
const AROUND = new Set(("a about actually added against all allowed already also am american an and any anymore apply applies applicant are as at " +
  "banned be been being beneficiary birth blacklist blacklisted blocked born british business but buyer by called can check checks " +
  "chinese client company concern concerns contract contractor could counterparty currently customer date deal dealing delisted " +
  "deliver designated designation did dob do does ear employee entity ever european export exporting face faces facing firm from funds goods " +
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

/** "Un" written so is a Korean given name, not the United Nations: "Kim Jong Un" was read as "Kim Jong" and hit someone else. */
const bare = (w: string): string => /^Un\b/.test(w) ? "un-name" : w.toLowerCase().replace(/^[.'’-]+|[.'’-]+$/g, "");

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

/** Names screened from one list. A longer list is not cleared (screenSanctions). */
export const LISTED = 12;

/**
 * The parts of a request written as a list ("A, B and C", "A or B"), each without the question's words at its ends; empty when
 * it is no list. Unlike proseNames it keeps lowercase and short names: "Are Toyota and Honda and gazprombank sanctioned?" and
 * "Toyota, VTB and Honda" were cleared with the listed party never compared (release review, 2026-12-25). Pure.
 */
export function listedNames(text: string): string[] {
  const parts = text.slice(0, 500).split(/\s*[,;\n]\s*|\s+(?:and|or|&)\s+/i);
  if (parts.length < 2) return [];
  const edge = (w: string): boolean => { const b = bare(w.replace(/[?!:()"“”]/g, "")); return !b || AROUND.has(b) || JOINERS.has(b) || /^\d+$/.test(b); };
  const names = parts.map((p) => {
    const w = p.split(/\s+/).filter(Boolean);
    if (/^\d+$/.test(w[0] ?? "")) return ""; // "12 Main Street" is an address
    while (w.length && edge(w[0]!)) w.shift();
    while (w.length && edge(w[w.length - 1]!)) w.pop();
    return w.join(" ").replace(/['’]s$/i, "").replace(/^[("“‘']+|[)"”’'?!.:]+$/g, "");
  }).filter((n) => /\p{L}.*\p{L}/u.test(n) && !PLACES.has(n.toLowerCase()));
  return [...new Map(names.map((n) => [n.toLowerCase(), n])).values()];
}

const PARTS = 6;
const LOOSE = 8;
/** Characters of a request read for names: all a name parameter can hold (screenSanctions reads 500). */
const READ = 500;
/** Joining words a loose reading never starts at ("OF AMERICA"); every other word may start a name ("AL QAIDA"). */
const JOINING = new Set(["of", "and", "the", "for", "to", "in", "on", "at", "by", "with", "&"]);
/** Words that describe the party before its name, read only where case cannot tell them apart: "RUSSIAN OLIGARCH ROMAN ABRAMOVICH". */
const ROLES = new Set(("oligarch oligarchs businessman businesswoman businessmen tycoon billionaire banker financier magnate leader founder ceo " +
  "owner executive politician warlord dictator airline carrier shipowner trader smuggler").split(" "));

/** A part of a request that could be the name. `loose`: a one-case run read without its first words (see nameParts). */
export interface NamePart { name: string; titled: boolean; loose: boolean }

/**
 * The stretches of a request that could be the name, for a request about to be cleared or left unread. A word in front of a
 * listed name ("Russian oligarch Roman Abramovich", "President Lukashenko", "KYC check: Viktor Vekselberg") made the matcher
 * clear it (production, 2026-12-09). In text that has capitals, a lowercase word of four or more letters is not a word of the
 * name; a shorter one is ("bin", "de", "of"), unless it is a word of the question, and so is a hyphenated one ("al-Baghdadi").
 * A title, a number, a possessive and punctuation end a stretch too. `titled`: one word follows a title or a describing word
 * ("president Lukashenko", "state bank Sberbank"), so it is the name.
 * Text in one case ("PAYMENT TO ACME TRADING DERIPASKA OLEG") cannot tell a name from the words before it. A role word there
 * does not end the run (a listed name may contain one: "OCEAN CARRIER LINES"); the run is kept whole and the words after the
 * role are read as well. A run of three or more words in one case, wherever it sits ("Please check PAYMENT TO OLEG DERIPASKA"), or
 * of four or more capitalised words, is also read without its first words, as `loose` parts: shortest first, so a cap never drops
 * the two- and three-word tails where a name sits, and never starting at a joining word ("OF AMERICA"); "AL QAIDA" is read.
 * `dropped`: a cap left readings unscreened, so the request must not be cleared. screenSanctions decides what a loose
 * hit may say (security review, 2026-12-09). Pure.
 */
export function nameParts(text: string): { parts: NamePart[]; dropped: boolean } {
  const t = text.slice(0, READ);
  const cased = /\p{Lu}/u.test(t) && /\p{Ll}/u.test(t);
  const sentence = asksInSentence(t);
  const runs: { words: string[]; titled: boolean; roles: number[]; joined?: boolean }[] = [];
  let words: string[] = [];
  let roles: number[] = [];
  let titled = false;
  let start = true;
  const close = (): void => { if (words.length) runs.push({ words, titled, roles }); words = []; roles = []; titled = false; };
  for (const raw of t.split(/\s+/)) {
    if (/^[(\["“‘']/.test(raw)) close();
    const word = raw.replace(/['’]s(?=[^\p{L}\p{N}]*$)/iu, "").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    const b = word === "Un" ? "un-name" : word.toLowerCase();
    const title = TITLES.has(b);
    const lower = /^\p{Ll}/u.test(word) && !word.includes("-");
    const describes = cased && lower && word.length >= 4;
    const around = cased ? (lower && (word.length >= 4 || AROUND.has(b))) || (start && sentence && AROUND.has(b)) : AROUND.has(b);
    if (!word || title || around || /^\d/.test(word)) {
      close();
      titled = title || describes;
    } else {
      if (ROLES.has(b)) roles.push(words.length);
      words.push(word);
    }
    start = /[.?!:]$/.test(raw);
    if (/['’]s[^\p{L}\p{N}]*$/iu.test(raw) || /[,;:?!.)\]”"]$/.test(raw)) close();
  }
  close();
  // "al-Assad" starts in lower case and is a surname: dropped as a particle, it cleared "Bashar al-Assad (Syria)" (2026-12-26).
  const particle = (w: string): boolean => cased && /^\p{Ll}/u.test(w) && !/\p{Lu}/u.test(w);
  for (const r of runs) {
    while (r.words.length && particle(r.words[0]!)) {
      if (JOINING.has(r.words.shift()!.toLowerCase())) r.joined = true;
      r.roles = r.roles.map((i) => i - 1);
    }
    while (r.words.length && particle(r.words[r.words.length - 1]!)) r.words.pop();
  }
  const usable = (w: string[]): boolean => w.length > 0 && !PLACES.has(w.join(" ").toLowerCase()) && (w.length > 1 || w[0]!.length >= 4);
  const kept = runs.filter((r) => usable(r.words));
  const tail = (w: string[]): string[] => { const out = [...w]; while (out.length && particle(out[0]!)) out.shift(); return out; };
  const firm = kept.flatMap((r) => [
    { name: r.words.join(" "), titled: r.titled && r.words.length === 1, loose: false },
    ...r.roles.map((i) => tail(r.words.slice(i + 1))).filter(usable).map((w) => ({ name: w.join(" "), titled: w.length === 1, loose: false })),
  ]);
  const oneCase = (w: string[]): boolean => w.every((x) => !/\p{Ll}/u.test(x)) || w.every((x) => !/\p{Lu}/u.test(x));
  // The capitalised words that end a run: "CEO of Rosneft Igor Sechin" ends in "Rosneft Igor Sechin", an organisation before the
  // person, and was cleared, on production too (2026-12-10). Three or more such words after a joining or role word ("of", "CEO")
  // are read without their first words; after a name particle ("Mohammed bin Salman Al Saud") they are not: "Al Saud" is no name.
  const capsTail = (w: string[]): string[] => { let i = w.length; while (i > 0 && /^\p{Lu}/u.test(w[i - 1]!)) i--; return w.slice(i); };
  // `joined`: the run began with a joining word that was dropped ("the chairman of Rosneft Igor Sechin").
  const looseRun = (w: string[], joined = false): string[] => {
    if (oneCase(w)) return w;
    const t = capsTail(w);
    if (t.length === w.length) return w.length >= 4 || joined ? w : [];
    const before = w[w.length - t.length - 1]!.toLowerCase();
    return JOINING.has(before) || ROLES.has(before) ? t : [];
  };
  const loose = kept.map((r) => looseRun(r.words, r.joined)).filter((w) => w.length >= 3)
    .flatMap((w) => w.slice(1, -1).map((_, i) => w.slice(i + 1)))
    .filter((w) => !JOINING.has(w[0]!.toLowerCase())).sort((a, b) => a.length - b.length)
    .map((w) => ({ name: w.join(" "), titled: false, loose: true }));
  const out = new Map<string, NamePart>();
  for (const p of [...firm.slice(0, PARTS), ...loose.slice(0, LOOSE)]) if (!out.has(p.name.toLowerCase())) out.set(p.name.toLowerCase(), p);
  return { parts: [...out.values()], dropped: text.trim().length > READ || firm.length > PARTS || loose.length > LOOSE };
}

/**
 * The name in a `name` value that carries more than a name: request wording ("Screen Rosneft against the UK list"), a birth date
 * ("Viktor Bout, DOB 1967"), a bracketed note ("Bashar al-Assad (Syria)") or a description after a comma ("Kim Jong Un, DPRK
 * leader"). Null when nothing is set aside. It is screened beside the whole text, never instead of it. Pure.
 */
export function describedName(text: string): string | null {
  const t = text.slice(0, READ).trim();
  if (t.startsWith("{")) return null;
  let n = t.replace(/^(?:please\s+)?(?:screen|check|search|look\s+up|run|verify)\s+(?:the\s+name\s+)?(?=\S+)/i, (m) => (/\s(?:against|on|in)\s/i.test(t) ? "" : m));
  if (n !== t) n = n.replace(/\s+(?:against|on|in)\s+(?:the\s+|all\s+|any\s+)?(?:[\p{L}.-]+\s+){0,6}?(?:sanctions?|lists?|SDN|OFAC)\b.*$/iu, "");
  n = n.replace(/\s*[,;(]?\s*\b(?:DOB|D\.O\.B\.?|born|date\s+of\s+birth)\b.*$/i, "");
  n = n.replace(/\s*\([^()]*\)\s*$/, "");
  // After a comma, a lower-case word of four letters or more describes the party; "Ivanov, Sergey" has none.
  n = n.replace(/,\s*(?:[^,]*\s)?\p{Ll}{4,}\b[^,]*$/u, "");
  n = n.replace(/^["“‘']+|["”’',;:\s]+$/g, "").trim();
  return n && n !== t && /\p{L}{2}/u.test(n) ? n : null;
}

/**
 * Is `text` one name written in capitals and lower case ("Northstar Capital Holdings Ltd"), with none of a question's words, no
 * title and no role before its last words `part`? Then those words are not a name of their own. Pure.
 */
export function isWholeName(text: string, part: string): boolean {
  const t = text.trim();
  if (!t.endsWith(part) || /[:;,()"“”?!\n]/.test(t) || !/\p{Ll}/u.test(t)) return false;
  const before = t.slice(0, -part.length).trim().split(/\s+/);
  return before.every((w) => /^\p{Lu}[\p{L}\p{N}&.'’-]*$/u.test(w) && !AROUND.has(bare(w)) && !ROLES.has(w.toLowerCase()) && !TITLES.has(w.toLowerCase()));
}

/** The IMO number of a request that names a vessel by number alone. The lists are screened by name, and no IMO number is read. */
export function vesselNumberOnly(text: string): string | null {
  const found = text.match(/\bIMO\b\W{0,3}(?:(?:number|no\.?)\W{0,3})?(\d{7})\b/i);
  if (!found) return null;
  const rest = text.replace(found[0], " ").split(/[^\p{L}\p{N}.]+/u).filter((w) => w && !AROUND.has(bare(w)));
  return rest.length ? null : found[1]!;
}

/** A company's legal form at the end of its name. */
const LEGAL_END = /(?:^|\s)(?:ltd|limited|inc|incorporated|llc|llp|plc|corp|corporation|company|gmbh|ag|kg|se|ab|oyj?|a\/?s|s\.?a|n\.?v|b\.?v|s\.?p\.?a|pjsc|p?jsc|ooo|oao|pao|zao|pte|bhd)\.?$/i;

/**
 * Do the names of `text` stand for several parties, not for one firm called "Smith and Jones"? Yes when a legal form ends a name
 * before the last one, or when the question beside them speaks of more than one party. Pure.
 */
export function severalParties(names: string[], question: string): boolean {
  if (names.length < 2) return false;
  return names.slice(0, -1).some((n) => n.includes(" ") && LEGAL_END.test(n))
    || /\b(?:both|each|either|neither|(?:which|any|all|one|none|some)\s+of\s+(?:them|these|those|the\s+(?:two|three|parties|companies)))\b/i.test(question);
}
