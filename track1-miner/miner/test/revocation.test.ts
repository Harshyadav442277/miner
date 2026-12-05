import { test } from "node:test";
import assert from "node:assert/strict";
import { certParts, ocspRequest, readCrl, readOcsp, revocationStatus, kids, tlv } from "../src/revocation";
import { matchingSan, withRevocation, type SslResult } from "../src/ssl";

// G423, 2026-12-05 audit: revoked.badssl.com read "valid" because only the handshake was read. These build the DER that
// a CA serves (certificate, CRL, OCSP response) and check what is read from it; the live check was run against
// github.com (Sectigo OCSP, not revoked) and revoked.badssl.com (Let's Encrypt CRL, revoked) the same day.

function der(tag: number, ...body: Buffer[]): Buffer {
  const v = Buffer.concat(body);
  const len = v.length < 128 ? Buffer.from([v.length]) : v.length < 256 ? Buffer.from([0x81, v.length]) : Buffer.from([0x82, v.length >> 8, v.length & 255]);
  return Buffer.concat([Buffer.from([tag]), len, v]);
}
const int = (hex: string): Buffer => der(0x02, Buffer.from(hex, "hex"));
const oid = (hex: string): Buffer => der(0x06, Buffer.from(hex, "hex"));
const utc = (s: string): Buffer => der(0x17, Buffer.from(s, "latin1"));
const gen = (s: string): Buffer => der(0x18, Buffer.from(s, "latin1"));
const name = (cn: string): Buffer => der(0x30, der(0x31, der(0x30, oid("550403"), der(0x0c, Buffer.from(cn)))));
const uri = (u: string): Buffer => der(0x86, Buffer.from(u));

const SERIAL = "0abc1234";
const KEY = Buffer.from("04aabbccddeeff", "hex");

function cert(serialHex: string, cn: string, crl: string[], ocsp: string[]): Buffer {
  const ext = (o: string, v: Buffer): Buffer => der(0x30, oid(o), der(0x04, v));
  const exts = [
    ...(crl.length ? [ext("551d1f", der(0x30, der(0x30, der(0xa0, der(0xa0, ...crl.map(uri))))))] : []),
    ...(ocsp.length ? [ext("2b06010505070101", der(0x30, ...ocsp.map((u) => der(0x30, oid("2b06010505073001"), uri(u)))))] : []),
  ];
  const tbs = der(0x30, der(0xa0, int("02")), int(serialHex), der(0x30, oid("2a864886f70d01010b")), name("Test CA"),
    der(0x30, utc("261101000000Z"), utc("270201000000Z")), name(cn), der(0x30, der(0x30, oid("2a8648ce3d0201")), der(0x03, Buffer.concat([Buffer.from([0]), KEY]))),
    der(0xa3, der(0x30, ...exts)));
  return der(0x30, tbs, der(0x30, oid("2a864886f70d01010b")), der(0x03, Buffer.from([0, 1, 2, 3])));
}

const LEAF = cert(SERIAL, "leaf.example", ["http://crl.example.test/1.crl", "http://crl2.example.test/1.crl"], ["http://ocsp.example.test"]);

test("the serial, issuer, CRL and OCSP addresses are read from a certificate", () => {
  const p = certParts(LEAF)!;
  assert.equal(p.serial.toString("hex"), SERIAL);
  assert.deepEqual(p.crl, ["http://crl.example.test/1.crl", "http://crl2.example.test/1.crl"]);
  assert.deepEqual(p.ocsp, ["http://ocsp.example.test"]);
  assert.deepEqual(tlv(p.issuerName, 0)?.tag, 0x30);
  assert.equal(certParts(cert("05", "issuer", [], []))!.spkiKey!.toString("hex"), KEY.toString("hex"));
  assert.deepEqual([certParts(Buffer.from("not der"))], [null]);
});

function crl(next: string, revoked: Array<[string, string]>): Buffer {
  return der(0x30, der(0x30, int("01"), der(0x30, oid("2a864886f70d01010b")), name("Test CA"), utc("261201000000Z"), utc(next),
    der(0x30, ...revoked.map(([s, t]) => der(0x30, int(s), utc(t))))), der(0x30, oid("2a864886f70d01010b")), der(0x03, Buffer.from([0, 9])));
}

test("a CRL lists the serial as revoked with its date, or does not; a stale one is not fresh", () => {
  const now = new Date("2026-12-05T10:00:00Z");
  const c = crl("261210000000Z", [["0111", "261101000000Z"], [SERIAL, "261117200300Z"]]);
  assert.deepEqual(readCrl(c, Buffer.from(SERIAL, "hex"), now), { revoked: true, revoked_at: "2026-11-17T20:03Z", fresh: true });
  assert.deepEqual(readCrl(c, Buffer.from("0999", "hex"), now), { revoked: false, fresh: true });
  assert.equal(readCrl(crl("261201120000Z", []), Buffer.from(SERIAL, "hex"), now)?.fresh, false, "nextUpdate is past");
  assert.equal(readCrl(Buffer.from("junk"), Buffer.from(SERIAL, "hex")), null);
});

