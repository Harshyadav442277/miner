/**
 * FRAUD_DETECTION — how likely a named entity, transaction or action is to be
 * fraudulent, answered from signals we actually check.
 *
 * The canonical description covers two very different questions:
 *
 *   "How likely is it that this transaction from 0xabc123... is fraudulent?"
 *   "Does this email asking me to wire money to a new account look like a scam?"
 *
 * The first is an on-chain subject; the second is a piece of text. Both are
 * answered here, and in both cases the answer names the evidence it used.
 *
 * THE RULE THIS FILE IS BUILT AROUND: **absence of evidence is not evidence of
 * safety.** A wallet that is not on a sanctions list is not thereby honest, and
 * a domain a threat feed has not flagged is not thereby trustworthy. So a clean
 * result is reported as "no indicators were found among the checks performed",
 * with the checks named, rather than as "this is safe". Saying "safe" about
 * something we merely failed to find dirt on is the failure mode that matters
 * here — it is the answer a person would act on.
 *
 * THE SIGNALS, all keyless and all verified 2026-09-10:
 *
 *   sanctions   OFAC's sanctioned digital-currency addresses. A hit is
 *               definitive and dominates every other signal.
 *   reputation  Cloudflare's security resolver returns 0.0.0.0 for domains its
 *               threat intelligence classes as malware or phishing, where its
 *               open resolver returns the real address. Comparing the two is a
 *               real reputation lookup rather than a guess about the name.
 *   on-chain    Whether an address is a contract or an account, its nonce and
 *               its balance — a zero-activity address being asked to receive a
 *               wire is a materially different thing from an established one.
 *   language    Scam markers that are specific rather than atmospheric: a
 *               request for a seed phrase or private key, gift-card payment, a
 *               changed bank account, and manufactured urgency.
 *
 * What is NOT claimed: this does not detect novel fraud, read transaction graphs
 * or judge intent. Those need data and models we do not have, and the answer
 * says which checks were run so the caller can see the boundary.
 */

import { asksPaperFraud, assessPaperFraud } from "./paperfraud";
import { screenSanctions, screeningSubject } from "./sanctions";
import { assessScenario } from "./fraudscenario";
import { assessStatedCheck } from "./fraudchecks";
import { transactionParties } from "./onchain";

const TIMEOUT_MS = Number(process.env.FRAUD_TIMEOUT_MS ?? 4_000);
const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";

/**
 * OFAC's sanctioned digital-currency addresses, as published by the US Treasury
 * and mirrored in machine-readable form. The mirror is named in the answer
 * rather than presented as Treasury itself, because it is a mirror.
 */
const OFAC_LISTS = [
  "https://raw.githubusercontent.com/0xB10C/ofac-sanctioned-digital-currency-addresses/lists/sanctioned_addresses_ETH.txt",
];
const DNS_SECURE = "https://security.cloudflare-dns.com/dns-query";
const DNS_OPEN = "https://cloudflare-dns.com/dns-query";
const RPC = "https://ethereum-rpc.publicnode.com";

/**
 * `low_risk` comes only from a described scenario that states the controls
 * defeating its own typology (fraudscenario.ts). The address and domain paths
 * below never produce it: not finding dirt is `no_indicators`, a different
 * claim that keeps a different word.
 */
export type FraudVerdict = "high_risk" | "elevated_risk" | "low_risk" | "no_indicators" | "unknown";

export interface FraudResult {
  subject: string | null;
  verdict: FraudVerdict;
  confidence: number;
  reason: string;
  error?: string;
  /** Each check performed and what it found, in the order the reason lists them. */
  evidence?: string[];
  /** Checks that could not be completed; the verdict does not cover them. */
  not_checked?: string[];
  /** On the OFAC sanctioned digital-currency address list; null when unread or no address. */
  sanctioned?: boolean | null;
  /** Hosts Cloudflare's threat-intelligence resolver blocks. */
  flagged_hosts?: string[];
  /** Scam wording found in the message. */
  scam_markers?: string[];
  /** A described scenario's red flags. */
  red_flags?: string[];
}

