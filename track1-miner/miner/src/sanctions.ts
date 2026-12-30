/**
 * SANCTIONS_SCREENING_MATCH: is this person, company or wallet on a sanctions
 * list, including near-matches on spelling or transliteration?
 *
 * Every name and alias on the OFAC SDN, OFAC Consolidated (non-SDN) and UN
 * Security Council lists, and on the UK Sanctions List and EU financial sanctions
 * list when the prebuilt index carries them (sanctions-lists.ts), is scored against the subject with Jaro-Winkler per
 * word, so word order, a missing middle name and a transliterated spelling
 * ("Petrof" for "Petrov") still score high. A birth year in the question is
 * checked against the listed ones. The answer names every list screened and
 * its edition, and the lists that were not.
 */
import { carrying, otherText, type OtherParty } from "./sanctions-answer";
import { askedName, asksFuture } from "./sanctions-asked";
import { CORE_LISTS, OPTIONAL_LISTS, sanctionsLists, type Edition, type ListedParty, type ListName, type SanctionsLists } from "./sanctions-lists";
import { DESCRIPTORS, editDistance, hasInvisible, nameTokens, stripInvisible, TITLES } from "./sanctions-names";
import { distinctive, longerNames, sharedNames } from "./sanctions-beside";
import { hasOtherScript, nativeHits } from "./sanctions-native";
import { closeWords, cutShort, numbersDiffer, soundsAlike, spelledAlike, telling, withoutShipPrefix, withoutStateForm, wordIndexOf } from "./sanctions-words";
import { asksInSentence, carriesSentence, describedName, isWholeName, nameParts, proseNames, severalParties, vesselNumberOnly, LISTED, listedNames } from "./sanctions-prose";

export { nameTokens };

export const MATCH = 0.95;
// "Ivan Petrov" reached 0.887 against "IVANOV, Victor Petrovich" through the
// prefix bonus; 0.90 keeps it out and keeps "Viktor But" for Bout (0.914).
const POSSIBLE = 0.9;
// 8 refused listed names of nine words or more as "too long" (an exact IRGC unit name returned unknown, eval 2026-12-05).
const MAX_WORDS = 24;
const SHORT: Partial<Record<ListName, string>> = { "UK Sanctions List": "UK", "EU Financial Sanctions Consolidated List": "EU" };

