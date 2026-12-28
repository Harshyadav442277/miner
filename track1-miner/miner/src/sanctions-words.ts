/**
 * Which words of a sanctions list can stand for a word of the subject, and the lists' words indexed so that a screen compares each
 * distinct word once.
 *
 * Jaro-Winkler alone is generous to short words with a common start: on the lists of 2026-12-25 "Carlos Rodriguez" was a possible
 * match for "CARO RODRIGUEZ, Gilberto" and "PayPal Holdings" for "PAPA HOLDING LTD". Where one or two words decide a name, each has
 * to be spelled nearly the same as well: a slip or a transliteration changes a letter or two, not the word. In a longer name the
 * other words carry it, as they did.
 */
import type { ListedParty, SanctionsLists } from "./sanctions-lists";
import { DESCRIPTORS, editDistance, nameTokens } from "./sanctions-names";

const PATRONYMIC = /(?:ov|ev|yev|iev)(?:ich|ych|itch|na)$/;
const SURNAME = /(?:ov|ev)a?$/;

/** The consonants of a word, with the letters that romanisations of one sound swap folded together: "Wajeeh" and "Wajih". Pure. */
export function soundOf(word: string): string {
  const s = word.replace(/sch|sh|ch|cz|zh/g, "$").replace(/ks|x/g, "s").replace(/ph/g, "f").replace(/[gkdt]h/g, (m) => m[0]!).replace(/c(?=[eiy])(?<!^c)/g, "s")
    .replace(/[qcgk]/g, "k").replace(/z/g, "s").replace(/w/g, "v").replace(/^[jy]/, "i").replace(/y/g, "i").replace(/(?<=.)h/g, "");
  return (s[0] + s.slice(1).replace(/[aeiou]/g, "")).replace(/(.)\1+/g, "$1");
}
const singular = (w: string): string => w.replace(/ies$/, "y").replace(/s$/, "");

/** Two romanisations of one word: "Noor" and "Nour", "Servis" and "Service". Pure. */
export const soundsAlike = (word: string, listed: string): boolean => soundOf(word).length >= 2 && soundOf(word) === soundOf(listed);

/** Could `listed` be `word` with a slip, or in another romanisation? For two words Jaro-Winkler already finds close. Pure. */
export function spelledAlike(word: string, listed: string): boolean {
  if (word === listed) return true;
  // "Elena Petrova" is not "TIMCHENKO, Elena Petrovna": a surname is no patronymic.
  if (PATRONYMIC.test(listed) && SURNAME.test(word)) return false;
  const shorter = Math.min(word.length, listed.length);
  const allowed = shorter <= 2 ? 0 : shorter <= 5 ? 1 : shorter <= 8 ? 2 : 3;
  return editDistance(word, listed) <= allowed || singular(word) === singular(listed) || soundsAlike(word, listed);
}

/** One word cut short: "Combat" and "Combatant", "Ali" and "Alireza". Not a surname and a patronymic. Pure. */
export const cutShort = (word: string, listed: string): boolean => Math.min(word.length, listed.length) >= 3
  && (listed.startsWith(word) || word.startsWith(listed)) && !(PATRONYMIC.test(listed) && SURNAME.test(word));

/** Ship prefixes a caller writes before a vessel's name; the lists print the name alone. */
const SHIP = /^\s*(?:(?:the\s+)?(?:motor\s+)?(?:vessel|ship|tanker|oil\s+tanker|cargo\s+ship)\s+)?(?:(?:m\s*[/.]?\s*[tv]|s\s*[/.]\s*s|ss|ms|lpg\/?c|lng\/?c)\b\.?\s*)?(?=\S)/i;

/** The subject without a ship prefix ("M/T Long Xing 627", "MV Ever Given"), or null when it has none. Pure. */
export function withoutShipPrefix(name: string): string | null {
  const bare = name.replace(SHIP, "").trim();
  return bare && bare !== name.trim() && /[\p{L}\p{N}]{2}/u.test(bare) ? bare : null;
}

/** "STATE CORPORATION ROSTEC": the two words together, in front, are a Russian legal form. "State" anywhere else is a word of the name. */
const STATE_CORPORATION = /^\s*(?:the\s+)?(?:russian\s+)?state\s+corporation\s+["“”„«»'‘’]*(?=\S)/i;

/**
 * The one distinctive word that names the corporation, or null. More words are left as they are: "State Corporation Deposit
 * Insurance Agency" without its form is the name of agencies in other countries. Pure.
 */
export function withoutStateForm(name: string): string | null {
  const bare = name.replace(STATE_CORPORATION, "").trim();
  if (bare === name.trim()) return null;
  const words = nameTokens(bare);
  return words.length === 1 && words[0]!.length >= 4 && !DESCRIPTORS.has(words[0]!) ? bare : null;
}

/** The names of one set of lists as words: `names[p][k]` are the words of party p's name k (0 is the primary name). */
export interface WordIndex { lists: SanctionsLists; names: string[][][]; vocabulary: string[]; ids: Int32Array[][];
  /** Party to its names less the state-corporation form, as words, beside the number of the name they come from. */ stateForms: Map<number, Array<{ k: number; tokens: string[] }>> }
let index: WordIndex | null = null;
let candidates = new Map<string, Uint8Array>();

/** Built once for each load of the lists. */
export function wordIndexOf(lists: SanctionsLists): WordIndex {
  if (index?.lists === lists) return index;
  const at = new Map<string, number>();
  const read = new Map<string, string[]>(); // the lists repeat each other's names
  const names = lists.parties.map((p: ListedParty) => [p.name, ...p.aliases].map((n) => {
    let t = read.get(n);
    if (!t) { t = nameTokens(n); read.set(n, t); }
    return t;
  }));
  const ids = names.map((party) => party.map((tokens) => Int32Array.from(tokens, (t) => {
    let i = at.get(t);
    if (i === undefined) { i = at.size; at.set(t, i); }
    return i;
  })));
  const stateForms: WordIndex["stateForms"] = new Map();
  lists.parties.forEach((p, i) => {
    const bare = [p.name, ...p.aliases].flatMap((n, k) => { const b = withoutStateForm(n); return b ? [{ k, tokens: nameTokens(b) }] : []; });
    if (bare.length) stateForms.set(i, bare);
  });
  index = { lists, names, vocabulary: [...at.keys()], ids, stateForms };
  candidates = new Map();
  return index;
}

/** Which words of the vocabulary `close` accepts for `word`: 1 at their index. Kept, since one request reads a name several ways. */
export function closeWords(ix: WordIndex, word: string, close: (word: string, listed: string) => boolean): Uint8Array {
  let hit = candidates.get(word);
  if (!hit) {
    hit = Uint8Array.from(ix.vocabulary, (l) => (close(word, l) ? 1 : 0));
    if (candidates.size >= 200) candidates.clear();
    candidates.set(word, hit);
  }
  return hit;
}

/** Two numbers that differ are different names: "Long Xing 627" is not LONG XING 626. */
export const numbersDiffer = (a: string, b: string): boolean => a !== b && /^\d+$/.test(a) && /^\d+$/.test(b);

/** Words that say what a party does, not which one: with these alone matched, a name has not matched. */
export const telling = (word: string): boolean => !DESCRIPTORS.has(word);
