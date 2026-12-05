/**
 * Certificate revocation, read from the issuing CA: OCSP where the certificate names a responder, the CRL where it
 * names a distribution point. A TLS handshake alone cannot see revocation (revoked.badssl.com completes it), so a
 * "valid" verdict without this check would say more than was checked. G423, 2026-12-05 audit.
 *
 * Neither answer is signature-verified: the responder's or CRL's signature is not checked, so the status is "what the
 * CA's server said over plain HTTP". The answer says which source and which time. Both URLs come from the
 * certificate, which the host controls, so each is resolved once, vetted by guard.ts, and connected to by that address.
 *
 * Only the DER walking below is parsed by hand: a TLV reader, the two certificate extensions, the OCSP exchange and
 * the CRL's revoked list.
 */
import { createHash } from "node:crypto";
import * as http from "node:http";
import { assertPublicHost } from "./guard";
import { noteRead } from "./receipt";

export interface Revocation {
  /** `unknown` when no source answered: not a finding that the certificate is sound. */
  status: "good" | "revoked" | "unknown";
  method: "OCSP" | "CRL" | null;
  /** The revocation time, when revoked. */
  revoked_at?: string;
  source?: string;
  /** Why the status is unknown. */
  note?: string;
}

interface Tlv { tag: number; start: number; end: number; hdr: number }

/** The TLV at `off`, or null when the bytes do not hold one (short tags and lengths up to four bytes). */
export function tlv(b: Buffer, off: number, limit = b.length): Tlv | null {
  if (off + 2 > limit) return null;
  const tag = b[off]!;
  let len = b[off + 1]!;
  let hdr = 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n < 1 || n > 4 || off + 2 + n > limit) return null;
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + b[off + 2 + i]!;
    hdr = 2 + n;
  }
  const end = off + hdr + len;
  return end > limit ? null : { tag, start: off, end, hdr };
}

export function kids(b: Buffer, t: Tlv): Tlv[] {
  const out: Tlv[] = [];
  for (let o = t.start + t.hdr; o < t.end;) {
    const c = tlv(b, o, t.end);
    if (!c) break;
    out.push(c);
    o = c.end;
  }
  return out;
}

const val = (b: Buffer, t: Tlv): Buffer => b.subarray(t.start + t.hdr, t.end);
const whole = (b: Buffer, t: Tlv): Buffer => b.subarray(t.start, t.end);
const OID_CRLDP = Buffer.from([0x55, 0x1d, 0x1f]);
const OID_AIA = Buffer.from([0x2b, 0x06, 0x01, 0x05, 0x05, 0x07, 0x01, 0x01]);
const OID_OCSP = Buffer.from([0x2b, 0x06, 0x01, 0x05, 0x05, 0x07, 0x30, 0x01]);

/** Integer bytes without leading zeros, for comparing serial numbers. */
const bare = (v: Buffer): string => v.toString("hex").replace(/^(?:00)+(?=.)/, "");

export interface CertParts { serial: Buffer; serialTlv: Buffer; issuerName: Buffer; spkiKey: Buffer | null; crl: string[]; ocsp: string[] }

/** The fields of an X.509 certificate that revocation needs. Pure. */
export function certParts(der: Buffer): CertParts | null {
  const cert = tlv(der, 0);
  const tbs = cert && kids(der, cert)[0];
  if (!tbs) return null;
  const f = kids(der, tbs);
  let i = f[0]?.tag === 0xa0 ? 1 : 0;
  const serial = f[i], issuer = f[i + 2], spki = f[i + 5];
  if (!serial || !issuer || !spki) return null;
  const parts: CertParts = { serial: val(der, serial), serialTlv: whole(der, serial), issuerName: whole(der, issuer), spkiKey: null, crl: [], ocsp: [] };
  const bits = kids(der, spki)[1];
  if (bits && bits.tag === 0x03) parts.spkiKey = val(der, bits).subarray(1);
  i += 6;
  const exts = f.slice(i).find((x) => x.tag === 0xa3);
  const list = exts ? kids(der, kids(der, exts)[0]!) : [];
  for (const e of list) {
    const c = kids(der, e);
    const oid = c[0] && val(der, c[0]);
    const body = c.at(-1);
    if (!oid || !body || body.tag !== 0x04) continue;
    const inner = tlv(val(der, body), 0);
    if (!inner) continue;
    const ext = val(der, body);
    if (oid.equals(OID_CRLDP)) walkUris(ext, inner, (u) => parts.crl.push(u));
    else if (oid.equals(OID_AIA)) {
      for (const ad of kids(ext, inner)) {
        const [method, loc] = kids(ext, ad);
        if (method && loc && loc.tag === 0x86 && val(ext, method).equals(OID_OCSP)) parts.ocsp.push(val(ext, loc).toString("latin1"));
      }
    }
  }
  return parts;
}