export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  // Most comparisons are short words. Two bit sets track the same matched
  // positions without allocating two arrays for each word in each alias.
  if (a.length <= 32 && b.length <= 32) {
    let left = 0, right = 0, count = 0;
    for (let i = 0; i < a.length; i++) {
      const end = Math.min(b.length, i + range + 1);
      for (let j = Math.max(0, i - range); j < end; j++) {
        if ((right & (1 << j)) || a[i] !== b[j]) continue;
        left |= 1 << i;
        right |= 1 << j;
        count++;
        break;
      }
    }
    if (!count) return 0;
    let differences = 0;
    while (left) {
      const i = 31 - Math.clz32(left & -left);
      const j = 31 - Math.clz32(right & -right);
      if (a[i] !== b[j]) differences++;
      left &= left - 1;
      right &= right - 1;
    }
    return winklerScore(a, b, count, differences);
  }
  const am = new Array<boolean>(a.length).fill(false);
  const bm = new Array<boolean>(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - range); j < Math.min(b.length, i + range + 1); j++) {
      if (bm[j] || a[i] !== b[j]) continue;
      am[i] = bm[j] = true;
      matches++;
      break;
    }
  }
  if (!matches) return 0;
  let t = 0;
  for (let i = 0, k = 0; i < a.length; i++) {
    if (!am[i]) continue;
    while (!bm[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  return winklerScore(a, b, matches, t);
}

function winklerScore(a: string, b: string, matches: number, t: number): number {
  const jaro = (matches / a.length + matches / b.length + (matches - t / 2) / matches) / 3;
  let prefix = 0;
  while (prefix < 4 && a[prefix] === b[prefix]) prefix++;
  return jaro + prefix * 0.1 * (1 - jaro);
}

/**
 * How closely a listed name matches the subject, 0–1. Every subject word must
 * find a close listed word; a listed name with extra words (a patronymic, a
 * middle name) scores a little lower, and a one-word subject cannot reach a
 * possible match against a longer name on its own.
 *
 * `screening` adds two rules for sanctions (GAPS G258), off for registry and
 * EDGAR lookups:
 * - a descriptor the caller added ("Grinex Exchange" for GRINEX) may match
 *   nothing, and the score then stays below a match;
 * - a name that decides on two words needs both spelled nearly the same, not only alike at the start (sanctions-words.ts);
 * - a name that decides on one word, beside descriptors or alone, is a match only if it spells that word
 *   near-exactly. One letter off in a word of 5–6 letters ("Hamaz") stays a
 *   possible match for review; anything looser, or a word of 4 letters or
 *   fewer, is not a hit, so Tesla is not TELA and Atlassian is not ATLAS.
 */

/** The words after any leading titles, or null when there is no title or fewer than two words would remain. Pure. */
export function stripTitles(tokens: string[]): string[] | null {
  let i = 0;
  while (i < tokens.length && TITLES.has(tokens[i]!)) i++;
  return i > 0 && tokens.length - i >= 2 ? tokens.slice(i) : null;
}

/** Search steps spent on the current screening; screenParties and wordHits start it again. */
let stepsSpent = 0;
/** Start a screening with a fresh search budget (screenParties does; tests that call nameScore directly may too). */
export const resetScoreBudget = (): void => { stepsSpent = 0; };
const STEP_LIMIT = 400_000;

/** How well a listed word answers a subject word, 0 when it does not. */
function wordValue(s: string, l: string): number {
  const v = s.length === 1 ? (l.startsWith(s) ? 0.9 : 0) : numbersDiffer(s, l) ? 0 : jaroWinkler(s, l);
  return v >= 0.85 ? v : 0;
}
const closeOnScreen = (s: string, l: string): boolean => wordValue(s, l) > 0;

export function nameScore(subject: string[], listed: string[], screening = false): number {
  if (!subject.length || !listed.length) return 0;
  // Each subject word may match a listed word of 0.85 or better, and each listed word answers one subject word:
  // "Johnson & Johnson" was a score-1 match for "ANDRE, Johnson". Which listed word each takes is searched exhaustively
  // (a greedy pass let an early word take the one a later word needed, and a listing became a clearance).
  // A word that matches nothing ends the name (as it always did, so most parties cost one word), unless it is a descriptor
  // the caller added.
  const cand: [number, number][][] = [];
  for (const s of subject) {
    const c: [number, number][] = [];
    listed.forEach((l, at) => {
      const v = wordValue(s, l);
      if (v) c.push([at, v]);
    });
    if (!c.length && !(screening && DESCRIPTORS.has(s))) return 0;
    cand.push(c.sort((x, y) => y[1] - x[1]));
  }
  let best = 0;
  // The search is bounded per call and per screening (a request is ~200,000 calls), so a subject built to tangle it costs
  // a fixed amount; past the bound the loose score, held below a match, answers.
  const start = Math.min(2_000, Math.max(0, STEP_LIMIT - stepsSpent));
  let budget = start;
  const pairs: [string, string][] = [];
  const finish = (sum: number, used: number, skipped: number): void => {
    if (!used) return;
    let score = (sum / used) * (0.85 + 0.15 * Math.min(1, used / listed.length));
    if (used === 1 && listed.length > 1) score = Math.min(score, 0.85);
    if (screening) {
      // "Alibaba Group" shares "Group" with ALIADA GROUP, and one word decides it as it does for a one-word name.
      const deciding = pairs.filter(([s]) => telling(s));
      if (used === 1) score = Math.min(score, oneWordCap(...pairs[0]!));
      else if (deciding.length === 1) score = Math.min(score, Math.max(oneWordCap(...deciding[0]!), soundsAlike(...deciding[0]!) ? 0.94 : 0.85));
      if (used <= 2 && !pairs.every(([s, l]) => s.length === 1 || spelledAlike(s, l) || cutShort(s, l))) score = Math.min(score, 0.85);
      if (skipped) score = Math.min(score, 0.94);
    }
    best = Math.max(best, score);
  };
  const taken = new Set<number>();
  const go = (i: number, sum: number, used: number, skipped: number): void => {
    if (budget-- <= 0) return;
    if (i === subject.length) { finish(sum, used, skipped); return; }
    const s = subject[i]!;
    let free = false;
    for (const [at, v] of cand[i]!) {
      if (taken.has(at)) continue;
      free = true;
      taken.add(at);
      pairs.push([s, listed[at]!]);
      go(i + 1, sum + v, used + 1, skipped);
      pairs.pop();
      taken.delete(at);
    }
    if (!free && screening && DESCRIPTORS.has(s) && subject.length - skipped > 1) go(i + 1, sum, used, skipped + 1);
  };
  go(0, 0, 0, 0);
  stepsSpent += start - Math.max(0, budget);
  // A name too tangled to search is never cleared by running out of budget. Every word has a candidate here (a word without
  // one returned 0 above), so the party is held at the top of the possible-match range for review: fail closed.
  if (budget <= 0) return Math.max(best, MATCH - 0.01);
  return best;
}

/**
 * A one-word subject that is a whole name word of listed individuals (a surname: "Deripaska"). It cannot reach a possible match
 * through the scores (one word against a longer name stays below POSSIBLE), so it used to be cleared. Up to PERSON_WORD_MAX
 * listed people of one list carry it: a distinctive word, a possible match to review. More (`common`): a common name word, left
 * to the old answer (a limitation, GAPS: "Ivanov" alone is still no_match). Pure given the lists.
 */
const PERSON_WORD_MAX = 4;
const PERSON_WORD_LENGTH = 4;
let personIndex: { lists: SanctionsLists; byWord: Map<string, Map<string, ListedParty[]>> } | null = null;
export function personWord(subject: Subject, lists: SanctionsLists): { word: string; parties: ListedParty[]; common: boolean } | null {
  const words = nameTokens(subject.name);
  const w = words[0];
  if (words.length !== 1 || !w || w.length < PERSON_WORD_LENGTH || DESCRIPTORS.has(w) || subject.kind === "entity") return null;
  if (personIndex?.lists !== lists) {
    const byWord = new Map<string, Map<string, ListedParty[]>>();
    const ix = wordIndexOf(lists);
    lists.parties.forEach((p, i) => {
      if (p.type !== "individual") return;
      for (const t of new Set(ix.names[i]!.flat())) {
        const perList = byWord.get(t) ?? new Map<string, ListedParty[]>();
        const same = perList.get(p.list);
        if (same) same.push(p); else perList.set(p.list, [p]);
        byWord.set(t, perList);
      }
    });
    personIndex = { lists, byWord };
  }
  const perList = personIndex.byWord.get(w);
  if (!perList) return null;
  const most = Math.max(...[...perList.values()].map((a) => a.length));
  return { word: w, parties: [...perList.values()].flat(), common: most > PERSON_WORD_MAX };
}

/** The highest score a name deciding on one word can reach (see nameScore). */
function oneWordCap(a: string, b: string): number {
  if (a === b) return 1;
  const shorter = Math.min(a.length, b.length);
  const d = editDistance(a, b);
  if ((shorter >= 7 && d <= 1) || (shorter >= 8 && d <= 2)) return 1;
  return shorter >= 5 && d <= 1 ? 0.94 : 0.85;
}

export interface Subject {
  name: string; dob_year: number | null; kind: "individual" | "entity" | null; wallet: string | null;
  /** What the name alone suggests (a title, a legal form). Soft: it caps a mismatched hit below MATCH, it never skips one. */
  softKind?: "individual" | "entity" | null;
  /** A record naming more than one party: a listed wallet in it is still a match, and nothing else is cleared. */
  ambiguous?: boolean;
}

/** Every long alphanumeric token of the input: each is looked up among the listed addresses, whatever its chain. */
export function walletTokens(question: string, nameParam = ""): string[] {
  const long = /(?<![A-Za-z0-9])[A-Za-z0-9]{20,100}(?![A-Za-z0-9])/g;
  const texts = [stripInvisible(String(nameParam ?? "").slice(0, 500)), stripInvisible(String(question ?? "").slice(0, 5_000))];
  return [...new Set(texts.flatMap((t) => [...t.matchAll(long)].map((m) => m[0])))];
}

const B58 = "[1-9A-HJ-NP-Za-km-z]";
/**
 * Address formats OFAC's SDN file carries (counted on 2026-12-06: ETH/ETC/USDT/USDC/ARB/BSC 0x, XBT legacy and bech32, TRX/USDT
 * T..., XMR, SOL, LTC, XRP, ZEC, DASH, DOGE, BCH, BNB, BTG, XVG). A hit never depends on this pattern: every long token is
 * also looked up among the listed addresses (listedWallet). The pattern only decides that a clean-looking address is a wallet
 * to be cleared as a wallet, not read as a name.
 */
const WALLET = new RegExp(
  `(?<![A-Za-z0-9])(0x[a-fA-F0-9]{40}|bc1[a-z0-9]{25,60}|ltc1[a-z0-9]{25,60}|bnb1[a-z0-9]{38}|q[a-z0-9]{41}|` +
  `BC1[A-Z0-9]{25,60}|LTC1[A-Z0-9]{25,60}|BNB1[A-Z0-9]{38}|Q[A-Z0-9]{41}|` +
  `[48][0-9AB]${B58}{93}|r${B58}{24,34}|T${B58}{33}|t[13]${B58}{33}|X${B58}{33}|D${B58}{33}|[LM]${B58}{26,33}|[13]${B58}{25,34})(?![A-Za-z0-9])`);

/** A base58 string of Solana's length: a wallet only with a word like "wallet" beside it, or when it is the whole name. */
const GENERIC_WALLET = new RegExp(`(?<![A-Za-z0-9])(${B58}{32,44})(?![A-Za-z0-9])`);
const WALLET_WORD = /\b(?:wallet|address|addr|pubkey|solana|sol|account)\b/i;
const mixed = (t: string): boolean => /\d/.test(t) && /[A-Za-z]/.test(t);

/**
 * The subject of an input that is wholly one JSON object, whose first quoted string is a key ("name" was screened as a person).
 * Null when it is not such an object: text around a record is screened as typed, so a record placed beside a listed name cannot
 * replace it (security review 2026-12-07). The name is empty when the record has no one name field. It is also `ambiguous`, and
 * then nothing in it is cleared, when it has several: a repeated or nested name key counts (JSON.parse keeps the last), as does
 * a key spelled with \u escapes or a name that is not text.
 */
function recordName(input: string): { name: string; ambiguous: boolean } | null {
  let o: unknown;
  try { o = JSON.parse(input.trim()); } catch { return null; }
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const names = Object.entries(o).filter(([k]) => /^(?:full_?name|name|entity|subject|company|person)$/i.test(k)).map(([, v]) => v);
  const written = input.match(/"(?:full_?name|name|entity|subject|company|person)"\s*:/gi)?.length ?? 0;
  const escapedKey = /\\u[0-9a-f]{4}[^"\\]*(?:\\.[^"\\]*)*"\s*:/i.test(input);
  const ambiguous = written > 1 || names.length > 1 || escapedKey || (names.length === 1 && typeof names[0] !== "string");
  return { name: !ambiguous && typeof names[0] === "string" ? names[0].trim() : "", ambiguous };
}

/** What to screen, read from the declared name and the question. */
export function screeningSubject(question: string, nameParam = "", whole = false): Subject {
  // The name patterns backtrack, so they read the first 500 characters. The
  // wallet pattern is linear and reads further, so a wallet late in a long
  // question is still screened as a wallet.
  const full = String(question ?? "").slice(0, 5_000);
  const q = full.slice(0, 500);
  nameParam = String(nameParam ?? "").slice(0, 500);
  // An address read with an invisible character pasted into it is that address: a listed one must never be cleared as a name.
  const cleanFull = stripInvisible(full);
  const cleanName = stripInvisible(nameParam);
  const generic = (): string | null => {
    const whole = cleanName.trim().match(GENERIC_WALLET)?.[1];
    if (whole && whole === cleanName.trim() && mixed(whole)) return whole;
    const near = WALLET_WORD.test(`${cleanName} ${cleanFull}`) ? (cleanName.match(GENERIC_WALLET) ?? cleanFull.match(GENERIC_WALLET))?.[1] : undefined;
    return near && mixed(near) ? near : null;
  };
  const wallet = (cleanName.match(WALLET) ?? cleanFull.match(WALLET))?.[1] ?? generic();
  // A quote opens and closes outside a word: the apostrophes of "Russia's Sberbank on Treasury's list" quote nothing.
  const quoted = q.match(/(?<![\p{L}\p{N}])['"‘“]((?:[^'"‘’“”]|(?<=\p{L})['’](?=\p{L})){3,120})['"’”](?![\p{L}\p{N}])/u)?.[1] ?? "";
  const record = recordName(nameParam.trim() || full);
  let name = record ? record.name : nameParam.trim() || quoted.split(",")[0]!.trim();
  // A record that names no one party is not then guessed at from the words around it.
  if (!name && record === null) {
    const m =
      q.match(/\b(?:screen|check|search|look\s+up|run)\s+(?:the\s+)?(?:name\s+|person\s+|company\s+|entity\s+|individual\s+)?(.+?)\s+(?:against|on|in|through|for)\b/i) ??
      q.match(/\b(?:is|are|was|does)\s+(.+?)\s+(?:on|in|listed|sanctioned|subject\s+to|designated|appear)\b/i) ??
      q.match(/\bwhether\s+(.+?)\s+(?:is|appears|has\s+been)\b/i) ??
      q.match(/\bscreen\s+(?:the\s+)?(?:name\s+|person\s+|company\s+|entity\s+)?(.+?)\s*(?:[?.!]|$)/i);
    name = (m?.[1] ?? "").replace(/^(?:the|a|an)\s+/i, "").replace(/,.*$/, "").trim();
  }
  // Only the wallet, and the words that introduce it, leave the name: "Igor Sechin, wallet 1A1z..." is still a name to screen
  // (security review 2026-12-06: blanking the whole field cleared the listed name).
  // The wallet is screened as a wallet on its own (walletTokens, listedWallet); the name is screened as typed, minus every word that
  // is an address-sized token: 20 or more letters and digits with a digit in them, judged after folding and without invisible
  // characters. Nothing here depends on how the wallet is written, so the two readings cannot differ. Such a word is no name word
  // (a name matcher ends the name at a word it cannot find), and the rest of the name keeps its own invisible characters, so that
  // both of their readings are still scored.
  // A word with a hyphen, underscore, dot or other punctuation in it is not an address ("S3chin-Ig0r-..." is a name): the whole
  // reading below screens it as typed anyway.
  const addressSized = (w: string): boolean => {
    const t = stripInvisible(w);
    return /^[\p{L}\p{N}\p{M}]+$/u.test(t) && t.replace(/\p{M}/gu, "").length >= 20 && /\d/.test(t);
  };
  // `whole`: the name exactly as read from the request, nothing removed; screenSanctions screens both readings and keeps the stricter.
  if (name && !whole) {
    name = name.split(/\s+/).filter((w) => !addressSized(w)).join(" ");
    // The words that introduce a wallet leave only when one is there: "Bank for International Settlements" keeps its "for".
    if (wallet) name = name.replace(/\b(?:wallet|address|addr|account|pubkey|and|with|plus|for|crypto|bitcoin|ethereum)\b/gi, " ").replace(/[,;:()]+/g, " ");
    name = name.replace(/\s+/g, " ").trim();
  }
  // The name parameter may carry the birth date ("Viktor Bout, DOB 1990"), and the day may stand before the year.
  const dob = (`${nameParam}\n${q}`.match(/\b(?:DOB|born|date\s+of\s+birth)[^\n]{0,25}?\b((?:19|20)\d{2})\b/i) ?? quoted.match(/\b((?:19|20)\d{2})\b/))?.[1];
  const kind = /\b(?:person|individual|man|woman|mr|mrs|ms|national|citizen)\b/i.test(q) ? "individual"
    : /\b(?:company|entity|corporation|firm|bank|organi[sz]ation|ltd|llc|inc|vessel)\b/i.test(q) ? "entity" : null;
  return { name, dob_year: dob ? Number(dob) : null, kind, wallet, ...(record?.ambiguous ? { ambiguous: true } : {}),
    ...(kind ? {} : (s => (s ? { softKind: s } : {}))(kindOfName(name))) };
}

/**
 * What the name itself says it is, for a caller who sends only `name` (the engine does): a title before it is a person,
 * a legal form after it is a company. "Mr. Smith" was called a match, score 1, for LLC SMITH (review, 2026-12-04).
 */
export function kindOfName(name: string): Subject["kind"] {
  const n = name.trim();
  if (/^(?:mr|mrs|ms|miss|mx|dr|prof|sir|madam)\b\.?\s+\S/i.test(n)) return "individual";
  if (/\b(?:ltd|llc|inc|corp|corporation|gmbh|plc|limited|company|pjsc|jsc|ooo|oao|zao)\.?$/i.test(n)) return "entity";
  return null;
}

export interface Match {
  list: string; id: string; name: string; matched_name: string; type: string; programs: string[];
  score: number; dob_years: number[]; dob_check: "agrees" | "differs" | "not_given" | "not_listed";
  nationalities: string[]; listed_on: string | null; url: string | null;
  /** The entry holds the one-word name inside a longer one; shown for review beside a match on another list. */
  inside_longer_name?: true;
  /** The entry shares another full name with the party that matched (see `sharedNames`), so it is that party on this list. */
  shared_name?: true;
}

export interface SanctionsResult {
  /** The other names a question joined to the one reported. */
  /** Set when the question asked what will happen, which no list says. */
  future?: string;
  also_screened?: OtherParty[];
  requested_lists?: ListName[];
  missing_requested_lists?: ListName[];
  subject: string | null;
  subject_type: string | null;
  dob_year: number | null;
  verdict: "match" | "possible_match" | "no_match" | "unknown";
  confidence: number;
  reason: string;
  error?: string;
  matches: Match[];
  closest: Match | null;
  lists_checked: Edition[];
  lists_not_checked: string[];
}

/** One spelling for a given name's usual transliterations. Pure. */
export function givenName(token: string): string {
  return GIVEN_FORMS.find(([re]) => re.test(token))?.[1] ?? token;
}
const GIVEN_FORMS: Array<[RegExp, string]> = [
  [/^(?:alexander|alexandr|aleksandr|aleksander|alyaksandr|aliaksandr|oleksandr)$/, "alexander"],
  [/^(?:viktor|victor|viktar)$/, "viktor"],
  [/^(?:dmitry|dmitri|dmitriy|dzmitry|dmytro)$/, "dmitry"],
  [/^(?:sergey|sergei|serguei|siarhei|syarhey|serhiy)$/, "sergey"],
  [/^(?:yuri|yuriy|yury|iurii)$/, "yuri"],
  [/^(?:mohammed|muhammad|mohammad|mohamed|muhammed)$/, "muhammad"],
];

/** The scored candidates, best first. Pure given the lists. */
export function screenParties(subject: Subject, lists: SanctionsLists): Match[] {
  stepsSpent = 0;
  const ix = wordIndexOf(lists);
  // A word mixing scripts is read by sound and by shape, and the better
  // reading counts, so a balanced mix of look-alike letters cannot pick the
  // reading that misses. screenSanctions refuses a subject over MAX_WORDS;
  // the cap here only bounds direct callers.
  const readings = hasInvisible(subject.name) ? [false, true] : [false];
  const texts = [subject.name, withoutShipPrefix(subject.name), withoutStateForm(subject.name)].filter((t): t is string => t !== null);
  const wants = [...new Map((["auto", "phonetic", "lookalike"] as const).flatMap((f) => readings.flatMap((gap) => texts.map((text) => {
    const t = nameTokens(text, f, gap).slice(0, MAX_WORDS);
    return [t.join(" "), t] as const;
  }))).flatMap(([k, t]) => { const bare = stripTitles(t); return bare ? [[k, t] as const, [bare.join(" "), bare] as const] : [[k, t] as const]; })).values()];
  // Which listed words can answer each word of a reading; a name without one for every word but a descriptor scores 0 below, so
  // only the names left are scored.
  const needed = wants.map((want) => want.filter((w) => !DESCRIPTORS.has(w)).map((w) => closeWords(ix, w, closeOnScreen)));
  const out: Match[] = [];
  lists.parties.forEach((p: ListedParty, i) => {
    if (subject.kind === "individual" && p.type !== "individual") return;
    if (subject.kind === "entity" && p.type === "individual") return;
    const crossType = subject.softKind != null && p.type !== subject.softKind && (subject.softKind === "individual" || p.type === "individual");
    let score = 0;
    let matched = p.name;
    ix.ids[i]!.forEach((ids, k) => {
      wants.forEach((want, w) => {
        if (!needed[w]!.every((close) => ids.some((id) => close[id] === 1))) return;
        const v = nameScore(want, ix.names[i]![k]!, true);
        if (v > score) { score = v; matched = k === 0 ? p.name : p.aliases[k - 1]!; }
      });
    });
    for (const { k, tokens } of ix.stateForms.get(i) ?? []) {
      for (const want of wants) {
        const v = nameScore(want, tokens, true);
        if (v > score) { score = v; matched = k === 0 ? p.name : p.aliases[k - 1]!; }
      }
    }
    // A title or legal form is typed by the caller, so it must not hide a listing (security review, 2026-12-05): a hit of the
    // other type stays, capped below MATCH, and is reported as a possible match.
    if (crossType) score = Math.min(score, MATCH - 0.01);
    if (score < 0.8) return;
    const dob_check = subject.dob_year === null ? "not_given" : p.dob_years.length === 0 ? "not_listed"
      : p.dob_years.some((y) => Math.abs(y - subject.dob_year!) <= 1) ? "agrees" : "differs";
    out.push({
      list: p.list, id: p.id, name: p.name, matched_name: matched, type: p.type, programs: p.programs,
      score: Number(score.toFixed(3)), dob_years: p.dob_years, dob_check, nationalities: p.nationalities,
      listed_on: p.listed_on, url: p.url,
    });
  });
  // "Aleksandr Lukashenko" led with Viktor, whose alias carries the patronymic "Aleksandrovich" (2026-12-25): among hits
  // of the same standing, one that bears the given name asked comes first, in any of its transliterations.
  const asked = nameTokens(subject.name);
  const given = asked.length > 1 ? givenName(asked[0]!) : null;
  const bears = new Set(given === null ? [] : out.filter((m) => {
    const p = lists.parties.find((x) => x.id === m.id && x.list === m.list);
    return !!p && [p.name, ...p.aliases].some((n) => nameTokens(n).some((t) => givenName(t) === given));
  }));
  const standing = (m: Match): number => (m.score >= MATCH ? 2 : m.score >= POSSIBLE ? 1 : 0);
  // A listing whose birth year differs never leads one whose year fits: the first hit decides match or possible match.
  const wrongYear = (m: Match): number => (m.dob_check === "differs" ? 1 : 0);
  return out.sort((a, b) => standing(b) - standing(a) || wrongYear(a) - wrongYear(b) || Number(bears.has(b)) - Number(bears.has(a)) || b.score - a.score);
}

/**
 * A whole-word hit is reviewed only when the word is this rare across the lists, and at least this long.
 * HEZBOLLAH is a word of four OFAC entities' names (HIZBALLAH, KATA'IB HIZBALLAH, ANSAR-E HEZBOLLAH, HARAKAT
 * AL-NUJABA; lists of 2026-11-05), so three would miss it. "Bank" is in hundreds, "Shipping" in 399.
 */
export const WORD_PARTIES = 5;
export const WORD_LENGTH = 6;
/**
 * English words that passed every other test below on the lists of 2026-11-05/08: each is in five or fewer
 * listed names, but says what a party does, not which party it is ("Supreme" is a clothing brand, not SUPREME
 * SHIPPING COMPANY). A name is a proper noun; these are not.
 */
export const GENERIC = new Set(["academy", "agricultural", "aircraft", "ammunition", "auction", "battalion", "benevolence",
  "brigade", "broker", "brokers", "bureau", "central", "complex", "compound", "devotees", "division", "eastern",
  "efficiency", "engine", "equipment", "external", "financial", "helicopters", "instrument", "invest",
  "investments", "leader", "leasing", "machine", "metallurgy", "ministry", "mobile", "mortgage", "northern",
  "office", "peacekeeping", "personal", "pioneer", "planning", "presidency", "project", "railway", "railways",
  "registrar", "relief", "resources", "righteous", "safety", "salvation", "satellite", "securities", "security",
  "semiconductor", "sentinels", "shipbuilding", "soldiers", "southern", "supreme", "telecom", "telecommunications",
  "transport", "transporting", "veiled", "western"]);
let wordIndex: { lists: SanctionsLists; parties: Map<string, number[]>; personal: Set<string>; places: Set<string> } | null = null;

/**
 * A one-word subject that is a whole word of a listed organisation's name or alias ("Hezbollah" in LEBANESE
 * HEZBOLLAH, an OFAC alias of HIZBALLAH), as possible matches. A one-word name scores at most 0.85 against a
 * longer listed name (nameScore), below POSSIBLE, so "Hezbollah" was cleared on 2026-11-08. The word must be
 * at least WORD_LENGTH letters, not a descriptor, and in at most WORD_PARTIES listed parties, so "Bank",
 * "Trading" or "Group" is never a hit. It must be in no listed person's name, since one word of a person's
 * name is a first name or a surname, not an identity ("Nelson", "Petrov"), and no listed nationality, since a
 * country ("Kazakhstan") names a place, not a party. Pure given the lists.
 */
export function wordHits(subject: Subject, lists: SanctionsLists): { matches: Match[]; parties: number } {
  const none = { matches: [], parties: 0 };
  const words = nameTokens(subject.name);
  const w = words[0];
  const domain = domainHits(subject, lists, words);
  // A domain beside a whole word of another party's name: both are shown.
  const only = domain.length ? { matches: domain, parties: domain.length } : none;
  if (words.length !== 1 || !w || w.length < WORD_LENGTH || DESCRIPTORS.has(w) || GENERIC.has(w) || subject.kind === "individual") return only;
  if (wordIndex?.lists !== lists) {
    const parties = new Map<string, number[]>();
    const personal = new Set<string>();
    const places = new Set<string>();
    const ix = wordIndexOf(lists);
    lists.parties.forEach((p, i) => {
      // WORD_PARTIES and GENERIC were measured on the OFAC and UN lists; the UK and EU lists repeat many of the
      // same parties, so counting them would push distinctive words over the cap. Their names still score
      // through screenParties, where an exact alias ("Hezbollah" on the UK list) is a match on its own.
      if (!CORE_LISTS.includes(p.list)) return;
      for (const t of new Set(ix.names[i]!.flat())) {
        if (p.type === "individual") personal.add(t);
        const at = parties.get(t);
        if (!at) parties.set(t, [i]);
        else if (at.length <= WORD_PARTIES) at.push(i);
      }
      for (const n of p.nationalities) for (const t of nameTokens(n)) places.add(t);
    });
    wordIndex = { lists, parties, personal, places };
  }
  const at = wordIndex.parties.get(w) ?? [];
  if (!at.length || at.length > WORD_PARTIES || wordIndex.personal.has(w) || wordIndex.places.has(w)) return only;
  // The word must be what tells the name apart: a short name whose other words are common across the lists
  // (LEBANESE HEZBOLLAH, LAZARUS GROUP). "Platinum" in PLATINUM KNIGHTS LTD, or "Training" in IRISL MARITIME
  // TRAINING INSTITUTE, is one word of a name that another word identifies.
  const common = (t: string): boolean => t.length <= 2 || DESCRIPTORS.has(t) || (wordIndex!.parties.get(t)?.length ?? 0) > WORD_PARTIES;
  const telling = (n: string): boolean => {
    const t = nameTokens(n);
    return t.length <= 3 && t.includes(w) && t.every((x) => x === w || common(x));
  };
  const matches = at.map((i) => lists.parties[i]!).filter((p) => [p.name, ...p.aliases].some(telling)).map((p): Match => {
    const names = [p.name, ...p.aliases];
    const k = Math.max(0, names.findIndex(telling));
    const score = Math.max(...names.map((n) => nameScore(words, nameTokens(n), true)));
    return { list: p.list, id: p.id, name: p.name, matched_name: names[k]!, type: p.type, programs: p.programs,
      score: Number(score.toFixed(3)), dob_years: p.dob_years, dob_check: "not_given", nationalities: p.nationalities,
      listed_on: p.listed_on, url: p.url };
  });
  const more = domain.filter((d) => !matches.some((m) => m.list === d.list && m.id === d.id));
  return { matches: [...matches, ...more], parties: at.length + more.length };
}

/** The endings of a domain name a list prints as another name of a party. */
const DOMAINS = new Set(["io", "com", "net", "org", "ru", "xyz", "app", "cc"]);

/**
 * A one-word subject that a listed organisation also carries as a domain: "SUEX" is SUEX OTC, S.R.O., listed with the name
 * "suex.io". One word against that name scores 0.85 and is too short for a whole-word hit, so the exchange was cleared
 * (production, 2026-12-26). A possible match, for review, scored as the one word it is.
 */
function domainHits(subject: Subject, lists: SanctionsLists, words: string[]): Match[] {
  const w = words[0];
  if (words.length !== 1 || !w || w.length < PERSON_WORD_LENGTH || DESCRIPTORS.has(w) || GENERIC.has(w) || subject.kind === "individual") return [];
  const ix = wordIndexOf(lists);
  const out: Match[] = [];
  lists.parties.forEach((p, i) => {
    if (p.type === "individual") return;
    const k = ix.names[i]!.findIndex((t) => t.length === 2 && t[0] === w && DOMAINS.has(t[1]!));
    if (k < 0) return;
    out.push({ list: p.list, id: p.id, name: p.name, matched_name: [p.name, ...p.aliases][k]!, type: p.type, programs: p.programs,
      score: 0.85, dob_years: p.dob_years, dob_check: "not_given", nationalities: p.nationalities, listed_on: p.listed_on, url: p.url });
  });
  return out.slice(0, 5);
}

const describe = (m: Match): string =>
  `${m.name} on the ${m.list} list (${m.programs.join(", ") || "no programme stated"}, ${m.type}` +
  `${m.dob_years.length ? `, born ${m.dob_years.join(" or ")}` : ""}` +
  `${m.nationalities.length ? `, ${m.nationalities.slice(0, 2).join(" / ")}` : ""}, reference ${m.id})`;

/** "A", "A and B", "A, B and C". */
const series = (items: string[], word: string): string =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${word} ${items[items.length - 1]}`;

const editionText = (e: Edition[]): string =>
  series(e.map((x) => `${x.list} (${x.published ? `${x.list.startsWith("OFAC") ? "published" : "generated"} ${x.published}, ` : ""}${x.entries.toLocaleString("en-US")} entries)`), "and");

const BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
/**
 * Case rules by family: hex (0x) is case-insensitive, its mixed case is only a checksum; bech32 (bc1, ltc1, bnb1, tb1) and BCH
 * cashaddr (with or without "bitcoincash:") are valid in all lower or all upper case and invalid when mixed; base58 (legacy
 * bitcoin, tron, solana, monero, xrp, ...) is case-sensitive. A string that is none of those is compared as it is.
 */
export function addressKey(a: string): string {
  if (/^0x[0-9a-f]{40}$/i.test(a)) return a.toLowerCase();
  const bare = a.replace(/^bitcoincash:/i, "");
  const lower = bare.toLowerCase();
  if (a !== a.toLowerCase() && a !== a.toUpperCase() && bare === a) return a;
  if (bare !== a && bare !== lower && bare !== bare.toUpperCase()) return a;
  const set = `[${BECH32}]`;
  if (new RegExp(`^(?:bc|ltc|tb|bnb)1${set}{20,90}$`).test(lower) || new RegExp(`^[qp]${set}{41}$`).test(lower)) return lower;
  return a;
}
const walletMaps = new WeakMap<SanctionsLists, Map<string, ListedParty>>();

/**
 * The listed party that carries this address, or null. The one wallet lookup of the miner (sanctions-screen and fraud-check):
 * hex addresses compare in any letter case, every other chain exactly, since base58 and bech32 strings are case-sensitive.
 */
export function listedWallet(lists: SanctionsLists, address: string): ListedParty | null {
  let m = walletMaps.get(lists);
  if (!m) {
    m = new Map();
    for (const p of lists.parties) for (const w of p.wallets) { const a = w.split(" ")[1]; if (a && !m.has(addressKey(a))) m.set(addressKey(a), p); }
    walletMaps.set(lists, m);
  }
  return m.get(addressKey(address)) ?? null;
}

function findListedWallet(lists: SanctionsLists, candidates: string[]): { address: string; party: ListedParty } | null {
  for (const address of candidates) { const party = listedWallet(lists, address); if (party) return { address, party }; }
  return null;
}

const SERIOUS: Record<SanctionsResult["verdict"], number> = { match: 3, possible_match: 2, unknown: 1, no_match: 0 };

/**
 * The name is read twice when the request carries address-sized words: without them (so a wallet beside a name does not end the
 * name at a word no list has) and exactly as typed (so no word of a name is ever dropped unseen). The more serious verdict counts:
 * match, then possible match, then unknown, then no match.
 */
/** A party's name (e.g. Kim Jong Un) must not select a list. */
export function requestedLists(question: string): ListName[] {
  const scope = question.replace(/\bKim\s+Jong[\s-]+Un\b/gi, "");
  const wanted: ListName[] = [];
  if (/\b(?:all|every)\s+(?:supported\s+)?(?:sanctions?\s+)?lists?\b/i.test(scope))
    return [...CORE_LISTS, ...OPTIONAL_LISTS];
  const non = /\b(?:non[- ]?SDN|OFAC\s+consolidated)\b/i;
  const sdn = /\bSDN\b/i.test(scope.replace(/\bnon[- ]?SDN\b/gi, ""));
  const both = /\bOFAC\b/i.test(scope) && !sdn && !non.test(scope);
  if (both || sdn) wanted.push("OFAC SDN");
  if (both || non.test(scope)) wanted.push("OFAC Consolidated (non-SDN)");
  if (/\bUN\b/.test(scope) || /\b(?:United Nations|UNSC)\b|\bun\s+(?:sanctions|security council|list)\b/i.test(scope)) wanted.push("UN Security Council Consolidated");
  if (/\b(?:EU|European Union)\b/i.test(scope)) wanted.push("EU Financial Sanctions Consolidated List");
  if (/\b(?:UK|United Kingdom|OFSI)\b/i.test(scope)) wanted.push("UK Sanctions List");
  return wanted;
}

export function withCoverage(result: SanctionsResult, requested: ListName[]): SanctionsResult {
  if (!requested.length) return result;
  const missing = requested.filter(list => !result.lists_checked.some(e => e.list === list && e.entries > 0)
    || (result.subject_type === "wallet" && list !== "OFAC SDN"));
  const coverage = { requested_lists: requested, missing_requested_lists: missing };
  if (!missing.length || result.verdict !== "no_match") return { ...result, ...coverage };
  return { ...result, ...coverage, verdict: "unknown", confidence: 0, error: "incomplete_coverage",
    reason: "Incomplete screening for " + missing.join(", ") + ". No clearance can be given." };
}

const FUTURE = "Whether this will change in future is not known: this is the position on the lists now.";

export async function screenSanctions(question: string, nameParam = ""): Promise<SanctionsResult> {
  const result = withCoverage(await screenReadings(question, nameParam), requestedLists(question));
  const future = result.verdict !== "unknown" && asksFuture(String(nameParam ?? "").trim() || question);
  return future ? { ...result, future: FUTURE } : result;
}

/**
 * Short names in common use that the lists print only in full. The full name is screened, so a party taken off the lists is
 * not flagged; a hit is a possible match, since the short name is ours and not the list's (cleared until 2026-12-26).
 */
const SHORT_NAMES: Record<string, string> = {
  "el chapo": "Joaquin Guzman Loera", "el mencho": "Nemesio Oseguera Cervantes", smic: "Semiconductor Manufacturing International Corporation",
  dji: "SZ DJI Technology Co., Ltd.",
};

async function shortName(name: string, dob_year: number | null): Promise<SanctionsResult | null> {
  const full = SHORT_NAMES[name.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim()];
  if (!full) return null;
  const r = await screenSubject({ name: full, dob_year, kind: null, wallet: null }, "", "");
  if (r.verdict !== "match" && r.verdict !== "possible_match") return null;
  return { ...r, subject: name, verdict: "possible_match", confidence: Math.min(r.confidence, 0.6),
    reason: `Possible match: "${name}" is a short name commonly used for ${full}, which is listed. ${r.reason}` };
}

let loneNames: { lists: SanctionsLists; names: Map<string, ListedParty> } | null = null;

/** A listed organisation whose whole printed name is one distinctive word of this text ("Gazprombank Moscow Branch"), or null. */
async function loneListedWord(text: string): Promise<{ word: string; party: ListedParty } | null> {
  const lists = await sanctionsLists();
  if (loneNames?.lists !== lists) {
    const names = new Map<string, ListedParty>();
    for (const p of lists.parties) {
      if (p.type === "individual" || p.type === "vessel") continue;
      for (const n of [p.name, ...p.aliases]) if (/^\p{L}{6,}$/u.test(n.trim()) && !names.has(n.trim().toLowerCase())) names.set(n.trim().toLowerCase(), p);
    }
    loneNames = { lists, names };
  }
  for (const word of text.match(/\p{Lu}\p{L}{5,}/gu) ?? []) {
    const w = word.toLowerCase();
    if (DESCRIPTORS.has(w) || GENERIC.has(w)) continue;
    const party = loneNames.names.get(w);
    if (party) return { word, party };
  }
  return null;
}

async function screenReadings(question: string, nameParam: string): Promise<SanctionsResult> {
  let read = await screenRead(question, nameParam);
  const typed = (String(nameParam ?? "").trim() || String(question ?? "").trim()).slice(0, 500);
  // A name with a note beside it ("Bashar al-Assad (Syria)") was cleared as one long name (2026-12-26). The name alone is
  // screened too, and only a more serious verdict replaces the first one, so this reading clears nothing.
  const named = read.subject_type === "wallet" || read.verdict === "match" ? null : describedName(typed);
  if (named) {
    const kind = kindOfName(named);
    const r = await screenSubject({ name: named, dob_year: read.dob_year, kind: null, wallet: null, ...(kind ? { softKind: kind } : {}) }, "", "");
    // One word with a letter off is noise beside a fuller name: "Kraken (Payward, Inc.)" is not a listed KRAKEM.
    const words = nameTokens(named);
    const stray = r.verdict === "possible_match" && words.length === 1 && !nameTokens(r.closest?.matched_name ?? "").includes(words[0]!);
    if (r.verdict !== "unknown" && !stray && SERIOUS[r.verdict] >= SERIOUS[read.verdict]) read = r;
  }
  // "Will ASML face new sanctions?": a whole question about one party names it (sanctions-asked.ts). It replaces the
  // reading above only where that one cleared or read nothing, or was no more serious.
  const asked = read.subject_type === "wallet" ? null : askedName(typed);
  if (asked && asked.toLowerCase() !== (read.subject ?? "").toLowerCase()) {
    const r = await screenSubject({ name: asked, dob_year: read.dob_year, kind: null, wallet: null }, typed, "");
    if (r.verdict !== "unknown" && (SERIOUS[r.verdict] >= SERIOUS[read.verdict] || read.verdict === "no_match" || read.verdict === "unknown")) read = r;
  }
  if (read.verdict === "no_match" || read.verdict === "unknown") {
    const short = (await shortName(read.subject ?? "", read.dob_year)) ?? (await shortName(asked ?? typed, read.dob_year));
    if (short) return short;
  }
  const imo = vesselNumberOnly(typed);
  if (imo && read.verdict !== "match") {
    return { ...read, subject: `IMO ${imo}`, subject_type: "vessel", verdict: "unknown", confidence: 0, error: "vessel_number_not_screened", matches: [], closest: null,
      reason: `Nothing was screened: IMO ${imo} is a vessel number, and these lists are screened here by name, not by IMO number. Send the vessel's name; this is not a clearance.` };
  }
  // "Toyota Motor Corporation or Gazprombank" as the name was cleared as one long name (2026-12-25): "or" names two.
  const either = typed.split(/\s+or\s+/i).map((n) => n.trim()).filter(Boolean);
  const result = asksInSentence(typed) ? await screenSentence(read, typed)
    : either.length > 1 && either.length <= 5 ? await screenSentence(read, typed, either) : read;
  if (result.subject_type !== "wallet" && (result.verdict !== "unknown" || result.error === "no_subject")) {
    const listed = await screenList(result, typed, question);
    if (listed) return listed;
  }
  if (result.verdict !== "no_match" && result.error !== "no_subject") return result;
  // Names are read from the first 500 characters only: a name after them was never compared (security review, 2026-12-09).
  const whole = (String(nameParam ?? "").trim() || String(question ?? "").trim()).length;
  if (whole > 500) {
    return { ...result, verdict: "unknown", confidence: 0, error: "needs_review", matches: [], closest: null,
      reason: `Not cleared: the request is ${whole} characters long and names are read from its first 500 only, so a name after them was not compared. Send the name alone in the name parameter.` };
  }
  return screenParts(result, typed);
}

