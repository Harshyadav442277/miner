/**
 * Two DNS questions a resolver's answer alone cannot settle.
 *
 * DNSSEC: an unset authenticated-data bit means either an unsigned zone or a broken one, and a broken one answers
 * SERVFAIL, which read as "unknown". Asked again with checking disabled (cd=1), and with the parent's DS record,
 * the three cases separate: signed and validating, unsigned, or signed and failing validation.
 *
 * Propagation: two public resolvers agreeing says nothing about whether they have the zone's current records. The
 * zone's own nameserver does, so it is asked directly and compared.
 */
import { promises as dnsPromises } from "node:dns";
import { ask, cleanData, readAnswer, RESOLVERS, type DnsResult } from "./dns";
import { assertPublicHost } from "./guard";

export type DnssecState = "secure" | "unsigned" | "bogus";

/** The state the two readings support, or null when they do not settle it. Pure. */
export function dnssecState(normal: Array<{ status: string | null; dnssec_validated: boolean | null }>, unchecked: Array<{ status: string | null }>, ds: string[] | null): DnssecState | null {
  const answered = normal.filter((a) => a.status !== null);
  if (!answered.length) return null;
  const failed = answered.every((a) => a.status === "SERVFAIL");
  // It resolves only when validation is switched off: the signatures are what fails.
  if (failed) return unchecked.some((a) => a.status === "NOERROR") ? "bogus" : null;
  if (answered.every((a) => a.dnssec_validated === true)) return "secure";
  if (answered.every((a) => a.dnssec_validated === false) && ds !== null && ds.length === 0) return "unsigned";
  return null;
}

/** The DS records the parent holds for the zone `name` is in: [] when no zone above it is delegated with one, null when unread. */
async function dsRecords(name: string): Promise<{ zone: string; records: string[] } | null> {
  const labels = name.split(".");
  for (let i = 0; i <= labels.length - 2; i++) {
    const zone = labels.slice(i).join(".");
    const body = await ask(RESOLVERS[1]!.url, zone, "NS");
    if (!body || typeof body.Status !== "number") return null;
    if (!readAnswer(RESOLVERS[1]!.name, "NS", body).records.length) continue;
    const ds = await ask(RESOLVERS[1]!.url, zone, "DS&cd=1");
    if (!ds || ds.Status !== 0) return null;
    return { zone, records: (ds.Answer ?? []).filter((a) => a.type === 43).map((a) => String(a.data ?? "")) };
  }
  return null;
}

export async function diagnoseDnssec(r: DnsResult): Promise<DnsResult> {
  if (!r.name || !r.record_type || r.verdict === "nxdomain" || r.verdict === "insufficient_input") return r;
  const type = r.record_type;
  const [bodies, ds] = await Promise.all([
    Promise.all(RESOLVERS.map((x) => ask(x.url, r.name!, `${type}&cd=1`))),
    dsRecords(r.name),
  ]);
  const unchecked = bodies.map((b, i) => readAnswer(RESOLVERS[i]!.name, type, b));
  const state = dnssecState(r.resolvers, unchecked, ds?.records ?? null);
  if (!state) return r;
  const zone = ds?.zone ?? r.name;
  if (state === "bogus") {
    const seen = unchecked.find((a) => a.records.length)?.records ?? [];
    return { ...r, dnssec: "bogus", verdict: "resolvers_disagree" === r.verdict ? r.verdict : "dnssec_failure", records: seen, confidence: 0.95, error: undefined,
      reason: `Yes, DNSSEC is broken for ${r.name}: validating resolvers answer SERVFAIL, and the same ${type} query resolves once validation is switched off` +
        `${seen.length ? ` (${seen.slice(0, 4).join(", ")})` : ""}. Users of validating resolvers cannot reach it; the signatures or the DS record at the parent need fixing.` };
  }
  if (state === "secure") {
    return { ...r, dnssec: "validated", reason: `DNSSEC is in order for ${r.name}: both answers were authenticated${ds?.records.length ? ` and the parent holds ${ds.records.length} DS record${ds.records.length === 1 ? "" : "s"} for ${zone}` : ""}. ${r.reason}` };
  }
  return { ...r, dnssec: "unsigned", reason: `${r.name} is not signed with DNSSEC: the parent holds no DS record for ${zone}, so there is nothing to validate and nothing broken. ${r.reason}` };
}

