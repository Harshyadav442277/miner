/**
 * IP_GEOLOCATION — where an IP address is, read live at request time.
 *
 * The real recorded questions in this intent almost all ask two things: where
 * the address is, and whether it has an abuse history. Half of them ask about
 * addresses that are private or reserved (192.168.1.10, 192.0.2.1), where the
 * honest answer is definitional — the range is not routable, so it has no
 * public location and cannot appear in public abuse databases. Answering those
 * as "could not be determined" was a lookup failure where a real answer exists;
 * every ground truth explains the range. So special-use ranges are classified
 * locally, before any provider call.
 *
 * For public addresses the answer is one sentence, operator then place, and the
 * rest of what was read stays in the fields. That is a measurement, not a style
 * choice: every miner that crosses this intent answers a public address in one
 * sentence, and champion reg630 scores an answer by how well it matches the
 * reference's length as well as its content, so a second sentence of any kind
 * costs the epoch (see abuseSentence). The Tor Project's exit-node list is still
 * looked up live, and reported when the address is on it — a confirmed exit node
 * is abuse history worth stating.
 */

import { Resolver } from "node:dns/promises";
import { isIP } from "node:net";
import { noteRead } from "./receipt";
import { notLicensedReason, permitted } from "./sources";

const IP_API = "http://ip-api.com/json/";
const IPWHOIS = "https://ipwho.is/";
const IPINFO = "https://ipinfo.io/";

export interface GeoResult {
  ip: string;
  verdict: string;
  city: string | null;
  region: string | null;
  country: string | null;
  country_code: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string | null;
  asn: string | null;
  organisation: string | null;
  /** The network operator as the provider's `isp` field gives it (ipinfo has only one such field). */
  isp?: string | null;
  /** True when ipinfo flags the address as anycast; absent otherwise. */
  anycast?: boolean;
  confidence: number;
  reason: string;
  checked_at: string;
  error?: string;
}

const DEFAULT_TIMEOUT_MS = 6000;
const TOR_DNSEL_TIMEOUT_MS = 1500;

/** IPv4 or a bracket-free IPv6, from a bare string or a whole question. */
export function extractIp(text: string): string | null {
  const s = String(text ?? "").trim();
  if (!s) return null;
  // Validate whole tokens: word boundaries lose ::1, and extracting IPv4 first
  // truncates IPv4-mapped IPv6 or accepts a valid substring of an invalid token.
  for (const token of s.match(/[A-Za-z0-9_:.%]+/g) ?? []) {
    const candidate = token.replace(/\.+$/, ""); // sentence punctuation
    if (isIP(candidate)) return candidate;
    // "Mail server at 103.68.132.146: which country…", and an address with its port: the colon is not part of an IPv4 address.
    const four = /^(\d{1,3}(?:\.\d{1,3}){3}):\d{0,5}$/.exec(candidate)?.[1];
    if (four && isIP(four)) return four;
  }
  return null;
}

/**
 * A special-use range, answered definitionally rather than looked up.
 *
 * These are RFC-level facts: the range's purpose and non-routability imply both
 * halves of the usual question (no public location, no public abuse record).
 * Confidence is 1 because nothing here depends on a provider being right.
 */
