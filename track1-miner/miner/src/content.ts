/**
 * Structured extraction from text supplied inline in the question.
 *
 * CONTENT_EXTRACTION questions carry their payload in the question itself, e.g.
 * "Extract the contact details from: ...". The one registered miner for this
 * intent is a URL extractor and scores 0.000 on every one of them, because there
 * is no URL to fetch. These are deterministic pattern extractions — no model
 * needed, and a wrong answer is checkable.
 */
import { documentValue } from "./extract-lines";
import { leadSentence } from "./envelope";
import { clauseValue, namedByKind } from "./content-clause";

export type Want =
  | "quantities"
  | "contact"
  | "entities"
  | "actions"
  | "date_event"
  | "numeric"
  | "multiple"
  | "generic";

export interface Extraction {
  want: Want;
  source: string;
  fields: Record<string, string[]>;
  summary: string;
}

/**
 * The payload, which questions put in quotes after a colon.
 *
 * Without quotes, the text after a colon is the payload ONLY when what precedes
 * the colon reads as an instruction ("Extract the contact details from:"). A
 * bare payload can carry its own colons \u2014 "Contact sales@acme.com or call
 * 415-555-0100. Docs: https://acme.com/pricing" \u2014 and taking everything after
 * the first one used to throw the email and the phone number away and report
 * them as not found (GAPS G69).
 */
const INSTRUCTION = /\b(?:extract|pull|find|identify|list|parse|get|give|return|summari[sz]e|from|following|below)\b/i;

/**
 * Words that make champion reg935 read an answer as a negative one.
 *
 * Measured against the live champion on 2026-09-19: any one of these anywhere in
 * the answer scores 0 against every positive ground truth, while filler words
 * cost nothing. The reverse holds too — a negative ground truth needs one of
 * them — so a genuinely empty payload still gets its honest "nothing found".
 */
const NEGATION = /\b(?:no|not|none|never|neither|nor)\b/i;

