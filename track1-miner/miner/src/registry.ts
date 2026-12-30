/**
 * CORPORATE_REGISTRY_LOOKUP: a company's official register record.
 *
 * GLEIF's LEI register (api.gleif.org, keyless, CC0) gives the legal name,
 * whether the entity is active, the company number it is registered under and
 * with which register (Companies House, a US state, …), its legal form,
 * registered and headquarters addresses, incorporation date and its direct and
 * ultimate accounting parents. For a US filer, SEC EDGAR adds the state of
 * incorporation, industry code and former names. Neither source lists directors
 * or beneficial owners, and the answer says so rather than leaving it unsaid.
 */
import { resolveCik, submissions, type EdgarCompany } from "./edgar";
import { cleanQuestion, countryAsked, isRequest, jurisdictionCode, legalNameIn } from "./registry-ask";
import { nameScore, nameTokens } from "./sanctions";

const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";
const GLEIF = "https://api.gleif.org/api/v1";
const TIMEOUT_MS = Number(process.env.GLEIF_TIMEOUT_MS ?? 5_000);

const COUNTRY: Array<[RegExp, string]> = [
  [/\b(?:uk|u\.k\.|united kingdom|britain|british|england|scotland|wales)\b/i, "GB"],
  [/\bdelaware\b/i, "US-DE"], [/\b(?:us|u\.s\.|usa|united states|american)\b/i, "US"],
  [/\b(?:germany|german)\b/i, "DE"], [/\b(?:france|french)\b/i, "FR"], [/\b(?:india|indian)\b/i, "IN"],
  [/\bsingapore\b/i, "SG"], [/\b(?:japan|japanese)\b/i, "JP"], [/\b(?:ireland|irish)\b/i, "IE"],
  [/\b(?:netherlands|dutch)\b/i, "NL"], [/\bluxembourg\b/i, "LU"], [/\bcayman\b/i, "KY"],
  [/\b(?:switzerland|swiss)\b/i, "CH"], [/\b(?:canada|canadian)\b/i, "CA"], [/\b(?:australia|australian)\b/i, "AU"],
  [/\bhong kong\b/i, "HK"],
];

export interface RegistrySubject { name: string; lei: string | null; number: string | null; country: string | null }

