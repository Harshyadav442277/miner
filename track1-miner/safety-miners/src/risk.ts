/** BLOCKCHAIN_ADDRESS_RISK: how risky is it to deal with this address? Lists first, then what the chain shows about its age and nature. */
import { type Address } from "viem";
import { type Chain } from "./chains.js";
import { FREEZE_NOTE, activity, ensName, listings, mildFreeze, proxyOf, shape } from "./profile.js";
import type { Level } from "./signing.js";
import { amount, list } from "./text.js";

const round = (n: number): number => Math.round(n * 100) / 100;
const gradeOf = (score: number): Level => (score >= 0.9 ? "critical" : score >= 0.6 ? "high" : score >= 0.3 ? "medium" : "low");

export interface Facts {
  flags: Array<{ severity: "critical" | "high"; text: string }>; unread: string[]; label: string | null; kind: "contract" | "wallet" | "delegated wallet"; delegateFlagged: boolean; /** Only an issuer's freeze, and on a contract. */ mild?: boolean;
  sent: number; balance: bigint; sentAgo: { days: number; sent: number } | null; upgradeable: boolean | null; name: string | null;
}
/** The grade from the facts. Each point added is one of the signals returned, so the score can be checked by hand. Pure. */
export function grade(f: Facts, chain: Chain): { score: number; level: Level; signals: string[] } {
  const signals = f.flags.map((x) => x.text);
  let score = f.mild ? 0.5 : f.flags.some((x) => x.severity === "critical") ? 0.97 : f.flags.length ? 0.85 : f.label ? 0.05 : 0.1;
  const add = (points: number, text: string): void => { if (!f.flags.length) score += points; signals.push(text); };
  if (f.mild) signals.push(FREEZE_NOTE);
  if (f.label) signals.push(`it is ${f.label}`);
  if (f.kind === "contract") {
    if (!f.label) add(0.2, "it is a contract this service cannot name, so what its code does is not vouched for");
    if (f.upgradeable) add(f.label ? 0 : 0.1, "its code can be replaced by whoever controls it");
  } else {
    if (f.kind === "delegated wallet") add(f.delegateFlagged ? 0.6 : 0.1, f.delegateFlagged ? "the wallet runs code from a flagged address (EIP-7702)" : "the wallet runs a contract's code (EIP-7702), so that code can act for it");
    if (f.sent === 0 && f.balance === 0n) add(0.3, `it has never sent a transaction and holds no ${chain.native} on ${chain.label}: nothing on chain vouches for it`);
    else if (f.sent === 0) add(0.25, `it has never sent a transaction on ${chain.label}`);
    else if (f.sentAgo && f.sentAgo.sent === 0) add(0.2, `its first transaction on ${chain.label} is less than ${f.sentAgo.days} days old`);
    else if (f.sentAgo) signals.push(`it was already sending transactions ${f.sentAgo.days} days ago (${f.sentAgo.sent.toLocaleString("en-US")} by then, ${f.sent.toLocaleString("en-US")} now)`);
    else signals.push(`it has sent ${f.sent.toLocaleString("en-US")} transactions`);
  }
  if (f.name) signals.push(`its ENS name is ${f.name}`);
  if (f.unread.length) add(0.2, `${list(f.unread)} did not answer, so ${f.unread.length > 1 ? "those were" : "that was"} not checked`);
  if (!f.flags.length) signals.push("no list checked names it");
  score = round(Math.min(score, 0.99));
  return { score, level: gradeOf(score), signals };
}

export async function addressRisk(address: Address, chain: Chain): Promise<Record<string, unknown>> {
  const [l, s, act, name] = await Promise.all([listings(chain, address), shape(chain, address), activity(chain, address), ensName(address)]);
  const [proxy, delegate] = await Promise.all([s.kind === "contract" ? proxyOf(chain, address, s.code) : null, s.delegate ? listings(chain, s.delegate) : null]);
  const g = grade({ flags: l.flags, unread: l.unread, label: l.label, kind: s.kind, delegateFlagged: !!delegate?.flags.length, mild: mildFreeze(l.flags, s.kind), sent: act.sent, balance: act.balance, sentAgo: act.sentAgo, upgradeable: proxy ? proxy.upgradeable : null, name }, chain);
  const word = { critical: "Critical risk, do not deal with this address", high: "High risk", medium: "Medium risk", low: "Low risk" }[g.level];
  const summary = l.flags.length
    ? `${word}: ${list(l.flags.slice(0, 3).map((f) => f.text))}${mildFreeze(l.flags, s.kind) ? `; ${FREEZE_NOTE}` : ""}.`
    : `${word}: no sanctions list, issuer freeze list, mixer list or scam report checked names ${l.label ? `${l.label} (${address})` : address}; ${g.signals.filter((x) => x !== "no list checked names it").slice(0, 2).join("; ")}.`;
  return {
    answer: summary, risk_level: g.level.toUpperCase(), risk_score: g.score, signals: g.signals, summary,
    address, address_type: s.kind, known_as: l.label, ens_name: name, transactions_sent: s.kind === "contract" ? null : act.sent, balance: `${amount(act.balance, 18)} ${chain.native}`,
    proxy: proxy ? { kind: proxy.kind, implementation: proxy.implementation, upgradeable: proxy.upgradeable } : null, delegate: s.delegate,
    lists_checked: l.checked, lists_not_read: l.unread, evidence: l.flags.map((f) => ({ finding: f.text, source: f.source })),
    limits: "Dealings with flagged addresses are not traced, and a clean result means no list read here names it, not that it is safe.",
  };
}
