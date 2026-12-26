/**
 * A unit conversion, or "is this quantity a power?", computed with no model: with the model's quota spent, "Convert 3.5
 * kWh to MJ." was answered "the sources do not contain a sentence that answers the question" (2026-12-26).
 * Factors are the SI and NIST definitions. Pure.
 */
type Kind = "energy" | "power" | "length" | "mass";

const UNITS: Array<[Kind, number, string]> = [
  ["energy", 1, "J|joules?"], ["energy", 1e3, "kJ|kilojoules?"], ["energy", 1e6, "MJ|megajoules?"], ["energy", 1e9, "GJ|gigajoules?"],
  ["energy", 3600, "Wh|watt[- ]hours?"], ["energy", 3.6e6, "kWh|kW·h|kilowatt[- ]hours?"], ["energy", 3.6e9, "MWh|megawatt[- ]hours?"],
  // "calories" is not read: on food it means kilocalories, a thousand times more.
  ["energy", 4184, "kcal|kilocalories?"], ["energy", 1055.05585262, "BTU|Btu"],
  ["power", 1, "W|watts?"], ["power", 1e3, "kW|kilowatts?"], ["power", 1e6, "MW|megawatts?"], ["power", 1e9, "GW|gigawatts?"],
  ["length", 1e-3, "mm|millimet(?:er|re)s?"], ["length", 1e-2, "cm|centimet(?:er|re)s?"], ["length", 1, "m|met(?:er|re)s?"],
  ["length", 1e3, "km|kilomet(?:er|re)s?"], ["length", 0.0254, "inch(?:es)?"], ["length", 0.3048, "ft|feet|foot"],
  ["length", 0.9144, "yd|yards?"], ["length", 1609.344, "miles?"],
  ["mass", 1e-3, "g|grams?"], ["mass", 1, "kg|kilograms?"], ["mass", 1e3, "tonnes?|metric tons?"],
  ["mass", 0.45359237, "lbs?|pounds?"], ["mass", 0.028349523125, "oz|ounces?"],
];
const UNIT = UNITS.map((u) => u[2]).join("|");
const NUM = "(-?\\d{1,12}(?:,\\d{3})*(?:\\.\\d{1,9})?)";
const CONVERT = new RegExp(`^(?:please\\s+)?(?:convert|what(?:\\s+is|['’]s)|express)\\s+${NUM}\\s*(${UNIT})\\s+(?:to|in|into|as)\\s+(${UNIT})\\s*[.?]?$`, "i");
const IS_A = new RegExp(`^is\\s+(?:a\\s+|${NUM}\\s*)(${UNIT})\\s+(?:a\\s+(?:unit\\s+of\\s+)?|an\\s+(?:unit\\s+of\\s+)?|a\\s+measure\\s+of\\s+)(power|energy)\\s*\\??$`, "i");

/** The unit a symbol names. Case matters where it changes the size (MW and mW), so an exact spelling is tried first. */
function unit(said: string): [Kind, number, string] | undefined {
  const exact = UNITS.find((u) => new RegExp(`^(?:${u[2]})$`).test(said));
  if (exact) return exact;
  return /^[mM][wWjJ]/.test(said) ? undefined : UNITS.find((u) => new RegExp(`^(?:${u[2]})$`, "i").test(said));
}

const shown = (v: number): string => {
  const [whole, part] = String(Number(v.toPrecision(10))).split(".");
  return `${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${part ? `.${part}` : ""}`;
};

/** The answer to a message that is one conversion or one such question, or null. */
export function unitAnswer(question: string): string | null {
  const text = question.trim();
  const c = CONVERT.exec(text);
  if (c) {
    const value = Number(c[1]!.replace(/,/g, "")), from = unit(c[2]!), to = unit(c[3]!);
    if (!from || !to || from[0] !== to[0]) return null;
    const out = (value * from[1]) / to[1];
    if (!Number.isFinite(out) || (out !== 0 && Math.abs(out) < 1e-6) || Math.abs(out) >= 1e15) return null;
    return `${c[1]} ${c[2]} = ${shown(out)} ${c[3]}.`;
  }
  const q = IS_A.exec(text);
  const u = q && unit(q[2]!);
  if (!q || !u || (u[0] !== "power" && u[0] !== "energy")) return null;
  const said = q[1] ? `${q[1]} ${q[2]}` : q[2]!;
  return u[0] === q[3]!.toLowerCase()
    ? `Yes: ${said} is a measure of ${u[0]}.`
    : `No: ${said} is a measure of ${u[0]}, not ${q[3]!.toLowerCase()}. ${u[0] === "energy" ? "Power is energy per unit of time." : "Energy is power multiplied by time."}`;
}
