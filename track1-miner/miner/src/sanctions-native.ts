/**
 * Names in the original script of a language the name matcher does not romanise: Arabic, Persian, Hebrew, Chinese, Japanese,
 * Korean, Thai and others.
 *
 * OFAC prints Latin names only. The UN (NAME_ORIGINAL_SCRIPT), the UK (NameNonLatinScript) and the EU (nameAlias) also print
 * the spelling in the party's own script, so an exact original-script alias is matched as the string it is, not through a
 * romanisation that would be a guess. A name in such a script that matches no alias is never a clearance: the listed party may
 * be printed in Latin letters only (sanctions.ts answers `unknown`).
 */
import type { ListedParty, SanctionsLists } from "./sanctions-lists";
import { stripInvisible } from "./sanctions-names";

const READ = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]/u;
const LETTER = /\p{L}/u;
/** Letters of one alphabet written in several shapes: Persian and Arabic yeh and kaf, alef with a hamza or madda, final Hebrew forms. */
const FOLD: Record<string, string> = {
  "ی": "ي", "ى": "ي", "ې": "ي", "ئ": "ي", "ک": "ك", "ڪ": "ك", "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ة": "ه", "ۀ": "ه", "ہ": "ه", "ؤ": "و",
  "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ",
};

/** Does any letter of the name belong to a script the matcher does not read (neither Latin, Cyrillic nor Greek)? */
export const hasOtherScript = (name: string): boolean => [...stripInvisible(name)].some((c) => LETTER.test(c) && !READ.test(c));

/** Words of a name in a comparable form: NFKC, no marks or tatweel or invisible characters, folded letters, lower case. */
export function nativeTokens(s: string): string[] {
  const t = stripInvisible(String(s ?? "").slice(0, 2_000)).replace(/ـ/g, "").normalize("NFKC").replace(/\p{M}/gu, "").toLowerCase();
  return [...t].map((c) => FOLD[c] ?? c).join("").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

export interface NativeHit { party: ListedParty; alias: string; score: number }

interface Entry { party: ListedParty; alias: string; tokens: string[] }
const indexes = new WeakMap<SanctionsLists, { byKey: Map<string, Entry[]>; all: Entry[] }>();

function indexOf(lists: SanctionsLists): { byKey: Map<string, Entry[]>; all: Entry[] } {
  let ix = indexes.get(lists);
  if (!ix) {
    ix = { byKey: new Map(), all: [] };
    for (const party of lists.parties) {
      for (const alias of [party.name, ...party.aliases]) {
        if (!hasOtherScript(alias)) continue;
        const tokens = nativeTokens(alias).filter((w) => [...w].some((c) => LETTER.test(c) && !READ.test(c)));
        if (!tokens.length) continue;
        const e = { party, alias, tokens };
        ix.all.push(e);
        const key = tokens.join("");
        ix.byKey.set(key, [...(ix.byKey.get(key) ?? []), e]);
      }
    }
    indexes.set(lists, ix);
  }
  return ix;
}

/**
 * Listed parties with an alias in the subject's original script. Score 1: the same words (spacing, marks and the letter
 * shapes above do not count). Score 0.9: two or more subject words are all words of a longer listed alias (a possible match,
 * for review). Best first, at most five parties. Pure given the lists.
 */
export function nativeHits(lists: SanctionsLists, name: string): NativeHit[] {
  const words = nativeTokens(name).filter((w) => [...w].some((c) => LETTER.test(c) && !READ.test(c)));
  if (!words.length) return [];
  const ix = indexOf(lists);
  const out = new Map<ListedParty, NativeHit>();
  const add = (e: Entry, score: number): void => { if ((out.get(e.party)?.score ?? 0) < score) out.set(e.party, { party: e.party, alias: e.alias, score }); };
  for (const e of ix.byKey.get(words.join("")) ?? []) add(e, 1);
  if (words.length >= 2) {
    for (const e of ix.all) if (words.every((w) => e.tokens.includes(w))) add(e, 0.9);
  }
  return [...out.values()].sort((a, b) => b.score - a.score).slice(0, 5);
}
