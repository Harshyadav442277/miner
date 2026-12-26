/**
 * "Has doi:10.1016/S0140-6736(20)31180-6 been retracted or corrected?" was answered with five other papers
 * (2026-12-26). Crossref holds the publisher's own update notices on the DOI, so they are read and dated.
 */
export interface Notice { type: string; date: string | null; doi: string | null }

export function retractionAsk(question: string): string | null {
  if (!/\b(?:retract(?:ed|ion)?|correct(?:ed|ion)|withdrawn|expression of concern)\b/i.test(question)) return null;
  const doi = question.match(/\b10\.\d{4,9}\/[^\s"'<>,;]+/)?.[0].replace(/\.+$/, "") ?? null;
  // A bracket that closes the sentence around the DOI is not part of it; "(20)" inside one is.
  return doi && doi.endsWith(")") && doi.split("(").length < doi.split(")").length ? doi.slice(0, -1) : doi;
}

interface Update { type?: string; DOI?: string; source?: string; updated?: { "date-parts"?: number[][] } }

export function notices(updates: Update[]): Notice[] {
  // A publisher's own notice can carry the article's date: the Lancet paper retracted on 5 June 2020 has one dated 22 May, the
  // day it appeared. Where Retraction Watch dates the same kind of notice, its date is used.
  const checked = new Set(updates.filter((u) => u.source === "retraction-watch").map((u) => u.type));
  const out = updates.filter((u) => u.source === "retraction-watch" || !checked.has(u.type)).map((u) => ({
    type: String(u.type ?? "update").replace(/_/g, " "),
    date: u.updated?.["date-parts"]?.[0]?.map((n) => String(n).padStart(2, "0")).join("-") ?? null,
    doi: u.DOI ?? null,
  }));
  return out.filter((n, i) => out.findIndex((m) => m.type === n.type && m.date === n.date) === i)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

export async function readNotices(doi: string, ms: number): Promise<{ title: string; year: number | null; notices: Notice[] } | null> {
  try {
    const r = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
      headers: { accept: "application/json", "user-agent": "livecert-miner/1.0 (+https://miner-wine.vercel.app)" },
      signal: AbortSignal.timeout(ms),
    });
    if (!r.ok) return null;
    const m = ((await r.json()) as { message?: { title?: string[]; issued?: { "date-parts"?: number[][] }; "updated-by"?: Update[] } }).message;
    const title = m?.title?.[0];
    return title ? { title, year: m?.issued?.["date-parts"]?.[0]?.[0] ?? null, notices: notices(m?.["updated-by"] ?? []) } : null;
  } catch {
    return null;
  }
}

export function noticeSentence(doi: string, title: string, found: Notice[]): string {
  if (!found.length) {
    return `Crossref records no retraction, correction or other update notice for "${title}" (doi:${doi}). A notice the publisher has not deposited there would not show.`;
  }
  const gone = found.find((n) => /retract|withdraw|remov/.test(n.type));
  const list = found.map((n) => `${n.type}${n.date ? ` dated ${n.date}` : ""}`).join(", ");
  return `${gone ? "Yes, it has been retracted" : "It has not been retracted on this record, but it has an update notice"}: "${title}" (doi:${doi}). Notices Crossref records: ${list}.`;
}