/** Are these names that no firm would join in its own ("Smith and Jones" are): each has a long word that no listed person bears? */
async function allDistinctive(names: string[]): Promise<boolean> {
  const lists = await sanctionsLists();
  return names.every((n) => nameTokens(n).some((w) => distinctive(w, lists)));
}

/** A party named beside the reported one, with every list that carries it. */
const otherParty = (name: string, r: SanctionsResult): OtherParty => {
  const hit = r.verdict === "match" || r.verdict === "possible_match" ? r.closest : null;
  return { name, verdict: r.verdict, listed_name: hit?.name ?? null, list: hit?.list ?? null, ...(hit ? { lists: carrying(r.verdict, r.matches) } : {}) };
};

/**
 * Is a name with no listing one of the parties asked about, to be reported as screened? Not a word of the name already reported
 * ("Petrov, Ivan"), nor lower-case words of a sentence with capitals ("and its subsidiaries"). Pure.
 */
function partyBeside(name: string, result: SanctionsResult, typed: string): boolean {
  if (!nameTokens(name).length || !/(?:\s(?:and|or|&)\s|[;\n])/i.test(typed)) return false;
  const said = result.verdict === "no_match" ? "" : (result.subject ?? "").toLowerCase(), own = name.toLowerCase();
  if (said && (said.includes(own) || own.includes(said))) return false;
  if (/[:()?]/.test(name) || isPlaceIn(typed, name)) return false;
  return !/\p{Lu}/u.test(typed.slice(1)) ? !asksInSentence(typed) : /^[\p{Lu}\p{N}]/u.test(name);
}

