/**
 * DNS_RECORD_LOOKUP — the records a name publishes, read from two independent
 * public resolvers and compared.
 *
 * The site's row (hackathon Intents page, read 2026-10-25) asks for A, AAAA,
 * CNAME, MX and TXT records "across global resolvers", names Cloudflare 1.1.1.1,
 * Google DNS and Quad9, and sets a 200 ms target. Cloudflare and Google both
 * answer DNS-over-HTTPS as JSON with no key. Quad9's JSON port timed out from
 * here (quad9.ts), so it is not a third resolver.
 *
 * The two answers are compared record by record. Agreement is the propagation
 * check the row describes; a disagreement is reported with both sides rather
 * than resolved by picking one.
 */

import { isIP } from "node:net";
import { isUnset } from "./unset-value";
import { asksPropagation, checkPropagation, diagnoseDnssec } from "./dns-checks";

const TIMEOUT_MS = Number(process.env.DNS_TIMEOUT_MS ?? 1_500);

export const RESOLVERS = [
  { name: "Cloudflare 1.1.1.1", url: "https://cloudflare-dns.com/dns-query" },
  { name: "Google Public DNS", url: "https://dns.google/resolve" },
] as const;

const TYPES: Record<string, number> = { A: 1, NS: 2, CNAME: 5, SOA: 6, PTR: 12, MX: 15, TXT: 16, AAAA: 28, CAA: 257 };
const RCODE: Record<number, string> = { 0: "NOERROR", 2: "SERVFAIL", 3: "NXDOMAIN", 5: "REFUSED" };

export interface ResolverAnswer {
  resolver: string;
  status: string | null;
  records: string[];
  ttl: number | null;
  dnssec_validated: boolean | null;
}

export interface DnsResult {
  name: string | null;
  record_type: string | null;
  records: string[] | null;
  ttl: number | null;
  resolvers_agree: boolean | null;
  resolvers: ResolverAnswer[];
  cname_chain: string[] | null;
  verdict: "resolved" | "no_records" | "nxdomain" | "resolvers_disagree" | "dnssec_failure" | "insufficient_input" | "unknown";
  confidence: number;
  reason: string;
  source: string;
  /** Set when the question asked about DNSSEC: what the resolvers' authenticated-data bit said. */
  dnssec?: "validated" | "not_validated" | "disagree" | "unsigned" | "bogus";
  /** Set when propagation was asked: whether the resolvers serve what the zone's own nameserver serves. */
  propagated?: boolean | null;
  authoritative?: { nameserver: string; records: string[] };
  error?: string;
}

/** The record type a question asks for, or null. Pure. */
export function recordType(param: string, question: string): string | null {
  const p = String(param ?? "").trim().toUpperCase();
  if (TYPES[p]) return p;
  const q = String(question ?? "");
  // Reverse DNS: "reverse DNS for 8.8.4.4", "PTR of 1.1.1.1", "what hostname does 8.8.8.8 resolve to" (held-out H107, 2026-12-06).
  if (/\breverse\s+(?:dns|lookup|resolution)\b|\bPTR\b|\brdns\b|\bhostname\b[^.?]*\b(?:\d{1,3}\.){3}\d{1,3}\b/i.test(q)) return "PTR";
  if (/\bAAAA\b|\bipv6\b/i.test(q)) return "AAAA";
  if (/\bMX\b|\bmail (?:server|exchanger)s?\b/i.test(q)) return "MX";
  if (/\bTXT\b|\bSPF\b|\bDMARC\b|\bverification record\b/i.test(q)) return "TXT";
  if (/\bCNAME\b|\balias\b|\bcanonical name\b/i.test(q)) return "CNAME";
  if (/\bNS\b|\bname ?servers?\b/i.test(q)) return "NS";
  if (/\bSOA\b|\bstart of authority\b/i.test(q)) return "SOA";
  if (/\bCAA\b|\bcertificate authority authori[sz]ation\b/i.test(q)) return "CAA";
  if (/\bA record\b|\bipv4\b|\bIP address\b|\bresolve[sd]?\b/i.test(q)) return "A";
  return null;
}

/** Record types that exist in DNS and are not looked up here, when a question names one: "SRV records", "type HTTPS". */
const NOT_READ = "SRV|DS|DNSKEY|CDS|CDNSKEY|RRSIG|NSEC3?|NAPTR|HTTPS|SVCB|TLSA|SSHFP|SMIMEA|OPENPGPKEY|HINFO|LOC|DNAME|URI|RP";
const NOT_READ_ASKED = new RegExp(`\\b(${NOT_READ})\\s+(?:resource\\s+)?records?\\b|\\btype\\s+(${NOT_READ})\\b`, "i");