export function registrySubject(question: string, companyParam = "", numberParam = "", jurisdictionParam = ""): RegistrySubject {
  // The whole request can arrive as the company: "Is Equinor ASA of Norway still active, …?" was searched as a name (2026-12-26).
  if (isRequest(companyParam)) { question = question.trim() || companyParam; companyParam = ""; }
  const q = cleanQuestion(String(question ?? "").slice(0, 600));
  const lei = (companyParam.match(/\b[A-Z0-9]{18}\d{2}\b/) ?? q.match(/\b[A-Z0-9]{18}\d{2}\b/))?.[0] ?? null;
  const number = numberParam.trim() ||
    (q.match(/\b(?:company|registration|registered|corporate|firm|incorporation)\s+(?:number|no\.?|#)\s*:?\s*([A-Z]{0,2}\d{5,10})\b/i)?.[1] ?? null);
  // The intent sends the jurisdiction on its own: an ISO code (NO, US-DE) is used as given, a name is read like the question.
  const j = jurisdictionParam.trim();
  const country = (/^[A-Za-z]{2}(?:-[A-Za-z]{2})?$/.test(j) ? j.toUpperCase() : (j ? jurisdictionCode(j) : null) ?? COUNTRY.find(([re]) => re.test(j))?.[1])
    ?? COUNTRY.find(([re]) => re.test(q))?.[1] ?? countryAsked(q);
  const quoted = q.match(/['"‘“]([^'"’”]{2,100})['"’”]/)?.[1] ?? "";
  // A quoted passage is not a name; a name inside it still is.
  let name = companyParam.trim() || (quoted.split(/\s+/).length <= 8 ? quoted : "") || (!lei && !number ? legalNameIn(q) ?? "" : "");
  if (!name && !lei && !number) {
    const m =
      q.match(/\b(?:register(?:ed)?\s+record|registry\s+(?:record|details|entry)|incorporation\s+(?:status|details|record)|registered\s+(?:agent|address|office)|directors|beneficial\s+owners?|company\s+number|legal\s+entity\s+identifier|LEI)\s+(?:for|of)\s+(.+?)(?:[?,]|\s+(?:in|on|and|with)\s+|$)/i) ??
      // "an"/"a"/"still" before the status: "Is Nvidia Corporation an active registered
      // company?" was searched as "Nvidia Corporation an" and not found (G210, 2026-10-25).
      q.match(/\b(?:is|was)\s+(.+?)\s+(?:(?:still|an?|currently)\s+){0,2}(?:registered|incorporated|active|dissolved|in\s+good\s+standing)\b/i) ??
      q.match(/\b(?:look\s+up|find|check)\s+(.+?)\s+(?:in|on)\s+(?:the\s+)?(?:company|corporate|business)\s+regist/i) ??
      // The ordinary ways to ask about a company: "Tell me about Tata Consultancy Services Limited", "Details of
      // Barclays PLC", "Who owns Instagram?", "Look up Volkswagen AG" read no subject at all (G423, 2026-12-05).
      q.match(/\b(?:tell\s+me\s+(?:about|more\s+about)|(?:information|info|details?|facts|profile|record|registration)\s+(?:on|about|of|for)|look\s*up|search\s+for|who\s+(?:owns|runs)|(?:parent|owner|holding)\s+(?:company\s+)?of|what\s+(?:is|are)\s+(?:the\s+)?(?:registered\s+)?(?:address|LEI|legal\s+name|status|jurisdiction)\s+(?:of|for))\s+(.+?)(?:[?,]|\.(?=\s|$)|\s+(?:in|on|and|with|registered|incorporated|located|based)\b|$)/i) ??
      // A capitalised name that ends in a legal form is a company wherever it stands in the sentence.
      // Unicode letters: "Nestlé S.A." and "Société Générale S.A." broke on the accent (held-out H131, 2026-12-06).
      q.match(/(?<![\p{L}\p{N}])((?:(?!(?:Is|Are|Was|Were|Do|Does|Did|What|Who|Which|Tell|Look|Find|Show|Give|Check|Details|Information)\s)\p{Lu}[\p{L}\p{N}&'-]*\s+){1,5}(?:Inc\.?|Corp(?:oration)?\.?|Ltd\.?|Limited|PLC|AG|GmbH|LLC|S\.A\.|N\.V\.|Holdings|Group))(?![\p{L}\p{N}_])/u);
    name = (m?.[1] ?? "").replace(/^(?:the|a)\s+/i, "").replace(/\s+(?:please|thanks|thank\s+you)$/i, "").trim();
  }
  // "What is Tesla Inc's registered address" read "Tesla Inc's" and found no
  // record (2026-10-21): the possessive is never part of a legal name.
  return { name: name.replace(/[?!]+$/, "").trim().replace(/(?:'s|’s)$/i, ""), lei, number, country };
}

interface LeiRecord {
  id: string;
  attributes: {
    lei: string;
    entity: {
      legalName: { name: string }; otherNames?: Array<{ name: string }>; transliteratedOtherNames?: Array<{ name: string }>;
      legalAddress: Address; headquartersAddress?: Address;
      registeredAt?: { id: string | null }; registeredAs?: string | null;
      jurisdiction?: string | null; category?: string | null;
      eventGroups?: Array<{ events?: Array<{ type?: string; status?: string; effectiveDate?: string | null }> }>;
      legalForm?: { id: string | null; other?: string | null };
      status: string; creationDate?: string | null;
    };
    registration: { status: string; lastUpdateDate?: string; nextRenewalDate?: string };
  };
}
interface Address { addressLines?: string[]; city?: string; region?: string | null; country?: string; postalCode?: string | null }

async function gleif(path: string): Promise<unknown | null> {
  const r = await fetch(`${GLEIF}/${path}`, { headers: { accept: "application/vnd.api+json", "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

const names = new Map<string, string | null>();
/** A legal-form or registration-authority code's name, cached; null when unknown. */
async function codeName(kind: "entity-legal-forms" | "registration-authorities", code: string | null | undefined): Promise<string | null> {
  if (!code || code === "8888" || code === "RA999999") return null;
  const key = `${kind}/${code}`;
  if (!names.has(key)) {
    const j = (await gleif(key).catch(() => null)) as { data?: { attributes?: Record<string, unknown> } } | null;
    const a = j?.data?.attributes;
    const name = kind === "entity-legal-forms"
      ? ((a?.names as Array<{ localName?: string; transliteratedName?: string }> | undefined)?.[0]?.transliteratedName ?? null)
      : ((a?.internationalOrganizationName as string | undefined) ?? (a?.internationalName as string | undefined) ?? null);
    if (j) names.set(key, name);
    return name;
  }
  return names.get(key) ?? null;
}

const addressText = (a: Address | undefined): string | null =>
  a ? [...(a.addressLines ?? []), a.city, a.region, a.postalCode, a.country].filter(Boolean).join(", ") || null : null;

/** A register's spelled-out legal form at the end of a name, which is no more part of the name than "AG" is. */
const SPELLED_FORM = /[\s,]+(?:aktiengesellschaft|gesellschaft mit beschränkter haftung|societas europaea|société anonyme|sociedad anónima|naamloze vennootschap|besloten vennootschap|public limited company|società per azioni|kabushiki kaisha)\s*$/i;
/** Short Nordic and other legal forms the shared name tokens keep as letters: "Maersk A/S" read as maersk a s and
 * missed the bare name "Maersk" (2026-11-30). Registry only; sanctions matching keeps its own rules. */
const SHORT_FORM = /[\s,]+(?:a\/s|aps|ab|oyj?|asa|as|kgaa|kg|ltda|s\.?a\.?s\.?|k\.?k\.?)\.?\s*$/i;
const registryTokens = (name: string): string[] => nameTokens(name.replace(SPELLED_FORM, "").replace(SHORT_FORM, ""));

export interface Proceeding { type: string; status: string; date: string | null }

/**
 * A winding-up the register itself records. Carillion plc is "ACTIVE" in GLEIF's entity status while its own
 * eventGroups carry a LIQUIDATION in progress (read live 2026-12-25). Withdrawn and cancelled events are not one. Pure.
 */
export function proceeding(r: LeiRecord): Proceeding | null {
  const hit = (r.attributes.entity.eventGroups ?? []).flatMap((g) => g.events ?? []).find((e) =>
    /LIQUIDATION|DISSOLUTION|BANKRUPTCY|INSOLVENCY|RECEIVERSHIP/i.test(e.type ?? "") && !/WITHDRAWN|CANCEL/i.test(e.status ?? ""));
  return hit ? { type: hit.type!.toLowerCase().replace(/_/g, " "), status: (hit.status ?? "recorded").toLowerCase().replace(/_/g, " "),
    date: hit.effectiveDate?.slice(0, 10) ?? null } : null;
}

/** Whether a record is kept up: its LEI registration has not lapsed and it was updated within the last year. Pure. */
export function recordCurrent(r: LeiRecord, now = new Date()): boolean {
  const { status, lastUpdateDate } = r.attributes.registration;
  const at = Date.parse(lastUpdateDate ?? "");
  // An issued registration inside its own renewal date is kept up, however long ago a field last changed: TESCO PLC,
  // updated 21 November 2025 and renewed since, was "not confirmed" (2026-12-26).
  if (status === "ISSUED" && Date.parse(r.attributes.registration.nextRenewalDate ?? "") > now.getTime()) return true;
  return status !== "LAPSED" && !(Number.isFinite(at) && now.getTime() - at > 366 * 86_400_000);
}

/** GLEIF's ranking of a name search, re-ranked: closest name, then live general companies over funds and branches. */
export function rankRecords(want: string, records: LeiRecord[]): LeiRecord[] {
  const w = registryTokens(want);
  // The name must match on its own; status only orders the names that do.
  const bonus = (r: LeiRecord): number => {
    const e = r.attributes.entity;
    return (e.status === "ACTIVE" ? 0.03 : 0) + (r.attributes.registration.status === "ISSUED" ? 0.02 : 0)
      + (e.category === "GENERAL" ? 0.03 : e.category === "FUND" || e.category === "BRANCH" ? -0.1 : 0);
  };
  return records.map((r) => ({ r, n: nameScore(w, registryTokens(r.attributes.entity.legalName.name)) }))
    .filter((x) => x.n >= 0.9).map((x) => ({ r: x.r, s: x.n + bonus(x.r) })).sort((a, b) => b.s - a.s).map((x) => x.r);
}

/** The long forms a register spells out for a legal-form abbreviation at the end of a name. */
const LONG_FORMS: Record<string, string[]> = {
  ag: ["Aktiengesellschaft"], gmbh: ["Gesellschaft mit beschränkter Haftung"], se: ["Societas Europaea"],
  sa: ["Société Anonyme", "Sociedad Anónima"], nv: ["Naamloze Vennootschap"], bv: ["Besloten Vennootschap"],
  plc: ["Public Limited Company"], ltd: ["Limited"], inc: ["Incorporated"], llc: ["Limited Liability Company"],
  spa: ["Società per Azioni"], kk: ["Kabushiki Kaisha"],
};

/** "Siemens AG" as "Siemens Aktiengesellschaft": each long form of a trailing legal-form abbreviation. Pure. */
export function longForms(name: string): string[] {
  const m = String(name ?? "").trim().match(/^(.+?)[\s,]+((?:[A-Za-z]\.?){2,4}|GmbH|plc|Ltd|Inc|SpA)\.?$/);
  const key = m?.[2]?.replace(/\./g, "").toLowerCase();
  return m && key && LONG_FORMS[key] ? LONG_FORMS[key]!.map((l) => `${m[1]!.trim()} ${l}`) : [];
}

/**
 * Other spellings a register may file a name under, best first. Pure.
 * - "Kraken (Payward, Inc.)": the name in brackets, then the name before them (2026-11-30, asked by the network).
 * - "NEXT P.L.C.": the form without dots; GLEIF files it as NEXT PLC and found nothing for the dotted one.
 * - each of those with its legal form spelled out (longForms).
 */
export function altNames(name: string): string[] {
  const n = String(name ?? "").trim();
  const bases: string[] = [];
  const p = n.match(/^(.+?)\s*\(([^()]{2,})\)\s*$/);
  if (p) bases.push(p[2]!.trim(), p[1]!.trim());
  for (const b of [n, ...bases]) {
    const undotted = b.replace(/(^|[\s,])((?:[A-Za-z]\.){2,4})$/, (_m, sep: string, form: string) => sep + form.replace(/\./g, ""));
    if (undotted !== b) bases.push(undotted);
  }
  const out = [...bases, ...[n, ...bases].flatMap(longForms)];
  return [...new Set(out)].filter((x) => x && x !== n);
}

/** Whether a record carries the name asked, as its legal name or one of its other or transliterated names. Pure. */
export function namesRecord(want: string, r: LeiRecord): boolean {
  const e = r.attributes.entity;
  const w = registryTokens(want);
  // The same name is the same name: "H&P Holding Oy" leaves no word to score, and its own record was called the closest one (2026-12-26).
  const same = (s: string): string => s.normalize("NFKC").toLowerCase().replace(/[\s.,]+/g, " ").trim();
  return [e.legalName, ...(e.otherNames ?? []), ...(e.transliteratedOtherNames ?? [])]
    .some((x) => !!x?.name && (same(x.name) === same(want) || nameScore(w, registryTokens(x.name)) >= 1));
}

/** Whether a legal entity in GLEIF carries this name ("OpenAI" does, "Ozempic" does not). False when it cannot be read. */
export async function isLegalEntityName(name: string): Promise<boolean> {
  const j = await gleif(`lei-records?filter%5Bfulltext%5D=${encodeURIComponent(name.slice(0, 120))}&page%5Bsize%5D=15`).catch(() => null);
  return ((j as { data?: LeiRecord[] } | null)?.data ?? []).some((r) => r.attributes.entity.category !== "FUND" && namesRecord(name, r));
}

export interface Party { name: string; lei: string }

export interface RegistryResult {
  subject: string | null;
  verdict: "found" | "not_found" | "unknown";
  confidence: number;
  reason: string;
  error?: string;
  legal_name?: string;
  lei?: string;
  entity_status?: string;
  lei_registration_status?: string;
  /** When GLEIF last updated the record, whether it is kept up, and any winding-up it records. */
  record_updated?: string | null;
  record_current?: boolean;
  proceeding?: Proceeding | null;
  jurisdiction?: string | null;
  legal_form?: string | null;
  company_number?: string | null;
  register?: string | null;
  registered_address?: string | null;
  registered_agent?: string | null;
  headquarters_address?: string | null;
  incorporated?: string | null;
  other_names?: string[];
  direct_parent?: Party | null;
  ultimate_parent?: Party | null;
  us_filer?: Omit<EdgarCompany, "filings" | "older"> | null;
  other_candidates?: Array<Party & { jurisdiction: string | null; status: string }>;
  not_in_sources: string[];
  sources: string[];
}

/** Up to four legal entities whose registered name holds every word asked; none when the read fails. */
async function containing(name: string, country: string | null | undefined): Promise<LeiRecord[]> {
  const words = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
  if (!words.length) return [];
  const where = country && country.length === 2 ? `&filter%5Bentity.legalAddress.country%5D=${country}` : "";
  const j = await gleif(`lei-records?filter%5Bfulltext%5D=${encodeURIComponent(name.slice(0, 120))}${where}&page%5Bsize%5D=15`).catch(() => null);
  return ((j as { data?: LeiRecord[] } | null)?.data ?? [])
    .filter((r) => r.attributes.entity.category !== "FUND" && words.every((w) => r.attributes.entity.legalName.name.toLowerCase().includes(w))).slice(0, 4);
}

const NOT_IN_SOURCES = ["directors and officers", "beneficial owners (GLEIF records accounting-consolidation parents only)"];

async function parent(lei: string, which: "direct-parent" | "ultimate-parent"): Promise<Party | null> {
  const j = (await gleif(`lei-records/${lei}/${which}`).catch(() => null)) as { data?: LeiRecord } | null;
  return j?.data ? { name: j.data.attributes.entity.legalName.name, lei: j.data.id } : null;
}

const COUNTRY_NAME = new Intl.DisplayNames(["en"], { type: "region" });
const US_STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan",
  MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
  NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
  OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee",
  TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  DC: "the District of Columbia",
};

/** The sentence answering the specific fields a question asks for, or "" when it asks for none of them. */
export function askedSentence(
  question: string, name: string, address: string | null, agent: string | null,
  jurisdiction: string | null, edgarState: string | null, number: string | null = null, register: string | null = null, lei: string | null = null,
  headquarters: string | null = null, city: string | null = null,
): string {
  const parts: string[] = [];
  // "Give me its commercial register number" was answered with the address while HRB 6684 sat in a field (2026-12-09 feed).
  if (number && /\b(?:commercial |company |trade )?regist(?:er|ry|ration) (?:number|no\b)|\bcompany (?:number|no\b)|\bHRB\b|\bcrn\b|\b(?:corporate|company|official) registration\b/i.test(question)) {
    parts.push(`its company number is ${number}${register ? ` at ${register}` : ""}`);
  }
  if (lei && /\bLEI\b|\blegal entity identifier\b/i.test(question)) parts.push(`its LEI is ${lei}`);
  if (/\b(?:directors?|officers|beneficial owners?|shareholders|who owns)\b/i.test(question)) parts.push("directors and owners are not in the registers read here");
  if (/\baddress\b|\bregistered office\b/i.test(question) && !/\bheadquarter/i.test(question) && address) {
    parts.push(`its registered address is ${address}`);
  }
  else if (/\b(?:registered )?(?:city|town)\b/i.test(question) && city) parts.push(`its registered address is in ${city}`);
  if (/\bheadquarter|\bhead office\b|\bbased\b/i.test(question) && headquarters) parts.push(`its headquarters address is ${headquarters}`);
  if (/\bregistered agent\b/i.test(question) && agent) parts.push(`its registered agent is ${agent.replace(/^c\/o\s+/i, "")}`);
  if (/\b(state|jurisdiction|country|place) of (incorporation|registration|formation)|\bincorporated (in|where)|\bwhere\b.*\b(?:incorporated|registered)\b/i.test(question)) {
    const code = edgarState ?? (jurisdiction?.startsWith("US-") ? jurisdiction.slice(3) : null);
    const place = code && US_STATES[code] ? `${US_STATES[code]} (${code})` : jurisdiction && /^[A-Z]{2}$/.test(jurisdiction) ? `${COUNTRY_NAME.of(jurisdiction) ?? jurisdiction} (${jurisdiction})` : jurisdiction;
    if (place) parts.push(`it is incorporated in ${place}`);
  }
  // "Is Nvidia registered in Delaware?" opened with the registry office and never said yes or no.
  const inState = question.match(/^\s*is\b[^?]*?\b(?:registered|incorporated|domiciled)\s+in\s+(?:the\s+state\s+of\s+)?([A-Za-z ]+?)\s*\?/i)?.[1]?.toLowerCase();
  const registeredOnly = /^\s*is\b[^?]*?\bregistered\s+in\b/i.test(question);
  const askedCode = inState ? Object.entries(US_STATES).find(([, n]) => n.toLowerCase() === inState)?.[0] : undefined;
  const actual = edgarState ?? (jurisdiction?.startsWith("US-") ? jurisdiction.slice(3) : null);
  // A Delaware company is registered to do business in other states too, and these sources do not say in which.
  if (askedCode && actual && askedCode !== actual && registeredOnly && US_STATES[actual]) {
    return `${name} is incorporated in ${US_STATES[actual]} (${actual}), not ${US_STATES[askedCode]}; whether it is also registered to do business in ${US_STATES[askedCode]} is not in these sources. `;
  }
  if (askedCode && actual && US_STATES[actual]) {
    return `${actual === askedCode ? "Yes" : "No"}: ${name} is incorporated in ${US_STATES[actual]} (${actual}). ` +
      (parts.length ? `${parts.join(" and ").replace(/^its/, "Its")}. ` : "");
  }
  if (!parts.length) return "";
  const joined = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return `For ${name}, ${joined}. `;
}

/** Whether a record is in the jurisdiction asked: a country (US) by address or jurisdiction, a subdivision (US-DE) exactly. Pure. */
export function inJurisdiction(r: LeiRecord, want: string): boolean {
  const e = r.attributes.entity;
  const j = String(e.jurisdiction ?? "").toUpperCase();
  const w = want.toUpperCase();
  return w.length === 2 ? j === w || j.startsWith(`${w}-`) || String(e.legalAddress?.country ?? "").toUpperCase() === w : j === w;
}

export async function lookupRegistry(question: string, companyParam = "", numberParam = "", jurisdictionParam = ""): Promise<RegistryResult> {
  const s = registrySubject(question, companyParam, numberParam, jurisdictionParam);
  const subject = s.lei ?? s.number ?? (s.name || null);
  const base = { subject, not_in_sources: NOT_IN_SOURCES, sources: [] as string[] };
  if (!subject) {
    return { ...base, verdict: "unknown", confidence: 0, error: "no_subject",
      reason: "No company, company number or LEI was named, so no register record was looked up. Name the company, for example: What is the incorporation status of Tesla, Inc.?" };
  }
  const country = s.country ? `&filter%5Bentity.legalAddress.country%5D=${s.country.slice(0, 2)}` : "";
  const path = s.lei ? `lei-records/${s.lei}`
    : s.number ? `lei-records?filter%5Bentity.registeredAs%5D=${encodeURIComponent(s.number)}${country}&page%5Bsize%5D=10`
    : `lei-records?filter%5Bentity.legalName%5D=${encodeURIComponent(s.name.slice(0, 120))}${country}&page%5Bsize%5D=15`;
  const usFiler = !s.lei && !s.number && s.name && (!s.country || s.country.startsWith("US"));
  const [found, cik] = await Promise.all([
    gleif(path).then((j) => j as { data?: LeiRecord | LeiRecord[] } | null).catch(() => undefined),
    usFiler ? resolveCik(s.name).catch(() => undefined) : Promise.resolve(null),
  ]);
  const edgar = cik ? await submissions(cik.cik).catch(() => undefined) : null;
  const us = edgar ? (({ filings: _f, older: _o, ...rest }) => rest)(edgar) : null;
  if (found === undefined && !us) {
    return { ...base, verdict: "unknown", confidence: 0, error: "upstream_unavailable",
      reason: `The register record for ${subject} could not be read because the GLEIF register did not answer. This is an availability problem, not a finding that the company does not exist.` };
  }
  const records = !found?.data ? [] : Array.isArray(found.data) ? found.data : [found.data];
  // An EDGAR filer that names its own LEI settles which record it is.
  let ranked = s.lei || s.number ? records : rankRecords(s.name, records);
  const exact = (want: string, r: LeiRecord | undefined): boolean =>
    !!r && nameScore(registryTokens(want), registryTokens(r.attributes.entity.legalName.name)) >= 1;
  if (!s.lei && !s.number && !exact(s.name, ranked[0]) && !(us?.lei && records.some((r) => r.id === us.lei))) {
    // "Siemens AG" found Siemens Energy AG and its siblings, none of them the company; the register names it
    // "Siemens Aktiengesellschaft" (2026-11-08). "Robert Bosch GmbH" found Robert Bosch Krankenhaus GmbH. The
    // long forms are searched when the short one finds no record of exactly that name, and an exact one wins.
    // Other spellings (altNames) are searched the same way. Last, a full-text search finds a record by one of its other
    // names: Huawei Technologies Co., Ltd. is filed under 华为技术有限公司 with the English name beside it (2026-11-30).
    const longs = await Promise.all(altNames(s.name).map((n) =>
      gleif(`lei-records?filter%5Bentity.legalName%5D=${encodeURIComponent(n.slice(0, 120))}${country}&page%5Bsize%5D=15`)
        .then((j) => ({ n, list: rankRecords(n, ((j as { data?: LeiRecord[] } | null)?.data ?? [])) }))
        .catch(() => ({ n, list: [] as LeiRecord[] }))));
    let hit = longs.find((l) => exact(l.n, l.list[0])) ?? (ranked.length ? undefined : longs.find((l) => l.list.length));
    // Also when a near name ranked: "Toyota Motor Corporation" found Toyota Motor Credit Corporation and never looked for
    // the entity filed as トヨタ自動車株式会社 with the English name beside it (production audit, 2026-12-05). A record that
    // carries the exact name under any of its names outranks a near one; live general companies come first.
    if (!hit) {
      const full = await gleif(`lei-records?filter%5Bfulltext%5D=${encodeURIComponent(s.name.slice(0, 120))}${country}&page%5Bsize%5D=15`)
        .then((j) => ((j as { data?: LeiRecord[] } | null)?.data ?? []).filter((r) => namesRecord(s.name, r)))
        .catch(() => [] as LeiRecord[]);
      const live = (r: LeiRecord): number => (r.attributes.entity.status === "ACTIVE" ? 2 : 0) + (r.attributes.entity.category === "GENERAL" ? 1 : 0);
      if (full.length) hit = { n: s.name, list: [...full].sort((a, b) => live(b) - live(a)) };
    }
    if (hit) ranked = [...hit.list, ...ranked.filter((r) => !hit!.list.includes(r))];
  }
  let best = (us?.lei && records.find((r) => r.id === us.lei)) || ranked[0];
  // A foreign issuer asked for in the wrong country ("Unilever PLC / US") came back as a bare SEC entry with no
  // number or status. Its register record elsewhere is reported, and said to be elsewhere.
  let elsewhere = "";
  if (!best && us && !us.state_of_incorporation && s.name && s.country?.length === 2) {
    const all = await gleif(`lei-records?filter%5Bentity.legalName%5D=${encodeURIComponent(s.name.slice(0, 120))}&page%5Bsize%5D=15`)
      .then((j) => rankRecords(s.name, (j as { data?: LeiRecord[] } | null)?.data ?? [])).catch(() => [] as LeiRecord[]);
    if (all[0] && exact(s.name, all[0])) {
      best = all[0];
      elsewhere = `No register record places ${s.name} in ${s.country}; the register has it in ${best.attributes.entity.jurisdiction ?? "another country"}. `;
    }
  }
  // A company number is local to a register. Never choose the first hit
  // when the same number maps to more than one eligible legal entity.
  if (s.number) {
    const normalize = (v: string) => v.trim().replace(/[\s-]/g, "").toUpperCase();
    const scoped = ranked.filter(r => !s.country || inJurisdiction(r, s.country));
    const matching = scoped.filter(r => normalize(r.attributes.entity.registeredAs ?? "") === normalize(s.number!));
    const distinct = new Set(matching.map(r => r.id));
    if (scoped.length && distinct.size !== 1) {
      return { ...base, verdict: "unknown", confidence: 0, error: distinct.size ? "ambiguous_company_number" : "identifier_conflict",
        reason: distinct.size ? "Multiple register records share this company number. Supply the jurisdiction or LEI."
          : "The returned record does not confirm the requested company number. No company status was inferred.",
        other_candidates: scoped.slice(0, 5).map(r => ({ name: r.attributes.entity.legalName.name, lei: r.id,
          jurisdiction: r.attributes.entity.jurisdiction ?? null, status: r.attributes.entity.status })) };
    }
    if (matching.length) best = matching[0];
  }
  // The jurisdiction asked is enforced on the record chosen: "Apple Inc." with jurisdiction US-DE (or "Delaware")
  // answered active for the California entity (Codex review, 2026-11-22). A country filters GLEIF's query too; a
  // subdivision (US-DE) only here. A record elsewhere is not the company asked about.
  if (best && !elsewhere && s.country && !inJurisdiction(best, s.country)) {
    const alt = ranked.find((r) => inJurisdiction(r, s.country!));
    if (!alt) {
      const other = best.attributes.entity;
      return { ...base, verdict: "not_found", confidence: 0.6, sources: [`https://search.gleif.org/#/record/${best.id}`],
        reason: `No register record for ${subject} in ${s.country} was found in the GLEIF LEI register. The closest record, ${other.legalName.name}, is registered in ${other.jurisdiction ?? other.legalAddress.country ?? "another jurisdiction"}, so it is not reported as the company asked about.` };
    }
    best = alt;
  }
  if (!best) {
    // The SEC-only answer is held to the jurisdiction too: with GLEIF silent, Apple Inc. asked in US-DE answered
    // "found" from EDGAR's California record (preview, 2026-11-22).
    const said = String(us?.state_of_incorporation ?? "").trim();
    const code = /^[A-Za-z]{2}$/.test(said) ? said.toUpperCase() : Object.entries(US_STATES).find(([, n]) => n.toLowerCase() === said.toLowerCase())?.[0];
    const state = code ? `US-${code}` : null;
    if (us && s.country && /^US-[A-Z]{2}$/.test(s.country) && state && state !== s.country) {
      return { ...base, verdict: "not_found", confidence: 0.6, sources: [us.source_url],
        reason: `No register record for ${subject} in ${s.country} was found. SEC EDGAR lists ${us.name} as incorporated in ${state}, so it is not reported as the company asked about.` };
    }
    if (us) {
      return { ...base, verdict: "found", confidence: 0.75, legal_name: us.name, us_filer: us, sources: [us.source_url],
        reason: `${us.name} is an SEC registrant incorporated in ${us.state_of_incorporation ?? "a state not stated"}, CIK ${us.cik}, ` +
          `business address ${us.business_address ?? "not stated"}. No LEI record was found for it in the GLEIF register, so its company number and register status were not read. Directors and beneficial owners are not in these sources.` };
    }
    // A short name is rarely the registered one: "Rijksmuseum" is filed as "Stichting het Rijksmuseum Fonds".
    const holding = s.name ? await containing(s.name, s.country) : [];
    if (holding.length) {
      return { ...base, verdict: "not_found", confidence: 0.6, sources: holding.map((r) => `https://search.gleif.org/#/record/${r.id}`),
        other_candidates: holding.map((r) => ({ name: r.attributes.entity.legalName.name, lei: r.id, jurisdiction: r.attributes.entity.jurisdiction ?? null, status: r.attributes.entity.status })),
        reason: `No legal entity is registered in GLEIF as exactly ${subject}${s.country ? ` in ${s.country}` : ""}; registered names containing it are ${holding.map((r) => `${r.attributes.entity.legalName.name} (LEI ${r.id}, ${r.attributes.entity.status.toLowerCase()})`).join("; ")}. Send one of these names or its LEI for the full record.` };
    }
    return { ...base, verdict: "not_found", confidence: 0.6,
      reason: `No register record matching ${subject} was found in the GLEIF LEI register${s.country ? ` for ${s.country}` : ""}.${/\b(?:parent|owns?|owner|subsidiary)\b/i.test(question) ? " No parent is reported." : ""} ` +
        "It lists legal entities that hold an LEI, not brands, apps or products, so this is not proof that no such company exists." };
  }
  const e = best.attributes.entity;
  const [form, register, direct, ultimate] = await Promise.all([
    e.legalForm?.id === "8888" ? Promise.resolve(e.legalForm.other ?? null) : codeName("entity-legal-forms", e.legalForm?.id),
    codeName("registration-authorities", e.registeredAt?.id),
    parent(best.id, "direct-parent"),
    parent(best.id, "ultimate-parent"),
  ]);
  const registered = addressText(e.legalAddress);
  const agent = (e.legalAddress.addressLines ?? []).find((l) => /\bc\/o\b|registered agent|corporation service|ct corporation/i.test(l)) ?? null;
  const incorporated = e.creationDate?.slice(0, 10) ?? null;
  const status = e.status !== "ACTIVE" ? "inactive" : proceeding(best) || !recordCurrent(best) ? "marked active in GLEIF" : "active";
  // A legal name in another script leads with the Latin name the register also files: "华为技术有限公司" alone did
  // not say which company was found for "Huawei Technologies Co., Ltd." (2026-11-30).
  const latin = /[A-Za-z]/.test(e.legalName.name) ? null : (e.otherNames ?? []).find((o) => /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}&]+$/u.test(o.name))?.name;
  // "Is OpenAI registered in Delaware?" was answered with OAI INTERNATIONAL, INC. and no word that the record is also OPENAI, L.L.C.
  const alias = !s.name || latin || nameScore(registryTokens(s.name), registryTokens(e.legalName.name)) >= 1 ? null
    : [...(e.otherNames ?? []), ...(e.transliteratedOtherNames ?? [])].find((o) => nameScore(registryTokens(s.name), registryTokens(o.name)) >= 1)?.name;
  const lead = `${latin ? `${latin} (${e.legalName.name})` : e.legalName.name}${alias ? ` (also filed as ${alias})` : ""} is ${status}` +
    `${e.registeredAs ? `, registered${register ? ` with ${register}` : ""} under company number ${e.registeredAs}` : ""}` +
    `${e.jurisdiction ? ` in ${e.jurisdiction}` : ""}${incorporated ? `, incorporated ${incorporated}` : ""}.`;
  const parents = direct || ultimate
    ? ` Its ${direct ? `direct parent is ${direct.name}` : ""}${direct && ultimate && ultimate.lei !== direct.lei ? ` and its ultimate parent is ${ultimate.name}` : !direct && ultimate ? `ultimate parent is ${ultimate.name}` : ""}.`
    : " GLEIF records no parent for it.";
  // EDGAR is searched by the asked name, GLEIF chooses its own record: "Spotify" found Spotify AB, and the listed
  // parent's Luxembourg incorporation was stated as the subsidiary's (2026-12-25).
  const sameFiler = !!us && (us.lei === best.id || namesRecord(us.name.replace(/\s*\/[A-Z]{2}\/?\s*$/, ""), best));
  const otherFiler = us && !sameFiler ? ` The SEC registrant found under this name is a different record, ${us.name}, incorporated in ${us.state_of_incorporation ?? "a state not stated"}.` : "";
  const usState = sameFiler ? us?.state_of_incorporation ?? null : null;
  const usLine = us && sameFiler ? ` SEC EDGAR lists it as incorporated in ${us.state_of_incorporation ?? "a state not stated"}, industry ${us.sic_description ?? "not stated"}` +
    `${us.former_names[0] ? `, formerly ${us.former_names[0].name}` : ""}.` : "";
  // A question that asks for the address, agent or state of incorporation gets that
  // first; the status sentence used to come first and the address only third
  // (audit replay 2026-11-04 row 149, Tesla).
  const asked = askedSentence(question, e.legalName.name, registered, agent, e.jurisdiction ?? null, usState,
    e.registeredAs ?? null, register, best.id, addressText(e.headquartersAddress), e.legalAddress.city ?? null);
  // "Is it active, and what is its number?" is two questions; the number alone answered one.
  const both = asked.startsWith(`For ${e.legalName.name}, `) && /\b(?:active|status|standing|exists?|dissolved|operating|registered)\b/i.test(question)
    ? `${e.legalName.name} is ${status}, and ${asked.slice(`For ${e.legalName.name}, `.length)}` : asked;
  // Entity status alone is not the company's standing: a winding-up is in the events, and a record nobody renews goes
  // on saying ACTIVE ("Is Wirecard AG still active?" was a plain yes, 2026-12-25).
  const wound = proceeding(best);
  const current = recordCurrent(best);
  const updated = best.attributes.registration.lastUpdateDate?.slice(0, 10) ?? null;
  const lapsed = best.attributes.registration.status === "LAPSED";
  const standing = wound
    ? `${e.legalName.name} is not operating normally: GLEIF records a ${wound.type} (${wound.status}${wound.date ? `, from ${wound.date}` : ""}), although its entity status field reads ${e.status.toLowerCase()}. `
    : !current && e.status === "ACTIVE"
      ? `This is not confirmed: GLEIF marks ${e.legalName.name} active, but ${lapsed ? "its LEI registration has lapsed and " : ""}the record was last updated ${updated ?? "at an unknown date"}, so check the current status at the national register${register ? ` (${register})` : ""}. `
      : "";
  // A record chosen by name that does not carry the name asked is the closest, not the company: "Toyota Motor
  // Corporation" matched Toyota Motor Credit Corporation at 0.92 (audit 2026-12-05). It is still returned, with the
  // confidence of a near match and a sentence saying so, so a caller does not act on it as an exact record.
  const inexact = !s.lei && !s.number && ![s.name, ...altNames(s.name)].some((n) => namesRecord(n, best!)) && us?.lei !== best.id;
  const nearNote = inexact ? `No register record carries the name "${s.name}" exactly; this is the closest name match and may not be the company asked about. ` : "";
  return {
    ...base, verdict: "found", confidence: inexact ? 0.5 : elsewhere || (!current && !wound) ? 0.6 : 0.92,
    record_updated: updated, record_current: current, proceeding: wound,
    legal_name: e.legalName.name, lei: best.id, entity_status: e.status, lei_registration_status: best.attributes.registration.status,
    jurisdiction: e.jurisdiction ?? null, legal_form: form, company_number: e.registeredAs ?? null, register,
    registered_address: registered, registered_agent: agent, headquarters_address: addressText(e.headquartersAddress), incorporated,
    other_names: (e.otherNames ?? []).map((o) => o.name), direct_parent: direct, ultimate_parent: ultimate, us_filer: sameFiler ? us : null,
    other_candidates: ranked.filter((r) => r !== best).slice(0, 3).map((r) => ({
      name: r.attributes.entity.legalName.name, lei: r.id, jurisdiction: r.attributes.entity.jurisdiction ?? null, status: r.attributes.entity.status,
    })),
    sources: [`https://search.gleif.org/#/record/${best.id}`, ...(us ? [us.source_url] : [])],
    reason: `${elsewhere}${nearNote}${standing}${both}${lead} Registered address: ${registered ?? "not stated"}${form ? `; legal form ${form}` : ""}; LEI ${best.id} (${best.attributes.registration.status.toLowerCase()}).` +
      `${parents}${usLine}${otherFiler} Directors and beneficial owners are not in these sources.`,
  };
}
