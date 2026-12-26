/** The findings a triage question lists, and what it says about each one's asset. Pure. */
export interface Finding { cve_id: string; exposed: boolean | null; critical: boolean }

const ID = /\bCVE-\d{4}-\d{4,}\b/gi;
const INTERNAL = /\b(?:not\s+(?:internet|public(?:ly)?)[\s-]?(?:facing|exposed|accessible)|internal(?:[\s-]only)?|air[\s-]?gapped|isolated|intranet|behind\s+(?:a\s+|the\s+)?(?:vpn|firewall)|not\s+exposed|unexposed)\b/i;
const EXPOSED = /\b(?:internet|public(?:ly)?|external(?:ly)?)[\s-]?(?:facing|exposed|accessible|reachable)|\bpublic\s+(?:web|api|server|site)|\bexposed\s+to\s+the\s+internet|\bon\s+the\s+(?:public\s+)?internet\b|\bDMZ\b|\bedge\s+(?:device|gateway|server)/i;
const CRITICAL = /\b(?:payments?|production|prod|domain controller|crown[\s-]jewel|business[\s-]critical|mission[\s-]critical|critical\s+(?:asset|system|server|service)|customer data)\b/i;

/** Exposed, internal, or not said. A denial ("not internet-facing") is read before the phrase inside it. Pure. */
export function exposureOf(text: string): boolean | null {
  return INTERNAL.test(text) ? false : EXPOSED.test(text) ? true : null;
}

/** The caller's own word for the whole list: true/yes/public or false/no/internal. Pure. */
export function exposureParam(value: string): boolean | null {
  const v = value.trim().toLowerCase();
  if (/^(?:true|yes|y|1|public|exposed|internet|external)$/.test(v)) return true;
  if (/^(?:false|no|n|0|internal|private|not[\s-]exposed)$/.test(v)) return false;
  return exposureOf(v);
}

/**
 * Each distinct CVE once, in the order listed. Words after an id and before the next belong to that id when at least two
 * ids carry such words, or when they sit in brackets straight after it; otherwise one statement covers the list
 * ("rank CVE-1 and CVE-2 on an internet-facing payments server"). Pure.
 */
export function findings(text: string, exposedParam = ""): Finding[] {
  const marks = [...text.matchAll(ID)].map((m) => ({ id: m[0].toUpperCase(), start: m.index, end: m.index + m[0].length }));
  const own = marks.map((m, i) => {
    const after = text.slice(m.end, marks[i + 1]?.start ?? text.length);
    return { words: after.split(/[;\n]|\.\s/)[0]!, bracketed: /^\s*[([]([^)\]]*)[)\]]/.exec(after)?.[1] ?? "" };
  });
  const says = (w: string): boolean => exposureOf(w) !== null || CRITICAL.test(w);
  const separate = own.filter((o) => says(o.words)).length > 1 || own.some((o) => says(o.bracketed));
  const whole = exposureParam(exposedParam);
  const shared = separate ? text.slice(0, marks[0]?.start ?? 0) : text;
  const seen = new Set<string>();
  const out: Finding[] = [];
  marks.forEach((m, i) => {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    const mine = separate ? own[i]!.words : "";
    out.push({ cve_id: m.id, exposed: exposureOf(mine) ?? whole ?? exposureOf(shared), critical: CRITICAL.test(mine) || CRITICAL.test(shared) });
  });
  return out;
}
