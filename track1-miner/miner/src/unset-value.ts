/**
 * Words the engine writes into a declared parameter when it has nothing real to
 * put there — the filled-in equivalent of the empty string `firstValue` already
 * treats as absent.
 *
 * `firstValue` cannot tell them apart from a value, and downstream nothing can
 * either: production asked for "the current weather in Cairo" with
 * `location=unknown` reported the weather at الجندي المجهول — the Unknown
 * Soldier memorial — and with `location=N/A` reported Cairo, North Carolina
 * (both verified against https://miner-wine.vercel.app on 2026-09-19). The
 * question named Cairo, Egypt in plain words in both.
 *
 * Only exact matches count, so a place, protocol or team whose name
 * merely CONTAINS one of these words is untouched.
 */
const UNSET_VALUES = new Set([
  "unknown", "n/a", "na", "none", "null", "nil", "undefined", "unspecified",
  "not specified", "not provided", "string", "any", "tbd", "?", "-", "--", "empty",
]);

/** Is this parameter value empty, or one of those placeholders? Pure. */
export function isUnset(value: string): boolean {
  const v = value.trim().toLowerCase();
  return v === "" || UNSET_VALUES.has(v);
}
