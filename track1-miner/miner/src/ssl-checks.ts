/**
 * Three certificate questions one plain handshake does not answer: which TLS versions a server still accepts, whether
 * it expires within a stated number of days, and which of several named hosts expires first.
 *
 * A handshake negotiates the newest version both sides have, so it never shows that TLS 1.0 is still switched on.
 * Each version is therefore offered on its own. A server that offers only TLS 1.0 or 1.1 used to read as
 * "unreachable"; its certificate is now read and the old protocol reported.
 */
import * as tls from "node:tls";
import { isIP } from "node:net";
import { assertPublicHost } from "./guard";
import { noteRead } from "./receipt";
import { checkCertificate, normalizeTarget, type SslResult } from "./ssl";

export const VERSIONS = ["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3"] as const;
export type Version = (typeof VERSIONS)[number];
/** true accepted, false refused by the server, null not established. */
export type Support = Record<Version, boolean | null>;
export interface ProtocolProbe { support: Support; legacy_cert: { issuer: string | null; valid_to: string | null; days_remaining: number | null; hostname_match: boolean; trusted: boolean } | null }

const SPOKEN: Record<Version, string> = { TLSv1: "TLS 1.0", "TLSv1.1": "TLS 1.1", "TLSv1.2": "TLS 1.2", "TLSv1.3": "TLS 1.3" };

export function asksProtocols(question: string): boolean {
  return /\b(?:TLS|SSL)\s*v?\s*1(?:\.[0-3])?\b|\b(?:protocols?|TLS|SSL)\s+versions?\b|\b(?:deprecated|legacy|outdated|old|insecure|weak)\s+(?:TLS|SSL|protocols?)\b|\bwhich\s+(?:TLS|SSL|protocols)\b/i.test(String(question ?? ""));
}

/** The number of days a question sets ("expire within 30 days", "in the next two weeks"), or null. Pure. */
export function daysAsked(question: string): number | null {
  const m = String(question ?? "").match(/\b(?:within|in|before|over)\s+(?:the\s+)?(?:next\s+)?(\d{1,4}|a|one|two|three|four|six)\s+(day|week|month|year)s?\b/i);
  if (!m || !/\bexpir|\brenew|\brun(?:s|ning)? out\b|\blapse/i.test(String(question))) return null;
  const n = /^\d/.test(m[1]!) ? Number(m[1]) : ({ a: 1, one: 1, two: 2, three: 3, four: 4, six: 6 } as Record<string, number>)[m[1]!.toLowerCase()]!;
  return n * ({ day: 1, week: 7, month: 30, year: 365 } as Record<string, number>)[m[2]!.toLowerCase()]!;
}

/** The hosts a request names, when it names two to five: a list in `domain`, or a comparing question. Pure. */
export function hostsAsked(raw: string): string[] {
  const found = String(raw ?? "").match(/(?<![\w@./-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d{1,5})?(?![\w@-])/gi) ?? [];
  const hosts = [...new Set(found.map((h) => h.toLowerCase()))];
  return hosts.length >= 2 && hosts.length <= 5 ? hosts : [];
}

interface Attempt { ok: boolean | null; cert: ProtocolProbe["legacy_cert"] }

function offer(host: string, port: number, address: string, version: Version): Promise<Attempt> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (a: Attempt): void => {
      if (settled) return;
      settled = true;
      resolve(a);
    };
    const old = version === "TLSv1" || version === "TLSv1.1";
    let socket: tls.TLSSocket;
    try {
      // Verification is off to inspect what the server offers, as in ssl.ts; no data is sent, and trust is read from `authorized`.
      socket = tls.connect({ host: address, port, servername: isIP(host) ? undefined : host, rejectUnauthorized: false,
        minVersion: version, maxVersion: version,
        // OpenSSL 3 will not offer TLS 1.0 or 1.1 at its default security level.
        ...(old ? { ciphers: "DEFAULT:@SECLEVEL=0" } : {}) }, () => {
        const c = socket.getPeerCertificate();
        const to = c?.valid_to ? new Date(c.valid_to) : null;
        done({ ok: true, cert: c && Object.keys(c).length ? { issuer: String(c.issuer?.O ?? c.issuer?.CN ?? "") || null, valid_to: to ? to.toISOString().slice(0, 10) : null,
          days_remaining: to ? Math.floor((to.getTime() - Date.now()) / 86_400_000) : null, hostname_match: tls.checkServerIdentity(host, c) === undefined, trusted: socket.authorized } : null });
        socket.end();
      });
    } catch {
      done({ ok: null, cert: null });
      return;
    }
    socket.setTimeout(3_500, () => { done({ ok: null, cert: null }); socket.destroy(); });
    socket.on("error", (e: NodeJS.ErrnoException) => {
      // An alert or a version refusal is the server's answer; a refused or reset connection is not.
      done({ ok: /ERR_SSL|EPROTO|alert|protocol version|unsupported/i.test(`${e.code ?? ""} ${e.message}`) ? false : null, cert: null });
    });
  });
}

