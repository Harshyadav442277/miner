/** Reading a company and a country out of a registry question. Pure. */

const US_STATE_CODES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE", florida: "FL",
  hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
  massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH",
  oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX",
  utah: "UT", vermont: "VT", virginia: "VA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
};
const OTHER_NAMES: Record<string, string> = { turkey: "TR", "czech republic": "CZ", "south korea": "KR", korea: "KR", uae: "AE", england: "GB", scotland: "GB", wales: "GB", "hong kong": "HK", macau: "MO", russia: "RU",
  norwegian: "NO", swedish: "SE", danish: "DK", finnish: "FI", spanish: "ES", italian: "IT", austrian: "AT", belgian: "BE", polish: "PL", portuguese: "PT", chinese: "CN", brazilian: "BR", mexican: "MX", estonian: "EE" };
/** Country names that are also ordinary words or surnames in a company name; read only when sent as the jurisdiction. */
const AMBIGUOUS = new Set(["georgia", "jordan", "chad", "mali", "cuba", "jersey", "guinea", "niger", "togo", "oman", "peru"]);

let names: Map<string, string> | null = null;
/** Every ISO 3166 country's English name, from the runtime's own table. */
function countryNames(): Map<string, string> {
  if (names) return names;
  names = new Map(Object.entries(OTHER_NAMES));
  const read = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b);
    // A withdrawn code is written as the one that replaced it: SU is RU, FX is FR.
    if (new Intl.Locale(`und-${code}`).region !== code) continue;
    if (["EU", "UN", "EZ", "XA", "XB", "ZZ", "UK"].includes(code)) continue;
    const n = read.of(code);
    if (n) names.set(n.toLowerCase(), code);
  }
  return names;
}

/** "Estonia" is EE, "Delaware" is US-DE, "Washington, US" is US-WA; null for anything else. */
export function jurisdictionCode(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/^the\s+/, "").replace(/[.]/g, "");
  const inUs = /^(.+?),?\s+(?:us|usa|united states)$/.exec(t)?.[1];
  if (inUs === "washington") return "US-WA";
  const state = US_STATE_CODES[inUs ?? t];
  return state ? `US-${state}` : countryNames().get(t) ?? null;
}

/** A country the question names: "in Finland", "Norwegian register". */
export function countryAsked(question: string): string | null {
  for (const m of question.matchAll(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\b/g)) {
    for (const w of [m[0].toLowerCase(), m[0].split(" ")[0]!.toLowerCase(), m[0].split(" ")[1]?.toLowerCase()]) {
      if (!w || AMBIGUOUS.has(w)) continue;
      // Only after a place word, so "Bank of China" and "Air France" keep their names.
      const at = question.toLowerCase().indexOf(w, m.index!);
      const before = question.slice(Math.max(0, at - 24), at);
      const after = question.slice(at + w.length, at + w.length + 12);
      const code = countryNames().get(w);
      if (code && (/(?:\b(?:in|company in|registered in|from)\s+(?:the\s+)?|,\s*|\()$/i.test(before) || /^\s+(?:regist|company)/i.test(after))) return code;
    }
  }
  return null;
}

const NOT_A_NAME = "Is|Are|Was|Were|Do|Does|Did|What|Who|Which|Where|When|How|Tell|Look|Find|Show|Give|Get|Check|Confirm|Verify|Using|Investigate|Details|Information|Status|Registration|Company|LEI|GLEIF|Before|From|For|We|We're|An|The|Please|Can|Supplier|Vendor|Screen";
const FORMS = "Inc\\.?|Incorporated|Corp(?:oration)?\\.?|Ltd\\.?|Limited|PLC|plc|Plc|AG|GmbH|LLC|L\\.L\\.C\\.|LLP|LP|L\\.P\\.|S\\.A\\.|SA|S\\.p\\.A\\.|SpA|N\\.V\\.|NV|B\\.V\\.|BV|SE|ASA|AS|A/S|AB|Oyj|Oy|OÜ|OU|KGaA|KG|Aktiengesellschaft|Holdings|Group";
/** A run of capitalised words (numbers and joining words allowed inside) that ends in a legal form. */
const LEGAL_NAME = new RegExp(`(?<![\\p{L}\\p{N}])((?!(?:${NOT_A_NAME})\\s)[\\p{Lu}][\\p{L}\\p{N}&.'-]*(?:,?\\s+(?!(?:${NOT_A_NAME})\\s)(?:[\\p{Lu}\\p{N}&][\\p{L}\\p{N}&.'-]*|of|and|de|du|la))*?,?\\s+(?:Pty\\s+|Co\\.?,?\\s+|Group\\s+|Holdings?\\s+)?(?:${FORMS}))(?![\\p{L}\\p{N}])`, "u");

export function legalNameIn(question: string): string | null {
  return LEGAL_NAME.exec(question)?.[1]?.trim() ?? null;
}

/** Whether the "company" sent is the whole request and not a name. */
export function isRequest(company: string): boolean {
  const s = company.trim();
  return /\?\s*$/.test(s) || s.split(/\s+/).length > 9
    || /^\[[A-Z_]+\]\s/.test(s) || /^(?:is|are|was|does|did|what|who|which|look\s*up|find|check|confirm|verify|tell|give|show|investigate|supplier\s+onboarding)\b/i.test(s)
      && s.split(/\s+/).slice(1).some((w) => /^[a-z]{2,}/.test(w) && !/^(?:of|and|de|du|la|the|plc|van|von)$/.test(w));
}

/** The question without an intent tag, a stock ticker in brackets, or "a company in Germany" set off by commas. */
export function cleanQuestion(q: string): string {
  return q.replace(/^\s*\[[A-Z_]+\]\s*/, "").replace(/\s*\((?:(?:NYSE|NASDAQ|LSE)\s*:\s*)?[A-Z]{1,5}\)/g, "").replace(/,\s+an?\s+company\s+in\s+([A-Z][\w ]+?),/g, " in $1,").replace(/\s+/g, " ").trim();
}