/** "Has the change propagated?", "do the resolvers have the latest record", "what does the authoritative server say". Pure. */
export function asksPropagation(question: string): boolean {
  return /\bpropagat\w*|\bauthoritative\b|\btaken? effect\b|\bup[- ]to[- ]date\b|\bstale\b/i.test(String(question ?? ""));
}

/** One of the zone's own nameservers, asked directly. Null when none can be reached. */
async function fromAuthority(name: string, type: string): Promise<{ nameserver: string; records: string[] } | null> {
  const labels = name.split(".");
  for (let i = 0; i <= labels.length - 2; i++) {
    const servers = await dnsPromises.resolveNs(labels.slice(i).join(".")).catch(() => [] as string[]);
    for (const ns of servers.sort().slice(0, 3)) {
      const ip = (await dnsPromises.resolve4(ns).catch(() => [] as string[]))[0];
      if (!ip || !(await assertPublicHost(ip)).allowed) continue;
      const resolver = new dnsPromises.Resolver({ timeout: 1_500, tries: 1 });
      resolver.setServers([ip]);
      try {
        const got: unknown = await resolver.resolve(name, type);
        return { nameserver: ns.toLowerCase(), records: spelled(type, got) };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENODATA" || (e as NodeJS.ErrnoException).code === "ENOTFOUND") return { nameserver: ns.toLowerCase(), records: [] };
      }
    }
    if (servers.length) return null;
  }
  return null;
}

/** node:dns answers spelled as the DoH records are, so the two compare. Pure. */
export function spelled(type: string, got: unknown): string[] {
  const list = Array.isArray(got) ? got : got ? [got] : [];
  return list.map((x) => {
    if (type === "MX") { const m = x as { priority: number; exchange: string }; return cleanData("MX", `${m.priority} ${m.exchange}`); }
    if (type === "TXT") return (x as string[]).join("");
    return cleanData(type, String(x));
  });
}

export async function checkPropagation(r: DnsResult): Promise<DnsResult> {
  const type = r.record_type;
  if (!r.name || !type || !["A", "AAAA", "CNAME", "MX", "NS", "TXT"].includes(type) || r.verdict === "unknown" || r.verdict === "nxdomain") return r;
  const auth = await fromAuthority(r.name, type);
  if (!auth) return { ...r, propagated: null, reason: `Propagation is not established: none of the zone's nameservers answered directly. ${r.reason}` };
  const want = new Set(auth.records);
  const behind = r.resolvers.filter((x) => x.status !== null && (x.records.length !== want.size || !x.records.every((v) => want.has(v))));
  const shown = auth.records.slice(0, 4).join(", ") || "no record";
  if (!behind.length) {
    return { ...r, propagated: true, authoritative: auth, reason: `Yes, the ${type} records of ${r.name} have propagated to both resolvers checked: they match what the zone's nameserver ${auth.nameserver} serves (${shown}).` };
  }
  // Load balancers and CDNs hand out different addresses by location, which is not a change still spreading.
  if ((type === "A" || type === "AAAA") && behind.every((x) => x.records.length) && auth.records.length) {
    return { ...r, propagated: null, authoritative: auth, reason: `The addresses differ between the zone's nameserver ${auth.nameserver} (${shown}) and ${behind.map((x) => x.resolver).join(" and ")}. ` +
      "For a load-balanced or CDN host that is normal and shows nothing about propagation. If you changed the address yourself, those resolvers still hold the old one." };
  }
  return { ...r, propagated: false, authoritative: auth, reason: `No, the ${type} records of ${r.name} have not fully propagated: the zone's nameserver ${auth.nameserver} serves ${shown}, while ` +
    `${behind.map((x) => `${x.resolver} serves ${x.records.slice(0, 4).join(", ") || "no record"}`).join(" and ")}.` };
}