/**
 * Every name of a list is compared before the request is cleared, and a listed one beside a match is reported with it. Null
 * when the list changes nothing. A single word counts only as an exact name of an organisation or vessel: "Ivanov, Sergey" is
 * one person written surname first, not two parties.
 */
async function screenList(result: SanctionsResult, typed: string, question: string): Promise<SanctionsResult | null> {
  const seen = new Set([result.subject, ...(result.also_screened ?? []).map((o) => o.name)].map((n) => (n ?? "").toLowerCase().replace(/\.$/, "")));
  const names = listedNames(typed);
  const rest = names.filter((n) => !seen.has(n.toLowerCase()));
  const hits: Array<{ name: string; r: SanctionsResult }> = [];
  const clean: Array<{ name: string; r: SanctionsResult }> = [];
  for (const name of rest.slice(0, LISTED)) {
    const word = name.toLowerCase();
    // One word beside a birth date is part of a person's name; "Trust" or "Bank" alone is no name.
    if (!name.includes(" ") && (result.dob_year !== null || /\b(?:DOB|born|birth)\b/i.test(typed) || DESCRIPTORS.has(word) || GENERIC.has(word))) continue;
    const r = await screenSubject({ name, dob_year: null, kind: null, wallet: null }, typed, "");
    const counts = name.includes(" ") ? r.verdict === "match" || r.verdict === "possible_match" : r.verdict === "match" && r.closest?.type !== "individual";
    // "Example, Ivan Petrovich" matched whole is one person: his given names find him, or a namesake, and are no second party.
    const again = result.verdict !== "no_match" && (result.subject ?? "").toLowerCase().includes(word)
      && (result.verdict === "match" || r.verdict !== "match" || result.matches.some((m) => m.list === r.closest?.list && m.id === r.closest.id));
    if (counts && !again) hits.push({ name, r });
    else if (!counts && partyBeside(name, result, typed)) clean.push({ name, r });
  }
  hits.sort((a, b) => SERIOUS[b.r.verdict] - SERIOUS[a.r.verdict]);
  const other = (h: { name: string; r: SanctionsResult }): OtherParty => otherParty(written(h.name, typed), h.r);
  if (result.verdict === "match" || result.verdict === "possible_match") {
    const also = [...hits, ...clean].map(other);
    if (!also.length) return null;
    return { ...result, also_screened: [...(result.also_screened ?? []), ...also], reason: `${result.reason} ${also.map(otherText).join(" ")}` };
  }
  const first = hits[0];
  if (first) {
    const also = [...hits.slice(1), ...clean].map(other);
    // "Smith and Jones" may be one firm: joined by "and" alone, outside a question, the hit is for review, not a match.
    // So may two words with a comma between them: "Smith, John" and "Toyota, Gazprombank" have one shape.
    const twoWords = names.length === 2 && names.every((n) => !n.includes(" "));
    const sure = first.r.verdict === "match" && (asksInSentence(typed) || (!twoWords && /[,;\n]/.test(typed)) || /\sor\s/i.test(typed) || severalParties(names, question)
      || (hits.length > 1 && hits.every((h) => h.r.verdict === "match" && h.r.closest?.type !== "individual") && await allDistinctive(hits.map((h) => h.name))));
    return { ...first.r, ...(sure ? {} : { verdict: "possible_match" as const, confidence: Math.min(first.r.confidence, 0.6) }), ...(also.length ? { also_screened: also } : {}),
      reason: `${sure ? "" : "Possible match, not a clearance: "}"${written(first.name, typed)}", one of the names in "${typed.slice(0, 120)}", was screened on its own. ${first.r.reason}${also.length ? ` ${also.map(otherText).join(" ")}` : ""}` };
  }
  if (rest.length <= LISTED) {
    // Several parties and none listed: each is reported, not the run of names as if it were one.
    if (result.verdict !== "no_match" || result.also_screened || !clean.length || clean.length !== rest.length || !severalParties(names, question)) return null;
    const [lead, ...others] = clean;
    const also = others.map(other);
    return lead!.r.verdict !== "no_match" ? null : { ...lead!.r, also_screened: also, reason: `${lead!.r.reason} ${also.map(otherText).join(" ")}` };
  }
  return { ...result, verdict: "unknown", confidence: 0, error: "needs_review", matches: [], closest: null,
    reason: `Not cleared: the request lists ${names.length} names and ${LISTED} are screened at a time, so not all of them were compared. Send fewer names.` };
}