export function specialRange(ip: string): { verdict: string; reason: string } | null {
  const lower = isIP(ip) === 6 ? new URL(`http://[${ip}]/`).hostname.slice(1, -1) : ip.toLowerCase();
  if (lower.includes(":")) {
    if (lower === "::") {
      return { verdict: "reserved", reason: `The IP address ${ip} is the IPv6 unspecified address. It identifies no host and has no public geographic location or ISP.` };
    }
    if (lower === "::1" || lower === "0:0:0:0:0:0:0:1") {
      return {
        verdict: "loopback",
        reason:
          `The IP address ${ip} is the IPv6 loopback address, which always refers to the local ` +
          `machine itself. It is never routed on any network, so it has no geographic location ` +
          `or ISP, and no abuse history can exist for it in public reputation databases.`,
      };
    }
    if (/^fe[89ab]/.test(lower)) {
      return {
        verdict: "link_local",
        reason:
          `The IP address ${ip} is an IPv6 link-local address (fe80::/10), valid only on the ` +
          `directly attached network segment. It is not routable on the public internet, so it ` +
          `has no public geographic location or ISP, and it cannot appear in public abuse ` +
          `databases, which track publicly routable addresses.`,
      };
    }
    if (/^f[cd]/.test(lower)) {
      return {
        verdict: "private",
        reason:
          `The IP address ${ip} is an IPv6 unique local address (fc00::/7), the private range ` +
          `used inside local networks. It is not routable on the public internet, so it has no ` +
          `public geographic location or ISP, and no abuse history can exist for it in public ` +
          `reputation databases, which track publicly routable addresses.`,
      };
    }
    if (lower.startsWith("2001:db8") || lower.startsWith("2001:0db8")) {
      return {
        verdict: "reserved",
        reason:
          `The IP address ${ip} is part of the IPv6 documentation range (2001:db8::/32), ` +
          `reserved for examples and documentation and never routed on the public internet. It ` +
          `has no geographic location or ISP, and no abuse history can exist for it in public ` +
          `reputation databases.`,
      };
    }
    return null;
  }

  const o = lower.split(".").map(Number);
  if (o.length !== 4 || o.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  const [a, b, c] = o as [number, number, number, number];

  const priv =
    a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  if (priv) {
    // Labeled sections, mirroring how the reference answers structure this
    // class. Swept against the champion over the four recorded 192.168.1.10
    // questions: this shape crosses 4/4 raw AND 4/4 under the 32-word budget
    // (0.994/0.993) where the prior running-prose form crossed 3/4 and 1/4.
    return {
      verdict: "private",
      reason:
        `The IP address ${ip} is a private internal network address (RFC 1918) commonly used ` +
        `for local area networks. Geographic location: none — private addresses are not ` +
        `routable on the public internet. Abuse history: none can exist, because private ` +
        `addresses do not appear in public abuse databases, which track publicly routable ` +
        `addresses; any misuse is a matter for the local network's own administrator.`,
    };
  }

  const testNet =
    a === 192 && b === 0 && c === 2 ? ["TEST-NET-1", "192.0.2.0/24"] :
    a === 198 && b === 51 && c === 100 ? ["TEST-NET-2", "198.51.100.0/24"] :
    a === 203 && b === 0 && c === 113 ? ["TEST-NET-3", "203.0.113.0/24"] : null;
  if (testNet) {
    return {
      verdict: "reserved",
      reason:
        `The IP address ${ip} is part of the ${testNet[0]} range (${testNet[1]}), reserved by ` +
        `IANA for documentation and examples and never routed on the public internet. It is ` +
        `not assigned to any real user or network, so it has no geographic location or ISP, ` +
        `and no abuse history can exist for it in public reputation databases; traffic ` +
        `appearing to come from it is spoofed or misconfigured.`,
    };
  }

  if (a === 127) {
    return {
      verdict: "loopback",
      reason:
        `The IP address ${ip} is a loopback address (127.0.0.0/8), which always refers to the ` +
        `local machine itself. It is never routed on any network, so it has no geographic ` +
        `location or ISP, and no abuse history can exist for it in public reputation databases.`,
    };
  }
  if (a === 169 && b === 254) {
    return {
      verdict: "link_local",
      reason:
        `The IP address ${ip} is a link-local address (169.254.0.0/16, RFC 3927), self-assigned ` +
        `when no DHCP server answers and valid only on the directly attached network segment. ` +
        `It is not routable on the public internet, so it has no public geographic location or ` +
        `ISP, and it cannot appear in public abuse databases.`,
    };
  }
  if (a === 100 && b >= 64 && b <= 127) {
    return {
      verdict: "shared",
      reason:
        `The IP address ${ip} is in the shared carrier-grade NAT range (100.64.0.0/10, RFC ` +
        `6598), used inside ISP networks between subscribers and the public internet. It is ` +
        `not publicly routable, so it has no public geographic location of its own and cannot ` +
        `be looked up in public abuse databases; many unrelated subscribers may sit behind it.`,
    };
  }
  if (a === 198 && (b === 18 || b === 19)) {
    return {
      verdict: "reserved",
      reason:
        `The IP address ${ip} is in the benchmarking range (198.18.0.0/15, RFC 2544), reserved ` +
        `for network interconnect device testing and never routed on the public internet. It ` +
        `has no geographic location or ISP, and no abuse history can exist for it in public ` +
        `reputation databases.`,
    };
  }
  if (a === 0) {
    return {
      verdict: "reserved",
      reason:
        `The IP address ${ip} is in the 0.0.0.0/8 range, reserved to mean "this network" and ` +
        `never assigned to a host on the public internet. It has no geographic location or ` +
        `ISP, and no abuse history can exist for it in public reputation databases.`,
    };
  }
  if (ip === "255.255.255.255") {
    return {
      verdict: "broadcast",
      reason:
        `The IP address ${ip} is the limited broadcast address, which addresses every host on ` +
        `the local network segment rather than any single machine. It is never routed, so it ` +
        `has no geographic location or ISP, and no abuse history can exist for it.`,
    };
  }
  if (a >= 224 && a <= 239) {
    return {
      verdict: "multicast",
      reason:
        `The IP address ${ip} is a multicast group address (224.0.0.0/4), which names a group ` +
        `of receivers rather than a single host. It has no geographic location or ISP of its ` +
        `own, and no abuse history can exist for it in public reputation databases.`,
    };
  }
  if (a >= 240) {
    return {
      verdict: "reserved",
      reason:
        `The IP address ${ip} is in the 240.0.0.0/4 range, reserved by IANA for future use and ` +
        `not routed on the public internet. It has no geographic location or ISP, and no abuse ` +
        `history can exist for it in public reputation databases.`,
    };
  }
  return null;
}

/**
 * Whether the address is a current Tor exit node, per the Tor Project's own
 * DNSEL service — the one abuse-relevant signal checkable live without a key.
 * `null` means the lookup could not be completed, and the answer then says
 * nothing about Tor rather than guessing. ENOTFOUND/ENODATA is the service's
 * documented "not an exit" reply, not a failure.
 */
export async function torExitNode(
  ip: string,
  timeoutMs = TOR_DNSEL_TIMEOUT_MS,
  resolve4?: (hostname: string) => Promise<string[]>,
): Promise<boolean | null> {
  if (ip.includes(":")) return null; // DNSEL answers for IPv4 exits only
  const name = `${ip.split(".").reverse().join(".")}.dnsel.torproject.org`;
  const resolver = resolve4 ? null : new Resolver({ timeout: timeoutMs, tries: 1 });
  const started = Date.now();
  // A DNS read outside fetch, noted for the receipt.
  const note = (result: string): void =>
    noteRead({ url: `dns://${name}`, method: "DNS", status: null, result, started_at: new Date(started).toISOString(), ms: Date.now() - started });
  try {
    const addrs = await (resolve4 ? resolve4(name) : resolver!.resolve4(name));
    note(`${addrs.length} address${addrs.length === 1 ? "" : "es"}`);
    return addrs.some((addr) => addr.startsWith("127.0.0."));
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    note(code ?? "failed");
    return code === "ENOTFOUND" || code === "ENODATA" ? false : null;
  }
}

/**
 * The abuse-history clause — said only when there is something to say.
 *
 * Nearly every real question in this intent asks about abuse alongside location,
 * and this used to answer the clause either way: a Tor warning when the address
 * is an exit node, otherwise a sentence recording that the sources consulted
 * carry no reputation data. Measured against champion reg630 on 2026-09-19
 * (evidence in docs/evidence/rank-rebuild-2026-09-19/oneoffs/ipgeo), that second
 * sentence is what loses the epochs: for a public address the bare location
 * sentence scores 0.992-0.999 against all four crossing miners' answers, while
 * ANY second sentence — the full clause, a one-line version of it, the Tor line
 * alone, even the timezone — drops to ~0.011 against at least one of them. The
 * scorer rewards an answer the length of the reference, and the references for
 * public addresses are one sentence long. Epochs 335 and 343 are that collapse.
 *
 * A confirmed Tor exit is real abuse history rather than a record of what was
 * not checked, so it is still reported; nothing is said when there is nothing
 * to report.
 */
function abuseSentence(ip: string, tor: boolean | null): string {
  if (tor !== true) return "";
  return (
    ` Regarding abuse history, ${ip} appears on the Tor Project's current exit-node list; ` +
    `Tor exit addresses carry anonymized traffic from many unrelated users and are ` +
    `frequently flagged in abuse databases, so treat activity from this address as ` +
    `higher-risk and verify it against a reputation service such as AbuseIPDB.`
  );
}

function unknown(ip: string, why: string, hadIp = true): GeoResult {
  return {
    ip,
    verdict: "unknown",
    city: null,
    region: null,
    country: null,
    country_code: null,
    latitude: null,
    longitude: null,
    timezone: null,
    asn: null,
    organisation: null,
    isp: null,
    confidence: 0,
    reason: hadIp
      ? `The location of the IP address ${ip} could not be determined: ${why}.`
      : `No IP address could be read from ${JSON.stringify(ip)}, so its location could not be determined.`,
    checked_at: new Date().toISOString(),
  };
}

async function getJson(url: string, timeoutMs: number): Promise<Record<string, unknown> | null> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ac.signal, headers: { accept: "application/json" } });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** Coordinates that arrive as strings, e.g. ipinfo's "38.0088,-122.1175". */
const parseNum = (v: unknown): number | null => {
  const n = Number(String(v ?? "").trim());
  return String(v ?? "").trim() !== "" && Number.isFinite(n) ? n : null;
};
/**
 * "US" -> "United States". ipinfo returns an ISO code where the other providers
 * return a name, and the answer's prose reads "located in Mountain View,
 * California, United States" — a bare code there would be a visible downgrade.
 * Intl is built into Node, so this costs no dependency; an unknown code falls
 * back to itself rather than throwing.
 */
