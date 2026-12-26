/**
 * What an /email-security request asks of DNS, and the sentence that says it. The intent's schema scores the lookup itself
 * ("whether the DNS {type} lookup for {name} succeeded"): the exact name and type sent, never the mail domain behind them.
 * `_dmarc.example.com` answers NXDOMAIN while example.com answers NOERROR. Pure.
 */
import type { Lookup } from "./mail-dns";

const UNDERSCORED = /(?:^|[\s"'(])((?:_dmarc|[a-z0-9-]+\._domainkey|_domainkey|_mta-sts|_smtp\._tls)\.(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+)/i;
const TYPES = /^(?:A|AAAA|CAA|CNAME|MX|NS|SOA|TXT)$/;

export interface AskedLookup { name: string; type: string; /** The request is about the lookup, not only the domain's protection. */ named: boolean }

export function askedLookup(domain: string, domainParam: string, typeParam: string, question: string, selector: string): AskedLookup {
  const type = typeParam.trim().toUpperCase();
  const special = UNDERSCORED.exec(domainParam)?.[1] ?? UNDERSCORED.exec(question)?.[1];
  const given = special?.toLowerCase() ?? (domainParam.trim().toLowerCase() === `www.${domain}` ? `www.${domain}` : domain);
  const asks = /\blook[- ]?up\b|\bNOERROR\b|\bNXDOMAIN\b|\bDNS status\b/i.test(question);
  if (TYPES.test(type)) return { name: given, type, named: true };
  if (special) return { name: given, type: "TXT", named: true };
  if (type === "DMARC") return { name: `_dmarc.${domain}`, type: "TXT", named: true };
  if (type === "DKIM" && selector) return { name: `${selector.toLowerCase()}._domainkey.${domain}`, type: "TXT", named: true };
  if (/\bMX\b/.test(type || question) && !/\b(?:SPF|DKIM|DMARC)\b/i.test(type || question)) return { name: given, type: "MX", named: asks };
  return { name: given, type: "TXT", named: asks };
}

/** "The TXT lookup for x succeeded (NOERROR) and returned 1 record: "v=DMARC1; p=reject"." Pure. */
export function lookupSentence(a: AskedLookup, r: Lookup | null, failed: string | null = null): string {
  const what = `The ${a.type} lookup for ${a.name}`;
  if (!r && failed) return `${what} did not succeed: both DNS resolvers answered ${failed}.`;
  if (!r) return `${what} got no usable answer from either DNS resolver.`;
  if (r.status === "NXDOMAIN") return `${what} did not succeed: the name does not exist in DNS (NXDOMAIN).`;
  if (!r.records.length) return `${what} succeeded (NOERROR) and returned no records.`;
  // Of many TXT records the mail ones are what the caller is after; a site-verification token is not.
  const mail = r.records.filter((t) => /^v\s*=\s*(?:spf1|DMARC1|DKIM1|STSv1|TLSRPTv1)/i.test(t));
  const shown = (mail.length ? mail : r.records).slice(0, 2).map((t) => (t.length > 160 ? `${t.slice(0, 160)}…` : t));
  const n = r.records.length;
  const rest = n > shown.length ? ", including" : ":";
  return `${what} succeeded (NOERROR) and returned ${n} record${n === 1 ? "" : "s"}${rest} ${shown.map((t) => (a.type === "TXT" ? `"${t}"` : t)).join(" and ")}.`;
}

/** The mechanisms a question names, so "does it publish DKIM keys?" is not answered with DMARC alone. Pure. */
export function mechanismsAsked(question: string): Set<"SPF" | "DKIM" | "DMARC" | "MX"> {
  const named = new Set([...question.matchAll(/\b(SPF|DKIM|DMARC|MX)\b/gi)].map((m) => m[1]!.toUpperCase() as "SPF"));
  // DMARC alone is what the protection sentence already answers.
  return named.size === 1 && named.has("DMARC" as "SPF") ? new Set() : named;
}