const SANCTIONS_WORDS = /\b(?:sanction\w*|blacklist\w*|designat\w*|delist\w*|sdn|ofac|watchlists?)\b/i;
/** Ships carry ordinary words as names (PYTHON, RUST): a lone word is read as one only beside such a word. */
const SHIP_WORDS = /\b(?:vessels?|ships?|tankers?|cargo|imo|m\/?[tv]|flag(?:ged)?|charter\w*)\b/i;

/** A loose part's hit is a possible match only at this score: the listed name, near-exactly. */
const EXACT = 0.99;

/**
 * "Marine Inc", the end of "Opal Lantern Demo Marine Inc", was flagged for a person's one-word alias "Marine" (production,
 * 2026-12-30). True only for one ordinary word before a legal form whose hits are that very alias or a near, inexact
 * company name. Any other person, a distinctive alias, or an exactly listed company keeps the flag. Pure.
 */
function onlyAnOrdinaryTail(part: string, matches: Match[]): boolean {
  const words = nameTokens(part);
  const word = words[0] ?? "";
  if (kindOfName(part) !== "entity" || words.length !== 1 || !(word === "marine" || DESCRIPTORS.has(word) || GENERIC.has(word))) return false;
  return matches.every((m) => (m.type === "individual" ? nameTokens(m.matched_name).join(" ") === word : m.score < EXACT));
}