/** Every URI general name (tag 0x86) under `t`. */
function walkUris(b: Buffer, t: Tlv, add: (u: string) => void): void {
  for (const c of kids(b, t)) {
    if (c.tag === 0x86) add(val(b, c).toString("latin1"));
    else if (c.tag & 0x20) walkUris(b, c, add);
  }
}

const sha1 = (...p: Buffer[]): Buffer => createHash("sha1").update(Buffer.concat(p)).digest();
function enc(tag: number, ...body: Buffer[]): Buffer {
  const v = Buffer.concat(body);
  const len = v.length < 128 ? Buffer.from([v.length]) : v.length < 256 ? Buffer.from([0x81, v.length]) : Buffer.from([0x82, v.length >> 8, v.length & 255]);
  return Buffer.concat([Buffer.from([tag]), len, v]);
}

/** An OCSP request for one certificate, hashed with SHA-1 as the CAs' responders expect. Pure. */
export function ocspRequest(leaf: CertParts, issuerKey: Buffer): Buffer {
  const sha1Alg = enc(0x30, enc(0x06, Buffer.from([0x2b, 0x0e, 0x03, 0x02, 0x1a])), Buffer.from([0x05, 0x00]));
  const certId = enc(0x30, sha1Alg, enc(0x04, sha1(leaf.issuerName)), enc(0x04, sha1(issuerKey)), leaf.serialTlv);
  return enc(0x30, enc(0x30, enc(0x30, enc(0x30, certId))));
}

const timeOf = (b: Buffer, t: Tlv): string => {
  const s = val(b, t).toString("latin1");
  const m = t.tag === 0x17 ? s.match(/^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/) : s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/);
  if (!m) return "";
  const y = t.tag === 0x17 ? (Number(m[1]) >= 50 ? 1900 : 2000) + Number(m[1]) : Number(m[1]);
  return `${y}-${m[2]}-${m[3]}T${m[4]}:${m[5]}Z`;
};

/** The status an OCSP response gives for this serial: `good`, `revoked` (with its time), or null when it does not say. Pure. */
export function readOcsp(resp: Buffer, serial: Buffer): { status: "good" | "revoked"; revoked_at?: string } | null {
  const top = tlv(resp, 0);
  if (!top) return null;
  const [status, bytes] = kids(resp, top);
  if (!status || val(resp, status)[0] !== 0 || !bytes) return null;
  const rb = kids(resp, kids(resp, bytes)[0]!);
  const octet = rb[1];
  if (!octet) return null;
  const basic = val(resp, octet);
  const bt = tlv(basic, 0);
  const tbs = bt && kids(basic, bt)[0];
  if (!tbs) return null;
  const list = kids(basic, tbs).find((x, i, a) => x.tag === 0x30 && a.slice(0, i).some((p) => p.tag === 0x18));
  if (!list) return null;
  for (const single of kids(basic, list)) {
    const [id, st] = kids(basic, single);
    const idSerial = id && kids(basic, id)[3];
    if (!st || !idSerial || bare(val(basic, idSerial)) !== bare(serial)) continue;
    if (st.tag === 0x80) return { status: "good" };
    if (st.tag === 0xa1) {
      const when = kids(basic, st)[0];
      return { status: "revoked", ...(when ? { revoked_at: timeOf(basic, when) } : {}) };
    }
    return null;
  }
  return null;
}

/**
 * Whether the CRL lists the serial. `fresh` is false when its `nextUpdate` is past: a stale list cannot show a
 * recent revocation. Pure.
 */
