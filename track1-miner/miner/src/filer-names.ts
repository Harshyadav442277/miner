/**
 * Which listed SEC registrant a company name means. Pure: the ticker file's rows are passed in, in the file's own order,
 * which runs from the largest company down (read 2026-12-28; SEC does not document it).
 *
 * Names are compared word for word. Similar spelling is not used: it read Verizon as Veritone, PayPal as PayPay, Toyota as
 * TOYO and Mars as MARCUS (2026-12-28). A name that fits no company, or several, is left unanswered.
 */
import { nameTokens } from "./sanctions-names";

export interface TickerRow { cik: number; ticker: string; title: string; tokens: string[] }
/** `read_as`: the name begins this longer title and was taken for it, which the answer says. */
export type Filer = { cik: number; title: string; read_as?: true };

/** Words a registrant's title may add to a brand without becoming another name ("AMAZON COM INC" is the brand Amazon). */
const BRAND_FILLER = new Set(["com", "dot", "company", "co", "the", "group", "holding", "holdings", "international", "intl", "corporation", "incorporated"]);
/** Words that make a longer title the same company only when one listed filer fits ("Coinbase Global, Inc."). */
const WIDER_FILLER = new Set([...BRAND_FILLER, "global", "platforms", "technologies", "technology", "systems", "entertainment", "worldwide", "brands", "motors", "class"]);
export const isFiller = (w: string): boolean => WIDER_FILLER.has(w);

/** Household names whose registrant is titled otherwise, to the ticker. */
const EVERYDAY: Record<string, string> = {
  jpmorgan: "JPM", jpmorganchase: "JPM", google: "GOOGL", facebook: "META", goldman: "GS", berkshire: "BRK-B", exxon: "XOM",
  citi: "C", pepsi: "PEP", coke: "KO", tsmc: "TSM", johndeere: "DE", pg: "PG",
};

/** A bare name is taken for a longer title only when that company is among this many largest: "Citi" is not Citi Trends. */
const LARGE = 2_000;
/** Of several large companies whose titles begin with the name, the first is meant only when it stands this far ahead of the next. */
const AHEAD = 6;
/** Words that open too many companies' names, private ones included, for the largest to be meant ("Enterprise" the car hire firm). */
const OPENERS = new Set(["general", "american", "america", "united", "first", "national", "enterprise", "global", "new", "great", "capital", "home", "us", "royal", "standard"]);
/** A legal form that marks a full registered name, which a longer title is not ("Siemens AG" is not Siemens Energy AG). */
const FULL_NAME = /\b(?:ag|gmbh|llc|l\.l\.c|ltd|limited|plc|n\.?v|s\.?a|s\.?e|s\.?p\.?a|b\.?v|llp|lp|kg|aktiengesellschaft)\.?\s*$/i;

/** A filer's name as words: no apostrophes ("Macy's" is MACYS), no "/DE/" or "/NEW" after the title, "Aktiengesellschaft" as "AG". */
export const filerTokens = (name: string): string[] =>
  nameTokens(name.replace(/['’`]/g, "").replace(/\s*\/\s*[A-Z]{2,4}\s*\/?\s*$/, "").replace(/\baktiengesellschaft\b/gi, "AG"));

const begins = (r: TickerRow, want: string[]): boolean => r.tokens.length > want.length && want.every((w, i) => r.tokens[i] === w);
/** The same words, in any order: "Charles Schwab" is SCHWAB CHARLES CORP. */
export const sameWords = (a: string[], b: string[]): boolean => a.length > 0 && [...a].sort().join(" ") === [...b].sort().join(" ");
const filers = (rows: TickerRow[]): Filer[] => {
  const seen = new Set<number>();
  return rows.filter((r) => !seen.has(r.cik) && seen.add(r.cik)).map(({ cik, title }) => ({ cik, title }));
};

/** Large listed companies whose titles begin with the name, to offer when none can be picked. */
export function listedAlike(rows: TickerRow[], name: string): Filer[] {
  const want = filerTokens(name);
  return want.length ? filers(rows.filter((r) => begins(r, want))).slice(0, 4) : [];
}

function byWords(rows: TickerRow[], want: string[], bare: boolean): Filer[] {
  const same = filers(rows.filter((r) => sameWords(r.tokens, want)));
  if (same.length) return same.slice(0, 3);
  const longer = rows.filter((r) => begins(r, want));
  const adds = (filler: Set<string>): Filer[] => filers(longer.filter((r) => r.tokens.slice(want.length).every((t) => filler.has(t))));
  const plain = adds(BRAND_FILLER);
  if (plain.length) return plain.slice(0, 3);
  const wider = adds(WIDER_FILLER);
  // Constellation Brands is not "Constellation" while the larger Constellation Energy is listed too.
  if (wider.length === 1 && wider[0]!.cik === longer[0]!.cik) return wider;
  if (!bare || want.every((w) => isFiller(w) || OPENERS.has(w))) return [];
  const large = longer.filter((r) => rows.indexOf(r) < LARGE);
  const [one, two] = filers(large);
  if (one) {
    const at = (f: Filer): number => rows.findIndex((r) => r.cik === f.cik) + 1;
    return !two || at(two) >= AHEAD * at(one) ? [{ ...one, read_as: true }] : [];
  }
  // "Disney" stands second in Walt Disney Co: one word that a single listed title holds, and that company a large one.
  if (longer.length || want.length !== 1 || want[0]!.length < 5) return [];
  const holding = filers(rows.filter((r) => r.tokens.includes(want[0]!)));
  return holding.length === 1 && rows.findIndex((r) => r.cik === holding[0]!.cik) < LARGE ? [{ ...holding[0]!, read_as: true }] : [];
}

/**
 * The listed filers a ticker or name means, at most three. With `bare`, a name also stands for the one large company whose
 * title it begins ("Costco" for COSTCO WHOLESALE CORP /NEW); a registry lookup of a legal name leaves it off.
 */
export function listedFilers(rows: TickerRow[], subject: string, bare: boolean): Filer[] {
  const s = subject.trim();
  const want = filerTokens(s);
  const ticker = /^[A-Z]{1,5}(?:[.-][A-Z])?$/.test(s) ? rows.findIndex((r) => r.ticker === s.replace(".", "-")) : -1;
  if (ticker >= 0) {
    // "HP" is the ticker of Helmerich & Payne and the whole name of HP INC: the larger company is meant.
    const named = rows.findIndex((r) => sameWords(r.tokens, want));
    return filers([rows[named >= 0 && named < ticker ? named : ticker]!]);
  }
  const known = EVERYDAY[s.toLowerCase().replace(/[^a-z]/g, "")];
  const row = known ? rows.find((r) => r.ticker === known) : undefined;
  if (row) return filers([row]);
  if (!want.length) return [];
  const loose = bare && !FULL_NAME.test(s);
  const hit = byWords(rows, want, loose);
  // A question's possessive is taken off before this, so "McDonald's 10-K" arrives as "McDonald".
  return hit.length || /s$/.test(want.at(-1)!) ? hit : byWords(rows, [...want.slice(0, -1), `${want.at(-1)}s`], loose);
}