/**
 * A request is not cleared, or left unread, while part of it matches a listing (sanctions-prose.ts nameParts): a hit there is a
 * possible match, because which words are the name is read, not given. A part gets the verdict it gets when sent alone; one word
 * counts after a title or a word describing it ("President Lukashenko", "the state bank Sberbank"); elsewhere only in a
 * request that speaks of sanctions, and only as the full name of a listed organisation or vessel.
 * A loose part (a run read without its first words) is a guess at where the name starts: "AL SAUD" and "NATIONAL BANK" of
 * innocent names hit listings that way. It reports a possible match only on a near-exact listed name, and otherwise any hit
 * leaves the request unknown for review: never a clearance (security review, 2026-12-09).
 */
async function screenParts(cleared: SanctionsResult, typed: string): Promise<SanctionsResult> {
  let review: SanctionsResult | null = null;
  const { parts, dropped } = nameParts(typed);
  for (const part of parts) {
    if (part.name.toLowerCase() === (cleared.subject ?? "").toLowerCase()) continue;
    // A word of its own, after no title, counts only as the full name of a listed organisation or vessel, the rule a list
    // of names gets: "Gazprombank likely to face sanctions" was cleared as "Gazprombank likely".
    const stray = !part.name.includes(" ") && !part.titled;
    const word = part.name.toLowerCase();
    if (stray && (cleared.dob_year !== null || DESCRIPTORS.has(word) || GENERIC.has(word))) continue;
    const r = await screenSubject({ name: part.name, dob_year: cleared.dob_year, kind: null, wallet: null }, typed, "");
    if (r.verdict !== "match" && r.verdict !== "possible_match") continue;
    if (part.loose && onlyAnOrdinaryTail(part.name, r.matches) && isWholeName(typed, part.name)) continue;
    if (stray && (r.verdict !== "match" || r.closest?.type === "individual" || (r.closest?.score ?? 0) < EXACT)) continue;
    if (stray && r.closest?.type === "vessel" && !SHIP_WORDS.test(typed)) continue;
    // "Can we pay Gazprombank tomorrow?" sent as the name was cleared as "Gazprombank tomorrow". Without a word about sanctions
    // the listed organisation may not be what is asked, so it is left for review: never a match, and never a clearance.
    if (stray && !SANCTIONS_WORDS.test(typed)) {
      review ??= { ...r, verdict: "unknown", confidence: 0, error: "needs_review",
        reason: `Not cleared: "${part.name}" in "${typed.slice(0, 120)}" is the full name of a listed party, and this text does not say whether that party is meant. ` +
          `Review it, or send the name alone in the name parameter. ${r.reason}` };
      continue;
    }
    if (!part.loose || (r.verdict === "match" && (r.closest?.score ?? 0) >= EXACT)) {
      return { ...r, verdict: "possible_match", confidence: Math.min(r.confidence, 0.6),
        reason: `Possible match, not a clearance: "${part.name}", read from "${typed.slice(0, 120)}", was screened on its own. ${r.reason}` };
    }
    // "Blue Ocean Shipping LLC" is one company's name, compared whole: that its last words are close to another company's name
    // (PACIFIC OCEAN SHIPPING LIMITED) says nothing about it, and left ordinary companies uncleared (2026-12-26).
    if (part.loose && r.closest?.type !== "individual" && isWholeName(typed, part.name)) continue;
    review ??= { ...r, verdict: "unknown", confidence: 0, error: "needs_review",
      reason: `Not cleared: "${part.name}", the end of "${typed.slice(0, 120)}", is close to a listed party, and where the name starts ` +
        `cannot be told from this text. Review it, or send the name alone in the name parameter. ${r.reason}` };
  }
  if (!review && cleared.verdict === "no_match" && cleared.dob_year === null) {
    const lone = await loneListedWord(typed);
    if (lone) {
      const p = lone.party;
      review = { ...cleared, verdict: "unknown", confidence: 0, error: "needs_review", matches: [],
        reason: `Not cleared: "${lone.word}" in "${typed.slice(0, 120)}" is the full name of a party on the ${p.list} list (${p.name}; reference ${p.id}), and this text may name that party or part of it. Review it, or send the name alone in the name parameter.` };
    }
  }
  if (review || !dropped) return review ?? cleared;
  return { ...cleared, verdict: "unknown", confidence: 0, error: "needs_review", matches: [], closest: null,
    reason: `Not cleared: "${typed.slice(0, 120)}" holds more possible names than are screened in one request, so not every reading of it was compared. Send the name alone in the name parameter.` };
}