/**
 * The type asked for that this service does not look up, or null. `type=BANANA` was answered with A records (inventory,
 * 2026-12-28). The parameter is read with the words a question may use, so "ipv6" and "MX records" stay supported. Pure.
 */
export function unsupportedType(param: string, question: string): string | null {
  // ANY is a query type of its own, not a word for "no type".
  if (!isUnset(param) || /^any$/i.test(param.trim())) return paramType(param) ? null : param.trim().slice(0, 40);
  const m = String(question ?? "").match(NOT_READ_ASKED);
  // "Resolve the SRV record of x" reads as an A lookup by its verb alone; a DNSSEC question has its own answer.
  const other = recordType("", question);
  if (!m || /\bdnssec\b/i.test(question) || (other && other !== "A") || /\bA records?\b/.test(question)) return null;
  return (m[1] ?? m[2])!.toUpperCase();
}

/** The supported type a `type` parameter names, or null. Pure. */
function paramType(param: string): string | null {
  const bare = param.trim().replace(/\s+records?$/i, "");
  return recordType(bare, bare);
}

/** The reverse-lookup name of an IP address (in-addr.arpa for IPv4, ip6.arpa for IPv6), or null when it is not one. Pure. */
export function reverseName(ip: string): string | null {
  const v4 = String(ip ?? "").trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) return v4.slice(1).every((o) => Number(o) <= 255) ? `${v4.slice(1).reverse().map(Number).join(".")}.in-addr.arpa` : null;
  if (isIP(String(ip ?? "").trim()) !== 6) return null;
  const [head = "", tail = ""] = String(ip).trim().toLowerCase().split("::");
  const groups = (x: string): string[] => (x ? x.split(":") : []);
  const h = groups(head), t = groups(tail);
  const full = String(ip).includes("::") ? [...h, ...Array(8 - h.length - t.length).fill("0"), ...t] : h;
  return full.map((g) => g.padStart(4, "0")).join("").split("").reverse().join(".") + ".ip6.arpa";
}

/**
 * The name a question asks about. A DMARC record lives at `_dmarc.<domain>`,
 * so a question about one is asked of that name. Pure.
 */
