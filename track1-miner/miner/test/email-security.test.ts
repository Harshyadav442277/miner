import { test } from "node:test";
import assert from "node:assert/strict";
import { checkEmailSecurity, mailDomain, readDkim, readDmarc } from "../src/email-security";
import { organisational, readMessage } from "../src/mail-headers";
import { evaluateSpf, spfTerms } from "../src/spf";

type Zone = Record<string, string[] | "NX">;
/** Resolvers serving `zone`; a name not in it exists and is empty. `dead` names fail on both resolvers. */
async function dns(zone: Zone, run: () => Promise<void>, dead: string[] = []): Promise<void> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const u = new URL(String(input));
    const name = u.searchParams.get("name")!, type = u.searchParams.get("type")!;
    if (dead.includes("*") || dead.includes(name)) return Response.json({ Status: 2 });
    const v = zone[`${type} ${name}`] ?? zone[name];
    if (v === "NX") return Response.json({ Status: 3 });
    const list = Array.isArray(v) && (type === "TXT" || zone[`${type} ${name}`]) ? v : [];
    return Response.json({ Status: 0, Answer: list.map((data) => ({ type: type === "MX" ? 15 : 16, TTL: 60, data })) });
  }) as typeof fetch;
  try { await run(); } finally { globalThis.fetch = real; }
}
const ask = (zone: Record<string, string[] | null>) => async (n: string) => (zone[n] === null ? null : { status: "NOERROR", records: zone[n] ?? [] });

test("SPF terms are read as the RFC reads them", () => {
  assert.deepEqual(spfTerms("v=spf1 a mx include:x.com ip4:1.2.3.4 ~all include:late.com"), { all: "softfail", follow: ["x.com"], own: 2, redirect: null, bad: null });
  assert.deepEqual(spfTerms("v=spf1 redirect=_spf.x.com"), { all: null, follow: [], own: 0, redirect: "_spf.x.com", bad: null });
  assert.equal(spfTerms("v=spf1 redirect=x.com -all").redirect, null);
  assert.equal(spfTerms("v=spf1 all").all, "pass");
  assert.equal(spfTerms("v=spf1 ipv4:1.2.3.4 -all").bad, "ipv4:1.2.3.4");
});

test("the lookup limit is counted across the whole include tree", async () => {
  const zone: Record<string, string[] | null> = { "a.com": ["v=spf1 include:b1.com include:b2.com include:b3.com ~all"], "b1.com": ["v=spf1 a mx ?all"], "b2.com": ["v=spf1 mx include:c.com"], "b3.com": ["v=spf1 a -all"], "c.com": ["v=spf1 ip4:1.1.1.1"] };
  const ok = await evaluateSpf(zone["a.com"]!, ask(zone));
  assert.deepEqual([ok.status, ok.dns_lookups, ok.all, ok.includes], ["valid", 8, "softfail", ["b1.com", "b2.com", "b3.com"]]);
  zone["c.com"] = ["v=spf1 a mx exists:x.com -all"];
  const over = await evaluateSpf(zone["a.com"]!, ask(zone));
  assert.deepEqual([over.status, over.dns_lookups], ["permerror", 11]);
  assert.match(over.problem!, /11 DNS lookups and the limit is 10/);
});

test("broken SPF records are errors, and an unread include is unknown", async () => {
  assert.equal((await evaluateSpf(["v=spf1 -all", "v=spf1 ~all"], ask({}))).status, "permerror");
  assert.equal((await evaluateSpf(["v=spf1 include:gone.com -all"], ask({}))).status, "permerror");
  assert.match((await evaluateSpf(["v=spf1 include:l.com -all"], ask({ "l.com": ["v=spf1 include:l.com"] }))).problem!, /loop/);
  const u = await evaluateSpf(["v=spf1 include:down.com -all"], ask({ "down.com": null }));
  assert.deepEqual([u.status, u.dns_lookups], ["unknown", null]);
  assert.equal((await evaluateSpf(["v=spf1 redirect=r.com"], ask({ "r.com": ["v=spf1 -all"] }))).all, "fail");
  assert.equal((await evaluateSpf(["hello"], ask({}))).status, "none");
});

