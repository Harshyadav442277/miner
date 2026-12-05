/**
 * A conversion with a cryptocurrency on either side is a market quote, not a central-bank rate. /convert sent
 * "1 BTC to USD" to Frankfurter's blended daily rate, which answered 50,158 USD against a Bitstamp quote of 44,691
 * (12% off) and described it as "from central banks and official sources" (G423, 2026-12-05 audit). The rate is
 * read from the one exchange whose terms allow resale (cryptoprice.ts) and the answer says so.
 */
import { knownAsset, lookupCryptoPrice } from "./cryptoprice";
import { amountText, type CurrencyResult } from "./currency";

/** True when the code is a listed cryptocurrency's own symbol ("BTC"), not a word that contains one. */
export const isCrypto = (code: string | null): boolean => Boolean(code) && knownAsset(code!)?.symbol === code!.toUpperCase();

/** The conversion when either side is a listed cryptocurrency; null when neither is, so the fiat path answers. */
export async function convertCrypto(from: string | null, to: string | null, amount: number | null, date?: string | null, now = new Date()): Promise<CurrencyResult | null> {
  if (!from || !to || from === to || (!isCrypto(from) && !isCrypto(to))) return null;
  const base = { from, to, amount, rate: null, converted: null, kind: null, as_of: null } as const;
  const fail = (reason: string, error: string): CurrencyResult => ({ ...base, verdict: "unknown", confidence: 0, reason, error });
  // The asset whose price is read, and the currency it is quoted in: a crypto from-side is priced in `to`; a crypto
  // to-side is priced in `from` and inverted. Two cryptocurrencies are priced as a cross.
  const priced = isCrypto(from) ? from : to;
  const quote = priced === from ? to : from;
  const r = await lookupCryptoPrice(date ? `${priced} price on ${date}` : `price of ${priced} in ${quote}`, priced, now);
  if (date && quote !== "USD") {
    return fail(`The ${from} to ${to} rate for ${date} is not given: a cryptocurrency's historical price is read in US dollars only, from Bitstamp, and ${quote} is not a dollar.`, "historical_unavailable");
  }
  const got = date ? (r.verdict === "historical_price" ? r.close : undefined) : (r.verdict === "price" ? r.price : undefined);
  if (typeof got !== "number" || !(got > 0)) {
    return fail(`The ${from} to ${to} rate could not be read: ${r.reason}`, r.error ?? "provider_unavailable");
  }
  const rate = priced === from ? got : 1 / got;
  const inverse = 1 / rate;
  const asOf = (date ?? r.price_at ?? now.toISOString()).slice(0, 10);
  const how = date
    ? `Bitstamp's ${priced}/USD daily close for ${date} (the UTC day)`
    : `a live Bitstamp ${priced}/${quote} market quote${r.price_at ? ` struck at ${r.price_at.slice(0, 19).replace("T", " ")} UTC` : ""}, which moves between reads`;
  const provenance = `This is ${how}, not a central-bank or reference rate.`;
  if (amount === null) {
    return { from, to, amount: null, rate, converted: null, kind: date ? "crypto_close" : "crypto_spot", as_of: asOf, verdict: "rate", confidence: 0.9,
      reason: `1 ${from} = ${amountText(rate)} ${to}, equivalently 1 ${to} = ${amountText(inverse)} ${from}. ${provenance}` };
  }
  const converted = amount * rate;
  return { from, to, amount, rate, converted, kind: date ? "crypto_close" : "crypto_spot", as_of: asOf, verdict: "converted", confidence: 0.9,
    reason: `${amountText(amount)} ${from} is ${amountText(converted)} ${to} at a rate of 1 ${from} = ${amountText(rate)} ${to}, equivalently 1 ${to} = ${amountText(inverse)} ${from}. ${provenance}` };
}
