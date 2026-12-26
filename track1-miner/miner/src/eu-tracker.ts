import { createHash } from "node:crypto";
import { looksComplete, years, type ListedParty, type SanctionsLists } from "./sanctions-lists";
import { distinct } from "./sanctions-uk-eu";

const ROOT = "https://data.europa.eu/apps/eusanctionstracker/datasets/";
const EU = "EU Financial Sanctions Consolidated List";
const WEEK = 7 * 86400_000;

// The Commission's tracker combines asset freezes and travel bans. Only financial
// entries belong here. A bad row rejects the snapshot instead of losing a name.
export function trackerParties(rows: unknown): ListedParty[] {
  if (!Array.isArray(rows)) throw Error("invalid tracker");
  const parties: ListedParty[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (row?.financialSanction === null && row.travelBan) continue;
    const id = row?.id;
    if (typeof id !== "string" || !id || seen.has(id) || !row.financialSanction?.title ||
        !["person", "enterprise"].includes(row.subjectType) || !Array.isArray(row.identity) ||
        typeof row.regime !== "string" || !row.regime) throw Error("invalid financial row");
    seen.add(id);
    const names = row.identity.map((n: { wholeName: string }) => n.wholeName.trim()).filter(Boolean);
    if (!names.length) throw Error("unnamed financial row");
    parties.push({
      list: EU, id, name: names[0], aliases: distinct(names[0], names.slice(1)),
      type: row.subjectType === "person" ? "individual" : "entity",
      programs: [row.regime], dob_years: years(String(row.origin?.birthDate ?? "")),
      nationalities: Array.isArray(row.nationality) ? row.nationality.filter((s: unknown) => typeof s === "string") : [],
      listed_on: /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : null,
      wallets: [], url: "https://data.europa.eu/apps/eusanctionstracker/",
    });
  }
  return parties;
}

export function verifiedTracker(body: Buffer, version: string, updated: string, now: number) {
  const age = now - Date.parse(updated);
  // Compare the exact file with the version supplied by the EU manifest.
  if (!Number.isFinite(age) || age < 0 || age > WEEK ||
      createHash("sha1").update(body).digest("hex") !== version) return null;
  const parties = trackerParties(JSON.parse(body.toString("utf8")));
  if (!looksComplete(EU, parties)) return null;
  return { parties, published: updated.slice(0, 10) };
}

export async function loadTracker() {
  try {
    const signal = AbortSignal.timeout(4000);
    const [manifest, data] = await Promise.all(["manifest.json", "subjects.json"].map(async path => {
      const r = await fetch(ROOT + path, { signal, redirect: "error" });
      if (!r.ok) throw Error("tracker unavailable");
      return Buffer.from(await r.arrayBuffer());
    }));
    const meta = JSON.parse(manifest!.toString("utf8"));
    return verifiedTracker(data!, meta.versions.subjects, meta.updated, Date.now());
  } catch { return null; }
}

export function addTracker(lists: SanctionsLists, eu: Awaited<ReturnType<typeof loadTracker>>): SanctionsLists {
  if (!eu || !lists.not_screened.includes(EU) || lists.editions.some(e => e.list === EU)) return lists;
  return { ...lists, parties: lists.parties.concat(eu.parties),
    editions: [...lists.editions, { list: EU, entries: eu.parties.length, published: eu.published,
      source: ROOT + "subjects.json" }],
    not_screened: lists.not_screened.filter(l => l !== EU) };
}