/** Scam markers chosen to be specific: each one is a thing a legitimate message does not ask for. */
const MARKERS: Array<[RegExp, string]> = [
  // Plurals matter: `\bgift card\b` cannot match "gift cards", because the `s`
  // is a word character so there is no boundary after "card". Every marker here
  // that names a countable thing takes an optional `s`.
  [/\b(seed phrases?|recovery phrases?|private keys?|mnemonics?)\b/i, "asks for a seed phrase or private key, which no legitimate service ever needs"],
  [/\b(gift|itunes|steam|google play)\s+cards?\b/i, "requests payment in gift cards, which is not a recoverable payment method"],
  [/\b(new|updated|changed)\s+(bank|account|wire|routing|payment)\s*(details|account|information|instructions)?\b/i, "asks to send money to changed banking details, the standard business-email-compromise pattern"],
  [/\b(wire|transfer|send)\b[^.]{0,40}\b(urgently|immediately|today|right away|asap)\b/i, "combines a payment request with manufactured urgency"],
  [/\b(verify|confirm|validate)\s+your\s+(account|wallet|identity|password)\b/i, "asks you to verify credentials through the message itself, which is how phishing harvests them"],
  [/\b(guaranteed|risk[- ]free)\b[^.]{0,30}\b(returns?|profits?|roi)\b/i, "promises guaranteed returns, which no real investment offers"],
  [/\b(double|triple|10x)\s+your\s+(crypto|bitcoin|eth|money|investment)\b/i, "offers to multiply funds sent to it, the classic giveaway scam"],
  [/\b(suspended|locked|frozen)\b[^.]{0,40}\b(click|verify|login|log in)\b/i, "claims an account problem and pushes a link, the standard phishing frame"],
];

export function evmAddress(text: string): string | null {
  return String(text ?? "").match(/\b0x[a-fA-F0-9]{40}\b/)?.[0]?.toLowerCase() ?? null;
}

export function txHash(text: string): string | null {
  return String(text ?? "").match(/\b0x[a-fA-F0-9]{64}\b/)?.[0]?.toLowerCase() ?? null;
}