export async function probeProtocols(host: string, port: number): Promise<ProtocolProbe | null> {
  const guard = await assertPublicHost(host);
  if (!guard.allowed) return null;
  const started = Date.now();
  const got = await Promise.all(VERSIONS.map((v) => offer(host, port, guard.address, v)));
  const support = Object.fromEntries(VERSIONS.map((v, i) => [v, got[i]!.ok])) as Support;
  noteRead({ url: `tls://${host}:${port}`, method: "TLS", status: null, result: `versions offered: ${VERSIONS.filter((v) => support[v]).join(", ") || "none"}`,
    started_at: new Date(started).toISOString(), ms: Date.now() - started });
  return { support, legacy_cert: got[1]!.cert ?? got[0]!.cert };
}

/** The versions a question names ("Is TLS 1.3 supported?"). Pure. */
export function versionsAsked(question: string): Version[] {
  const named = [...String(question ?? "").matchAll(/\bTLS\s*v?\s*1(\.[0-3])?(?![\d.])/gi)].map((m) => (m[1] === undefined || m[1] === ".0" ? "TLSv1" : `TLSv1${m[1]}`) as Version);
  return [...new Set(named)];
}

/** "No, host does not accept TLS 1.3" for the version asked, or null when none was named. Pure. */
export function versionLead(host: string, support: Support, question: string): string | null {
  const asked = versionsAsked(question);
  if (!asked.length || asked.some((v) => support[v] === null)) return null;
  const yes = asked.every((v) => support[v]), none = asked.every((v) => !support[v]);
  const names = (vs: Version[]): string => vs.map((v) => SPOKEN[v]).join(" and ");
  if (yes) return `Yes, ${host} accepts ${names(asked)}.`;
  if (none) return `No, ${host} does not accept ${names(asked)}.`;
  return `${host} accepts ${names(asked.filter((v) => support[v]))} but not ${names(asked.filter((v) => !support[v]))}.`;
}

/** The versions, said as one sentence. Pure. */
export function protocolSentence(host: string, support: Support, asked = true): string {
  const say = (ok: boolean | null): string => VERSIONS.filter((v) => support[v] === ok).map((v) => SPOKEN[v]).join(", ").replace(/, ([^,]*)$/, " and $1");
  const old = VERSIONS.slice(0, 2).filter((v) => support[v]).map((v) => SPOKEN[v]).join(" and ");
  if (!VERSIONS.some((v) => support[v])) return `Which TLS versions ${host} accepts was not established: no version completed a handshake.`;
  const lead = old ? `Yes, ${host} still accepts ${old}, deprecated by RFC 8996` : VERSIONS.slice(0, 2).every((v) => support[v] === false)
    ? `No, ${host} does not accept TLS 1.0 or 1.1` : `${host} was not seen to accept TLS 1.0 or 1.1`;
  return `${asked ? lead : lead.replace(/^(?:Yes|No), /, "")}; it accepts ${say(true)}${say(false) ? ` and refuses ${say(false)}` : ""}${say(null) ? ` (${say(null)} not established)` : ""}.`;
}

export type CertAnswer = SslResult & { protocols?: Support; deprecated_protocols?: string[]; expires_within_days?: boolean; hosts?: Array<Pick<SslResult, "domain" | "verdict" | "valid_to" | "days_remaining">> };

