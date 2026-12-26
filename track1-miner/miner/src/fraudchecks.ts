/**
 * Two fraud questions the text itself settles: a card number checked against its own check digit, and a one-entry
 * pass recorded as used twice. Both were refused as "no subject" (2026-12-26). Nothing is looked up.
 */
import { negatedSpans, unnegatedMatch, type ScenarioResult } from "./fraudscenario";

export function luhnValid(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}

function cardNumber(text: string): ScenarioResult | null {
  const m = /\bcard(?:\s+(?:number|no\.?))?\s*[:#]?\s*((?:\d[ -]?){12,18}\d)\b/i.exec(text);
  if (!m?.[1]) return null;
  // Only payment cards must carry a Luhn digit; a gift, loyalty or SIM card number need not.
  if (/\b(?:gift|loyalty|membership|library|rewards?|sim|id|identity|insurance|social\s+security|vaccination|transit)\s+card\b/i.test(text)) return null;
  const digits = m[1].replace(/\D/g, "");
  const shown = `card number ending ${digits.slice(-4)}`;
  if (!luhnValid(digits)) {
    return {
      typology: shown, flags: [`the ${shown} fails the Luhn check digit`], clears: [],
      verdict: "high_risk", confidence: 0.85,
      reason:
        `High fraud risk: decline it. The ${shown} fails the Luhn check, so it is not a valid payment card number: ` +
        "it was mistyped or made up. The check digit alone does not show which; ask for the card again and treat " +
        "repeated invalid numbers as card testing.",
    };
  }
  if (!/\bfail(?:s|ed|ing)?\b[^.]{0,20}\bluhn\b|\bluhn\b[^.]{0,20}\bfail/i.test(text)) return null;
  return {
    typology: shown, flags: [], clears: [], verdict: "insufficient_evidence", confidence: 0.8,
    reason:
      `Unknown fraud risk: the ${shown} passes the Luhn check, contrary to what the question states. Passing only ` +
      "means the digits are well formed, not that the card exists or that its use is authorised.",
  };
}

const ONE_USE =
  /\b(?:(?:allows?|admits?|permits?|valid\s+for|good\s+for)\s+(?:only\s+)?(?:one|a\s+single|1)\s+(?:entry|use|admission|ride|redemption|scan)\b|single[- ](?:entry|use)\b)/i;
const USED_TWICE = /\b(?:again|twice|second\s+(?:entry|use|scan|admission|redemption|time))\b/i;

function reusedPass(text: string): ScenarioResult | null {
  if (!ONE_USE.test(text) || !unnegatedMatch(USED_TWICE, text, negatedSpans(text))) return null;
  const times = [...new Set(text.match(/\b\d{1,2}:\d{2}\b/g) ?? [])];
  const at = times.length === 2 ? ` (${times[0]} and ${times[1]})` : "";
  return {
    typology: "reused single-entry pass", flags: ["a pass that allows one use is recorded as used twice"], clears: [],
    verdict: "high_risk", confidence: 0.85,
    reason:
      `Fraudulent: the second use is not covered. The pass allows one, yet it is recorded twice${at}, which points ` +
      "to a copied or handed-back pass. Refuse or investigate the second use; before accusing anyone, rule out the " +
      "scanner logging one scan twice.",
  };
}

export const assessStatedCheck = (text: string): ScenarioResult | null => cardNumber(text) ?? reusedPass(text);
