/**
 * What a message's own headers say, when the caller pastes them: whether the
 * sender checks passed for the domain in From, which is what DMARC asks. The
 * results are the receiving server's, quoted by the caller, and are not re-run.
 * Pure.
 */
export interface MessageReport {
  from_domain: string | null;
  spf: string | null;
  spf_domain: string | null;
  spf_aligned: boolean | null;
  dkim: string | null;
  dkim_domain: string | null;
  dkim_aligned: boolean | null;
  /** A pass on an aligned domain. Null when the headers do not settle it. */
  passes_dmarc: boolean | null;
  anomalies: string[];
}

const SECOND_LEVEL = /^(?:co|com|net|org|gov|edu|ac|or|ne|go)$/;
/** The registrable domain by rule of thumb: two labels, or three under a two-letter country with co, com, ac and so on. */
export function organisational(domain: string): string {
  const l = domain.toLowerCase().replace(/\.$/, "").split(".");
  return l.slice(l.length >= 3 && l[l.length - 1]!.length === 2 && SECOND_LEVEL.test(l[l.length - 2]!) ? -3 : -2).join(".");
}

const header = (text: string, name: string): string | null =>
  new RegExp(`(?:^|\\n)\\s*${name}:[ \\t]*((?:.|\\n[ \\t])*?)(?=\\n[^ \\t]|$)`, "i").exec(text)?.[1]?.replace(/\s+/g, " ").trim() ?? null;
const domainIn = (v: string | null): string | null => {
  const all = [...(v ?? "").matchAll(/@([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)];
  return all.at(-1)?.[1]?.toLowerCase() ?? null; // the address follows a display name, which may hold an address of its own
};

export function readMessage(text: string, strict: { spf: boolean; dkim: boolean } = { spf: false, dkim: false }): MessageReport | null {
  const from = header(text, "From"), results = header(text, "Authentication-Results");
  if (!from && !results) return null;
  const from_domain = domainIn(from) ?? /header\.from=([a-z0-9.-]+)/i.exec(results ?? "")?.[1]?.toLowerCase() ?? null;
  const spf = /\bspf=(\w+)/i.exec(results ?? "")?.[1]?.toLowerCase() ?? null;
  const spf_domain = /smtp\.mailfrom=(?:[^\s;@]*@)?([a-z0-9.-]+)/i.exec(results ?? "")?.[1]?.toLowerCase() ?? domainIn(header(text, "Return-Path")) ?? null;
  const same = (d: string | null, exact: boolean): boolean | null => (d && from_domain ? (exact ? d === from_domain : organisational(d) === organisational(from_domain)) : null);
  // A message can carry several signatures: an aligned pass decides, whichever place it holds.
  const signatures = [...(results ?? "").matchAll(/\bdkim=(\w+)([^;]*)/gi)].map((m) => ({ result: m[1]!.toLowerCase(), domain: /header\.(?:d=|i=[^\s@]*@)([a-z0-9.-]+)/i.exec(m[2]!)?.[1]?.toLowerCase() ?? null }));
  const best = signatures.find((s) => s.result === "pass" && same(s.domain, strict.dkim)) ?? signatures[0] ?? null;
  const spf_aligned = same(spf_domain, strict.spf), dkim_aligned = same(best?.domain ?? null, strict.dkim);
  const passed = (spf === "pass" && spf_aligned === true) || (best?.result === "pass" && dkim_aligned === true);
  const settled = from_domain !== null && spf !== null && best !== null && (spf !== "pass" || spf_aligned !== null) && (best.result !== "pass" || dkim_aligned !== null);
  const anomalies: string[] = [];
  const shown = /^"?([^"<]*)"?\s*</.exec(from ?? "")?.[1] ?? "";
  const named = domainIn(shown.includes("@") ? shown : null);
  if (named && from_domain && organisational(named) !== organisational(from_domain)) anomalies.push(`the display name shows ${named} but the address is at ${from_domain}`);
  const reply = domainIn(header(text, "Reply-To"));
  if (reply && from_domain && organisational(reply) !== organisational(from_domain)) anomalies.push(`replies go to ${reply}, not ${from_domain}`);
  if (spf === "pass" && spf_aligned === false) anomalies.push(`SPF passed for ${spf_domain}, which is not the From domain`);
  if (best?.result === "pass" && dkim_aligned === false) anomalies.push(`the DKIM signature is ${best.domain}'s, not the From domain's`);
  if (spf && spf !== "pass") anomalies.push(`SPF result was ${spf}`);
  if (best && best.result !== "pass") anomalies.push(`DKIM result was ${best.result}`);
  return { from_domain, spf, spf_domain, spf_aligned, dkim: best?.result ?? null, dkim_domain: best?.domain ?? null, dkim_aligned, passes_dmarc: passed ? true : settled ? false : null, anomalies };
}