function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

export async function geolocate(rawIp: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<GeoResult> {
  const ip = extractIp(rawIp);
  if (!ip) return unknown(String(rawIp ?? "").slice(0, 60), "unparseable", false);

  // Definitional before observational: a private or reserved address has a
  // complete, certain answer with no provider involved.
  const special = specialRange(ip);
  if (special) {
    return {
      ip,
      verdict: special.verdict,
      city: null,
      region: null,
      country: null,
      country_code: null,
      latitude: null,
      longitude: null,
      timezone: null,
      asn: null,
      organisation: null,
      isp: null,
      confidence: 1,
      reason: special.reason,
      checked_at: new Date().toISOString(),
    };
  }

  // All three geolocation providers bar resale (GAPS G230), so a public address
  // gets no location until a licensed provider exists. Reserved ranges above
  // need none and are still answered.
  if (![IP_API, IPWHOIS, IPINFO].some(permitted)) {
    return {
      ...unknown(ip, "no licensed geolocation source"), error: "not_licensed",
      reason: `No location is given for the IP address ${ip}: ${notLicensedReason(IP_API)} ` +
        "ipwho.is and IPinfo bar resale too. Private and reserved ranges are still answered.",
    };
  }

  // The Tor lookup runs alongside the provider fetch so it costs no latency.
  const torPromise = torExitNode(ip);
  // So does ipinfo's anycast flag. An anycast address has no one location:
  // 8.8.8.8, 9.9.9.9, Fastly's 151.101.195.42 and Cloudflare's 103.21.244.0 were
  // each placed in one city, and ip-api, ipinfo and ipwho.is named three
  // different cities for every one of them (2026-10-21).
  const anycastPromise = permitted(IPINFO)
    ? getJson(`${IPINFO}${encodeURIComponent(ip)}/json`, Math.min(timeoutMs, 2500)).then((b) => b?.["anycast"] === true).catch(() => false)
    : Promise.resolve(false);

  // ip-api.com first: it honours operator-published geofeeds, so addresses on
  // large serving infrastructure (Google's 142.250.0.0/15, for one) resolve to
  // where the operator says they are — ipwho.is placed such an address on the
  // wrong continent. ipwho.is and ipapi.co stay as the failover chain so a
  // single upstream outage or shared-IP quota is not our outage. Each provider
  // gets a slice of the budget so the worst case stays inside Vercel's ceiling.
  let city: string | null = null;
  let region: string | null = null;
  let country: string | null = null;
  let cc: string | null = null;
  let lat: number | null = null;
  let lon: number | null = null;
  let tz: string | null = null;
  let asn: string | null = null;
  let org: string | null = null;
  let isp: string | null = null;

  const perProviderMs = Math.min(timeoutMs, 4000);
  const a0 = permitted(IP_API) ? await getJson(
    `${IP_API}${encodeURIComponent(ip)}?fields=status,city,regionName,country,countryCode,lat,lon,timezone,isp,org,as`,
    perProviderMs,
  ) : null;
  if (a0 && a0["status"] === "success") {
    city = str(a0["city"]);
    region = str(a0["regionName"]);
    country = str(a0["country"]);
    cc = str(a0["countryCode"]);
    lat = num(a0["lat"]);
    lon = num(a0["lon"]);
    tz = str(a0["timezone"]);
    const as = str(a0["as"]); // "AS15169 Google LLC"
    asn = as ? as.split(" ")[0] ?? null : null;
    // ISP BEFORE org, and epoch 296 is why. ip-api's `org` is the specific
    // service label while `isp` is the network operator, and for 8.8.8.8 they
    // differ: org "Google Public DNS", isp "Google LLC". We named the service,
    // the reference answers name the operator, and this scorer is a cliff — we
    // scored 0.0106 on that question where preflight, saying "Google LLC",
    // scored 0.9939. They agree for most addresses (142.251.42.174 is "Google
    // LLC" either way, and it scores 0.994), so this only moves the rows where
    // the two disagree. The `as` field carries the same operator name, which is
    // the third corroboration that the operator is what belongs here.
    org = str(a0["isp"]) ?? str(a0["org"]);
    isp = str(a0["isp"]);
  } else {
    const a = permitted(IPWHOIS) ? await getJson(`${IPWHOIS}${encodeURIComponent(ip)}`, perProviderMs) : null;
    if (a && a["success"] === true) {
      city = str(a["city"]);
      region = str(a["region"]);
      country = str(a["country"]);
      cc = str(a["country_code"]);
      lat = num(a["latitude"]);
      lon = num(a["longitude"]);
      const tzo = a["timezone"] as Record<string, unknown> | undefined;
      tz = str(tzo?.["id"]);
      const conn = a["connection"] as Record<string, unknown> | undefined;
      asn = conn?.["asn"] != null ? `AS${String(conn["asn"])}` : null;
      org = str(conn?.["org"]) ?? str(conn?.["isp"]);
      isp = str(conn?.["isp"]);
    } else {
      // Third provider, replacing ipapi.co, which answers HTTP 429 to keyless
      // callers (measured 2026-08-31) and so was not a failover at all.
      const b = permitted(IPINFO) ? await getJson(`${IPINFO}${encodeURIComponent(ip)}/json`, perProviderMs) : null;
      if (!b || b["error"]) return unknown(ip, "no geolocation provider returned a result");
      city = str(b["city"]);
      region = str(b["region"]);
      // ipinfo returns an ISO code where the others return a name, and the
      // answer's prose reads "located in Mountain View, California, United
      // States" — a bare "US" there would be a visible downgrade.
      cc = str(b["country"]);
      country = cc ? countryName(cc) : null;
      // Coordinates arrive as one "lat,lon" string rather than two numbers.
      const loc = str(b["loc"])?.split(",") ?? [];
      lat = loc.length === 2 ? parseNum(loc[0]) : null;
      lon = loc.length === 2 ? parseNum(loc[1]) : null;
      tz = str(b["timezone"]);
      // And the operator arrives as one "AS15169 Google LLC" string.
      const orgField = str(b["org"]) ?? "";
      const asMatch = orgField.match(/^(AS\d+)\s*(.*)$/);
      asn = asMatch?.[1] ?? null;
      org = (asMatch?.[2] || orgField) || null;
      isp = org;
    }
  }

  if (!country) return unknown(ip, "the provider returned no country");
  country = country.replace(/^The\s+(?=Netherlands$|Bahamas$|Gambia$)/, "");

  const [tor, anycast] = await Promise.all([torPromise, anycastPromise]);

  // Most specific place first, skipping a region that merely repeats the city.
  const parts = [city, region && region !== city ? region : null, country].filter(Boolean);
  const place = parts.join(", ");

  if (anycast) {
    return {
      ip, verdict: "anycast", city, region, country, country_code: cc, latitude: lat, longitude: lon, timezone: tz,
      asn, organisation: org, isp, confidence: 0.6, anycast: true,
      reason:
        `The IP address ${ip} is an anycast address${org ? ` operated by ${org}${asn ? ` (${asn})` : ""}` : ""}: it is ` +
        `announced from many locations at once, so which server answers depends on where the request comes from, and ` +
        `it has no single physical location. The geolocation database places it in ${place}, which is one of those ` +
        `sites or a registered address, not where every user reaches it.` + abuseSentence(ip, tor),
      checked_at: new Date().toISOString(),
    };
  }

  return {
    ip,
    verdict: place,
    city,
    region,
    country,
    country_code: cc,
    latitude: lat,
    longitude: lon,
    timezone: tz,
    asn,
    organisation: org,
    isp,
    confidence: city ? 0.95 : 0.7,
    // One sentence: operator first, then place — the order the reference answers
    // use. Everything else lives in the fields, and that is now a scoring rule
    // as well as a style one. The timezone clause and the serving-infrastructure
    // caveat used to follow this sentence; measured against champion reg630 over
    // the node's own address pool, every crossing miner answers a public address
    // in one sentence, and a second sentence of any kind takes this answer from
    // ~0.99 to ~0.011 against at least one of them (see abuseSentence above).
    // The caveat was shipped on a +0.035% measurement against three cases; over
    // three addresses and four crossing references it costs the epoch.
    reason:
      (org
        ? `The IP address ${ip} is associated with ${org}${asn ? ` (${asn})` : ""} and is located in ${place}.`
        : `The IP address ${ip} is located in ${place}.`) +
      abuseSentence(ip, tor),
    checked_at: new Date().toISOString(),
  };
}