/**
 * Each name-like run of a sentence is screened too (sanctions-prose.ts). A listing it finds is the answer. A run clears nothing
 * on its own: it only renames a clearance already given for words that were not a name, and where no one run is that name, the
 * request is not cleared.
 */
async function screenSentence(read: SanctionsResult, typed: string, names = proseNames(typed)): Promise<SanctionsResult> {
  const results: SanctionsResult[] = [];
  for (const name of names) results.push(await screenSubject({ name, dob_year: read.dob_year, kind: null, wallet: null }, typed, ""));
  // One word of a sentence finds a listing only as a full match: a "possible" one on a stray word is noise.
  const hits = results.filter((r, i) => r.verdict === "match" || (r.verdict === "possible_match" && names[i]!.includes(" ")));
  const hit = hits.sort((a, b) => SERIOUS[b.verdict] - SERIOUS[a.verdict])[0];
  if (hit && SERIOUS[hit.verdict] >= SERIOUS[read.verdict]) return withOthers(hit, names, results, typed);
  // Names asked side by side and all cleared are each reported as cleared.
  if (read.verdict === "no_match" && read.subject_type !== "wallet" && results.length > 1 && results.every((r, i) => r.verdict === "no_match" && joinedIn(typed, names[i]!))) {
    return withOthers(results[0]!, names, results, typed);
  }
  if (read.verdict !== "no_match" || read.subject_type === "wallet" || !carriesSentence(read.subject ?? "")) return read;
  if (results.length === 1 && results[0]!.verdict === "no_match") return results[0]!;
  return { ...read, subject: null, verdict: "unknown", confidence: 0, error: "no_subject", matches: [], closest: null,
    reason: "Nothing was cleared: the name could not be told apart from the rest of the question. Send the party's name alone in the name parameter." };
}

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** "born in Dushanbe" names a place, not a second party. Pure. */
const isPlaceIn = (typed: string, name: string): boolean => new RegExp(`\\b(?:in|at|near)\\s+${escaped(name)}`, "i").test(typed);
/** The readers cut a name's last stop: "Harbour N.V" is written "Harbour N.V." again. Pure. */
const written = (name: string, typed: string): string => (/\.\p{L}$/u.test(name) && typed.includes(`${name}.`) ? `${name}.` : name);

/** Whether a name stands beside another, joined by "and", "or" or a comma. Pure. */
function joinedIn(typed: string, n: string): boolean {
  const e = escaped(n);
  // The stop of "N.V." or "Ltd." is not kept in the name read, and stands between it and the "and".
  return new RegExp(`(?:\\b(?:and|or)\\b|,)\\s*(?:the\\s+)?${e}|${e}\\.?\\s*(?:,|\\b(?:and|or)\\b)`, "i").test(typed);
}

/**
 * "Are Gazprombank and Sberbank sanctioned?" answered for Gazprombank and dropped Sberbank (production, 2026-12-25). Each
 * other name joined to the reported one by "and", "or" or a comma is reported beside it; the verdict stays the hit's. Pure.
 */
function withOthers(hit: SanctionsResult, names: string[], results: SanctionsResult[], typed: string): SanctionsResult {
  const at = results.indexOf(hit);
  if (at < 0 || !joinedIn(typed, names[at]!)) return hit;
  const also = results.flatMap((r, i): OtherParty[] => (i !== at && joinedIn(typed, names[i]!) && r.verdict !== "unknown" && !(r.verdict === "no_match" && isPlaceIn(typed, names[i]!)) ? [otherParty(written(names[i]!, typed), r)] : []));
  if (!also.length) return hit;
  return { ...hit, also_screened: also, reason: `${hit.reason} ${also.map(otherText).join(" ")}` };
}

/** The request as read: the name without address-sized words, and exactly as typed, the more serious verdict counting. */
async function screenRead(question: string, nameParam: string): Promise<SanctionsResult> {
  const subject = screeningSubject(question, nameParam);
  const first = await screenSubject(subject, question, nameParam);
  const whole = screeningSubject(question, nameParam, true);
  if (!whole.name || whole.name === subject.name) return first;
  const second = await screenSubject({ ...whole, wallet: null }, question, nameParam);
  return SERIOUS[second.verdict] > SERIOUS[first.verdict] ? second : first;
}

