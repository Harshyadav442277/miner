/**
 * EMAIL_SECURITY — can someone send mail that appears to come from this domain,
 * and what would stop it. Read live from DNS, and judged as a receiver would:
 *
 *   DMARC   the policy that applies, found by walking up to the parent domain
 *           when the name has none of its own, with its pct and test flags.
 *   SPF     the whole include tree, counted against the ten-lookup limit (spf.ts).
 *   DKIM    keys at common selectors. DNS cannot list selectors, so finding none
 *           is never reported as "no DKIM".
 *   MX, MTA-STS and TLS-RPT for receiving.
 *
 * The verdict is DMARC's alone, because SPF and DKIM without it tell a receiver
 * nothing about the From address people see. A lookup that failed is `unknown`.
 */
import { evaluateSpf, type SpfReport } from "./spf";
import { failedStatus, lookup, type Lookup } from "./mail-dns";
import { within } from "./within";
import { askedLookup, lookupSentence, mechanismsAsked } from "./mail-asked";
import { readMessage, type MessageReport } from "./mail-headers";

/** An include tree is walked a level at a time, so slow resolvers would add up. */
const SPF_MS = 5_000;
const SPF_LATE: SpfReport = { record: null, status: "unknown", all: null, dns_lookups: null, includes: [], problem: "its include tree was not read in time" };
const SELECTORS = ["google", "selector1", "selector2", "default", "k1", "k2", "k3", "s1", "s2", "dkim", "mail", "mandrill", "fm1", "zoho", "protonmail", "smtp"];

export interface DmarcReport {
  record: string | null;
  found_at: string | null;
  policy: "none" | "quarantine" | "reject" | null;
  /** The tag `policy` was read from, when it is not p. */
  policy_tag?: "sp" | "np";
  pct: number | null;
  testing: boolean;
  strict_spf: boolean;
  strict_dkim: boolean;
  reports_to: string[];
  problem: string | null;
}
export interface DkimKey { selector: string; type: string; bits: number | null; state: "ok" | "weak" | "revoked" }

export interface EmailSecurityResult {
  domain: string | null;
  /** The exact name looked up, which can be `_dmarc.` or a selector under `domain`. */
  lookup_name?: string;
  record_type: string | null;
  /** The DNS answer for `lookup_name` and `record_type`: true for NOERROR, false for NXDOMAIN, null when no resolver answered. */
  lookup_ok: boolean | null;
  dns_status?: string | null;
  records?: string[] | null;
  spoofing_protection?: "enforced" | "partial" | "none" | null;
  dmarc?: DmarcReport | null;
  spf?: SpfReport | null;
  dkim?: { keys: DkimKey[]; selectors_tried: number; note: string } | null;
  mx?: string[] | null;
  accepts_mail?: boolean | null;
  mta_sts?: boolean | null;
  tls_reporting?: boolean | null;
  message?: MessageReport;
  fixes?: string[];
  verdict: "enforced" | "partly_enforced" | "not_enforced" | "nxdomain" | "insufficient_input" | "unknown";
  confidence: number;
  answer?: string;
  reason: string;
  error?: string;
}

/**
 * The mail domain a request names: the parameter, else the first address or host in the text. "www." stays: that name inherits
 * the parent's policy for subdomains, which can differ from the parent's own. Pure.
 */
