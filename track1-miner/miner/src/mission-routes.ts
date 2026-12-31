/**
 * Routes for the Season II mission intents (SEASON2_PLAN, "Add, in this order").
 *
 * Each one is a table entry rather than another block in handler.ts: the
 * handler reads the declared subject parameters and the question, caches a
 * successful answer, and sends it through the same envelope, watchdog and
 * in-flight sharing as every other route.
 */
import { lookupDns } from "./dns";
import { checkEmailSecurity } from "./email-security";
import { mineHashprice } from "./hashprice";
import { monitorFilings } from "./filings";
import { registryIntentFields, sanctionsIntentFields } from "./intent-fields";
import { auditContract, chat, generateText, reviewCode } from "./genai";
import { auditTarget, auditToken } from "./token-audit";
import { verifyOnchainMetric } from "./onchain-metric";
import { answerQuestion } from "./qa";
import { macroIndicators } from "./macro";
import { lookupRegistry } from "./registry";
import { screenSanctions } from "./sanctions";
import { findRoute } from "./swap-route";
import { verifyTokenSupply } from "./token-supply";
import { urlReputation } from "./urlsafe";
import { triageVulnerabilities } from "./vuln-triage";

export interface MissionAnswer { verdict?: string; confidence: number; reason: string; error?: string }

export interface MissionRoute {
  /** "A sanctions screening": the watchdog's sentence when the route runs out of time. */
  what: string;
  /** Declared parameters that name the subject; they key the cache with the question. */
  params: readonly string[];
  /** How long a good answer is reused, when a minute is too long for a value that moves with each block. */
  ttlMs?: number;
  /** `param(...names)` is the first of those parameters that carries a value, or "". */
  run: (question: string, param: (...names: string[]) => string) => Promise<MissionAnswer>;
}

const WALLET_ADDRESS = /^0x[0-9a-f]{40}$/i;
/** A wallet as compared: without a scheme such as "bitcoincash:" and without case. Pure. */
const bare = (w: string): string => w.trim().replace(/^[a-z]+:/i, "").toLowerCase();
const hit = (verdict: string): boolean => verdict === "match" || verdict === "possible_match";
const SEVERITY: Record<string, number> = { no_match: 0, unknown: 1, possible_match: 2, match: 3 };

/** A 0x word, sent or written, that is no address. Only a word in the question may be a 64-digit transaction hash. Pure. */
export function malformedWallet(question: string, ...sent: string[]): string | null {
  const bad = (w: string): boolean => /^0x[0-9a-z]{4,}$/i.test(w) && !WALLET_ADDRESS.test(w);
  const written = String(question ?? "").slice(0, 2_000).match(/\b0x[0-9a-z]{4,}\b/gi) ?? [];
  return sent.find(bad) ?? written.find((w) => bad(w) && !/^0x[0-9a-f]{64}$/i.test(w)) ?? null;
}