test("DMARC tags, inheritance and duplicates", () => {
  const d = readDmarc(["v=DMARC1; p=reject; sp=none; pct=50; rua=mailto:a@x.com,mailto:b@y.com!10m; aspf=s"], "_dmarc.x.com", false)!;
  assert.deepEqual([d.policy, d.pct, d.reports_to, d.strict_spf], ["reject", 50, ["a@x.com", "b@y.com"], true]);
  assert.equal(readDmarc(["v=DMARC1; p=reject; sp=none"], "_dmarc.x.com", true)!.policy, "none");
  assert.equal(readDmarc(["v=DMARC1; p=none", "v=DMARC1; p=reject"], "x", false)!.policy, null);
  assert.equal(readDmarc(["v=DMARC1; p=rejct"], "x", false)!.policy, null);
  assert.equal(readDmarc(["v=spf1 -all"], "x", false), null);
});

test("DKIM key sizes come from the key itself, and an empty key is revoked", () => {
  const rsa = (bytes: number): string => `v=DKIM1; k=rsa; p=${Buffer.alloc(bytes, 48).toString("base64")}`;
  assert.deepEqual([162, 294, 550].map((n) => readDkim("s", [rsa(n)])!.bits), [1024, 2048, 4096]);
  assert.equal(readDkim("s", [rsa(94)])!.state, "weak");
  assert.equal(readDkim("s", ["v=DKIM1; p="])!.state, "revoked");
  assert.equal(readDkim("s", ["v=spf1 -all"]), null, "a wildcard TXT record is not a key");
});

test("the domain is read from an address, a host or a record name", () => {
  assert.equal(mailDomain("", "Does paypal.com publish valid SPF, DKIM and DMARC records?"), "paypal.com");
  assert.equal(mailDomain("_dmarc.github.com", ""), "github.com");
  assert.equal(mailDomain("", "is ceo@mail.example.co.uk spoofable"), "mail.example.co.uk");
  assert.equal(mailDomain("", "is my email safe?"), null);
});

test("an enforced domain, an unprotected one and one that only reports", async () => {
  await dns({ "good.com": ["\"v=spf1 -all\""], "MX good.com": ["10 mx.good.com."], "_dmarc.good.com": ["\"v=DMARC1; p=reject\""], "_domainkey.good.com": "NX" }, async () => {
    const r = await checkEmailSecurity("Does good.com publish valid SPF, DKIM and DMARC records?");
    assert.deepEqual([r.verdict, r.lookup_ok, r.record_type, r.spf!.all, r.accepts_mail], ["enforced", true, "TXT", "fail", true]);
    assert.match(r.dkim!.note, /probably no DKIM keys/);
    assert.deepEqual(r.fixes, []);
  });
  await dns({ "MX bare.com": ["0 ."] }, async () => {
    const r = await checkEmailSecurity("", "bare.com", "MX");
    assert.deepEqual([r.verdict, r.record_type, r.accepts_mail, r.spf!.status], ["not_enforced", "MX", false, "none"]);
    assert.match(r.reason, /does not show that DKIM is missing/);
    assert.equal(r.fixes!.length, 2);
  });
  await dns({ "watch.com": ["v=spf1 +all"], "_dmarc.watch.com": ["v=DMARC1; p=none; rua=mailto:x@watch.com"] }, async () => {
    const r = await checkEmailSecurity("can watch.com be spoofed?");
    assert.equal(r.spoofing_protection, "none");
    assert.ok(r.fixes!.some((f) => /\+all/.test(f)));
  });
});

test("a wildcard of revoked keys is one statement, not sixteen keys", async () => {
  const zone: Zone = { "sink.com": ["v=spf1 -all"], "_dmarc.sink.com": ["v=DMARC1;p=reject"], "MX sink.com": ["0 ."] };
  const real = ["google", "selector1", "selector2", "default", "k1", "k2", "k3", "s1", "s2", "dkim", "mail", "mandrill", "fm1", "zoho", "protonmail", "smtp"];
  for (const s of real) zone[`${s}._domainkey.sink.com`] = ["v=DKIM1; p="];
  await dns(zone, async () => {
    const r = await checkEmailSecurity("", "sink.com");
    assert.match(r.dkim!.note, /signs no mail/);
    assert.deepEqual([r.dkim!.keys, r.accepts_mail], [[], false]);
  });
});

test("a subdomain inherits the parent's subdomain policy", async () => {
  await dns({ "_dmarc.corp.com": ["v=DMARC1; p=reject; sp=quarantine; pct=20"] }, async () => {
    const r = await checkEmailSecurity("", "news.corp.com");
    assert.deepEqual([r.dmarc!.policy, r.dmarc!.found_at, r.verdict], ["quarantine", "_dmarc.corp.com", "partly_enforced"]);
  });
});