export function mailDomain(param: string, text: string): string | null {
  for (const s of [param, text]) {
    const m = /(?:^|[\s@/"'(<=])((?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62})\.?(?=$|[\s/:?#,;)>"'!.])/i.exec(s)?.[1];
    if (m && m.length <= 253) return m.toLowerCase().replace(/^(?:_dmarc|(?:[a-z0-9-]+\.)?_domainkey|_mta-sts|_smtp\._tls)\./, "");
  }
  return null;
}

/**
 * A DMARC record's tags, read as the RFC reads them: an unknown or missing p with a report address counts as none. A subdomain
 * inherits sp before p, and a name that is not in DNS (`missing`) np before both. Pure.
 */
export function readDmarc(txt: string[], at: string, inherited: boolean, missing = false): DmarcReport | null {
  const found = txt.filter((t) => /^v\s*=\s*DMARC1\s*(?:;|$)/i.test(t.trim()));
  if (!found.length) return null;
  const tags = new Map(found[0]!.split(";").map((t) => t.split("=")).filter((t) => t.length >= 2).map(([k, ...v]) => [k!.trim().toLowerCase(), v.join("=").trim()] as const));
  const valid = (v?: string): DmarcReport["policy"] => { const p = v?.toLowerCase(); return p === "none" || p === "quarantine" || p === "reject" ? p : null; };
  const reports = (tags.get("rua") ?? "").split(",").map((r) => r.trim().replace(/!.*$/, "")).filter((r) => /^mailto:/i.test(r)).map((r) => r.slice(7));
  const tag = (inherited && missing ? ["np", "sp", "p"] : inherited ? ["sp", "p"] : ["p"]).find((k) => valid(tags.get(k)));
  const policy = (tag ? valid(tags.get(tag)) : null) ?? (reports.length ? "none" : null);
  const pct = tags.has("pct") && /^\d{1,3}$/.test(tags.get("pct")!) ? Math.min(100, Number(tags.get("pct"))) : 100;
  const base = { record: found[0]!, found_at: at, pct, testing: tags.get("t")?.toLowerCase() === "y", strict_spf: tags.get("aspf")?.toLowerCase() === "s", strict_dkim: tags.get("adkim")?.toLowerCase() === "s", reports_to: reports };
  if (found.length > 1) return { ...base, policy: null, problem: `${found.length} DMARC records are published, so receivers ignore them all` };
  return { ...base, policy, ...(tag && tag !== "p" ? { policy_tag: tag as "sp" | "np" } : {}), problem: policy ? null : "its p tag is missing or not none, quarantine or reject, so receivers ignore it" };
}

/** The DMARC record that applies: the domain's own, else the nearest parent's. "unread" when a lookup on the way failed. */
async function dmarcOf(domain: string, missing = false): Promise<DmarcReport | null | "unread"> {
  const labels = domain.split(".");
  // Eight names is the walk's own limit; the top-level label alone is never asked.
  const names = labels.slice(0, -1).map((_, i) => labels.slice(i).join(".")).slice(0, 8);
  const answers = await Promise.all(names.map((n) => lookup(`_dmarc.${n}`, "TXT")));
  for (let i = 0; i < names.length; i++) {
    if (!answers[i]) return "unread";
    const d = readDmarc(answers[i]!.records, `_dmarc.${names[i]}`, i > 0, missing);
    if (d) return d;
  }
  return null;
}

/** A DKIM key record. The size is worked out from the DER length of an RSA key. Pure. */
export function readDkim(selector: string, txt: string[]): DkimKey | null {
  const r = txt.find((t) => /(?:^|;)\s*p\s*=/i.test(t) && (/v\s*=\s*DKIM1/i.test(t) || /(?:^|;)\s*k\s*=/i.test(t) || /p\s*=\s*MI/i.test(t)));
  if (!r) return null;
  const type = /(?:^|;)\s*k\s*=\s*([a-z0-9]+)/i.exec(r)?.[1]?.toLowerCase() ?? "rsa";
  const p = (/(?:^|;)\s*p\s*=\s*([^;]*)/i.exec(r)?.[1] ?? "").replace(/\s+/g, "");
  if (!p) return { selector, type, bits: null, state: "revoked" };
  if (type !== "rsa") return { selector, type, bits: type === "ed25519" ? 256 : null, state: "ok" };
  const bits = Math.round(((Math.floor((p.replace(/=+$/, "").length * 3) / 4) - 38) * 8) / 256) * 256;
  return { selector, type, bits, state: bits < 1024 ? "weak" : "ok" };
}

const flat = (d: DmarcReport): string => `${d.policy_tag ?? "p"}=${d.policy}${d.pct !== null && d.pct < 100 ? `, applied to ${d.pct}% of mail` : ""}${d.testing ? ", in test mode" : ""}`;
const refuse = (verdict: EmailSecurityResult["verdict"], error: string, reason: string, domain: string | null = null): EmailSecurityResult =>
  ({ domain, record_type: null, lookup_ok: null, verdict, confidence: 0, error, reason });

const protectionOf = (d: DmarcReport | null): "enforced" | "partial" | "none" =>
  d?.policy !== "quarantine" && d?.policy !== "reject" ? "none" : d.testing || d.pct! < 100 ? "partial" : "enforced";

/**
 * A name that is not in DNS. Anyone can still write it as a sender, and what stops that is the parent's DMARC policy for
 * subdomains: "cannot be genuine" was said of a name whose parent publishes sp=none (production, 2026-12-28). A real message can
 * also carry it, signed by the parent.
 */
function missingName(base: Pick<EmailSecurityResult, "domain" | "lookup_name" | "record_type" | "lookup_ok" | "dns_status" | "records">, domain: string, said: string, dmarc: DmarcReport | null | "unread"): EmailSecurityResult {
  const gone = `${domain} does not exist in DNS (NXDOMAIN), so it has no SPF, DKIM or DMARC records of its own`;
  if (dmarc === "unread") {
    return { ...base, spoofing_protection: null, dmarc: null, verdict: "unknown", confidence: 0, error: "dmarc_unread", reason: `${said}${gone}. Whether its parent domain tells receivers to stop mail forged in its name is unknown: that DMARC lookup failed.` };
  }
  const protection = protectionOf(dmarc);
  const parent = dmarc?.found_at?.replace(/^_dmarc\./, "");
  const act = dmarc?.policy === "reject" ? "refuse" : "quarantine";
  const forged = !dmarc ? `Mail can still be forged in its name: ${domain.split(".").length > 2 ? "no parent domain publishes a DMARC record either" : "no DMARC record covers it"}, so receivers are not told to refuse it, though some refuse senders that do not exist.`
    : protection === "enforced" ? `Mail forged in its name is covered by ${parent}: that DMARC policy (${flat(dmarc)}) tells receivers to ${act} mail from its subdomains that fails the checks.`
    : protection === "partial" ? `Mail forged in its name is only partly covered by ${parent}, whose DMARC policy for it is ${flat(dmarc)}.`
    : `Mail can be forged in its name: ${dmarc.policy === "none" ? `${parent}'s DMARC policy for it is ${flat(dmarc)}, so receivers are not told to stop such mail` : `${parent} publishes DMARC but ${dmarc.problem}`}, though some refuse senders that do not exist.`;
  const older = dmarc?.policy_tag === "np" ? " The np tag is for names that do not exist; a receiver that does not read it applies sp or p instead." : "";
  const lead = `${said}${protection === "none" ? `${forged} ${gone}.` : `${gone}. ${forged}`}`;
  return { ...base, spoofing_protection: protection, dmarc, verdict: "nxdomain", confidence: 0.95, answer: lead, reason: `${lead}${older}`,
    ...(protection !== "none" ? {} : { fixes: [dmarc ? `Set sp=reject (or np=reject for names that do not exist) in the record at ${dmarc.found_at}.` : `Publish a DMARC record on the organisation's domain with p=reject.`] }) };
}

export async function checkEmailSecurity(question: string, domainParam = "", typeParam = "", selectorParam = "", headersParam = ""): Promise<EmailSecurityResult> {
  const pasted = (headersParam || question).slice(0, 12_000).replace(/\\n/g, "\n");
  const first = readMessage(pasted);
  const domain = mailDomain(domainParam, "") ?? first?.from_domain ?? mailDomain("", question);
  if (!domain) return refuse("insufficient_input", "no_domain", "No domain or email address was found. Send one such as example.com, or paste a message's From and Authentication-Results headers.");
  const wanted = selectorParam.trim() || (/\bselector\s+["']?([a-z0-9][a-z0-9._-]{0,62})/i.exec(question)?.[1] ?? "");
  const want = askedLookup(domain, domainParam, typeParam, question, wanted);
  const own = want.name === domain && (want.type === "TXT" || want.type === "MX");
  const [txt, mx, other] = await Promise.all([lookup(domain, "TXT"), lookup(domain, "MX"), own ? null : lookup(want.name, want.type)]);
  const asked: Lookup | null = !own ? other : want.type === "MX" ? mx : txt;
  const failed = asked ? null : await failedStatus(want.name, want.type);
  const base = { domain, lookup_name: want.name, record_type: want.type, lookup_ok: asked ? asked.status === "NOERROR" : failed ? false : null, dns_status: asked?.status ?? failed, records: asked?.records ?? null } as const;
  const said = want.named ? `${lookupSentence(want, asked, failed)} ` : "";
  if (!txt && !mx) return { ...base, verdict: "unknown", confidence: 0, error: "upstream_unavailable", reason: `${said}Unknown: neither DNS resolver gave a usable answer for ${domain}, which does not show a domain without protection.` };
  if ((txt ?? mx)!.status === "NXDOMAIN") {
    return missingName(base, domain, said, await dmarcOf(domain, true));
  }
  const selectors = [...new Set([...(/^[a-z0-9][a-z0-9._-]{0,62}$/i.test(wanted) ? [wanted.toLowerCase()] : []), ...SELECTORS])];
  const [dmarc, spf, keyAnswers, keyZone, sts, tls] = await Promise.all([
    dmarcOf(domain), txt ? within(evaluateSpf(txt.records, (n) => lookup(n, "TXT")), SPF_MS, SPF_LATE) : null, Promise.all(selectors.map((s) => lookup(`${s}._domainkey.${domain}`, "TXT"))),
    lookup(`_domainkey.${domain}`, "TXT"), lookup(`_mta-sts.${domain}`, "TXT"), lookup(`_smtp._tls.${domain}`, "TXT"),
  ]);
  const keys = selectors.flatMap((s, i) => { const k = keyAnswers[i] ? readDkim(s, keyAnswers[i]!.records) : null; return k ? [k] : []; });
  const active = keys.filter((k) => k.state !== "revoked");
  // example.com answers every selector with an empty key: a wildcard that says the domain signs nothing.
  const signsNothing = keys.length === selectors.length && !active.length;
  const note = active.length ? `Keys found at ${active.map((k) => `${k.selector} (${k.type}${k.bits ? ` ${k.bits}-bit` : ""})`).join(", ")}; others may exist.`
    : signsNothing ? "Every selector returns a revoked key, which says the domain signs no mail."
    // Not proof: vit.ac.in answered NXDOMAIN there on 2026-12-25 while its google and s1 selectors held keys.
    : keyZone?.status === "NXDOMAIN" ? "No key at the common selectors, and DNS says nothing exists under _domainkey, so there are probably no DKIM keys; some DNS servers give that answer wrongly."
      : "No key at the common selectors. DNS cannot list selectors, so this does not show that DKIM is missing: name the selector from a message's DKIM-Signature to check it.";
  const accepts = mx ? mx.records.some((r) => !/^\d+\s+\.?$/.test(r)) : null;
  const strict = dmarc && dmarc !== "unread" ? { spf: dmarc.strict_spf, dkim: dmarc.strict_dkim } : { spf: false, dkim: false };
  const message = readMessage(pasted, strict);
  const found = { ...base, spf, dkim: { keys: signsNothing ? [] : keys, selectors_tried: selectors.length, note }, mx: mx?.records ?? null, accepts_mail: accepts,
    mta_sts: sts ? sts.records.some((r) => /^v=STSv1/i.test(r)) : null, tls_reporting: tls ? tls.records.some((r) => /^v=TLSRPTv1/i.test(r)) : null, ...(message ? { message } : {}) };
  if (dmarc === "unread") {
    return { ...found, spoofing_protection: null, dmarc: null, verdict: "unknown", confidence: 0, error: "dmarc_unread", reason: `${said}Unknown: the DMARC lookup for ${domain} failed, so whether receivers are told to stop forged mail was not established.` };
  }

  const protection = protectionOf(dmarc);
  const lead = {
    enforced: `${domain} is protected against direct spoofing: its DMARC policy (${dmarc ? flat(dmarc) : ""}) tells receivers to ${dmarc?.policy === "reject" ? "refuse" : "quarantine"} mail that fails its checks.`,
    partial: `${domain} is only partly protected against spoofing: its DMARC policy is ${dmarc ? flat(dmarc) : ""}.`,
    none: dmarc?.policy === "none" ? `${domain} can be spoofed: its DMARC policy is ${flat(dmarc)}, which only asks for reports, so receivers are not told to stop forged mail.`
      : dmarc ? `${domain} can be spoofed: it publishes DMARC but ${dmarc.problem}.` : `${domain} can be spoofed: it publishes no DMARC record, so receivers are not told what to do with forged mail.`,
  }[protection];
  const spfSays = !spf ? "SPF could not be read." : spf.status === "none" ? "There is no SPF record." : spf.status === "valid"
    ? `SPF is valid, uses ${spf.dns_lookups} of 10 DNS lookups and ends in ${spf.all ? `${spf.all} for unlisted senders` : "no default, which counts as neutral"}.`
    : `SPF is ${spf.status === "permerror" ? "broken" : "not fully read"}: ${spf.problem}.`;
  const fixes = [
    ...(!dmarc ? [`Publish a TXT record at _dmarc.${domain}, starting with "v=DMARC1; p=none; rua=mailto:<your address>", and move to quarantine then reject once reports are clean.`] : []),
    ...(dmarc?.problem ? ["Publish exactly one DMARC record with p=quarantine or p=reject."] : []),
    ...(dmarc?.policy === "none" ? [`${dmarc.policy_tag ? `In the record at ${dmarc.found_at}, move ${dmarc.policy_tag} to quarantine, then reject` : "Move DMARC to p=quarantine, then p=reject"}${dmarc.reports_to.length ? "" : ", after adding a rua address to receive reports"}.`] : []),
    ...(protection === "partial" ? ["Raise pct to 100 and remove t=y."] : []),
    ...(spf?.status === "none" ? [`Publish an SPF record; "v=spf1 -all" if the domain sends no mail.`] : []),
    ...(spf?.status === "permerror" ? [`Repair SPF: ${spf.problem}.`] : []),
    ...(spf?.all === "pass" ? ["SPF ends in +all, which authorises every server: change it to -all."] : []),
    ...(keys.some((k) => k.state === "weak") ? ["Replace DKIM keys shorter than 1024 bits."] : []),
  ];
  const parent = dmarc?.found_at?.replace(/^_dmarc\./, "");
  const atParent = dmarc?.record && parent !== domain ? readDmarc([dmarc.record], dmarc.found_at!, false) : null;
  const where = atParent ? ` The record is inherited from ${atParent.found_at}${atParent.policy ? `, where it sets ${flat(atParent)} for ${parent} itself` : ""}.` : "";
  const letter = message ? ` The pasted message ${message.passes_dmarc ? `passed for its From domain ${message.from_domain}` : message.passes_dmarc === false ? `did not pass for its From domain ${message.from_domain}` : "does not carry enough results to judge"}${message.anomalies.length ? `: ${message.anomalies.join("; ")}` : ""}.` : "";
  const mail = accepts === false ? ` The domain accepts no mail${mx!.records.length ? " (null MX)" : " through MX records"}.` : "";
  const about = mechanismsAsked(question);
  const facts = [
    ...(about.has("SPF") ? [!spf ? "its SPF record could not be read" : spf.record ? `it publishes the SPF record "${spf.record.length > 200 ? `${spf.record.slice(0, 200)}…` : spf.record}"${spf.status === "valid" ? ", which is valid" : spf.status === "permerror" ? ", which is broken" : ""}` : "it publishes no SPF record"] : []),
    ...(about.has("DKIM") ? [active.length ? `it publishes DKIM keys at ${active.map((k) => k.selector).join(", ")}` : signsNothing ? "its DKIM keys are all revoked, which says it signs no mail"
      : `no DKIM key was found at the ${selectors.length} selectors tried, which does not show that it has none`] : []),
    ...(about.has("DMARC") ? [dmarc?.record ? `it publishes a DMARC record${dmarc.policy ? ` with p=${dmarc.policy}` : ""}` : "it publishes no DMARC record"] : []),
    ...(about.has("MX") ? [!mx ? "its MX records could not be read" : accepts ? `it receives mail at ${mx.records.slice(0, 2).map((r) => r.replace(/^\d+\s+/, "")).join(" and ")}` : "it accepts no mail"] : []),
  ];
  // The node asks for one lookup; a person asks about a mechanism. Either comes before the overall judgment.
  const opening = said || (facts.length ? `For ${domain}: ${facts.join("; ")}. ` : "");
  return { ...found, spoofing_protection: protection, dmarc, fixes, verdict: protection === "enforced" ? "enforced" : protection === "partial" ? "partly_enforced" : "not_enforced",
    confidence: spf && spf.status !== "unknown" ? 0.95 : 0.85,
    ...(opening ? { answer: `${opening}${lead}` } : {}), reason: `${opening}${lead}${where} ${spfSays} DKIM: ${note}${mail}${letter}${fixes.length ? ` First fix: ${fixes[0]}` : ""} A similar-looking domain is a separate risk this does not check.` };
}
