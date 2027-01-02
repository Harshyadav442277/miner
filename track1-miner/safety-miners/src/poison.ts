/** ADDRESS_POISONING_DETECTION: is this the address you mean, or a look-alike planted to be copied from your history? */
import { getAddress, pad, type Address, type Hex } from "viem";
import { tokenByAddress, type Chain } from "./chains.js";
import { ensAddress } from "./profile.js";
import { rpc, type SimLog } from "./rpc.js";
import { BadInput, addressesIn, amount, badChecksum, ensNameIn, list, same, truncatedIn } from "./text.js";

const TRANSFER: Hex = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
/** Wallets and explorers show about four characters at each end; three at each end is already 1 in 16 million by chance. */
const ENDS = 3;

/** Characters two addresses share at the start and at the end, after 0x. Pure. */
export function shared(x: string, y: string): { head: number; tail: number } {
  const a = x.slice(2).toLowerCase(), b = y.slice(2).toLowerCase();
  let head = 0, tail = 0;
  while (head < 40 && a[head] === b[head]) head++;
  while (tail < 40 - head && a[39 - tail] === b[39 - tail]) tail++;
  return { head, tail };
}
export const lookalike = (x: string, y: string): boolean => { const s = shared(x, y); return !same(x, y) && s.head >= ENDS && s.tail >= ENDS; };
const odds = (n: number): string => { const p = 16 ** n; return p >= 1e12 ? `1 in ${(p / 1e12).toLocaleString("en-US", { maximumFractionDigits: 0 })} trillion` : p >= 1e9 ? `1 in ${(p / 1e9).toFixed(0)} billion` : `1 in ${(p / 1e6).toFixed(0)} million`; };

export interface Contact { address: Address; real: number; zero: number; unknownToken: number; sentTo: number; example: string | null }
/** What a wallet's transfers say about each address it met. Only a real amount of a listed token sent by the wallet itself vouches for an address: anyone can send a wallet something. A zero-value transfer, or one of an unknown token, is how look-alikes are planted. Pure. */
export function contactsIn(logs: SimLog[], wallet: string, chain: Chain): Map<string, Contact> {
  const out = new Map<string, Contact>();
  for (const l of logs as Array<SimLog & { transactionHash?: string }>) {
    if (l.topics.length !== 3 || l.data.length < 66) continue;
    const from = getAddress(`0x${l.topics[1]!.slice(26)}`), to = getAddress(`0x${l.topics[2]!.slice(26)}`), other = same(from, wallet) ? to : from;
    if (same(other, wallet)) continue;
    const c = out.get(other.toLowerCase()) ?? { address: other, real: 0, zero: 0, unknownToken: 0, sentTo: 0, example: null };
    const value = BigInt(l.data.slice(0, 66)), token = tokenByAddress(chain, l.address);
    if (value === 0n) { c.zero++; c.example ??= `zero-value transfer in ${l.transactionHash ?? "a transaction"}`; }
    else if (!token) { c.unknownToken++; }
    else if (value <= 10n ** BigInt(Math.max(0, token.decimals - (/ETH|BTC|BNB|POL/.test(token.symbol) ? 4 : 1)))) { c.zero++; c.example ??= `dust of ${amount(value, token.decimals)} ${token.symbol} in ${l.transactionHash ?? "a transaction"}`; }
    else { c.real++; if (same(from, wallet)) c.sentTo++; }
    out.set(other.toLowerCase(), c);
  }
  return out;
}

const WINDOWS = 5;
/** The wallet's token transfers over the last blocks the public node will search; null on networks where no node offers that. */
async function history(wallet: Address, chain: Chain): Promise<{ contacts: Map<string, Contact>; days: number; complete: boolean } | null> {
  if (!chain.logs) return null;
  const { url, span } = chain.logs, head = Number(await rpc<Hex>([...chain.rpcs, url], "eth_blockNumber", []));
  const topic = pad(wallet.toLowerCase() as Hex, { size: 32 }), hex = (n: number): Hex => `0x${n.toString(16)}`;
  const jobs = Array.from({ length: WINDOWS }, (_, i) => [[TRANSFER, topic], [TRANSFER, null, topic]].map((topics) =>
    rpc<SimLog[]>([url], "eth_getLogs", [{ fromBlock: hex(head - (i + 1) * span + 1), toBlock: hex(head - i * span), topics }], 5_500).catch(() => null))).flat();
  const read = await Promise.all(jobs);
  if (read.every((r) => r === null)) return null;
  return { contacts: contactsIn(read.flatMap((r) => r ?? []), wallet, chain), days: (WINDOWS * span * chain.blockSeconds) / 86_400, complete: read.every((r) => r !== null) };
}