test("a name that is not in DNS is judged by the parent's policy for it", async () => {
  const parent = async (record: string | null, check: (r: Awaited<ReturnType<typeof checkEmailSecurity>>) => void, dead: string[] = []): Promise<void> =>
    dns({ "gone.org.com": "NX", "_dmarc.gone.org.com": "NX", ...(record ? { "_dmarc.org.com": [record] } : {}) }, async () => check(await checkEmailSecurity("Can someone forge mail from gone.org.com?")), dead);
  await parent("v=DMARC1; p=reject; sp=none", (r) => {
    assert.deepEqual([r.verdict, r.spoofing_protection, r.dmarc!.policy, r.dmarc!.found_at], ["nxdomain", "none", "none", "_dmarc.org.com"]);
    assert.match(r.answer!, /^Mail can be forged in its name: org\.com's DMARC policy for it is sp=none/);
    assert.doesNotMatch(r.reason, /cannot be genuine/);
  });
  await parent("v=DMARC1; p=none; sp=reject", (r) => { assert.equal(r.spoofing_protection, "enforced"); assert.match(r.reason, /org\.com: that DMARC policy \(sp=reject\) tells receivers to refuse/); });
  await parent("v=DMARC1; p=quarantine", (r) => { assert.equal(r.spoofing_protection, "enforced"); assert.match(r.reason, /\(p=quarantine\) tells receivers to quarantine/); });
  await parent("v=DMARC1; p=reject; pct=10", (r) => assert.equal(r.spoofing_protection, "partial"));
  await parent("v=DMARC1; p=none; sp=none; np=reject", (r) => { assert.equal(r.spoofing_protection, "enforced"); assert.match(r.reason, /np=reject.*does not read it applies sp or p/); });
  await parent(null, (r) => { assert.equal(r.spoofing_protection, "none"); assert.match(r.reason, /no parent domain publishes a DMARC record either/); });
  await parent("v=DMARC1; p=reject", (r) => assert.deepEqual([r.verdict, r.error, r.spoofing_protection], ["unknown", "dmarc_unread", null]), ["_dmarc.org.com"]);
  assert.equal(readDmarc(["v=DMARC1; p=none; sp=quarantine; np=reject"], "x", true)!.policy, "quarantine", "np is only for names that do not exist");
});

test("no such domain, a dead resolver and a failed DMARC lookup are three different answers", async () => {
  await dns({ "nope.com": "NX" }, async () => {
    const r = await checkEmailSecurity("", "nope.com", "TXT");
    assert.deepEqual([r.verdict, r.lookup_ok], ["nxdomain", false]);
  });
  await dns({}, async () => {
    const r = await checkEmailSecurity("", "x.com");
    assert.deepEqual([r.verdict, r.lookup_ok, r.error], ["unknown", false, "upstream_unavailable"]);
    assert.equal(r.dns_status, "SERVFAIL", "both resolvers answered, with a failure");
  }, ["*"]);
  await dns({ "x.com": ["v=spf1 -all"] }, async () => {
    const r = await checkEmailSecurity("", "x.com");
    assert.deepEqual([r.verdict, r.error, r.lookup_ok], ["unknown", "dmarc_unread", true]);
  }, ["_dmarc.x.com"]);
  assert.equal((await checkEmailSecurity("hello")).error, "no_domain");
});

test("pasted headers are judged for alignment, not only for a pass", async () => {
  const text = "From: \"PayPal support@paypal.com\" <help@paypa1-secure.net>\nReply-To: x@gmail.com\nAuthentication-Results: mx.google.com;\n spf=pass smtp.mailfrom=bounce@mailer.io;\n dkim=pass header.d=mailer.io";
  const m = readMessage(text)!;
  assert.deepEqual([m.from_domain, m.spf_aligned, m.dkim_aligned, m.passes_dmarc], ["paypa1-secure.net", false, false, false]);
  assert.equal(m.anomalies.length, 4);
  const good = readMessage("From: a@news.shop.co.uk\nAuthentication-Results: mx; spf=fail smtp.mailfrom=x.com; dkim=fail header.d=x.com; dkim=pass header.d=shop.co.uk")!;
  assert.deepEqual([good.passes_dmarc, good.dkim_domain], [true, "shop.co.uk"]);
  assert.equal(readMessage("From: a@b.com")!.passes_dmarc, null);
  assert.equal(readMessage("Does b.com publish SPF?"), null);
  assert.equal(organisational("a.b.co.uk"), "b.co.uk");
  await dns({ "_dmarc.paypa1-secure.net": ["v=DMARC1; p=none"] }, async () => {
    const r = await checkEmailSecurity("", "", "", "", text);
    assert.equal(r.domain, "paypa1-secure.net");
    assert.match(r.reason, /did not pass for its From domain/);
  });
});

test("the lookup reported is the one asked for, not the apex's", async () => {
  await dns({ "x.com": ["v=spf1 -all", "site=1"], "_dmarc.x.com": "NX", "MX x.com": ["10 mail.x.com"], "s9._domainkey.x.com": ["v=DKIM1; p="] }, async () => {
    const d = await checkEmailSecurity("", "_dmarc.x.com", "TXT");
    assert.deepEqual([d.domain, d.lookup_name, d.lookup_ok, d.dns_status, d.verdict], ["x.com", "_dmarc.x.com", false, "NXDOMAIN", "not_enforced"]);
    assert.match(d.answer!, /^The TXT lookup for _dmarc\.x\.com did not succeed: the name does not exist in DNS \(NXDOMAIN\)\. x\.com can be spoofed/);
    assert.equal((await checkEmailSecurity("", "x.com", "DMARC")).lookup_name, "_dmarc.x.com");
    assert.equal((await checkEmailSecurity("", "x.com", "DKIM", "s9")).lookup_name, "s9._domainkey.x.com");
    const t = await checkEmailSecurity("", "x.com", "TXT");
    assert.match(t.answer!, /^The TXT lookup for x\.com succeeded \(NOERROR\) and returned 2 records, including "v=spf1 -all"\./);
    assert.match((await checkEmailSecurity("", "x.com", "MX")).answer!, /returned 1 record: 10 mail\.x\.com\./);
    assert.deepEqual([(await checkEmailSecurity("", "x.com", "CAA")).record_type, (await checkEmailSecurity("", "www.x.com", "A")).lookup_name], ["CAA", "www.x.com"]);
  });
  const real = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error("offline"); }) as typeof fetch;
  try { assert.deepEqual([(await checkEmailSecurity("", "x.com", "TXT")).lookup_ok], [null], "an outage is not a failed lookup"); } finally { globalThis.fetch = real; }
});

