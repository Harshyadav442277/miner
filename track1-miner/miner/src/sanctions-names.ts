/**
 * Party names as comparable words, for sanctions, registry and EDGAR matching.
 *
 * Callers write names the way they read them, not the way a list prints them: in Cyrillic ("Сбербанк"),
 * with Cyrillic look-alike letters inside a Latin word, abbreviated ("Lazarus Grp."), with digits for
 * letters ("Gr1nex"), or as a domain ("Suex dot io"). Every such form, measured on paid requests of
 * 2026-11-01/02 (GAPS G258), is folded here into the same words the list's own spelling gives.
 */

// BGN/PCGN romanisation, the one OFAC's Russian names mostly follow ("OBSHCHESTVO", "SBERBANK").
const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l",
  м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch",
  ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya", є: "ye", і: "i", ї: "yi", ґ: "g", ј: "j",
};
// Cyrillic and Greek letters that look Latin ("Gаrаntex" with Cyrillic а, "ΑΤLΑS" with Greek Α and Τ).
const LOOKALIKE: Record<string, string> = {
  а: "a", в: "b", е: "e", ё: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x",
  і: "i", ј: "j", ѕ: "s",
  α: "a", β: "b", ε: "e", ζ: "z", η: "h", ι: "i", κ: "k", μ: "m", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x",
  Ν: "n", Υ: "y", // capitals whose lower case looks like another letter
};
const FOREIGN = /[Ͱ-ϿЀ-ӿ]/g;

/**
 * How a word mixing scripts is read: by sound (phonetic), by shape (lookalike), or by whichever its letters
 * mostly are (auto). A word with no Latin letter is always read by sound.
 */
export type Fold = "auto" | "phonetic" | "lookalike";

function latinWord(w: string, fold: Fold): string {
  const foreign = (w.match(FOREIGN) ?? []).length;
  if (!foreign) return w;
  const lat = (w.match(/[a-z]/gi) ?? []).length;
  const byShape = lat > 0 && (fold === "lookalike" || (fold === "auto" && lat > foreign));
  const first = byShape ? LOOKALIKE : CYRILLIC;
  const second = byShape ? CYRILLIC : LOOKALIKE;
  return [...w].map((c) => {
    const lower = c.toLowerCase();
    return first[c] ?? first[lower] ?? second[c] ?? second[lower] ?? c;
  }).join("");
}

/** Cyrillic and Greek to Latin, word by word. Before NFKD, which would turn й into и. */
export const latinise = (s: string, fold: Fold = "auto"): string =>
  s.split(/(\s+)/).map((w) => latinWord(w, fold)).join("");

/** Legal forms, honorifics and connectives: they say what a party is, not which one. */
const NOISE = new Set(["mr", "mrs", "ms", "dr", "the", "ltd", "llc", "inc", "co", "corp", "corporation",
  "incorporated", "company", "limited", "plc", "jsc", "pjsc", "ojsc", "ooo", "oao", "zao", "pao", "ao", "gmbh", "ag",
  "sa", "srl", "sro", "ou", "bv", "nv", "llp", "lp", "fzc", "fze", "fzco", "sal", "pte", "bhd", "sdn", "spa", "sarl",
  "public", "joint", "stock", "liability", "obshchestvo", "aktsionernoe", "publichnoe", "zakrytoe", "otkrytoe",
  "of", "and", "dot"]);
const LONG_NOISE = [...NOISE].filter((w) => w.length >= 6);
/** A legal-form word with a slip in it ("LIIMTED", "CMOPANY", "COMPNAY") is as much noise as the word: one edit, 6+ letters. */
const typoOfNoise = (t: string): boolean => {
  if (t.length < 6) return false;
  // Asked once a word: a cold instance reads 200,000 list words, 50,000 of them distinct.
  let typo = noiseTypos.get(t);
  if (typo === undefined) {
    // One slip leaves the first two letters alike, shifted by one or swapped, so the distance is worked out for few words.
    typo = LONG_NOISE.some((n) => Math.abs(n.length - t.length) <= 1 && (t[0] === n[0] || t[1] === n[1] || t[1] === n[0] || t[0] === n[1]) && editDistance(t, n) <= 1);
    if (noiseTypos.size < 100_000) noiseTypos.set(t, typo);
  }
  return typo;
};
const noiseTypos = new Map<string, boolean>();
const ABBREVIATIONS: Record<string, string> = {
  grp: "group", mkt: "market", intl: "international", hldg: "holding", hldgs: "holdings", svc: "service",
  svcs: "services", mgmt: "management", assn: "association", natl: "national", mfg: "manufacturing", bros: "brothers",
};
// Digits written for letters inside a word: "gr1nex", "l4zarus". A leading digit ("3m") stays a digit.
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t" };

/**
 * Invisible and blank-looking code points: everything Unicode marks Default_Ignorable (zero-width characters and joiners, soft
 * hyphen, variation selectors, tag characters and the Hangul fillers U+115F, U+1160, U+3164 and U+FFA0, which are letters by
 * category), the format class, the braille blank U+2800, and symbols and emoji (\p{So}, \p{Sk}). A caller can paste one anywhere
 * in a name; it must never change which party the name is.
 */
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}\u2800\p{So}\p{Sk}]/gu;
/** The character class as a regex source, to let a pattern allow invisible characters between its characters. */
export const INVISIBLE_SOURCE = INVISIBLE.source;

