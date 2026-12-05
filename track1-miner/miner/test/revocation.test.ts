import { test } from "node:test";
import assert from "node:assert/strict";
import { crlUrls, serialListed } from "../src/revocation";

// Serial 062277912434D6D444E3E22AEBBF7E6BAB26 (revoked.badssl.com) is on Let's Encrypt's CRL http://ye1.c.lencr.org/39.crl.
const SERIAL = "062277912434D6D444E3E22AEBBF7E6BAB26";
const der = (hex: string): Buffer => {
  let bytes = Buffer.from(hex.length % 2 ? `0${hex}` : hex, "hex");
  if (bytes[0]! >= 0x80) bytes = Buffer.concat([Buffer.from([0x00]), bytes]);
  return Buffer.concat([Buffer.from([0x02, bytes.length]), bytes]);
};

test("a serial is found in a DER revocation list and a different one is not", () => {
  const crl = Buffer.concat([Buffer.from([0x30, 0x82, 0x01, 0x00]), Buffer.alloc(120, 0x41), der(SERIAL), Buffer.alloc(40, 0x42)]);
  assert.equal(serialListed(crl, SERIAL), true);
  assert.equal(serialListed(crl, SERIAL.toLowerCase()), true);
  assert.equal(serialListed(crl, "0AABBCCDDEEFF00112233445566778899AABB"), false);
  assert.equal(serialListed(Buffer.from("not a crl"), SERIAL), false, "a file that is not a DER sequence lists nothing");
  assert.equal(serialListed(crl, ""), false);
  // A high first byte gets the DER sign-pad, as the CRL encodes it.
  const high = Buffer.concat([Buffer.from([0x30, 0x82, 0x01, 0x00]), Buffer.alloc(120, 0x41), der("F1223344556677")]);
  assert.equal(serialListed(high, "F1223344556677"), true);
});

test("only a few certificate authorities' CRL hosts are ever fetched, whatever a certificate says", () => {
  const cert = Buffer.from("junk http://ye1.c.lencr.org/39.crl0 more http://evil.example/x.crl and http://169.254.169.254/a.crl and https://crl3.digicert.com/DigiCertGlobalCAG2.crl", "latin1");
  assert.deepEqual(crlUrls(cert), ["http://ye1.c.lencr.org/39.crl", "https://crl3.digicert.com/DigiCertGlobalCAG2.crl"]);
  assert.deepEqual(crlUrls(Buffer.from("http://localhost/a.crl http://10.0.0.1/b.crl", "latin1")), []);
});