test("a question about SPF, DKIM or MX is answered before the overall judgment", async () => {
  await dns({ "x.com": ["v=spf1 -all"], "_dmarc.x.com": ["v=DMARC1; p=reject"], "MX x.com": ["10 mail.x.com"] }, async () => {
    assert.match((await checkEmailSecurity("Does x.com publish a valid SPF TXT record?")).answer!, /^For x\.com: it publishes the SPF record "v=spf1 -all", which is valid\. x\.com is protected/);
    assert.match((await checkEmailSecurity("Does x.com publish DKIM keys?")).answer!, /^For x\.com: no DKIM key was found at the 16 selectors tried, which does not show that it has none\./);
    assert.match((await checkEmailSecurity("does x.com publish SPF and DMARC records?")).answer!, /SPF record "v=spf1 -all", which is valid; it publishes a DMARC record with p=reject\./);
    assert.equal((await checkEmailSecurity("What does x.com do with mail that fails DMARC?")).answer, undefined);
  });
});

test("a www name is judged as the name asked, by the parent's policy for subdomains", async () => {
  await dns({ "_dmarc.corp.com": ["v=DMARC1; p=reject; sp=none; rua=mailto:d@corp.com"], "corp.com": ["v=spf1 -all"] }, async () => {
    for (const [question, domain] of [["Can www.corp.com be forged?", ""], ["", "www.corp.com"], ["", "https://www.corp.com/login"]] as const) {
      const r = await checkEmailSecurity(question, domain);
      assert.deepEqual([r.domain, r.dmarc!.policy, r.dmarc!.policy_tag, r.verdict, r.spf!.status], ["www.corp.com", "none", "sp", "not_enforced", "none"]);
      assert.match(r.reason, /^www\.corp\.com can be spoofed: its DMARC policy is sp=none.*inherited from _dmarc\.corp\.com, where it sets p=reject for corp\.com itself/);
      assert.match(r.fixes!.join(" "), /In the record at _dmarc\.corp\.com, move sp to quarantine, then reject\./);
    }
    assert.deepEqual([(await checkEmailSecurity("", "corp.com")).domain, (await checkEmailSecurity("", "corp.com")).verdict], ["corp.com", "enforced"]);
  });
});