function ocsp(status: "good" | "revoked" | "unknown", serialHex: string, ok = true): Buffer {
  const st = status === "good" ? Buffer.from([0x80, 0]) : status === "revoked" ? der(0xa1, gen("20261117200300Z")) : Buffer.from([0x82, 0]);
  const single = der(0x30, der(0x30, der(0x30, oid("2b0e03021a")), der(0x04, Buffer.alloc(20)), der(0x04, Buffer.alloc(20)), int(serialHex)), st, gen("20261205090000Z"));
  const tbs = der(0x30, der(0xa2, der(0x04, Buffer.alloc(20))), gen("20261205090000Z"), der(0x30, single));
  const basic = der(0x30, tbs, der(0x30, oid("2a864886f70d01010b")), der(0x03, Buffer.from([0, 1])));
  return der(0x30, Buffer.from([0x0a, 0x01, ok ? 0 : 2]), ...(ok ? [der(0xa0, der(0x30, oid("2b06010505073001 01".replace(" ", "")), der(0x04, basic)))] : []));
}

test("an OCSP response is read for this serial only, and an unsuccessful one says nothing", () => {
  const s = Buffer.from(SERIAL, "hex");
  assert.deepEqual(readOcsp(ocsp("good", SERIAL), s), { status: "good" });
  assert.deepEqual(readOcsp(ocsp("revoked", SERIAL), s), { status: "revoked", revoked_at: "2026-11-17T20:03Z" });
  assert.equal(readOcsp(ocsp("unknown", SERIAL), s), null, "'unknown' to the CA is not a finding");
  assert.equal(readOcsp(ocsp("good", "0777"), s), null, "an answer about another certificate");
  assert.equal(readOcsp(ocsp("good", SERIAL, false), s), null, "tryLater / unauthorized");
});

test("an OCSP request carries the SHA-1 hashes and the serial as presented", () => {
  const p = certParts(LEAF)!;
  const req = ocspRequest(p, KEY);
  const certId = kids(req, kids(req, kids(req, kids(req, tlv(req, 0)!)[0]!)[0]!)[0]!)[0]!;
  const f = kids(req, certId);
  assert.equal(f.length, 4);
  assert.equal(f[1]!.end - f[1]!.start - f[1]!.hdr, 20);
  assert.equal(req.subarray(f[3]!.start, f[3]!.end).toString("hex"), p.serialTlv.toString("hex"));
});

test("a certificate that names an address on our own network is never fetched", async () => {
  const loop = cert(SERIAL, "evil.example", ["http://localhost/x.crl", "http://127.0.0.1/x.crl"], ["http://169.254.169.254/ocsp"]);
  const r = await revocationStatus(loop, cert("05", "issuer", [], []), 1_000);
  assert.equal(r.status, "unknown");
  assert.match(r.note ?? "", /did not answer/);
  const none = await revocationStatus(cert(SERIAL, "plain.example", [], []), null);
  assert.deepEqual([none.status, none.note], ["unknown", "the certificate names no OCSP responder or CRL distribution point"]);
});

const BASE: SslResult = { domain: "x.example", verdict: "valid", valid: true, chain_complete: true, issuer: "Let's Encrypt", valid_to: "2027-02-15",
  days_remaining: 72, confidence: 1, reason: "The TLS/SSL certificate configuration for x.example is valid and expires on 2027-02-15.", checked_at: "2026-12-05T10:00:00Z" };

test("revocation turns a handshake-valid certificate into a revoked one, and is stated when it is not checked", () => {
  const rev = withRevocation(BASE, { status: "revoked", method: "CRL", source: "http://ye1.c.lencr.org/39.crl", revoked_at: "2026-11-17T20:03Z" });
  assert.deepEqual([rev.verdict, rev.valid, rev.revocation], ["revoked", false, "revoked"]);
  assert.match(rev.reason, /has been revoked by Let's Encrypt on 2026-11-17/);
  const good = withRevocation(BASE, { status: "good", method: "OCSP", source: "http://ocsp.example.test" });
  assert.deepEqual([good.verdict, good.valid, good.revocation], ["valid", true, "not_revoked"]);
  assert.match(good.reason, /Revocation: not revoked, according to the CA's OCSP/);
  const unk = withRevocation(BASE, { status: "unknown", method: null, note: "the CA's OCSP responder and CRL did not answer in time" });
  assert.equal(unk.valid, true);
  assert.equal(unk.revocation, "unchecked");
  assert.match(unk.reason, /Revocation: not checked .* dates, chain and hostname only/);
});

test("the name a certificate passes against is the one that covers the host, not the first listed", () => {
  const sans = ["DNS:wwwqa.microsoft.com", "DNS:www.microsoft.com", "DNS:*.example.org"];
  assert.equal(matchingSan("www.microsoft.com", sans), "DNS:www.microsoft.com");
  assert.equal(matchingSan("a.example.org", sans), "DNS:*.example.org");
  assert.equal(matchingSan("a.b.example.org", sans), null, "a wildcard covers one label");
});