export const MISSION_ROUTES: Record<string, MissionRoute> = {
  "/sanctions-screen": {
    what: "A sanctions screening",
    params: ["name", "wallet"],
    run: async (q, p) => {
      const name = p("name").trim(), wallet = p("wallet").trim();
      let r = await screenSanctions(q, name || wallet);
      let unread: string | null = null;
      // A wallet sent is screened with the question and alone, and the more serious result of all of them stands. Unless the
      // whole value is one address that was screened, nothing is cleared: a list of what junk looks like kept missing some.
      if (wallet) {
        const alone = await screenSanctions("", wallet);
        for (const s of [name ? await screenSanctions(q, wallet) : r, alone]) if (SEVERITY[s.verdict]! > SEVERITY[r.verdict]!) r = s;
        if (alone.subject_type !== "wallet" || bare(String(alone.subject ?? "")) !== bare(wallet)) unread = wallet;
      }
      // A malformed address read as a name answered "No match", which reads as a cleared wallet (2026-12-31). A hit stands.
      const bad = unread ?? malformedWallet(q, name, wallet);
      if (bad && !hit(r.verdict)) {
        return { verdict: "unknown", confidence: 0, error: "invalid_wallet",
          reason: `"${bad.slice(0, 60)}" was not recognised as a wallet address (an EVM one is 0x followed by 40 hexadecimal characters). It was not screened, so this request is not cleared.` };
      }
      return sanctionsIntentFields(r);
    },
  },
  "/company-registry": {
    what: "A company register lookup",
    params: ["company", "company_number", "lei", "jurisdiction"],
    run: (q, p) => lookupRegistry(q, p("company", "lei"), p("company_number"), p("jurisdiction")).then(registryIntentFields),
  },
  "/sec-filings": {
    what: "An SEC filing check",
    // `entity` and `period` are REGULATORY_FILING_MONITOR's own request names (GET /engine/v1/intents/<id>).
    params: ["company", "entity", "form", "period"],
    run: (q, p) => monitorFilings(q, p("company", "entity"), p("form"), new Date(), p("period")),
  },
  "/macro": {
    what: "A macroeconomic statistic lookup",
    params: ["indicator", "country", "year"],
    run: (q, p) => macroIndicators(q, p("indicator"), p("country"), p("year")),
  },
  "/url-reputation": {
    what: "A threat-list check",
    params: ["url"],
    run: (q, p) => urlReputation(q, p("url")),
  },
  "/answer": {
    what: "A cited answer",
    params: ["context"],
    run: (q, p) => answerQuestion(q, p("context")),
  },
  "/dns": {
    what: "A DNS lookup",
    params: ["domain", "name", "host", "type", "record_type"],
    run: (q, p) => lookupDns(q, p("domain", "name", "host"), p("type", "record_type")),
  },
  "/token-supply": {
    what: "A token supply read",
    params: ["token", "contract", "address", "chain", "block", "block_number"],
    run: (q, p) => verifyTokenSupply(q, p("token", "contract", "address"), p("chain"), p("block", "block_number")),
  },
  "/chat": {
    what: "A chat reply",
    params: ["message"],
    run: (q, p) => chat(q, p("message")),
  },
  "/code-review": {
    what: "A code review",
    params: ["code"],
    run: (q, p) => reviewCode(q, p("code")),
  },
  "/contract-audit": {
    what: "A smart-contract audit",
    params: ["contract", "code", "source", "solidity"],
    run: (q, p) => {
      const code = p("contract", "code", "source", "solidity");
      // A request that names a contract by address is read from its verified source (token-audit.ts).
      const target = !code && q.length <= 600 ? auditTarget(q) : null;
      return target ? auditToken(target) : auditContract(q, code);
    },
  },
  "/generate": {
    what: "The requested text",
    params: ["prompt"],
    run: (q, p) => generateText(q, p("prompt")),
  },
  "/onchain-metric": {
    what: "An on-chain metric read",
    params: ["chain", "block", "block_number", "address", "contract", "tx_hash", "metric"],
    run: (q, p) => verifyOnchainMetric(q, p("chain"), p("block", "block_number"), p("tx_hash", "contract", "address"), p("metric")),
  },
  "/hashprice": {
    what: "A Bitcoin hashprice calculation",
    params: ["block_height", "efficiency", "power_price"],
    run: (q, p) => mineHashprice(q, p("block_height", "height", "block"), p("efficiency"), p("power_price")),
  },
  "/swap-route": {
    what: "An execution route quote",
    params: ["pair", "from", "to", "amount", "chain"],
    ttlMs: 10_000, // a quote holds for the block it was read at
    run: (q, p) => findRoute(q, p("pair"), p("from", "sell"), p("to", "buy"), p("amount"), p("chain")),
  },
  "/vuln-triage": {
    what: "A vulnerability triage",
    params: ["cve_id", "exposure"],
    run: (q, p) => triageVulnerabilities(q, p("cve_id", "cve", "cves"), p("exposure")),
  },
  "/email-security": {
    what: "An email authentication check",
    params: ["domain", "record_type", "selector", "headers"],
    run: (q, p) => checkEmailSecurity(q, p("domain", "email", "host"), p("record_type", "type"), p("selector"), p("headers")),
  },
};