export function queryName(param: string, question: string): string | null {
  const text = `${param ?? ""} ${question ?? ""}`;
  const host = text.match(/\b(?:https?:\/\/)?((?:[a-z0-9_](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62})\.?(?=[\s/:?#,;)"']|$)/i)?.[1];
  if (!host || host.length > 253) return null;
  const name = host.toLowerCase();
  return /\bDMARC\b/i.test(text) && !name.startsWith("_dmarc.") ? `_dmarc.${name}` : name;
}

/** TXT data arrives quoted, and long values split into quoted strings. Pure. */
export function cleanData(type: string, data: string): string {
  const d = String(data ?? "").trim();
  if (type === "TXT") return d.replace(/^"|"$/g, "").replace(/"\s+"/g, "");
  return d.replace(/\.$/, "").toLowerCase();
}

export interface DohBody {
  Status?: number;
  AD?: boolean;
  Answer?: Array<{ name?: string; type?: number; TTL?: number; data?: string }>;
}

/** One resolver's answer, restated. Pure. */
export function readAnswer(resolver: string, type: string, body: DohBody | null): ResolverAnswer & { cnames: string[] } {
  if (!body || typeof body.Status !== "number") {
    return { resolver, status: null, records: [], ttl: null, dnssec_validated: null, cnames: [] };
  }
  const answers = body.Answer ?? [];
  const wanted = answers.filter((a) => a.type === TYPES[type]);
  const cnames = type === "CNAME" ? [] : answers.filter((a) => a.type === 5).map((a) => cleanData("CNAME", a.data ?? ""));
  return {
    resolver,
    status: RCODE[body.Status] ?? `RCODE ${body.Status}`,
    // MX by preference, lowest first, as a mail server tries them: a text sort put "5" after "40" (G423).
    records: [...new Set(wanted.map((a) => cleanData(type, a.data ?? "")))].sort(type === "MX" ? (a, b) => (Number.parseInt(a, 10) - Number.parseInt(b, 10)) || a.localeCompare(b) : undefined),
    ttl: wanted.length ? Math.min(...wanted.map((a) => a.TTL ?? 0)) : null,
    dnssec_validated: typeof body.AD === "boolean" ? body.AD : null,
    cnames,
  };
}

export async function ask(url: string, name: string, type: string): Promise<DohBody | null> {
  try {
    const r = await fetch(`${url}?name=${encodeURIComponent(name)}&type=${type}`, {
      headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return r.ok ? (await r.json()) as DohBody : null;
  } catch {
    return null;
  }
}

const SOURCE = "Cloudflare 1.1.1.1 and Google Public DNS, DNS-over-HTTPS";

/** The two resolver answers, compared and stated. Pure. */
export function compare(name: string, type: string, answers: Array<ResolverAnswer & { cnames: string[] }>): DnsResult {
  const resolvers = answers.map(({ cnames: _c, ...a }) => a);
  const base = { name, record_type: type, resolvers, source: SOURCE };
  const answered = answers.filter((a) => a.status !== null);
  if (!answered.length) {
    return { ...base, records: null, ttl: null, resolvers_agree: null, cname_chain: null, verdict: "unknown",
      confidence: 0, error: "upstream_unavailable",
      reason: `Unknown: neither resolver answered for the ${type} records of ${name}. This is an outage, not an empty zone.` };
  }
  const key = (a: ResolverAnswer): string => `${a.status}|${a.records.join("\n")}`;
  const agree = answered.length === answers.length ? answered.every((a) => key(a) === key(answered[0]!)) : null;
  const first = answered[0]!;
  const chain = first.cnames.length ? first.cnames : null;
  const via = chain ? ` via ${chain.join(" → ")}` : "";
  const who = answered.length === answers.length ? "both resolvers" : `${first.resolver} only (the other did not answer)`;
  if (agree === false) {
    const sides = answered.map((a) => `${a.resolver}: ${a.status} ${a.records.length ? a.records.join(", ") : "(no records)"}`).join("; ");
    // A large site hands different resolvers different addresses, so the question "what is the IP" still has an answer.
    const addresses = (type === "A" || type === "AAAA") && answered.every((a) => a.status === "NOERROR" && a.records.length);
    if (addresses) {
      return { ...base, records: [...new Set(answered.flatMap((a) => a.records))], ttl: first.ttl, resolvers_agree: false, cname_chain: chain,
        verdict: "resolvers_disagree", confidence: 0.8,
        reason: `${name} resolves to ${answered.map((a) => `${a.records.join(", ")} (${a.resolver})`).join(" and ")}${via}. ` +
          "The two resolvers were given different addresses, which is normal for load-balanced or CDN hosts; after a recent change it can also be propagation." };
    }
    return { ...base, records: first.records, ttl: first.ttl, resolvers_agree: false, cname_chain: chain,
      verdict: "resolvers_disagree", confidence: 0.6,
      reason: `The resolvers disagree on the ${type} records of ${name}: ${sides}. A recent change still propagating is the usual cause.` };
  }
  const confidence = agree ? 1 : 0.8;
  if (first.status === "NXDOMAIN") {
    return { ...base, records: [], ttl: null, resolvers_agree: agree, cname_chain: null, verdict: "nxdomain", confidence,
      reason: `${name} does not exist in DNS: ${who} returned NXDOMAIN.` };
  }
  if (first.status !== "NOERROR") {
    return { ...base, records: null, ttl: null, resolvers_agree: agree, cname_chain: chain, verdict: "unknown", confidence: 0,
      error: "resolver_error", reason: `Unknown: ${who} returned ${first.status} for the ${type} records of ${name}.` };
  }
  if (!first.records.length) {
    return { ...base, records: [], ttl: null, resolvers_agree: agree, cname_chain: chain, verdict: "no_records", confidence,
      reason: `${name} exists but publishes no ${type} record${via}, according to ${who}.` };
  }
  const list = first.records.length <= 6 ? first.records.join(", ") : `${first.records.slice(0, 6).join(", ")} and ${first.records.length - 6} more`;
  return { ...base, records: first.records, ttl: first.ttl, resolvers_agree: agree, cname_chain: chain, verdict: "resolved", confidence,
    reason: `${name} has ${first.records.length} ${type} record${first.records.length === 1 ? "" : "s"}${via}: ${list}. ` +
      `${agree ? "Cloudflare 1.1.1.1 and Google Public DNS return the same set" : `Read from ${who}`}; lowest TTL ${first.ttl} s.` };
}

export async function lookupDns(question: string, nameParam = "", typeParam = ""): Promise<DnsResult> {
  const refused = unsupportedType(typeParam, question);
  if (refused) {
    return { name: queryName(nameParam, question), record_type: null, records: null, ttl: null, resolvers_agree: null, resolvers: [], cname_chain: null,
      verdict: "insufficient_input", confidence: 0, error: "unsupported_record_type", source: SOURCE,
      reason: `"${refused}" is not a DNS record type this service looks up, so nothing was read; the supported types are ${Object.keys(TYPES).join(", ")}.` };
  }
  // `type=DMARC` is a TXT record at _dmarc, so the name is read with the parameter's own word beside the question.
  const words = `${question} ${typeParam}`;
  typeParam = isUnset(typeParam) ? "" : paramType(typeParam) ?? "";
  // A reverse lookup names an IP, not a domain: the PTR record lives under in-addr.arpa / ip6.arpa.
  const ipAsked = `${nameParam} ${question}`.match(/(?<![\w.:])((?:\d{1,3}\.){3}\d{1,3}|(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4})(?![\w.:])/i)?.[1];
  const ptrName = ipAsked && recordType(typeParam, question) === "PTR" ? reverseName(ipAsked) : null;
  if (ipAsked && ptrName) {
    const bodies = await Promise.all(RESOLVERS.map((r) => ask(r.url, ptrName, "PTR")));
    const r = compare(ptrName, "PTR", bodies.map((b, i) => readAnswer(RESOLVERS[i]!.name, "PTR", b)));
    return { ...r, reason: r.verdict === "resolved" ? `Reverse DNS for ${ipAsked}: ${r.reason}` : r.reason.replace(ptrName, `${ipAsked} (${ptrName})`) };
  }
  const name = queryName(nameParam, words);
  if (!name) {
    return { name: null, record_type: null, records: null, ttl: null, resolvers_agree: null, resolvers: [], cname_chain: null,
      verdict: "insufficient_input", confidence: 0, error: "no_domain", source: SOURCE,
      reason: "No domain name was supplied, so no DNS record could be looked up. Supply a domain such as example.com and a record type (A, AAAA, CNAME, MX, TXT, NS, SOA or CAA)." };
  }
  const asked = recordType(typeParam, question);
  const type = asked ?? "A";
  const bodies = await Promise.all(RESOLVERS.map((r) => ask(r.url, name, type)));
  const result = compare(name, type, bodies.map((b, i) => readAnswer(RESOLVERS[i]!.name, type, b)));
  // "Does cloudflare.com have DNSSEC?" was answered with the A records and nothing about DNSSEC (audit, 2026-12-05).
  if (!typeParam && /\bdnssec\b/i.test(question) && !asked) {
    const told = await diagnoseDnssec(result);
    return told === result ? withDnssec(result) : told;
  }
  // Both resolvers failing is what a broken DNSSEC chain looks like, so that is checked before "unknown" is served.
  if (result.error === "resolver_error" && result.resolvers.every((x) => x.status === "SERVFAIL")) return diagnoseDnssec(result);
  if (asksPropagation(question)) return checkPropagation(result);
  if (type === "TXT" && /\bSPF\b/i.test(question)) return spfOnly(result);
  return asked ? result : { ...result, reason: `${result.reason} No record type was named, so A records were looked up.` };
}

/** The SPF record among a name's TXT records, said first. A company publishes dozens of verification strings beside it. Pure. */
export function spfOnly(r: DnsResult): DnsResult {
  if (!r.records || !["resolved", "no_records", "resolvers_disagree"].includes(r.verdict)) return r;
  const spf = r.records.filter((x) => /^v=spf1(?:\s|$)/i.test(x));
  if (!spf.length) return { ...r, records: [], reason: `${r.name} publishes no SPF record: none of its ${r.records.length} TXT records starts with v=spf1, so it states no list of allowed senders.` };
  return { ...r, records: spf, reason: spf.length === 1 ? `The SPF record of ${r.name} is: ${spf[0]}` : `${r.name} publishes ${spf.length} SPF records, which receivers treat as an error: ${spf.join(" | ")}` };
}

/**
 * The DNSSEC reading of a result: what the two resolvers reported in the AD (authenticated data) bit. Set means the
 * resolver validated the signature chain for this answer. Clear means the zone is unsigned or its chain did not
 * validate, which this check cannot tell apart, and it says so. Pure.
 */
export function withDnssec(r: DnsResult): DnsResult {
  const flags = r.resolvers.map((x) => x.dnssec_validated).filter((f): f is boolean => f !== null);
  if (!flags.length || r.verdict === "unknown" || r.verdict === "nxdomain") return r;
  const all = flags.every(Boolean), none = flags.every((f) => !f);
  const who = flags.length === r.resolvers.length ? "both resolvers" : "the resolver that answered";
  const lead = all ? `${r.name} answers validate under DNSSEC: ${who} reported them authenticated (AD bit set), so the zone is signed and its chain of trust checks out.`
    : none ? `${r.name} answers did not validate under DNSSEC: ${who} did not set the authenticated-data bit. The zone is unsigned or its signatures do not validate; this check cannot tell which.`
    : `The resolvers disagree on whether ${r.name} validates under DNSSEC: one reported the answer authenticated and the other did not.`;
  return { ...r, dnssec: all ? "validated" : none ? "not_validated" : "disagree", reason: `${lead} ${r.reason}` };
}