export async function poisoning(input: { address: string; intended: string; wallet: string; text: string }, chain: Chain): Promise<Record<string, unknown>> {
  const all = addressesIn(input.text), typed = input.address.match(/0x[0-9a-fA-F]{40}(?![0-9a-zA-Z])/)?.[0];
  const wallet = addressesIn(input.wallet)[0] ?? (ensNameIn(input.wallet) ? (await ensAddress(ensNameIn(input.wallet)!, chain))?.address : undefined) ?? null;
  const address = addressesIn(input.address)[0] ?? all.find((x) => !wallet || !same(x, wallet)) ?? null, cut = address ? null : truncatedIn(input.address) ?? truncatedIn(input.text);
  let intended = addressesIn(input.intended)[0] ?? null, intendedCut = intended ? null : truncatedIn(input.intended), intendedName: string | null = null;
  if (!intended && !intendedCut && ensNameIn(input.intended)) { intendedName = ensNameIn(input.intended); intended = (await ensAddress(intendedName!, chain))?.address ?? null; if (!intended) throw new BadInput(`${intendedName} has no address record to compare with`); }
  if (!intended && !intendedCut && address) { const rest = all.filter((x) => !same(x, address) && (!wallet || !same(x, wallet))); if (rest.length === 1) intended = rest[0]!; else if (truncatedIn(input.text)) intendedCut = truncatedIn(input.text); }
  if (!address && !cut) throw new BadInput("give the full address to check");
  if (!intended && !intendedCut && !wallet) throw new BadInput("give the address it should be (intended_address), or the wallet whose history to search");

  const past = wallet && !(address && intended && same(address, intended)) ? await history(wallet, chain).catch(() => null) : null;
  const signals: string[] = [], where = past ? `the wallet's token transfers of about the last ${past.days < 2 ? `${Math.round(past.days * 24)} hours` : `${Math.round(past.days)} days`}${past.complete ? "" : " (some of them could not be read)"}` : null;
  const notes: string[] = [];
  if (wallet && !past && !(address && intended && same(address, intended))) notes.push(`no public node would search this wallet's history on ${chain.label}, so only the addresses themselves were compared`);
  if (typed && badChecksum(typed)) signals.push("its capital letters do not fit its checksum, so it was altered or mistyped");

  const done = (poisoned: boolean | null, matched: Address | null, summary: string): Record<string, unknown> => ({
    answer: summary, poisoned, matched_address: matched, signals, summary, address: address ?? `0x${cut!.head}…${cut!.tail}`, intended_address: intended ?? (intendedCut ? `0x${intendedCut.head}…${intendedCut.tail}` : null), wallet,
    history_searched: where, notes, rule: `Look-alike: a different address sharing at least ${ENDS} characters at the start and ${ENDS} at the end. All 40 characters are compared.`,
  });

  if (!address) {
    // Only the ends of the address are known. They can rule an address out, and can never rule one in.
    const fits = (x: string): boolean => x.slice(2).toLowerCase().startsWith(cut!.head) && x.toLowerCase().endsWith(cut!.tail);
    const found: Contact[] = past ? [...past.contacts.values()].filter((c) => fits(c.address)) : [];
    if (found.length > 1) { signals.push(...found.map((c) => `${c.address}: ${c.real} real transfers, ${c.zero} zero-value or dust`)); return done(true, found.sort((x, y) => y.sentTo - x.sentTo || y.real - x.real)[0]!.address, `Yes, poisoned: ${found.length} different addresses in the wallet's history look like 0x${cut!.head}…${cut!.tail}. Compare all 40 characters before you pay.`); }
    if (intended && !fits(intended)) return done(false, null, `0x${cut!.head}…${cut!.tail} does not fit ${intended} even at the ends, so it is a different address and not a look-alike of it. Do not use it in its place.`);
    return done(null, intended, `Cannot tell: 0x${cut!.head}…${cut!.tail} shows only the ends, and a planted look-alike has the same ends${intended ? ` as ${intended}` : ""}. Open the full address and compare all 40 characters.`);
  }
  const here = past?.contacts.get(address.toLowerCase());
  const planted = (c: Contact | undefined): void => { if (c?.zero && !c.real) signals.push(`it reached the wallet's history only through ${c.zero} zero-value or dust transfer${c.zero > 1 ? "s" : ""} (${c.example})`); else if (c?.real) signals.push(`the wallet has ${c.real} real transfer${c.real > 1 ? "s" : ""} with it${c.sentTo ? `, ${c.sentTo} sent to it` : ""}`); };

  if (intended) {
    if (same(address, intended)) { planted(here); return done(false, intended, `No: ${address} is exactly ${intendedName ? `${intendedName}'s address` : "the intended address"}, all 40 characters match. It is not a look-alike.`); }
    const s = shared(address, intended), first = s.head + 1;
    planted(here);
    if (lookalike(address, intended)) {
      signals.unshift(`same first ${s.head} and last ${s.tail} characters, different in between (first difference at character ${first} after 0x)`, `the chance of two unrelated addresses matching that closely is about ${odds(s.head + s.tail)}`);
      return done(true, intended, `Yes, poisoned: ${address} imitates ${intended}. They share the first ${s.head} and last ${s.tail} characters but are different addresses. Do not send to it.`);
    }
    signals.unshift(`they share ${s.head} characters at the start and ${s.tail} at the end`);
    return done(false, null, `Not a look-alike, but not the same address either: ${address} differs from ${intended} from character ${first} after 0x. Do not pay it in place of the intended one.`);
  }
  if (intendedCut) {
    const fits = address.slice(2).toLowerCase().startsWith(intendedCut.head) && address.toLowerCase().endsWith(intendedCut.tail);
    return fits ? done(null, null, `Cannot tell: ${address} fits 0x${intendedCut.head}…${intendedCut.tail} at both ends, and so would a planted look-alike. Compare it with the full address you meant.`)
      : done(false, null, `${address} does not fit 0x${intendedCut.head}…${intendedCut.tail} at the ends, so it is a different address and not a look-alike of it. Do not use it in its place.`);
  }
  if (!past) return done(null, null, `Cannot tell: the history of ${wallet} on ${chain.label} could not be searched here. Give the address you meant (intended_address) for an exact comparison.`);
  const twins = [...past.contacts.values()].filter((c) => lookalike(c.address, address)).sort((x, y) => y.sentTo - x.sentTo || y.real - x.real);
  const genuine = twins.find((t) => t.sentTo > 0);
  planted(here);
  if (genuine && !(here && here.sentTo > genuine.sentTo)) { const s = shared(genuine.address, address); signals.unshift(`the wallet itself paid ${genuine.address} (${genuine.sentTo} time${genuine.sentTo > 1 ? "s" : ""}), which has the same first ${s.head} and last ${s.tail} characters`); return done(true, genuine.address, `Yes, poisoned: ${address} imitates ${genuine.address}, which the wallet itself has paid. Do not send to it.`); }
  if (twins.length) { signals.unshift(`look-alikes of it are in the history: ${list(twins.slice(0, 3).map((t) => t.address))}`); return done(here?.sentTo ? false : null, null, here?.sentTo ? `No: ${address} is the one the wallet itself has paid, but ${twins.length} look-alike${twins.length > 1 ? "s were" : " was"} planted beside it. Copy it from a trusted record, not from the history.` : `Suspicious: ${address} and ${twins[0]!.address} look alike and the wallet has paid neither in ${where}. Compare with the address you meant.`); }
  if (here && here.zero && !here.real) return done(null, null, `Suspicious: ${address} appears in the wallet's history only through zero-value or dust transfers, which is how look-alikes are planted. Compare it with the address you meant.`);
  if (here?.real && !here.sentTo) return done(null, null, `Not confirmed: ${address} has sent the wallet funds, but the wallet has never paid it in ${where}. Receiving something from an address does not make it the one you meant; compare all 40 characters.`);
  return done(here?.sentTo ? false : null, null, here?.sentTo ? `No look-alike of ${address} is in ${where}, and the wallet itself has paid it.` : `No sign of poisoning, but not confirmed: ${address} does not appear in ${where}. Compare it with the full address you meant.`);
}
