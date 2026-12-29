/**
 * A matched organisation's entries on the lists that did not match. A list may print only a long name, and one word scores 0.85
 * against that, so a caller was told the list was read and carried nothing. Neither reader makes a match: both run only once one
 * list has the name asked. People are left out, since two of them can share a full name. Pure.
 */
import { GENERIC, MATCH, nameScore, WORD_LENGTH, WORD_PARTIES, type Match, type Subject } from "./sanctions";
import type { ListedParty, SanctionsLists } from "./sanctions-lists";
import { DESCRIPTORS, nameTokens } from "./sanctions-names";
import { wordIndexOf } from "./sanctions-words";

const sure = (m: Match): boolean => m.score >= MATCH && m.type !== "individual";

function entry(p: ListedParty, k: number, asked: string[], tokens: string[]): Match {
  return { list: p.list, id: p.id, name: p.name, matched_name: k === 0 ? p.name : p.aliases[k - 1]!, type: p.type, programs: p.programs,
    score: Number(nameScore(asked, tokens, true).toFixed(3)), dob_years: p.dob_years, dob_check: "not_given", nationalities: p.nationalities,
    listed_on: p.listed_on, url: p.url };
}

/** At most one entry for each list that `matches` leaves out: the first party with a name `fits` accepts. */
function besides(asked: string[], matches: Match[], lists: SanctionsLists, fits: (tokens: string[], p: ListedParty) => boolean): Match[] {
  const ix = wordIndexOf(lists);
  const out: Match[] = [];
  lists.parties.forEach((p, i) => {
    if (p.type === "individual" || matches.some((m) => m.list === p.list) || out.some((m) => m.list === p.list)) return;
    const k = ix.names[i]!.findIndex((t) => t.length >= 2 && asked.every((w) => t.includes(w)) && fits(t, p));
    if (k >= 0) out.push(entry(p, k, asked, ix.names[i]![k]!));
  });
  return out;
}

/**
 * The same party: one of the entry's names is, word for word, another name of the entry that matched, and holds every word asked.
 * Two words at least, one of them telling: a shared "Trading Group" is no identity.
 */
export function sharedNames(subject: Subject, matches: Match[], lists: SanctionsLists): Match[] {
  const asked = nameTokens(subject.name);
  const found = matches.filter(sure);
  if (!asked.length || !found.length) return [];
  const ix = wordIndexOf(lists);
  const key = (type: string, t: string[]): string => `${type} ${[...t].sort().join(" ")}`;
  const known = new Set<string>();
  lists.parties.forEach((p, i) => { if (found.some((m) => m.list === p.list && m.id === p.id)) for (const t of ix.names[i]!) known.add(key(p.type, t)); });
  // A near spelling of another party on a list does not stand for this one.
  return besides(asked, matches.filter((m) => m.score >= MATCH), lists, (t, p) => t.some((w) => !DESCRIPTORS.has(w)) && known.has(key(p.type, t))).map((m) => ({ ...m, shared_name: true }));
}

/** A long word that is no trade word, no common English one and in no listed person's name. */
export const distinctive = (w: string, lists: SanctionsLists): boolean =>
  w.length >= WORD_LENGTH && !DESCRIPTORS.has(w) && !GENERIC.has(w) && !wordCounts(lists).personal.has(w);

/**
 * To review, never counted as a match: a listed organisation whose name is the one word asked and otherwise only words that many
 * parties carry ("Research Centre", "Bank"). The word is long, no person's name and in few entries, as in `wordHits`.
 */
export function longerNames(subject: Subject, matches: Match[], lists: SanctionsLists): Match[] {
  const asked = nameTokens(subject.name);
  const w = asked[0] ?? "";
  if (asked.length !== 1 || !distinctive(w, lists) || !matches.some((m) => sure(m) && m.type === "entity")) return [];
  const { parties } = wordCounts(lists);
  // One organisation is on several lists, so the count is of entries across all of them.
  if ((parties.get(w) ?? 0) > 2 * WORD_PARTIES) return [];
  return besides(asked, matches, lists, (t, p) => p.type === "entity" && t.every((x) => x === w || x.length <= 2 || DESCRIPTORS.has(x) || (parties.get(x) ?? 0) > WORD_PARTIES))
    .map((m) => ({ ...m, inside_longer_name: true }));
}

let counts: { lists: SanctionsLists; parties: Map<string, number>; personal: Set<string> } | null = null;
function wordCounts(lists: SanctionsLists): { parties: Map<string, number>; personal: Set<string> } {
  if (counts?.lists === lists) return counts;
  const ix = wordIndexOf(lists);
  const parties = new Map<string, number>();
  const personal = new Set<string>();
  lists.parties.forEach((p, i) => {
    for (const t of new Set(ix.names[i]!.flat())) {
      parties.set(t, (parties.get(t) ?? 0) + 1);
      if (p.type === "individual") personal.add(t);
    }
  });
  counts = { lists, parties, personal };
  return counts;
}