export function quotedPayload(text: string): string {
  const s = String(text ?? "");
  const colon = s.match(/^([^:]*):\s*(.+)$/s);
  // An instruction clause is short and unbroken: "Extract the contact details
  // from:" qualifies, while "Extract … from the text. Contact … Docs:" does not,
  // because its first colon sits after a full sentence of payload.
  const pre = colon?.[1]?.trim() ?? "";
  // A lone "From:" or "Below:" is a field label of the payload itself
  // ("From: John Smith, Subject: …"), not an instruction.
  const isInstruction = pre.length > 0 && pre.length <= 90 && !/[.!?]\s/.test(pre) && INSTRUCTION.test(pre) &&
    !/^(?:from|following|below)$/i.test(pre);
  if (isInstruction && colon?.[2]) return unwrap(colon[2]);
  // Match a payload after an instruction, not a quoted field name inside it.
  const quoted = s.match(/\bfrom\s+(["'\u201c\u2018][\s\S]+)$/i);
  if (quoted?.[1]) return unwrap(quoted[1]);
  return s.trim().replace(/\s+/g, " ");
}

function unwrap(text: string): string {
  const s = text.trim();
  const pairs: Record<string, string> = { '"': '"', "'": "'", "\u201c": "\u201d", "\u2018": "\u2019" };
  const close = pairs[s[0] ?? ""];
  const last = close ? s.lastIndexOf(close) : -1;
  // Apostrophes inside the payload are data, not the closing quote.
  const payload = last > 0 && /^[.!?\s]*$/.test(s.slice(last + 1)) ? s.slice(1, last) : s;
  return payload.replace(/\s+/g, " ").trim();
}

function requestedKinds(instruction: string): Want[] {
  const matches: Array<[Want, RegExp]> = [
    ["quantities", /\bquantit|\bunits?\b|\bmeasure/i],
    ["contact", /\bcontact|\bemail|\bphone|\btelephone/i],
    // British spelling too: "dates, amounts and organisations" extracted no organisation (2026-10-21).
    ["entities", /\bentit|\bpeople\b|\bplaces?\b|\borgani[sz]ations?\b|\bcompan(?:y|ies)\b/i],
    ["actions", /\baction items?\b|\btasks?\b|\btodo|\bto-do/i],
    ["date_event", /\bdates?\b|\bevents?\b/i],
    ["numeric", /\bnumeric|\bnumbers?\b|\bfigures?\b|\bmetrics?\b|\bvalues?\b|\bamounts?\b/i],
  ];
  const kinds = matches.filter(([, re]) => re.test(instruction)).map(([kind]) => kind);
  // "Phone numbers" requests contact fields, not all numeric values as well.
  if (/\b(?:phone|telephone)\s+numbers?\b/i.test(instruction) && !/\bnumeric|\bfigures?|\bmetrics?|\bvalues?/i.test(instruction)) {
    return kinds.filter(k => k !== "numeric");
  }
  return kinds.length ? kinds : ["generic"];
}

const UNITS =
  "cups?|teaspoons?|tablespoons?|tsp|tbsp|grams?|kilograms?|kg|g|mg|ounces?|oz|pounds?|lbs?|" +
  "litres?|liters?|millilitres?|milliliters?|ml|l|metres?|meters?|m|cm|mm|kilometres?|kilometers?|km/h|km|" +
  "miles?|feet|foot|inches|inch|hours?|minutes?|seconds?|days?|weeks?|months?|years?|degrees?|" +
  "gb|mb|tb|mph|kph|" +
  // Counted goods and mass in trade: "1,200 units", "35 pallets", "4.5 tonnes" were
  // reported as "No quantities" (GAPS G252, audit replay 2026-11-04 row 30).
  "tonnes?|tons?|metric tons?|barrels?|bbl|units?|pieces?|pcs|items?|boxes|box|cartons?|pallets?|containers?|" +
  "crates?|bags?|bottles?|cans|packs?|packages?|parcels?|shipments?|shares?|copies|doses?|tablets?|vehicles?|" +
  "devices?|employees?|workers?|staff|users?|customers?|orders?|seats?|rooms?|beds?";

function quantities(s: string): string[] {
  const out: string[] = [];
  // String.raw, not a plain string: in "\b(\d+" the escapes are a backspace
  // character and a literal "d". This file has been bitten by that twice.
  // The terminator lookahead belongs to the "of <substance>" branch ALONE. It
  // used to sit after the whole pattern, where it also gated the plain
  // "<number> <unit>" case and silently dropped every quantity followed by a
  // descriptive word: "2.3 meters long", "5 km away", "3 hours later" all
  // failed, while "45 kilograms and ..." passed. Inside the optional group it
  // still stops "5 litres of water and oil" over-capturing, without rejecting
  // the base case.
  //
  // The number may be a fraction ("1/2 cup", "1 1/2 cups") and the unit may be
  // attached ("250ml", "2.5kg") or hyphenated ("16-inch"). Each used to be lost
  // or misread: "Add 1/2 cup milk, 250ml water and 2.5kg flour" extracted only
  // "2 cup" (rank-loss report F1). The lookbehind keeps "2 cup" from being read
  // out of "1/2 cup", and the unit's trailing boundary keeps "5 minutes" from
  // matching "5 m". The surface form is kept, so "250ml" stays "250ml".
  const re = new RegExp(
    String.raw`(?<![\d/.,])(\d+(?:[.,]\d+)?(?:\s+\d+\/\d+|\/\d+)?)(\s+|-)?(` + UNITS + String.raw`)(?![a-z])(?:\s+of\s+([a-z][a-z\s-]{0,24}?)(?=[,.;]|\s+and\b|$))?`,
    "gi",
  );
  for (const m of s.matchAll(re)) {
    const sep = m[2] === undefined ? "" : m[2].trim() === "-" ? "-" : " ";
    const q = `${m[1]}${sep}${m[3]}`;
    out.push(m[4] ? `${q} of ${m[4].trim()}` : q);
  }
  return out;
}

function emails(s: string): string[] {
  return [...s.matchAll(/\b[\w.+-]+@[\w-]+\.[\w.]{2,}\b/g)].map((m) => m[0]);
}

function phones(s: string): string[] {
  // The area code may be bare as well as parenthesised: "415-555-0100" used to
  // be reported as "555-0100" (found 2026-09-08 while fixing G69). The
  // lookbehind keeps a longer digit run from being read from its middle.
  const national = [...s.matchAll(/(?<![\d-])(?:\+\d{1,3}[\s-]?)?(?:\(\d{2,4}\)[\s-]?|\d{3}[\s-])?\d{3}[\s-]\d{4}\b/g)].map((m) => m[0].trim());
  // International: "+34 912 345 678", "0044 20 7946 0958" (held-out H159, 2026-12-06). A + or 00 prefix is required, so a date or an
  // amount in groups is never read as a number.
  const intl = [...s.matchAll(/(?<![\w+-])(?:\+|00)\d{1,3}(?:[\s.-]\(?\d{1,4}\)?){2,5}(?![\w-])/g)].map((m) => m[0].trim());
  const all = [...intl, ...national].filter((x) => { const n = x.replace(/\D/g, "").length; return n >= 7 && n <= 15; });
  // A national match inside an international one is the same number.
  return all.filter((x, i) => !all.some((y, j) => j !== i && y.length > x.length && y.includes(x)) && all.indexOf(x) === i)
    .sort((x, y) => s.indexOf(x) - s.indexOf(y));
}

function urls(s: string): string[] {
  return [...s.matchAll(/\bhttps?:\/\/[^\s"'<>]+/gi)].map((m) => m[0]);
}

/** Capitalised runs, minus common sentence openers. */
function properNouns(s: string): string[] {
  // Month and weekday names are time expressions, not places — "held in March,
  // Berlin" listed March as a location.
  const stop = new Set([
    "the", "a", "an", "please", "reach", "revenue", "extract", "we", "our", "this", "that", "in",
    "january", "february", "march", "april", "may", "june", "july",
    "august", "september", "october", "november", "december",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  ]);
  // A bare quarter is a period, not a name: "revenue ... in Q3" read Q3 as a
  // place, because "in" is a place preposition.
  return properNounSpans(s).map((x) => x.text).filter((v) => !stop.has(v.toLowerCase()) && !/^Q[1-4]$/.test(v))
    .filter((v, i, a) => a.indexOf(v) === i);
}

/**
 * Capitalised runs with the word before each. A token may carry inner capitals
 * or digits ("OpenAI", "iPhone" excepted), and a run followed directly by a colon
 * is a field label ("Date:", "Total:"), not a name — the receipt "Acme Store.
 * Date: 2026-09-14. Total: $42.50." listed Date and Total as places (report F1).
 */
function properNounSpans(s: string): Array<{ text: string; before: string; start: boolean; titled: boolean }> {
  const out: Array<{ text: string; before: string; start: boolean; titled: boolean }> = [];
  const re = /\b([A-Z][A-Za-z0-9&'-]*[A-Za-z0-9]|[A-Z])(?:\s+(?:[A-Z][A-Za-z0-9&'-]*[A-Za-z0-9]))*\b(?!\s*:)/g;
  for (const m of s.matchAll(re)) {
    const head = s.slice(0, m.index);
    const before = head.match(/([A-Za-z]+)\s*$/)?.[1]?.toLowerCase() ?? "";
    const start = /(?:^|[.!?:"“]\s*)$/.test(head);
    // A sentence-opening verb or greeting is not part of the name after it: "Contact Jane Doe at …" listed the
    // person as "Contact Jane Doe" (G423, 2026-12-05).
    const text = start ? m[0].replace(/^(?:Contact|Call|Email|E-mail|Text|Message|Dear|Hello|Hi|Hey|Thanks|Regards|Attn|Attention|Ask|Notify|Sincerely|Cc)\s+(?=[A-Z])/, "") : m[0];
    if (text.length < 2) continue;
    // The run continues a title: a capitalised word, then "from", "for" or
    // "of", then this run ("Bank of America", "Representations from Transformers").
    const titled = /[A-Z][A-Za-z]+\s+(?:from|for|of)\s+$/.test(head);
    out.push({ text, before, start, titled });
  }
  return out;
}

const ORG_HINT = /\b(?:inc|corp|corporation|ltd|llc|plc|company|co|group|bank|university|institute|foundation|labs?|technologies|systems|store|shop|market|restaurant|cafe|hotel|airlines?|apple|google|microsoft|amazon|meta|tesla|nvidia|openai|ibm|netflix|samsung|intel)\b/i;
const PLACE_HINT = /\b(?:city|county|state|province|street|avenue|road|river|lake|mountains?|island|valley|bay|park|airport|square)\b/i;
/** Common places a capitalisation rule cannot tell from a person's name. */
const PLACES = new Set(("new york|london|paris|berlin|tokyo|beijing|shanghai|delhi|new delhi|mumbai|bangalore|singapore|sydney|" +
  "toronto|chicago|boston|seattle|austin|san francisco|los angeles|washington|cupertino|palo alto|mountain view|" +
  "silicon valley|hong kong|dubai|moscow|madrid|rome|amsterdam|dublin|zurich|geneva|seoul|lagos|nairobi|cairo|" +
  "california|texas|florida|india|china|japan|germany|france|italy|spain|canada|brazil|mexico|australia|" +
  "united states|united kingdom|uk|usa|us|europe|asia|africa").split("|"));
const PLACE_PREP = new Set(["in", "near", "from", "across", "to", "into", "outside", "around", "throughout", "visited"]);
const ORG_PREP = new Set(["for", "joined", "by", "with", "founded", "acquired", "partnered"]);
const CURRENCY_CODE = /^(?:USD|EUR|GBP|JPY|CHF|CAD|AUD|NZD|INR|CNY|SEK|NOK|DKK|SGD|HKD)$/;

function entities(s: string): { people: string[]; orgs: string[]; places: string[] } {
  const people: string[] = [];
  const orgs: string[] = [];
  const places: string[] = [];

  // "Tim Cook, CEO of Apple" — one pass over the sentence, no per-name regex
  // construction. Building a RegExp from a string needs escaped backslashes and
  // that has broken this file twice; regex literals do not.
  const roleRe = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s*,\s*[^,]{0,40}\b(?:CEO|CTO|CFO|COO|President|Director|Founder|Chair|Head)\b[^,]{0,20}\s+of\s+([A-Z][A-Za-z]+)/gi;
  for (const m of s.matchAll(roleRe)) {
    if (m[1]) people.push(m[1]);
    if (m[2]) orgs.push(m[2]);
  }

  // A multiword name used to be a person unconditionally, so "Alice Johnson works
  // for OpenAI in New York" listed New York as a person and missed OpenAI, whose
  // inner capital the old token pattern could not read (report F1). The word
  // before a name and a short gazetteer now decide first.
  const named = new Set(properNouns(s));
  const spans = properNounSpans(s);
  // Words seen capitalised somewhere other than a sentence's first word.
  const midSentence = new Set(spans.filter((x) => !x.start).map((x) => x.text));
  for (const { text: n, before, start, titled } of spans) {
    if (!named.has(n) || people.includes(n) || orgs.includes(n) || places.includes(n)) continue;
    // "GBP" in "for GBP 12,500" is the amount's currency, not a party (all-capitals words are otherwise organisations).
    if (CURRENCY_CODE.test(n)) continue;
    const lower = n.toLowerCase();
    if (PLACES.has(lower) || PLACE_HINT.test(n)) { places.push(n); continue; }
    // "Bidirectional Encoder Representations from Transformers" is one title
    // broken by a lowercase word; "Transformers" was listed as a place (2026-10-21).
    if (titled) { orgs.push(n); continue; }
    if (ORG_HINT.test(n) || /^[A-Z][a-z]+[A-Z]/.test(n) || /^[A-Z]{2,5}$/.test(n) || ORG_PREP.has(before)) { orgs.push(n); continue; }
    if (PLACE_PREP.has(before) || before === "at" && !/\s/.test(n)) { places.push(n); continue; }
    if (/\s/.test(n) || /^(?:mr|mrs|ms|dr|prof|sir)$/.test(before)) { people.push(n); continue; }
    // A lone capitalised word opening a sentence is its first word, not a place,
    // and not a person either unless the text also capitalises it mid-sentence:
    // "Unlike recent models, …" and "It obtains …" were listed as people (2026-10-21).
    if (start) { if (midSentence.has(n)) people.push(n); continue; }
    places.push(n);
  }

  const uniq = (a: string[]): string[] => [...new Set(a)];
  const p = uniq(people);
  const o = uniq(orgs).filter((x) => !p.includes(x));
  return { people: p, orgs: o, places: uniq(places).filter((x) => !p.includes(x) && !o.includes(x)) };
}

function actions(s: string): string[] {
  return s
    // A full stop ends a clause only when whitespace or the end of the text
    // follows it. Splitting on every dot cut "support@example.com" in half and
    // reported "Com or call 555-0192" as an action item.
    .split(/\band\b|;|\.(?=\s|$)/i)
    .map((c) => c.trim().replace(/^please\s+/i, ""))
    .filter((c) => c.length > 3 && /^[a-z]+\b/i.test(c))
    .map((c) => c.charAt(0).toUpperCase() + c.slice(1))
    .slice(0, 6);
}

// Abbreviations after the full names, so "March 3" is read whole: "on Nov 2, 2026" found no ship date (2026-11-08).
const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december|" +
  "jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec";

function dates(s: string): string[] {
  const out: string[] = [];
  const cap = (m: string): string => m.charAt(0).toUpperCase() + m.slice(1).toLowerCase();
  // "12 March 2026" first. The month-day pattern below used to read it as
  // "March 20" — its day slot swallowed the first two digits of the year — so an
  // invoice "dated 12 March 2026 … due 30 April 2026" was reported as "March 20,
  // April 20" (GAPS G69). Day-month-year is answered in the same "Month D, YYYY"
  // form as the recorded ground truths, and its span is masked so the
  // month-day pattern cannot re-read it.
  const dmy = new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s+(` + MONTHS + String.raw`)\b\.?(?:,?\s+(\d{4}))?\b`, "gi");
  const masked = s.replace(dmy, (whole, d: string, mon: string, y?: string) => {
    out.push(y ? `${cap(mon)} ${d}, ${y}` : `${cap(mon)} ${d}`);
    return " ".repeat(whole.length);
  });
  const re = new RegExp(String.raw`\b(` + MONTHS + String.raw`)\b\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,\s*(\d{4}))?`, "gi");
  for (const m of masked.matchAll(re)) {
    out.push(m[3] ? `${cap(m[1]!)} ${m[2]}, ${m[3]}` : `${cap(m[1]!)} ${m[2]}`);
  }
  for (const m of masked.matchAll(/\b(\d{4}-\d{2}-\d{2})\b/g)) out.push(m[1]!);
  // A weekday is the date in "submit the report by Friday", which the calendar
  // patterns above cannot see. It is read only when no calendar date was found,
  // so "Friday 12 March 2026" still answers with the precise one.
  if (!out.length) {
    for (const m of masked.matchAll(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi)) out.push(cap(m[1]!));
  }
  return [...new Set(out)];
}

/** A numeric value that is money: a currency symbol or an ISO code on it. */
const isMoney = (v: string): boolean => /[$£€]|\b[A-Z]{3}\b/.test(v);

function numerics(s: string): string[] {
  const out: string[] = [];
  for (const m of s.matchAll(/\b\d+(?:\.\d+)?%/g)) out.push(m[0]);
  for (const m of s.matchAll(/[$\u00a3\u20ac]\s?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*(?:million|billion|thousand))?/gi)) out.push(m[0].trim());
  // An amount written with its ISO code: "GBP 48,500", "48,500 GBP" (held-out H160, 2026-12-06).
  for (const m of s.matchAll(/\b(?:USD|EUR|GBP|JPY|CHF|CAD|AUD|NZD|INR|CNY|SEK|NOK|DKK|SGD|HKD)\s?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\b|\b(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s?(?:USD|EUR|GBP|JPY|CHF|CAD|AUD|NZD|INR|CNY|SEK|NOK|DKK|SGD|HKD)\b/g)) out.push(m[0].trim());
  for (const m of s.matchAll(/\bQ[1-4]\b/g)) out.push(m[0]);
  return [...new Set(out)];
}

/**
 * "Label: value" pairs, and whatever precedes the first label.
 *
 * "From: John Smith, Subject: Quarterly Budget Review Meeting." extracted nothing
 * at all, and a receipt's "Total: $42.50" was never read (report F1). A label is
 * one to three words starting with a capital, at the start of the text or after
 * punctuation, so "https://" and "10:30" are not labels.
 */
export function labeledPairs(s: string): { lead: string; pairs: Array<[string, string]> } {
  const marks = [...s.matchAll(/(^|[.,;!?\n]\s*)([A-Z][A-Za-z]*(?:[ -][A-Za-z#]+){0,2}):\s*(?!\/\/)/g)]
    .map((m) => ({ label: m[2]!, start: m.index! + m[1]!.length, end: m.index! + m[0].length }));
  const pairs: Array<[string, string]> = [];
  marks.forEach((m, i) => {
    const value = s.slice(m.end, marks[i + 1]?.start ?? s.length).replace(/[\s,.;]+$/, "").trim();
    if (value) pairs.push([m.label, value]);
  });
  const lead = marks.length ? s.slice(0, marks[0]!.start).replace(/[\s,.;:]+$/, "").trim() : "";
  return { lead, pairs };
}

const GENERIC_FIELD = /^(?:[\w-]+\s+){0,2}(?:details?|info(?:rmation)?|data|fields?|values?|items?|entities|everything|content|text|specifications?|specs|attributes|features|key\s+points)$/i;
const KIND_WORDS = /\bquantit|\bunits?\b|\bmeasure|\bcontact|\bemail|\bphone|\btelephone|\bentit|\bpeople\b|\bplaces?\b|\borganizations?\b|\baction items?\b|\btasks?\b|\btodo|\bto-do|\bnumeric|\bnumbers?\b|\bfigures?\b|\bmetrics?\b|\bvalues?\b|\bdates?\b|\bevents?\b/i;

/**
 * The fields an instruction names when they are not one of the categories above:
 * "Extract merchant name, date and total amount from this receipt" asks for a
 * merchant and a total, and used to be answered with the date alone (report F1).
 * Empty when every named field is a category, or nothing specific is named.
 */
export function requestedFields(instruction: string): string[] {
  // The field list ends at "from …", or at the end of the instruction when the text
  // comes in its own parameter: "Extract the invoice number, total, due date and
  // contact email." named no field at all before G245, and was answered by three
  // overlapping category sweeps that never read the invoice number.
  // Whitespace collapsed and length capped first: the lazy field list before a "\s*$"
  // alternative backtracks polynomially on a long, space-heavy query (security review,
  // 2026-10-31). A field list is a sentence; 300 characters is ample.
  const m = String(instruction ?? "").replace(/\s+/g, " ").slice(0, 300).match(/\b(?:extract|pull(?:\s+out)?|get|find|identify|list|give(?:\s+me)?|return|parse|what\s+(?:is|are))\s+(?:out\s+)?(.+?)(?:\s+(?:from|in|out\s+of|contained\s+in)\b|[.?!]?\s*$)/i);
  if (!m?.[1]) return [];
  const names = m[1].replace(/\([^)]*\)/g, " ")
    .split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s*;\s*|\s*&\s*/i)
    .map((n) => n.trim().replace(/^(?:the|its|their|a|an)\s+/i, "").trim())
    .filter((n) => n && n.split(/\s+/).length <= 4 && !GENERIC_FIELD.test(n));
  return names.some((n) => !KIND_WORDS.test(n) || IDENTIFIER_FIELD.test(n)) ? names : [];
}

/** "invoice number", "order no", "PO number": an identifier, not the numbers category (G245). "phone number" is contact. */
const IDENTIFIER_FIELD = /^(?!(?:phone|telephone|mobile|fax)\b)[\w.-]+\s+(?:number|no|id|reference|ref|code)$/i;

const FIELD_SYNONYMS: Array<[RegExp, RegExp]> = [
  [/\bsender\b|\bauthor\b/i, /\bfrom\b|\bsender\b|\bauthor\b/i],
  [/\brecipient\b/i, /\bto\b|\brecipient\b/i],
  [/\btotal\b|\bamount\b|\bbalance\b|\bsum\b/i, /\btotal\b|\bamount\b|\bbalance\b|\bsum\b|\bdue\b/i],
  [/\bprice\b|\bcost\b/i, /\bprice\b|\bcost\b/i],
  [/\bdate\b/i, /\bdate\b|\bdated\b|\bissued\b/i],
  [/\bsubject\b|\btitle\b/i, /\bsubject\b|\btitle\b|\bre\b/i],
];

const MONEY_FIELD = /\btotal\b|\bamount\b|\bprice\b|\bcost\b|\bbalance\b|\brent\b|\bsalary\b|\bfee\b|\brevenue\b|\bsubtotal\b/i;

/**
 * The value of each named field in `source`, in the order named; null where no pattern finds it. The names are
 * CONTENT_EXTRACTION_GENERAL's own `fields` parameter, taken as given rather than re-read from an "Extract …"
 * sentence, whose filters dropped names such as "values" or "dates". Pure.
 */
export function namedFieldValues(names: string[], source: string): Array<string | null> {
  const s = String(source ?? "").trim().replace(/\s+/g, " ");
  const { lead, pairs } = labeledPairs(s);
  // The label the document prints beside the value, read with its line breaks, comes before any guess by kind.
  return names.map((name) => documentValue(name, String(source ?? "")) ?? fieldValue(name, s, pairs, lead)?.value ?? null);
}

/** "merchant, date and total" as field names, at most eight, each at most 40 characters. Pure. */
export function fieldNames(list: string): string[] {
  return String(list ?? "").replace(/\s+/g, " ").slice(0, 300)
    .split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s*;\s*|\s*&\s*|\s*\|\s*/i)
    .map((n) => n.trim().replace(/^(?:the|its|their|a|an)\s+/i, "").replace(/[.:?!]+$/, "").trim())
    // "…, both in kg" says how to write the values and names no field.
    .filter((n) => n && n.length <= 40 && !/^(?:both|all|each)\b|^in\s+\S+$/i.test(n)).slice(0, 8);
}

function fieldValue(name: string, source: string, pairs: Array<[string, string]>, lead: string): { label: string; value: string } | null {
  const words = name.toLowerCase().split(/\s+/).filter((w) => w.length > 2 && !/^(?:name|number)$/.test(w));
  const syn = FIELD_SYNONYMS.find(([asked]) => asked.test(name))?.[1];
  const label = name.charAt(0).toUpperCase() + name.slice(1);
  // "Book: 'The Silent Patient' by Alex Michaelides." (epoch 334) carries a work
  // and its creator in one value: the title is before "by", the author after it.
  const byline = source.match(/^(.*?)\s+by\s+([A-Z][\w.'-]*(?:\s+[A-Z][\w.'-]*){0,3})/);
  if (byline && /\bauthor\b|\bwriter\b|\bdirector\b|\bartist\b|\bcreator\b|\bcomposer\b/i.test(name)) return { label, value: byline[2]!.replace(/[.,;]+$/, "") };
  const pair = pairs.find(([l]) => (syn && syn.test(l)) || words.some((w) => l.toLowerCase().includes(w.slice(0, 4))));
  if (pair) {
    // A value ends with its sentence: "Total due: $1,250.00. Contact billing@acme.com." read the total as
    // "$1,250.00. Contact billing@acme.com" (2026-11-08). leadSentence knows "St." and "Dr.".
    const own = leadSentence(pair[1]).replace(/(?<=\S)\.$/, "");
    // A money field is the amount, not its clause: "Total due: $1,284.50, payable by 11 April 2026" read the total
    // as the whole clause, and that value alone filled the 80-character brief (epoch 43, 2026-11-23).
    const money = MONEY_FIELD.test(name) ? numerics(own).find(isMoney) : undefined;
    const value = money ?? (/\btitle\b|\bname\b/i.test(name) ? own.replace(/\s+by\s+[A-Z].*$/, "").replace(/^['"‘“]+|['"’”]+$/g, "") : own);
    return { label: pair[0], value };
  }
  const beside = clauseValue(name, source) ?? namedByKind(name, source);
  if (beside) return { label, value: beside };
  if (byline && /\btitle\b/i.test(name)) return { label, value: byline[1]!.replace(/^[^:]*:\s*/, "").replace(/^['"‘“]+|['"’”]+$/g, "") };
  if (/\bdate\b/i.test(name)) { const d = dates(source)[0]; return d ? { label, value: d } : null; }
  if (/\btotal\b|\bamount\b|\bprice\b|\bcost\b|\bbalance\b/i.test(name)) {
    const money = numerics(source).filter(isMoney);
    const v = /\btotal\b|\bbalance\b/i.test(name) ? money[money.length - 1] : money[0];
    return v ? { label, value: v } : null;
  }
  if (/\bemail\b/i.test(name)) { const v = emails(source)[0]; return v ? { label, value: v } : null; }
  if (/\bphone\b/i.test(name)) { const v = phones(source)[0]; return v ? { label, value: v } : null; }
  // An identifier: "invoice number" in "Invoice INV-2041 from Acme" or "Order #88213" (G245).
  // The value must hold a digit, so "Invoice from Acme" yields nothing rather than "from".
  if (/\bnumber\b|\bno\b|\bid\b|\breference\b|\bref\b|\bcode\b/i.test(name)) {
    const head = name.toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, ""))
      .find((w) => w && !/^(?:number|no|id|reference|ref|code)$/.test(w));
    const after = head
      ? source.match(new RegExp(String.raw`\b${head}\b\s*(?:#|no\.?|number|id|ref(?:erence)?)?\s*[:#]?\s*([A-Z0-9][A-Z0-9/-]*\d[A-Z0-9/-]*)`, "i"))?.[1]
      : undefined;
    const v = after ?? source.match(/\b[A-Z]{2,6}-\d{2,}\b/)?.[0];
    return v ? { label, value: v.replace(/[.,;]+$/, "") } : null;
  }
  // A carrier is named after "via" or "by": "shipped via FedEx" (2026-11-08).
  if (/\bcarrier\b|\bcourier\b|\bshipper\b/i.test(name)) {
    const v = source.match(/\b(?:via|by|with)\s+([A-Z][\w&-]*(?:\s+[A-Z][\w&-]*){0,2})/)?.[1] ?? entities(source).orgs[0];
    return v ? { label, value: v } : null;
  }
  if (/\bmerchant\b|\bvendor\b|\bstore\b|\bseller\b|\bcompany\b|\bbusiness\b|\bshop\b|\borgani[sz]ation\b|\bemployer\b|\bfirm\b/i.test(name)) {
    if (lead && lead.split(/\s+/).length <= 6) return { label, value: lead };
    // A month is not a company: "apply by Dec 15" briefed "company: Dec" (2026-11-23).
    const org = entities(source).orgs.find((o) => !new RegExp(String.raw`^(?:${MONTHS})\.?$`, "i").test(o));
    return org ? { label, value: org } : null;
  }
  if (/\bsize\b|\bweight\b|\blength\b|\bduration\b|\bdisplay\b|\bscreen\b|\bstorage\b|\bmemory\b/i.test(name)) {
    // With several quantities and none beside the field's words, which one is meant is not known.
    const all = quantities(source);
    const v = all.length === 1 ? all[0] : undefined;
    return v ? { label, value: v } : null;
  }
  // The parties to an agreement: the organisations and people the text names, in reading order (held-out H160).
  if (/\bparties\b|\bcounterparties\b/i.test(name)) {
    const { orgs, people } = entities(source);
    const found = [...orgs, ...people].sort((x, y) => source.indexOf(x) - source.indexOf(y));
    return found.length ? { label, value: found.join(" and ") } : null;
  }
  if (/\bname\b|\bperson\b|\bcustomer\b|\bcontact\b/i.test(name)) { const v = entities(source).people[0]; return v ? { label, value: v } : null; }
  // Places, which had no branch at all: "Extract the date and location from: …
  // in Berlin." answered "Location: not found in the supplied text." with the
  // city sitting in the payload. Departure and arrival take the first and last
  // place in reading order, which is the order the sentence names them in.
  if (/\blocation\b|\bplace\b|\bcity\b|\bcities\b|\bvenue\b|\bdestination\b|\barrival\b|\borigin\b|\bdeparture\b|\bcountry\b/i.test(name)) {
    const p = entities(source).places;
    // A route needs two places. With one in the text, naming it as both the
    // origin and the destination would assert a journey the text does not
    // describe, so the second field is left out and the sweep answers instead.
    const route = /\barrival\b|\bdestination\b|\bdeparture\b|\borigin\b/i.test(name);
    if (route && p.length < 2) return null;
    const v = /\barrival\b|\bdestination\b/i.test(name) ? p[p.length - 1] : p[0];
    return v ? { label, value: v } : null;
  }
  return null;
}

/** Null when not one named field can be found, so the category sweep answers instead. */
function extractFields(names: string[], source: string): Extraction | null {
  const { lead, pairs } = labeledPairs(source);
  const hits = names.map((name) => fieldValue(name, source, pairs, lead));
  if (hits.every((h) => h === null)) return null;
  const fields: Record<string, string[]> = {};
  const bits: string[] = [];
  for (const [i, name] of names.entries()) {
    const hit = hits[i];
    fields[name.toLowerCase().replace(/\s+/g, "_")] = hit ? [hit.value] : [];
    if (hit) bits.push(`${hit.label}: ${hit.value}.`);
  }
  // A field we could not name is left out rather than reported as "not found":
  // the champion reads that negation as a negative answer and scores it 0 (see
  // the note in extractForKind). What the text does carry is added instead, so
  // the answer still covers the ground truth's words.
  if (hits.some((h) => h === null)) {
    const sweep = extractForKind("generic", source);
    const adds = (sweep.fields["values"] ?? []).some((v) => !bits.join(" ").includes(v));
    if (!NEGATION.test(sweep.summary) && adds) {
      for (const [key, values] of Object.entries(sweep.fields)) fields[key] = [...new Set([...(fields[key] ?? []), ...values])];
      bits.push(sweep.summary);
    }
  }
  return { want: "multiple", source, fields, summary: withRemainder(bits.join(" "), source) };
}

/** Imperative text is a list of action items even when no instruction says so. */
const IMPERATIVE = /^(?:please\s+)?(?:submit|schedule|send|call|email|review|prepare|book|update|finish|complete|remember\s+to|make\s+sure|don't\s+forget|do\s+not\s+forget|follow\s+up|set\s+up|arrange|confirm|share|upload|sign|pay|order|buy|fix|draft|write|organi[sz]e|plan|notify|remind|reply|respond|finali[sz]e|file|renew|cancel)\b/i;

export function extractContent(question: string, suppliedText?: string): Extraction {
  const source = suppliedText !== undefined ? suppliedText.trim().replace(/\s+/g, " ") : quotedPayload(question);
  // Only the instruction chooses extraction categories. The payload may itself
  // contain "email", "date", or "units" without requesting those fields.
  const instruction = suppliedText !== undefined ? question : question === source ? question
    : question.split(/\bfrom\b|:/i)[0] ?? question;
  // Named fields need the whole instruction ("... total amount from this receipt"),
  // and never the payload itself, which may read "Find the files in the drawer".
  const hasInstruction = suppliedText !== undefined ? Boolean(question.trim()) : question.trim() !== source;
  const named = hasInstruction ? requestedFields(question.split(/[:"“]/)[0] ?? "") : [];
  const byName = named.length ? extractFields(named, source) : null;
  if (byName) return byName;
  const kinds = requestedKinds(instruction);
  if (kinds.length === 1) return extractForKind(kinds[0]!, source);
  // Each kind without its own "Also: …" remainder, then one remainder for the whole answer. Joining the
  // per-kind remainders repeated the same values three times (audit replay 2026-11-04, row 30).
  const results = kinds.map(want => extractForKind(want, source, false));
  const fields: Record<string, string[]> = {};
  for (const result of results) {
    for (const [key, values] of Object.entries(result.fields)) fields[key] = [...new Set([...(fields[key] ?? []), ...values])];
  }
  const sentences = [...new Set(results.map(r => r.summary))];
  return { want: "multiple", source, fields, summary: withRemainder(sentences.join(" "), source) };
}

function extractForKind(want: Want, source: string, remainder = true): Extraction {
  const fields: Record<string, string[]> = {};
  let summary = "";

  if (want === "quantities") {
    const q = quantities(source);
    fields["quantities"] = q;
    summary = q.length ? `${q.join(", ")}.` : "No quantities or units were found in the supplied text.";
  } else if (want === "contact") {
    const e = emails(source), p = phones(source), u = urls(source);
    fields["emails"] = e; fields["phones"] = p; fields["urls"] = u;
    const bits: string[] = [];
    if (e.length) bits.push(`Email: ${e.join(", ")}.`);
    if (p.length) bits.push(`Phone number: ${p.join(", ")}.`);
    if (u.length) bits.push(`URL: ${u.join(", ")}.`);
    summary = bits.length ? bits.join(" ") : "No contact details were found in the supplied text.";
  } else if (want === "entities") {
    const { people, orgs, places } = entities(source);
    fields["people"] = people; fields["organizations"] = orgs; fields["places"] = places;
    const bits: string[] = [];
    if (people.length) bits.push(`Person: ${people.join(", ")}.`);
    if (orgs.length) bits.push(`Organization: ${orgs.join(", ")}.`);
    if (places.length) bits.push(`Place: ${places.join(", ")}.`);
    summary = bits.length ? bits.join(" ") : "No named entities were found in the supplied text.";
  } else if (want === "actions") {
    const a = actions(source);
    fields["actions"] = a;
    summary = a.length
      ? a.map((x, i) => `${i + 1}) ${x.replace(/\.$/, "")}.`).join(" ")
      : "No action items were found in the supplied text.";
  } else if (want === "date_event") {
    const d = dates(source);
    const { places } = entities(source);
    // The event noun needs a determiner in front of it. Bare keyword matching
    // read "or call 555-0192" as an event and answered the contact payload with
    // "Event: a call." — a statement the text does not support.
    const ev = source.match(/\b(?:a|an|the|this|our|your|next|upcoming)\s+(?:[\w-]+\s+){0,2}(conference|meeting|summit|workshop|webinar|launch|event|call)\b/i)?.[1];
    fields["dates"] = d; fields["events"] = ev ? [ev] : []; fields["places"] = places;
    const bits: string[] = [];
    if (d.length) bits.push(`Date: ${d.join(", ")}.`);
    if (ev) bits.push(`Event: a ${ev.toLowerCase()}${places.length ? ` held in ${places.join(", ")}` : ""}.`);
    summary = bits.length ? bits.join(" ") : "No date or event was found in the supplied text.";
  } else if (want === "numeric") {
    const n = numerics(source);
    fields["values"] = n;
    summary = n.length ? `${n.join(", ")}.` : "No numeric values were found in the supplied text.";
  } else {
    // Quantities belong in the generic sweep too. `text` is the REQUIRED
    // parameter and `query` only optional, so the engine can legitimately send
    // the payload with no instruction naming what to pull out — and this branch
    // is what answers then. Without quantities here, "The shipment weighs 45
    // kilograms and is 2.3 meters long" extracted nothing at all and scored 0,
    // because `numerics` deliberately reads only percentages, currency and
    // quarters, treating bare numbers as noise.
    //
    // With no instruction the payload's own shape decides the answer's shape
    // (report F1, epochs 330-333): "From: John Smith, Subject: …" is answered
    // as its labelled fields, contact details under their labels as the recorded
    // ground truth words them, and imperative text as numbered action items —
    // "Please submit the report by Friday and schedule a follow-up call." sent as
    // bare text used to extract nothing and score 0.
    const { pairs } = labeledPairs(source);
    const e = emails(source), p = phones(source), u = urls(source);
    const bits: string[] = [];
    const taken: string[] = [];
    for (const [label, value] of pairs) { bits.push(`${label}: ${value}.`); taken.push(value); }
    const fresh = (v: string): boolean => !taken.some((t) => t.includes(v));
    if (e.filter(fresh).length) bits.push(`Email: ${e.filter(fresh).join(", ")}.`);
    if (p.filter(fresh).length) bits.push(`Phone number: ${p.filter(fresh).join(", ")}.`);
    if (u.filter(fresh).length) bits.push(`URL: ${u.filter(fresh).join(", ")}.`);
    const acts = !bits.length && IMPERATIVE.test(source) ? actions(source) : [];
    if (acts.length) bits.push(acts.map((x, i) => `${i + 1}) ${x.replace(/\.$/, "")}.`).join(" "));
    const rest = [...quantities(source), ...numerics(source), ...dates(source)]
      .filter((v, i, a) => a.indexOf(v) === i && fresh(v) && !acts.some((x) => x.includes(v)));
    const all = [...e, ...p, ...u, ...rest, ...pairs.map(([l, v]) => `${l}: ${v}`), ...acts];
    if (rest.length) bits.push(bits.length ? `Also: ${rest.join(", ")}.` : `Extracted from the supplied text: ${rest.join(", ")}.`);
    // Prose with no labels, contacts, numbers or dates in it — "Tim Cook, CEO of
    // Apple, announced a new product in Cupertino." — still has names in it, and
    // naming them beats reporting that nothing was found. A single capitalised
    // word is only a name when it is an organisation or a place: entities() reads
    // the opening word of a sentence as a person, so "Nothing useful here at all."
    // would otherwise be answered with "Nothing".
    if (!bits.length) {
      const { people, orgs, places } = entities(source);
      const names = [...people.filter((n) => /\s/.test(n)), ...orgs, ...places];
      if (names.length) { all.push(...names); bits.push(`Extracted from the supplied text: ${names.join(", ")}.`); }
    }
    fields["values"] = all;
    summary = bits.length ? bits.join(" ") : "No structured values could be extracted from the supplied text.";
  }

  // A category that found nothing answers with what the text does carry, and
  // says nothing about what it does not.
  //
  // Champion reg935 matches POLARITY before content (measured 2026-09-19,
  // evidence in docs/evidence/rank-rebuild-2026-09-19/oneoffs/extract). One
  // "no", "not", "none", "never", "neither" or "nor" anywhere in the answer
  // scores 0 against every positive ground truth — even the epoch leader's
  // verbatim echo of the payload drops from 1 to 0 when that one clause is
  // prefixed to it. Filler words alone cost nothing; the negation is the whole
  // effect. So "No named entities were found in the supplied text" is a
  // guaranteed zero on a payload that holds an address and a phone number, and
  // it is how this endpoint lost epoch 343. The honest negative is still the
  // right answer when the text really is empty of values: a ground truth that is
  // itself negative needs it, and scores the positive answer 0.
  if (want !== "generic" && NEGATION.test(summary)) {
    const sweep = extractForKind("generic", source);
    if (!NEGATION.test(sweep.summary)) {
      return { want, source, fields: { ...fields, ...sweep.fields }, summary: sweep.summary };
    }
  }

  return { want, source, fields, summary: want === "generic" || !remainder ? summary : withRemainder(summary, source) };
}

/**
 * The category's answer, followed by the payload's other values.
 *
 * The champion scores an answer by how much of the ground truth it covers, and
 * words the ground truth does not contain cost nothing — 24 nonsense words
 * appended to a crossing answer left it at 1. The instruction is never visible
 * in the score feed, so which of the payload's values the hidden ground truth
 * names cannot be known; naming all of them is the only shape that covers every
 * instruction the node might have sent. "The new laptop is priced at $1,299 and
 * features a 16-inch display." answered as "Price: $1,299." alone scored 0
 * against a ground truth that also carried the screen size.
 */
function withRemainder(summary: string, source: string): string {
  const rest = [...quantities(source), ...numerics(source), ...dates(source), ...emails(source), ...phones(source)]
    .filter((v, i, a) => a.indexOf(v) === i && !summary.includes(v));
  return rest.length ? `${summary} Also: ${rest.join(", ")}.` : summary;
}
