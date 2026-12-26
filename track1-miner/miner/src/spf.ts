/**
 * SPF as a receiver evaluates it (RFC 7208), short of testing one sender: which
 * record applies, how many DNS lookups its whole tree costs, and what it says
 * about everyone else. The ten-lookup limit is where working records break: past
 * it a receiver returns permerror and the record protects nothing.
 */
import type { Lookup } from "./mail-dns";

export type Ask = (name: string) => Promise<Lookup | null>;

export interface SpfReport {
  record: string | null;
  /** valid; none; permerror (the record is broken); unknown (a lookup in the tree failed). */
  status: "valid" | "none" | "permerror" | "unknown";
  /** What the record says about unlisted senders: fail, softfail, neutral, pass, or null when it ends without `all`. */
  all: "fail" | "softfail" | "neutral" | "pass" | null;
  dns_lookups: number | null;
  includes: string[];
  problem: string | null;
}

const QUALIFIER = { "-": "fail", "~": "softfail", "?": "neutral", "+": "pass" } as const;
const MAX_LOOKUPS = 10;
/** Records read for one domain; a tree this wide is far past the limit already. */
const MAX_READS = 30;

export const spfRecords = (txt: string[]): string[] => txt.filter((t) => /^v=spf1(?:\s|$)/i.test(t.trim()));

interface Terms { all: SpfReport["all"]; follow: string[]; own: number; redirect: string | null; bad: string | null }

/** One record's terms. `own` counts a, mx, ptr and exists; includes and a redirect are followed. Pure. */
export function spfTerms(record: string): Terms {
  const t: Terms = { all: null, follow: [], own: 0, redirect: null, bad: null };
  for (const raw of record.trim().split(/\s+/).slice(1)) {
    const m = /^([-~?+]?)([a-z0-9]+)(?:([:=/])(.*))?$/i.exec(raw);
    if (!m) { t.bad ??= raw; continue; }
    const name = m[2]!.toLowerCase();
    if (m[3] === "=") { if (name === "redirect") t.redirect = m[4]!; continue; } // other modifiers are ignored, as the RFC asks
    if (name === "all") { t.all = QUALIFIER[(m[1] || "+") as keyof typeof QUALIFIER]; break; } // nothing after `all` is tested
    if (name === "include") { if (m[4]) t.follow.push(m[4]); else t.bad ??= raw; }
    else if (["a", "mx", "ptr", "exists"].includes(name)) t.own++;
    else if (name !== "ip4" && name !== "ip6") t.bad ??= raw;
  }
  if (t.all !== null) t.redirect = null; // a redirect is ignored beside `all`
  return t;
}

export async function evaluateSpf(txt: string[], ask: Ask): Promise<SpfReport> {
  const mine = spfRecords(txt);
  const base = { record: mine[0] ?? null, all: null, dns_lookups: null, includes: [] as string[] };
  if (!mine.length) return { ...base, status: "none", problem: null };
  if (mine.length > 1) return { ...base, status: "permerror", problem: `it publishes ${mine.length} SPF records, and a receiver must then reject them all as an error` };

  let lookups = 0, reads = 0;
  const includes: string[] = [];
  const state: { problem: string | null; unread: string | null } = { problem: null, unread: null };
  const walk = async (record: string, path: string[]): Promise<SpfReport["all"]> => {
    const t = spfTerms(record);
    if (t.bad) state.problem ??= `the term "${t.bad.slice(0, 40)}" is not valid SPF`;
    const next = [...t.follow, ...(t.redirect ? [t.redirect] : [])];
    lookups += t.own + next.length;
    let redirected: SpfReport["all"] = null;
    await Promise.all(next.map(async (raw) => {
      const name = raw.toLowerCase().replace(/\.$/, "");
      if (path.length === 1) includes.push(name);
      if (name.includes("%")) return; // a macro depends on the sender, so its record cannot be read here
      if (path.includes(name)) { state.problem ??= `its includes loop back to ${name}`; return; }
      if (++reads > MAX_READS) return;
      const found = await ask(name);
      if (!found) { state.unread ??= name; return; }
      const child = spfRecords(found.records);
      if (child.length !== 1) { state.problem ??= `it includes ${name}, which publishes ${child.length ? "several SPF records" : "no SPF record"}`; return; }
      const inner = await walk(child[0]!, [...path, name]);
      if (raw === t.redirect) redirected = inner;
    }));
    return t.all ?? redirected;
  };
  const all = await walk(mine[0]!, ["."]);
  if (lookups > MAX_LOOKUPS) state.problem ??= `it needs ${lookups}${reads > MAX_READS ? " or more" : ""} DNS lookups and the limit is ${MAX_LOOKUPS}`;
  // An unread branch can only add lookups, so a problem already found stands.
  const status = state.problem ? "permerror" : state.unread ? "unknown" : "valid";
  return { ...base, status, all, dns_lookups: state.unread ? null : lookups, includes, problem: state.problem ?? (state.unread ? `the record of ${state.unread} could not be read` : null) };
}