/** A hostname in the text, ignoring the ones that are merely where a message came from. */
export function hostnames(text: string): string[] {
  const s = String(text ?? "");
  const out = new Set<string>();
  for (const m of s.matchAll(/\bhttps?:\/\/([^\s/:?#]+)/gi)) if (m[1]) out.add(m[1].toLowerCase());
  for (const m of s.matchAll(/\b([a-z0-9][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)+)\b/gi)) {
    const h = (m[1] ?? "").toLowerCase();
    // A bare word with a dot is only a hostname if it ends in a plausible TLD.
    if (/\.(com|net|org|io|co|xyz|info|biz|ru|cn|top|live|app|dev|me|link|click|site|online|shop)$/.test(h)) out.add(h);
  }
  return [...out].slice(0, 3);
}

export function scamMarkers(text: string): string[] {
  // A warning against sharing credentials is not a request to disclose them.
  // Remove only the negated instruction; a later positive request still counts.
  const assessed = String(text ?? "").replace(/\b(?:never|do not|don't|don’t|must not|should not)\s+(?:ever\s+)?(?:share|send|give|reveal|disclose|provide|enter)\s+(?:your\s+|any\s+|a\s+|the\s+)?(?:seed phrases?|recovery phrases?|private keys?|mnemonics?)\b/gi, "");
  return MARKERS.filter(([re]) => re.test(assessed)).map(([, label]) => label);
}

async function getText(url: string): Promise<string> {
  const r = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

/** Is this address on the OFAC sanctions list? `null` means the list could not be read. */
export async function sanctioned(address: string): Promise<boolean | null> {
  for (const url of OFAC_LISTS) {
    try {
      const body = await getText(url);
      const set = new Set(body.split(/\r?\n/).map((l) => l.trim().toLowerCase()).filter(Boolean));
      return set.has(address.toLowerCase());
    } catch { /* try the next list */ }
  }
  return null;
}

async function dnsA(base: string, host: string): Promise<string[] | null> {
  try {
    const r = await fetch(`${base}?name=${encodeURIComponent(host)}&type=A`, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { Answer?: Array<{ type: number; data: string }> };
    return (j.Answer ?? []).filter((a) => a.type === 1).map((a) => a.data);
  } catch {
    return null;
  }
}

/**
 * Whether a threat feed classes this host as malware or phishing.
 *
 * Cloudflare's security resolver answers 0.0.0.0 for a blocked host while its
 * open resolver answers the real address. Comparing the two is what makes this
 * a reputation lookup rather than an opinion about the domain name. `null` means
 * the check could not be completed, which is different from a clean result.
 */
export async function flaggedByThreatFeed(host: string): Promise<boolean | null> {
  const [secure, open] = await Promise.all([dnsA(DNS_SECURE, host), dnsA(DNS_OPEN, host)]);
  if (secure === null || open === null) return null;
  if (open.length === 0) return null;               // does not resolve at all; nothing to compare
  return secure.length > 0 && secure.every((ip) => ip === "0.0.0.0");
}

type AccountKind = "contract" | "account" | "delegated account";

interface ChainFacts { kind: AccountKind; nonce: number; balanceEth: number }

/**
 * What the code at an address actually means.
 *
 * `eth_getCode` returning something non-empty does NOT make an address a
 * contract any more. Under EIP-7702 an externally owned account can carry a
 * 23-byte delegation designator, `0xef0100` followed by the address it delegates
 * to, and it remains an EOA controlled by its key. Reading that as "a contract"
 * is simply wrong, and it was: the first address tested here, vitalik.eth,
 * returns `0xef01005a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d` and was being
 * described as a contract.
 *
 * The distinction matters for this intent: "a contract" and "an account with a
 * smart-account delegation" are different claims about who controls the funds.
 */
export function accountKind(code: string): AccountKind {
  const c = String(code ?? "").toLowerCase();
  if (c === "0x" || c.length <= 2) return "account";
  if (/^0xef0100[0-9a-f]{40}$/.test(c)) return "delegated account";
  return "contract";
}

async function chainFacts(address: string): Promise<ChainFacts | null> {
  const call = async (method: string, params: unknown[]): Promise<string | null> => {
    try {
      const r = await fetch(RPC, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!r.ok) return null;
      const j = (await r.json()) as { result?: string };
      return typeof j.result === "string" ? j.result : null;
    } catch {
      return null;
    }
  };
  const [code, nonce, balance] = await Promise.all([
    call("eth_getCode", [address, "latest"]),
    call("eth_getTransactionCount", [address, "latest"]),
    call("eth_getBalance", [address, "latest"]),
  ]);
  if (code === null || nonce === null || balance === null) return null;
  return {
    kind: accountKind(code),
    nonce: Number(BigInt(nonce)),
    balanceEth: Number(BigInt(balance)) / 1e18,
  };
}

export async function assessFraud(text: string): Promise<FraudResult> {
  const address = evmAddress(text);
  const hash = txHash(text);
  const hosts = hostnames(text);
  const markers = scamMarkers(text);
  const subject = address ?? hash ?? hosts[0] ?? null;

  // A Bitcoin, Tron or other non-Ethereum address was not recognised at all ("No wallet address was identified") although OFAC
  // lists such addresses (audit 2026-12-05: a SOUTHFRONT bitcoin address). The same OFAC list the sanctions screen reads
  // answers it; the chain's own history is not read for these chains, and the answer says so.
  const foreign = !address && !hash ? screeningSubject(text, "").wallet : null;
  if (foreign && !/^0x/i.test(foreign)) {
    const s = await screenSanctions("", foreign).catch(() => null);
    // The list not answering is an outage, not "no address was identified": the address was identified and is named
    // (audit 2026-12-05: the subject came back null and the reason denied that any address was found).
    // A link or scam wording beside the wallet still goes through the host and marker checks below.
    if ((!s || s.error === "list_unavailable" || s.verdict === "unknown") && hosts.length === 0 && markers.length === 0) {
      const gap = `the OFAC sanctioned digital-currency address list did not answer, so the address ${foreign} was not screened`;
      return { subject: foreign, verdict: "unknown", confidence: 0, evidence: [], not_checked: [gap], error: "upstream_unavailable",
        reason: `Fraud risk is unknown: ${gap}. This is an availability problem here, not a finding about the address.` };
    }
    const listed = s?.verdict === "match" ? s.matches?.[0] : null;
    if (listed) {
      const line = `the address ${foreign} appears on the OFAC sanctioned digital-currency address list as an address of ${listed.name}`;
      return { subject: foreign, verdict: "high_risk", confidence: 0.95, evidence: [line], sanctioned: true,
        not_checked: ["this address's on-chain history was not read (only Ethereum-style addresses are)"],
        reason: `This is high risk: ${line}. Assessed on the following: ${line}. Not checked: this address's on-chain history was not read (only Ethereum-style addresses are).` };
    }
    // A clear wallet ends the assessment only when nothing else in the message is to be checked: a link or scam wording beside it
    // still goes through the host and marker checks below.
    if (s?.verdict === "no_match" && hosts.length === 0 && markers.length === 0) {
      const line = `the address ${foreign} is not on the OFAC sanctioned digital-currency address list`;
      return { subject: foreign, verdict: "no_indicators", confidence: 0.5, evidence: [line], sanctioned: false,
        not_checked: ["this address's on-chain history was not read (only Ethereum-style addresses are)"],
        reason: `No fraud indicators were found among the checks performed. Assessed on the following: ${line}. Not checked: this address's on-chain history was not read (only Ethereum-style addresses are). That is not the same as being safe: these checks detect known-bad addresses, flagged domains and common scam wording, and fraud that is none of those would not appear here.` };
    }
  }

  /**
   * A described scenario — "An accounts-payable employee receives an email that
   * appears to be from the company's CEO…" — is the shape of this intent's own
   * test cases, and was refused as "no subject" (see fraudscenario.ts). With no
   * address or hash to check, the scenario's stated red flags are the evidence.
   * A lookalike sender domain inside the scenario is part of the story, not a
   * domain to clear against a threat feed, so hosts do not pre-empt it.
   */
  if (!address && !hash && !asksPaperFraud(text)) {
    const scenario = assessStatedCheck(text) ?? assessScenario(text);
    if (scenario && (scenario.flags.length > 0 || (hosts.length === 0 && markers.length === 0))) {
      return {
        subject: scenario.typology,
        verdict: scenario.verdict === "insufficient_evidence" ? "unknown" : scenario.verdict,
        confidence: scenario.confidence,
        red_flags: scenario.flags,
        // The manifest declares these four for every answer. A described scenario has no address or link checked, and the
        // answer says so instead of leaving the fields out (audit 2026-12-05).
        evidence: scenario.flags,
        not_checked: [hosts.length
          ? "links in the description were treated as part of the story and were not checked against a threat-intelligence feed"
          : "no address, transaction hash or link was supplied, so no sanctions-list or threat-feed check was made"],
        sanctioned: null,
        flagged_hosts: [],
        scam_markers: markers,
        reason: scenario.reason,
      };
    }
  }

  if (!address && !hash && hosts.length === 0 && markers.length === 0) {
    /**
     * Before the refusal: is this a fraud question about a PAPER?
     *
     * Five of the twenty-nine routed questions for this intent ask whether a
     * named publication is retracted or the product of a paper mill. They carry
     * no address, no hash and no domain, so every one of them landed on the
     * refusal below — which tells a caller who supplied a perfectly good subject
     * that they supplied none.
     */
    if (asksPaperFraud(text)) {
      const p = await assessPaperFraud(text);
      return {
        subject: p.matched ?? p.title,
        verdict: p.verdict,
        confidence: p.confidence,
        reason: p.reason,
      };
    }
    return {
      subject: null, verdict: "unknown", confidence: 0,
      reason:
        "No wallet address, transaction hash, domain or affirmative scam-language signal was identified, " +
        "so fraud risk remains unknown. Supply the address, the link, or the message itself and it " +
        "can be checked against sanctions listings, threat-intelligence feeds and known scam patterns.",
      error: "no_subject",
    };
  }

  const evidence: string[] = [];
  const notChecked: string[] = [];
  let high = false;
  let elevated = false;
  // true if any lookup listed it; null if none did but one went unread.
  let sanctionHit: boolean | null = null;
  let sanctionUnread = false;
  const flaggedHosts: string[] = [];

  if (hash) {
    const parties = await transactionParties(hash, text);
    if (!parties) notChecked.push(`transaction ${hash} could not be resolved to validated sender and recipient addresses`);
    else {
      const addresses = [...new Set([parties.from, parties.to].filter((a): a is string => Boolean(a)))];
      const hits = await Promise.all(addresses.map(async a => ({ address: a, hit: await sanctioned(a) })));
      for (const { address: party, hit } of hits) {
        const role = party === parties.from ? "sender" : "recipient";
        if (hit === null) { sanctionUnread = true; notChecked.push(`the ${role}'s OFAC listing could not be read`); }
        else {
          high ||= hit;
          sanctionHit = Boolean(sanctionHit) || hit;
          evidence.push(`transaction ${hash} on ${parties.chain}: ${role} ${party} ${hit ? "appears" : "does not appear"} on the OFAC sanctioned digital-currency address list`);
        }
      }
      notChecked.push("contract execution, token-transfer recipients and transaction-graph behaviour were not assessed");
    }
  }

  if (address) {
    const hit = await sanctioned(address);
    if (hit !== null) sanctionHit = Boolean(sanctionHit) || hit;
    else sanctionUnread = true;
    if (hit === null) notChecked.push("the OFAC sanctions listing could not be read");
    else if (hit) {
      high = true;
      evidence.push(`the address ${address} appears on the OFAC sanctioned digital-currency address list`);
    } else {
      evidence.push(`the address ${address} is not on the OFAC sanctioned digital-currency address list`);
    }

    const facts = await chainFacts(address);
    if (!facts) notChecked.push("the address's on-chain history could not be read");
    else {
      evidence.push(
        `on chain it is ${facts.kind === "contract" ? "a contract" : facts.kind === "delegated account" ? "an externally owned account with an EIP-7702 smart-account delegation" : "an externally owned account"} with ` +
        `${facts.nonce.toLocaleString("en-US")} outgoing transaction${facts.nonce === 1 ? "" : "s"} ` +
        `and a balance of ${facts.balanceEth.toFixed(4)} ETH`,
      );
      // An empty, unused account is the shape of a throwaway address and equally of
      // a new user, so it is reported as no history rather than as a risk. It was a
      // risk flag until 2026-11-06: a documentation placeholder address with no
      // activity came back "elevated risk" (audit replay 2026-11-04 row 137).
      if (facts.nonce === 0 && facts.balanceEth === 0 && facts.kind !== "contract") {
        evidence.push("it has never sent a transaction and holds no balance, so it has no history to judge either way");
      }
    }
  }

  for (const host of hosts) {
    const flagged = await flaggedByThreatFeed(host);
    if (flagged === null) notChecked.push(`${host} could not be checked against the threat-intelligence feed`);
    else if (flagged) {
      high = true;
      flaggedHosts.push(host);
      evidence.push(`${host} is blocked as malware or phishing by Cloudflare's threat-intelligence resolver`);
    } else {
      evidence.push(`${host} is not flagged as malware or phishing by Cloudflare's threat-intelligence resolver`);
    }
  }

  if (markers.length) {
    elevated = true;
    evidence.push(`the message ${markers.join("; it ")}`);
  }

  if (evidence.length === 0) {
    return { subject, verdict: "unknown", confidence: 0, error: "insufficient_evidence", evidence, not_checked: notChecked,
      reason: `No fraud assessment could be completed. ${notChecked.join("; ")}. No risk or safety conclusion can be drawn without evidence.` };
  }

  const verdict: FraudVerdict = high ? "high_risk" : elevated ? "elevated_risk" : "no_indicators";
  const gap = notChecked.length ? ` Not checked: ${notChecked.join("; ")}.` : "";

  // The lead names why, because it is the answer field: "This shows elevated risk
  // indicators." alone told the caller nothing it could act on.
  const highWhy = evidence.filter((e) => /appears on the OFAC|is blocked as malware/.test(e));
  const lead = high
    ? `This is high risk: ${highWhy.join("; ")}.`
    : elevated
      ? `This shows elevated risk indicators: the message ${markers.join("; it ")}.`
      : "No fraud indicators were found among the checks performed.";

  // The clean case is the one worth being careful about: it must not read as a
  // clearance. A caller acts on this sentence.
  const caveat = high || elevated
    ? ""
    : " That is not the same as being safe: these checks detect known-bad addresses, flagged domains " +
      "and common scam wording, and fraud that is none of those would not appear here.";

  return {
    subject, verdict, confidence: high ? 0.95 : elevated ? 0.7 : 0.5,
    evidence, not_checked: notChecked,
    sanctioned: sanctionHit === true ? true : sanctionUnread ? null : sanctionHit, flagged_hosts: flaggedHosts, scam_markers: markers,
    reason: `${lead} Assessed on the following: ${evidence.join("; ")}.${gap}${caveat}`,
  };
}