export function readCrl(crl: Buffer, serial: Buffer, now = new Date()): { revoked: boolean; revoked_at?: string; fresh: boolean } | null {
  const top = tlv(crl, 0);
  const tbs = top && kids(crl, top)[0];
  if (!tbs) return null;
  const f = kids(crl, tbs);
  const times = f.filter((x) => x.tag === 0x17 || x.tag === 0x18);
  const last = times.at(-1);
  if (!last) return null;
  const next = times.length > 1 ? Date.parse(timeOf(crl, last)) : NaN;
  const fresh = Number.isNaN(next) || next >= now.getTime();
  const after = f.slice(f.indexOf(last) + 1).find((x) => x.tag === 0x30);
  const want = bare(serial);
  for (const e of after ? kids(crl, after) : []) {
    const [sn, when] = kids(crl, e);
    if (sn && bare(val(crl, sn)) === want) return { revoked: true, ...(when ? { revoked_at: timeOf(crl, when) } : {}), fresh };
  }
  return { revoked: false, fresh };
}

/** One HTTP exchange to an address the guard vetted. Resolves the body, or null on any failure or a body over `cap`. */
async function exchange(url: string, body: Buffer | null, ms: number, cap: number): Promise<Buffer | null> {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "http:" || (u.port && u.port !== "80")) return null;
  const guard = await assertPublicHost(u.hostname);
  if (!guard.allowed) return null;
  const started = Date.now();
  return new Promise((resolve) => {
    // Every read that decides a status goes in the receipt, with what it said.
    let settled = false;
    const fin = (v: Buffer | null, status: number | null = null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      noteRead({ url: u.href, method: body ? "POST" : "GET", status, result: v ? `${v.length} bytes` : "no answer", started_at: new Date(started).toISOString(), ms: Date.now() - started });
      resolve(v);
    };
    const req = http.request({
      // The address the guard vetted, not the name: a second lookup could answer with a private address.
      host: guard.address, port: 80, path: `${u.pathname}${u.search}`, method: body ? "POST" : "GET",
      headers: { host: u.hostname, "user-agent": "livecert-miner/1.0 (+https://miner-wine.vercel.app)", ...(body ? { "content-type": "application/ocsp-request", "content-length": body.length } : {}) },
    }, (res) => {
      if (res.statusCode !== 200) { res.resume(); fin(null); return; }
      const chunks: Buffer[] = [];
      let n = 0;
      res.on("data", (c: Buffer) => { n += c.length; if (n > cap) { req.destroy(); fin(null); } else chunks.push(c); });
      res.on("end", () => fin(Buffer.concat(chunks), 200));
      res.on("error", () => fin(null));
    });
    const timer = setTimeout(() => { req.destroy(); fin(null); }, ms);
    req.on("error", () => fin(null));
    if (body) req.write(body);
    req.end();
  });
}

/**
 * The revocation status of a certificate from its own OCSP responder and CRL distribution point, asked together; a
 * revoked answer from either wins. `leaf` and `issuer` are the DER certificates the server presented.
 */
export async function revocationStatus(leaf: Buffer, issuer: Buffer | null, ms = 3_500, now = new Date()): Promise<Revocation> {
  const p = certParts(leaf);
  if (!p) return { status: "unknown", method: null, note: "the certificate could not be parsed" };
  const issuerKey = issuer ? certParts(issuer)?.spkiKey ?? null : null;
  const tasks: Array<Promise<Revocation | null>> = [];
  const ocsp = p.ocsp[0];
  if (ocsp && issuerKey) {
    tasks.push(exchange(ocsp, ocspRequest(p, issuerKey), ms, 200_000).then((b) => {
      const r = b && readOcsp(b, p.serial);
      return r ? { status: r.status, method: "OCSP" as const, source: ocsp, ...(r.revoked_at ? { revoked_at: r.revoked_at } : {}) } : null;
    }));
  }
  const crl = p.crl[0];
  if (crl) {
    tasks.push(exchange(crl, null, ms, 12_000_000).then((b) => {
      const r = b && readCrl(b, p.serial, now);
      return r && r.fresh ? { status: r.revoked ? "revoked" as const : "good" as const, method: "CRL" as const, source: crl, ...(r.revoked_at ? { revoked_at: r.revoked_at } : {}) } : null;
    }));
  }
  const got = (await Promise.all(tasks)).filter((r): r is Revocation => r !== null);
  const hit = got.find((r) => r.status === "revoked") ?? got[0];
  if (hit) return hit;
  return { status: "unknown", method: null,
    note: ocsp || crl ? "the CA's OCSP responder and CRL did not answer in time" : "the certificate names no OCSP responder or CRL distribution point" };
}