async function screenSubject(subject: Subject, question: string, nameParam: string): Promise<SanctionsResult> {
  const base = {
    subject: subject.wallet ?? (subject.name || null), subject_type: subject.wallet ? "wallet" : subject.kind,
    dob_year: subject.dob_year, matches: [] as Match[], closest: null, lists_checked: [] as Edition[],
    lists_not_checked: OPTIONAL_LISTS as string[],
  };
  // The most words any reading gives (folds, and invisible characters as joiners or as separators): the cap is checked on that,
  // since the matcher cuts each reading at MAX_WORDS and the words past it would never be screened.
  const readings = hasInvisible(subject.name) ? [false, true] : [false];
  const words = Math.max(...(["auto", "phonetic", "lookalike"] as const).flatMap((f) => readings.map((gap) => nameTokens(subject.name, f, gap).length)));
  // A name in a script this screen does not romanise (Arabic, Persian, Chinese, ...) is compared as an original-script alias
  // (sanctions-native.ts) and is never cleared when it matches none.
  const otherScript = hasOtherScript(subject.name);
  if (!subject.wallet && words === 0 && !otherScript) {
    return { ...base, verdict: "unknown", confidence: 0, error: "no_subject",
      reason: "No person, company or wallet was named, so nothing was screened. Name the party, for example: Screen 'Ivan Petrov, DOB 1974' against the OFAC SDN list." };
  }
  // Screening a prefix of an over-long subject could clear a name that was
  // never compared, so it is refused rather than truncated.
  if (!subject.wallet && words > MAX_WORDS) {
    return { ...base, subject: subject.name.slice(0, 80), verdict: "unknown", confidence: 0, error: "subject_too_long",
      reason: `Nothing was screened: the subject read from this request has ${words} words, more than the ${MAX_WORDS} a name can have here. Send the name alone in the name parameter.` };
  }
  const lists = await sanctionsLists();
  const checked = { ...base, lists_checked: lists.editions, lists_not_checked: [...lists.unavailable, ...lists.not_screened] };
  if (lists.parties.length === 0 && !subject.wallet && words === 0 && otherScript) {
    // Still named, and still not cleared: no list could be read to compare it with.
    return { ...checked, verdict: "unknown", confidence: 0, error: "unsupported_script",
      reason: `Nothing was screened: "${subject.name.slice(0, 80)}" is written in a script this screen compares only with original-script names, and no list could be read. This is not a clearance.` };
  }
  if (lists.parties.length === 0) {
    return { ...checked, verdict: "unknown", confidence: 0, error: "upstream_unavailable",
      reason: `${base.subject} could not be screened because none of the OFAC SDN, OFAC non-SDN and UN Security Council lists could be read. This is an availability problem, not a finding that the party is unlisted.` };
  }
  const many = lists.unavailable.length > 1;
  const partial = lists.unavailable.length
    ? ` The ${series(lists.unavailable, "and")} list${many ? "s" : ""} could not be read, so ${many ? "they were" : "it was"} not screened.` : "";
  const skipped = lists.not_screened.map((l) => SHORT[l] ?? l);
  const notScreened = skipped.length ? `; the ${series(skipped, "and")} list${skipped.length > 1 ? "s were" : " was"} not screened` : "";
  const screened = ` Screened against ${editionText(lists.editions)}, names and aliases${notScreened}.${partial}`;

  // Every long token is looked up among the listed addresses first: a hit does not depend on this chain's pattern, and
  // a wallet beside a name never hides either one.
  const listed = findListedWallet(lists, [...(subject.wallet ? [subject.wallet] : []), ...walletTokens(question, nameParam)]);
  if (listed) {
    const hit = listed.party;
    const m: Match = { list: hit.list, id: hit.id, name: hit.name, matched_name: listed.address, type: hit.type, programs: hit.programs,
      score: 1, dob_years: hit.dob_years, dob_check: "not_given", nationalities: hit.nationalities, listed_on: hit.listed_on, url: hit.url };
    return { ...checked, subject: listed.address, subject_type: "wallet", verdict: "match", confidence: 0.99, matches: [m], closest: m,
      reason: `Match: wallet ${listed.address} is listed by OFAC as a digital currency address of ${describe(m)}.${screened}` };
  }
  // Clearing the wallet of a record whose names were not screened would clear the record (security review 2026-12-07).
  if (subject.ambiguous) {
    return { ...checked, subject: null, subject_type: null, verdict: "unknown", confidence: 0, error: "no_subject",
      reason: "The record names more than one party, so no name was screened and nothing was cleared. Send one party at a time in the name parameter." };
  }
  let walletNote = "";
  if (subject.wallet) {
    if (lists.unavailable.includes("OFAC SDN")) {
      return { ...checked, verdict: "unknown", confidence: 0, error: "list_unavailable",
        reason: `Not cleared: wallet ${subject.wallet} could not be screened, because the OFAC SDN list, the only one here that publishes wallet addresses, could not be read.${screened}` };
    }
    if (lists.wallets_complete === false) {
      return { ...checked, verdict: "unknown", confidence: 0, error: "wallet_list_incomplete",
        reason: `Not cleared: wallet ${subject.wallet} was checked against a list of OFAC's wallet addresses that is known to be incomplete (it was built before the SDN remarks overflow file was read), so this is not a clearance.${screened}` };
    }
    const notListed = `wallet ${subject.wallet} is not among the digital currency addresses on the OFAC SDN list. Wallet addresses are read from OFAC's lists only, and an unlisted wallet can still belong to a sanctioned party.`;
    if (words === 0 && !otherScript) return { ...checked, verdict: "no_match", confidence: 0.85, reason: `No match: ${notListed}${screened}` };
    walletNote = `The ${notListed} `;
  }

  if (words > MAX_WORDS) {
    return { ...checked, subject: subject.name.slice(0, 80), verdict: "unknown", confidence: 0, error: "subject_too_long",
      reason: `${walletNote}Nothing was screened by name: the subject read from this request has ${words} words, more than the ${MAX_WORDS} a name can have here. Send the name alone in the name parameter.${screened}` };
  }

  const conf = (c: number): number => Number((lists.unavailable.length ? c * 0.6 : c).toFixed(2));
  const byName = (): SanctionsResult => {
  const all = screenParties(subject, lists);
  const hits = all.filter((m) => m.score >= POSSIBLE);
  // The five best, and the best of each list they leave out: a question about one list needs that list's entry.
  const matches = hits.slice(0, 5);
  for (const m of hits.slice(5)) if (!matches.some((x) => x.list === m.list)) matches.push(m);
  matches.push(...sharedNames(subject, matches, lists));
  matches.push(...longerNames(subject, matches, lists));
  // A list that carries the name only inside a longer one is shown beside the lists that carry it whole.
  if ((matches[0]?.score ?? 0) >= MATCH) for (const m of wordHits(subject, lists).matches) if (!matches.some((x) => x.list === m.list)) matches.push({ ...m, inside_longer_name: true });
  const best = matches[0];
  // Several different people of one list matching equally, and nothing (a birth year) to tell them apart: naming one of them
  // as "the match" would be a guess. Copies of one person on other lists are other lists, not other people.
  const tied = best ? new Set(all.filter((m) => m.list === best.list && m.score >= MATCH).map((m) => m.id)) : new Set<string>();
  // Only people: an organisation and its listed branches or subsidiaries share names, and the name is the identity (Bank Melli Iran).
  if (best && best.type === "individual" && best.score >= MATCH && subject.dob_year === null && tied.size >= 2) {
    return { ...checked, verdict: "possible_match", confidence: conf(0.6), matches, closest: best,
      reason: `Possible match: "${subject.name}" matches ${tied.size} different listed parties on the ${best.list} list equally well (for example ${describe(best)}, score ${best.score}), ` +
        `and no birth year was given to tell them apart. Add a date of birth or another identifier, and review each before treating it as a match or a clearance.${screened}` };
  }
  if (best && best.score >= MATCH && best.dob_check !== "differs") {
    const dob = best.dob_check === "agrees" ? ` The birth year ${subject.dob_year} agrees with the listing.` : "";
    return { ...checked, verdict: "match", confidence: conf(Math.min(0.97, best.score)), matches, closest: best,
      reason: `Match: "${subject.name}" matches ${describe(best)}, score ${best.score}.${dob} A name match alone does not establish identity, so confirm it on further identifiers before acting.${screened}` };
  }
  if (best) {
    const why = best.dob_check === "differs" ? `, but its listed birth year ${best.dob_years.join(" or ")} differs from ${subject.dob_year}` : "";
    return { ...checked, verdict: "possible_match", confidence: conf(0.6), matches, closest: best,
      reason: `Possible match: "${subject.name}" is close to ${describe(best)}, score ${best.score}${why}. Review it before treating it as either a match or a clearance.${screened}` };
  }
  const word = wordHits(subject, lists);
  if (word.matches.length) {
    const w = word.matches[0]!;
    if (words === 1 && /^[^\s]+\.[a-z]{2,3}$/i.test(w.matched_name)) {
      return { ...checked, verdict: "possible_match", confidence: conf(0.6), matches: word.matches, closest: w,
        reason: `Possible match: "${subject.name}" is the name in ${w.matched_name}, a listed name of ${describe(w)}. Review it before treating it as either a match or a clearance.${screened}` };
    }
    const of = w.matched_name === w.name ? `the listed name ${describe(w)}` : `${w.matched_name}, a listed name of ${describe(w)}`;
    return { ...checked, verdict: "possible_match", confidence: conf(0.6), matches: word.matches, closest: w,
      reason: `Possible match: "${subject.name}" is a whole word of ${of}. ` +
        `${word.parties === 1 ? "Only one listed party carries" : `Only ${word.parties} listed parties carry`} that word, so it is distinctive, but a one-word name ` +
        `scores ${w.score} against a longer listed name, below the ${POSSIBLE} threshold. Review it before treating it as either a match or a clearance.${screened}` };
  }
  const person = personWord(subject, lists);
  if (person && !person.common && !lists.unavailable.length) {
    const ms = person.parties.slice(0, 5).map((p): Match => ({ list: p.list, id: p.id, name: p.name, matched_name: p.name, type: p.type, programs: p.programs, score: 0.9,
      dob_years: p.dob_years, dob_check: "not_given", nationalities: p.nationalities, listed_on: p.listed_on, url: p.url }));
    return { ...checked, verdict: "possible_match", confidence: conf(0.5), matches: ms, closest: ms[0]!,
      reason: `Possible match: "${subject.name}" is a single word, and a name word of ${person.parties.length} listed ${person.parties.length === 1 ? "individual" : "individuals"} (for example ${describe(ms[0]!)}). ` +
        `One word cannot identify a person; send the full name, with a date of birth if known, and review these before treating it as either a match or a clearance.${screened}` };
  }
  const near = all[0] ?? null;
  // Kim Jong Un is on the OFAC list and not the UN one: with OFAC unread, "no
  // match" on the UN list alone would have cleared him (measured 2026-10-13).
  if (lists.unavailable.length) {
    return { ...checked, verdict: "unknown", confidence: 0, error: "list_unavailable", matches: [], closest: near,
      reason: `Not cleared: "${subject.name}" does not closely match any entry on the ${series(lists.editions.map((e) => e.list), "or")} list, but the ${series(lists.unavailable, "and")} list${lists.unavailable.length > 1 ? "s" : ""} could not be read, so this is not a clearance.${screened}` };
  }
  return { ...checked, verdict: "no_match", confidence: 0.85, matches: [], closest: near,
    reason: `No match: "${subject.name}" does not closely match any name or alias on these lists${near ? `; the closest was ${near.matched_name} (score ${near.score}), below the ${POSSIBLE} threshold for a possible match` : ""}.${screened}` };
  };
  let result: SanctionsResult | null = words > 0 ? byName() : null;
  if (otherScript) {
    const native = nativeHits(lists, subject.name);
    const best = native[0];
    const bestScore = best?.score ?? 0;
    const bestHit = result?.verdict === "match" || (result?.verdict === "possible_match" && bestScore < MATCH);
    if (best && !bestHit) {
      const dob_check = (p: ListedParty): Match["dob_check"] => subject.dob_year === null ? "not_given" : p.dob_years.length === 0 ? "not_listed"
        : p.dob_years.some((y) => Math.abs(y - subject.dob_year!) <= 1) ? "agrees" : "differs";
      const ms = native.map((h): Match => ({ list: h.party.list, id: h.party.id, name: h.party.name, matched_name: h.alias, type: h.party.type,
        programs: h.party.programs, score: h.score, dob_years: h.party.dob_years, dob_check: dob_check(h.party), nationalities: h.party.nationalities,
        listed_on: h.party.listed_on, url: h.party.url }));
      const m = ms[0]!;
      const ambiguous = native.filter((h) => h.score >= MATCH && h.party.list === best.party.list).length >= 2 && subject.dob_year === null;
      result = m.score >= MATCH && m.dob_check !== "differs" && !ambiguous
        ? { ...checked, verdict: "match", confidence: conf(0.95), matches: ms, closest: m,
          reason: `Match: "${subject.name}" is the original-script name ${m.matched_name} of ${describe(m)}. A name match alone does not establish identity, so confirm it on further identifiers before acting.${screened}` }
        : { ...checked, verdict: "possible_match", confidence: conf(0.6), matches: ms, closest: m,
          reason: `Possible match: "${subject.name}" ${m.score >= MATCH ? "equals" : "is part of"} the original-script name ${m.matched_name} of ${describe(m)}. Review it before treating it as either a match or a clearance.${screened}` };
    } else if (!best && (!result || result.verdict === "no_match")) {
      result = { ...checked, verdict: "unknown", confidence: 0, error: words === 0 ? "unsupported_script" : "partly_unreadable_script",
        reason: `Nothing was cleared: "${subject.name.slice(0, 80)}" ${words === 0 ? "is written in" : "has a part written in"} a script this screen does not romanise (Arabic, Persian, Hebrew, Chinese, Korean and others). ` +
          `It compares such a name only with the original-script names the UN, UK and EU lists print, and none matches; the party may still be listed under a Latin spelling, so this is not a clearance. Send the name romanised as well.${screened}` };
    }
  }
  if (!result) return { ...checked, verdict: "unknown", confidence: 0, error: "no_subject", reason: `No name was read from this request.${screened}` };
  return walletNote ? { ...result, reason: walletNote + result.reason } : result;
}

/**
 * Is this address on the OFAC SDN list, read from the same lists /sanctions-screen reads (the index, or the OFAC files directly)?
 * `listed: null` when no list could be read or the wallet list is known to be incomplete: never a clearance. For /fraud-check.
 */
export async function walletListing(address: string): Promise<{ listed: boolean | null; name?: string; id?: string; editions: Edition[] }> {
  const lists = await sanctionsLists();
  const party = listedWallet(lists, address);
  if (party) return { listed: true, name: party.name, id: party.id, editions: lists.editions };
  const unread = lists.unavailable.includes("OFAC SDN") || lists.parties.length === 0 || lists.wallets_complete === false;
  return { listed: unread ? null : false, editions: lists.editions };
}
