/**
 * Is a certificate on its issuer's revocation list?
 *
 * A handshake cannot see revocation: revoked.badssl.com handshakes cleanly and read "valid" (audit 2026-12-05; serial
 * 062277912434D6D444E3E22AEBBF7E6BAB26 is on Let's Encrypt's CRL, revoked 2026-11-17). The leaf names its CRL; that file is read
 * and searched for the serial.
 *
 * The CRL URL comes from the certificate, which the host being checked controls, so only a few public certificate authorities'
 * CRL hosts are ever fetched: nothing else is requested, whatever a certificate says. The file is size-capped and read for at
 * most three seconds. Anything that cannot be read is `null` (not checked), never "not revoked".
 */
import { noteRead } from "./receipt";

const CA_HOSTS = ["c.lencr.org", "digicert.com", "sectigo.com", "globalsign.com", "pki.goog", "amazontrust.com", "godaddy.com", "usertrust.com"];
const MAX_BYTES = 6_000_000;
const TIMEOUT_MS = 3_000;

/** The CRL addresses written in a DER certificate (IA5String URIs), allowed hosts only. Pure. */
export function crlUrls(der: Buffer): string[] {
  const text = der.toString("latin1");
  const urls = [...text.matchAll(/https?:\/\/[\x21-\x7e]+?\.crl/g)].map((m) => m[0]);
  return [...new Set(urls)].filter((u) => {
    try {
      const h = new URL(u).hostname.toLowerCase();
      return CA_HOSTS.some((c) => h === c || h.endsWith(`.${c}`));
    } catch { return false; }
  }).slice(0, 2);
}

/** Whether the DER integer for `serialHex` appears in a DER CRL. Pure. */
export function serialListed(crl: Buffer, serialHex: string): boolean {
  if (crl.length < 100 || crl[0] !== 0x30) return false;
  let hex = serialHex.replace(/^0x/i, "").replace(/^0+/, "");
  if (!hex) return false;
  if (hex.length % 2) hex = `0${hex}`;
  let bytes = Buffer.from(hex, "hex");
  if (bytes[0]! >= 0x80) bytes = Buffer.concat([Buffer.from([0x00]), bytes]);
  return crl.includes(Buffer.concat([Buffer.from([0x02, bytes.length]), bytes]));
}

async function readCapped(url: string): Promise<Buffer | null> {
  const started = Date.now();
  try {
    const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": "livecert-miner/1.0 (+https://miner-wine.vercel.app)" } });
    if (!r.ok || !r.body) return null;
    const parts: Buffer[] = [];
    let size = 0;
    for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MAX_BYTES) return null;
      parts.push(Buffer.from(chunk));
    }
    noteRead({ url, method: "GET", status: r.status, started_at: new Date(started).toISOString(), ms: Date.now() - started });
    return Buffer.concat(parts);
  } catch {
    return null;
  }
}

/** `true` revoked, `false` listed nowhere on a CRL that was read, `null` not checked (no CRL, other CA, too large, unreadable). */
export async function revokedByCrl(der: Buffer, serialHex: string): Promise<{ revoked: boolean | null; url: string | null }> {
  for (const url of crlUrls(der)) {
    const crl = await readCapped(url);
    if (crl && crl[0] === 0x30) return { revoked: serialListed(crl, serialHex), url };
  }
  return { revoked: null, url: null };
}
