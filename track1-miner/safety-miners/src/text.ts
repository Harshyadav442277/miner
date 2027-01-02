/** Reading addresses, amounts and names out of what a caller wrote, and writing them back. */
import { formatUnits, getAddress, parseUnits, type Address } from "viem";
import { normalize } from "viem/ens";

export class BadInput extends Error {}
/** The request holds more than one action. Reading only one of them would leave the others unseen. */
export class Several extends BadInput {}
/** Words that were not read to the end. */
export class TooLong extends BadInput {}

const ADDRESS = /(?<![0-9a-zA-Z])0x[0-9a-fA-F]{40}(?![0-9a-zA-Z])/g;
/** Every whole address in a text, in order, without repeats. Pure. */
export function addressesIn(text: string): Address[] {
  const seen = new Map<string, Address>();
  for (const m of text.match(ADDRESS) ?? []) if (!seen.has(m.toLowerCase())) seen.set(m.toLowerCase(), getAddress(m.toLowerCase()));
  return [...seen.values()];
}
/** A mixed-case address whose checksum is wrong was mistyped or altered. All-lower and all-upper addresses carry no checksum. Pure. */
export const badChecksum = (typed: string): boolean => /^0x[0-9a-fA-F]{40}$/.test(typed) && /[a-f]/.test(typed.slice(2)) && /[A-F]/.test(typed.slice(2)) && getAddress(typed.toLowerCase()) !== typed;

/** "0xd8dA6BF2...a96045": the ends of an address whose middle is not shown. Pure. */
export function truncatedIn(text: string): { head: string; tail: string } | null {
  const m = text.match(/0x([0-9a-fA-F]{2,20})\s*(?:\.{2,}|…|\*{2,}|-{2,})\s*([0-9a-fA-F]{2,20})(?![0-9a-zA-Z])/);
  return m ? { head: m[1]!.toLowerCase(), tail: m[2]!.toLowerCase() } : null;
}

const NAME = /(?<![\w.@/-])((?:[\p{L}\p{N}_-]+\.)+eth)(?![\w-])/iu;
export function ensNameIn(text: string): string | null {
  const m = text.match(NAME)?.[1];
  if (!m) return null;
  try { return normalize(m); } catch { return null; }
}

export const same = (x: string, y: string): boolean => x.toLowerCase() === y.toLowerCase();
export const brief = (x: string): string => `${x.slice(0, 8)}…${x.slice(-6)}`;

/** 1234567.891 as "1,234,567.89": at most six significant decimals, never rounded to zero. Pure. */
export function amount(raw: bigint, decimals: number): string {
  const whole = formatUnits(raw < 0n ? -raw : raw, decimals);
  const [i = "0", f = ""] = whole.split(".");
  const int = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const lead = f.match(/^0*/)![0].length;
  const keep = i === "0" ? f.slice(0, lead + 6) : f.slice(0, i.length > 4 ? 2 : 6);
  const frac = keep.replace(/0+$/, "");
  return `${raw < 0n ? "-" : ""}${int}${frac ? `.${frac}` : ""}`;
}
export const MAX = 2n ** 256n - 1n;
/** Tokens store allowances in 256, 160 or 96 bits; each type's maximum, and anything past 2^95, is "unlimited" in practice. */
export const unlimited = (n: bigint): boolean => n >= 2n ** 95n;

/** "1,000.5" to base units. Pure. */
export function units(text: string, decimals: number): bigint {
  const t = text.replace(/,/g, "");
  if (!/^\d+(?:\.\d+)?$/.test(t) || t.length > 60) throw new BadInput(`"${text.slice(0, 40)}" is not an amount`);
  return parseUnits(t, decimals);
}
export const list = (items: string[]): string => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