/**
 * Symbols that are letters or digits written in another shape (circled, parenthesised, squared, negative circled or squared
 * letters) are that letter: they must not be deleted with the other symbols. A symbol whose compatibility form is more than one
 * letter ("\u2122" is "TM") is a symbol and goes with the rest.
 */
export function foldCompat(s: string): string {
  return s.replace(/\p{So}/gu, (c) => {
    const cp = c.codePointAt(0)!;
    if (cp >= 0x1f150 && cp <= 0x1f169) return String.fromCharCode(0x41 + cp - 0x1f150);
    if (cp >= 0x1f170 && cp <= 0x1f189) return String.fromCharCode(0x41 + cp - 0x1f170);
    return c.normalize("NFKC").match(/^\(?([A-Za-z0-9])\)?$/)?.[1] ?? c;
  });
}
// NFKC as well, for wallets and original-script words: a fullwidth address is that address.
export const stripInvisible = (s: string): string => foldCompat(String(s ?? "")).replace(INVISIBLE, "").normalize("NFKC");
export const hasInvisible = (s: string): boolean => new RegExp(INVISIBLE.source, "u").test(String(s ?? ""));

/**
 * `gap` reads each invisible character as a word break instead of nothing: one is a joiner inside a word ("Vik<ZWSP>tor") and
 * the other a separator between two ("Viktor<U+2800>Vekselberg"), and a character cannot say which, so screenParties scores both.
 */
export function nameTokens(s: string, fold: Fold = "auto", gap = false): string[] {
  const raw = String(s ?? "").slice(0, 2_000);
  // Printable ASCII holds no look-alike, invisible or accented character and no symbol to fold, except "^" and "`", which are
  // deleted as symbols: the other steps would leave it as it is.
  const folded = (/^[ -\]_a-~]*$/.test(raw) ? raw
    : latinise(raw.replace(/\p{So}/gu, (c) => foldCompat(c)).replace(INVISIBLE, gap ? " " : ""), fold).normalize("NFKD").replace(/\p{M}/gu, "")).toLowerCase();
  // "Limited liability company" in Russian: one legal form of four words. Each step only where it can change something.
  const plain = folded.includes("ogranichenn") ? folded.replace(/\bs\s+ogranichenn\w*\s+otvetstvennost\w*/g, " ") : folded;
  const spelled = /[013457]/.test(plain) ? plain.replace(/(?<=[a-z])[013457](?=[a-z])/g, (d) => LEET[d]!) : plain;
  const words = spelled.replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean)
    // Own keys only: the token "constructor" (OFAC SDN 51153) read Object.prototype.constructor and crashed the matcher
    // for every name with a one-letter word ("A.P. Moller-Maersk", "J.P. Morgan"), production 2026-12-04.
    .map((t) => (Object.hasOwn(ABBREVIATIONS, t) ? ABBREVIATIONS[t]! : t.slice(0, 40)));
  // "S.A." arrives as "s" "a": joined, it is a legal form and goes; initials stay.
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    let j = i;
    while (j < words.length && words[j]!.length === 1) j++;
    if (j - i > 1 && NOISE.has(words.slice(i, j).join(""))) { i = j - 1; continue; }
    if (!NOISE.has(words[i]!) && !typoOfNoise(words[i]!)) out.push(words[i]!);
  }
  return out;
}

/**
 * Words a caller adds to a listed name without changing which party it is ("Grinex Exchange" for GRINEX),
 * and domain endings ("suex.io"). Sanctions matching may skip one of these when it matches nothing.
 */
export const DESCRIPTORS = new Set(["exchange", "platform", "services", "service", "holdings", "holding", "group",
  "market", "marketplace", "network", "protocol", "labs", "global", "international", "trading", "technologies",
  "solutions", "systems", "ventures", "io", "com", "net", "org", "cc", "ru", "xyz", "app"]);

/**
 * Ranks, styles and offices a caller puts before a person's name. They are not noise for every matcher (a registry lookup of
 * "General Electric" needs "general"), so sanctions screening removes them from the subject only, and the whole name is still
 * compared as well: the better reading counts.
 */
export const TITLES = new Set(["president", "vice", "prime", "minister", "chairman", "chairwoman", "general", "gen", "colonel", "col", "major",
  "captain", "capt", "commander", "cdr", "admiral", "adm", "lieutenant", "lt", "sergeant", "sgt", "marshal", "ayatollah", "sheikh",
  "shaykh", "sheik", "imam", "mullah", "sayyid", "hajji", "prince", "princess", "king", "queen", "emir", "sultan", "sir", "dame",
  "lord", "lady", "senator", "governor", "mayor", "ambassador", "judge", "professor", "prof", "excellency", "honorable", "hon",
  "mister", "madam", "director", "secretary", "deputy", "miss", "mx", "reverend", "rev", "father", "chief", "comrade"]);

/** Edit distance with adjacent swaps, for deciding whether a one-word name is a near-exact spelling. */
export function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}