/** One host's certificate, with what the question asks beyond it. */
export async function certificateAnswer(host: string, port: number, question: string): Promise<CertAnswer> {
  const [result, asked] = await Promise.all([checkCertificate(host, port), asksProtocols(question) ? probeProtocols(host, port) : null]);
  const onlyOld = result.verdict === "unreachable" && /UNSUPPORTED_PROTOCOL|PROTOCOL_VERSION|SSL_ALERT/i.test(result.unreachable_reason ?? "");
  const probe = asked ?? (onlyOld ? await probeProtocols(host, port) : null);
  let out: CertAnswer = result;
  if (probe) {
    const direct = versionLead(host, probe.support, question);
    const sentence = direct ? `${direct} ${protocolSentence(host, probe.support, false)}` : protocolSentence(host, probe.support, asked !== null && /\b(?:deprecated|legacy|outdated|old|insecure|weak)\b/i.test(question));
    const deprecated = VERSIONS.slice(0, 2).filter((v) => probe.support[v]).map((v) => SPOKEN[v]);
    const c = probe.legacy_cert;
    // A server with nothing newer than TLS 1.1 is readable after all, and saying "unreachable" hid its one real fault.
    if (onlyOld && c && !probe.support["TLSv1.2"] && !probe.support["TLSv1.3"]) {
      const expired = c.days_remaining !== null && c.days_remaining < 0;
      out = { ...result, verdict: expired ? "expired" : !c.hostname_match ? "hostname_mismatch" : !c.trusted ? "untrusted" : "valid", valid: !expired && c.hostname_match && c.trusted,
        issuer: c.issuer, valid_to: c.valid_to, days_remaining: c.days_remaining, hostname_match: c.hostname_match, unreachable_reason: undefined,
        reason: `${sentence} That is the only kind it offers, so current browsers refuse the connection. Its certificate, issued by ${c.issuer ?? "an unnamed authority"}, ` +
          `${expired ? "expired" : "runs"} ${c.valid_to ? `${expired ? "on" : "to"} ${c.valid_to}` : ""}${c.hostname_match ? "" : " and does not name this host"}${c.trusted ? "" : " and is not trusted"}.` };
    } else {
      out = { ...result, reason: `${sentence} ${result.reason}` };
    }
    out = { ...out, protocols: probe.support, deprecated_protocols: deprecated };
  }
  // "Who issued it?" is answered first, not after the validity sentence.
  if (/\bwho\s+(?:has\s+)?issued\b|\bwhich\s+(?:CA|certificate authority)\b|\bissuer\b/i.test(question) && out.issuer && out.valid_to) {
    out = { ...out, reason: `The certificate for ${host} was issued by ${out.issuer} and ${out.days_remaining !== null && out.days_remaining < 0 ? "expired" : "expires"} on ${out.valid_to}. ${out.reason}` };
  }
  const limit = daysAsked(question);
  if (limit !== null && out.days_remaining !== null) {
    const within = out.days_remaining <= limit;
    out = { ...out, expires_within_days: within, reason: (out.days_remaining < 0
      ? `Yes, the certificate for ${host} has already expired, on ${out.valid_to}. `
      : `${within ? "Yes" : "No"}, the certificate for ${host} ${within ? "expires" : "does not expire"} within ${limit} days: ${out.days_remaining} days remain, until ${out.valid_to}. `) + out.reason };
  }
  return out;
}

/** Several hosts, checked together and ordered by the days each has left. */
export async function compareCertificates(hosts: string[], question: string): Promise<CertAnswer> {
  const results = await Promise.all(hosts.map((h) => {
    const t = normalizeTarget(h)!;
    return checkCertificate(t.host, t.port, undefined, { revocation: false });
  }));
  return comparison(results, question);
}

/** Pure. */
export function comparison(results: SslResult[], question: string): CertAnswer {
  const rank = (r: SslResult): number => r.days_remaining ?? Number.POSITIVE_INFINITY;
  const sorted = [...results].sort((a, b) => rank(a) - rank(b));
  const limit = daysAsked(question);
  const read = sorted.filter((r) => r.days_remaining !== null);
  const bad = sorted.filter((r) => r.verdict !== "valid");
  const due = limit === null ? [] : read.filter((r) => r.days_remaining! <= limit);
  const line = (r: SslResult): string => r.days_remaining === null ? `${r.domain}: certificate not read` : `${r.domain}: ${r.days_remaining < 0 ? `expired ${-r.days_remaining} days ago` : `${r.days_remaining} days`} (${r.valid_to})${r.verdict === "valid" ? "" : `, ${r.verdict.replace(/_/g, " ")}`}`;
  const lead = !read.length ? `None of the ${results.length} certificates could be read.`
    : limit !== null ? (due.length ? `${due.length} of ${results.length} expire within ${limit} days: ${due.map((r) => r.domain).join(", ")}.` : `None of the certificates read expires within ${limit} days.`)
    : /\b(?:lasts?|longer|longest|latest)\b/i.test(question) && read.length > 1 ? `${read.at(-1)!.domain} lasts longest, to ${read.at(-1)!.valid_to} (${read.at(-1)!.days_remaining} days); ${read[0]!.domain} expires first, on ${read[0]!.valid_to}.`
    : read[0]!.days_remaining! < 0 ? `${read[0]!.domain} expired first, on ${read[0]!.valid_to}.`
    : `${read[0]!.domain} expires first, in ${read[0]!.days_remaining} days on ${read[0]!.valid_to}.`;
  const first = read[0] ?? sorted[0]!;
  return {
    ...first,
    valid: !bad.length,
    hosts: sorted.map((r) => ({ domain: r.domain, verdict: r.verdict, valid_to: r.valid_to, days_remaining: r.days_remaining })),
    reason: `${lead} In order of expiry: ${sorted.map(line).join("; ")}.${bad.length ? ` Not valid or not read: ${bad.map((r) => r.domain).join(", ")}.` : " All were valid for their names."}`,
  };
}

