/**
 * A yes-or-no question about rain, snow or other weather, answered first and for every kind it names. "Will it rain or snow?" was
 * answered "No: no snow …" while light rain was due (2026-12-29): only the worst symbol of the window was kept, and only one of
 * the two words was read. Pure.
 */
import { isThunder, type MetStep } from "./metno";

export interface WeatherKinds { rain_mm: number; /** Water equivalent. */ snow_mm: number; /** Rain and snow mixed. */ sleet_mm: number; thunder: boolean; fog: boolean; max_wind_kmh: number; /** Of the daylight steps, how many are clear or fair. */ clear_share: number | null }

const r1 = (n: number): number => Math.round(n * 10) / 10;

export function weatherKinds(steps: MetStep[]): WeatherKinds {
  const mm = { rain: 0, snow: 0, sleet: 0 };
  for (const s of steps) {
    const sym = s.symbol ?? "";
    // A trace under a dry symbol falls as the temperature says.
    const kind = sym.includes("sleet") ? "sleet" : sym.includes("snow") ? "snow" : sym.includes("rain") ? "rain" : (s.temp_c ?? 5) <= 0 ? "snow" : "rain";
    mm[kind] += s.precip_mm ?? 0;
  }
  const day = steps.filter((s) => s.symbol?.endsWith("_day"));
  const clear = day.filter((s) => /^(?:clearsky|fair)_/.test(s.symbol!)).length;
  // "cloudy" and "rain" carry no day or night, so they count against a clear day only where daylight was seen at all.
  const dull = day.length ? steps.filter((s) => s.symbol && !/_(?:day|night|polartwilight)$/.test(s.symbol) && Number(s.time.slice(11, 13)) >= 6).length : 0;
  return { rain_mm: r1(mm.rain), snow_mm: r1(mm.snow), sleet_mm: r1(mm.sleet), thunder: steps.some((s) => isThunder(s.symbol)), fog: steps.some((s) => s.symbol === "fog"),
    max_wind_kmh: r1(Math.max(0, ...steps.map((s) => s.wind_kmh ?? 0))), clear_share: day.length ? r1(clear / (day.length + dull)) : null };
}

/** Beaufort 6, a strong breeze. */
const WINDY_KMH = 39;
const YES_NO = /^\s*(?:will|is|are|should|do|does|could|can|any)\b/i;
const AMOUNT = /\bhow\s+(?:much|many)\b/i;

type Kind = "rain" | "snow" | "thunder" | "fog" | "wind" | "sun";
const WORDS: Array<[Kind, RegExp]> = [["rain", /\b(?:rain(?:s|ing|y|fall|storms?)?|showers?|drizzl\w*)\b/i], ["snow", /\b(?:snow(?:s|ing|y|fall|storms?)?|sleet|blizzards?)\b/i], ["thunder", /\b(?:thunder\w*|lightning|storms?|stormy)\b/i],
  ["fog", /\b(?:fog|foggy|mist|misty)\b/i], ["wind", /\b(?:wind|winds|windy|gales?|gusts?|gusty)\b/i], ["sun", /\b(?:sunny|sunshine|clear\s+sk\w+)\b/i]];
const ANY_WET = /\b(?:umbrella|precipitation|wet)\b/i;

/** The kinds of weather a question names, in the order named. */
export const kindsAsked = (question: string): Kind[] =>
  WORDS.map(([kind, re]) => ({ kind, i: question.search(re) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i).map((x) => x.kind);

function reading(kind: Kind, k: WeatherKinds): { due: boolean; yes: string; no: string } {
  const sleet = k.sleet_mm >= 0.1;
  switch (kind) {
    case "rain": return { due: k.rain_mm >= 0.1 || sleet, yes: k.rain_mm >= 0.1 ? `rain (${k.rain_mm} mm)` : `rain mixed with snow (${k.sleet_mm} mm)`, no: "rain" };
    case "snow": return { due: k.snow_mm >= 0.1 || sleet, yes: k.snow_mm >= 0.1 ? `snow (${k.snow_mm} mm as water)` : `snow mixed with rain (${k.sleet_mm} mm)`, no: "snow" };
    case "thunder": return { due: k.thunder, yes: "thunderstorms", no: "thunderstorms" };
    case "fog": return { due: k.fog, yes: "fog", no: "fog" };
    case "wind": return { due: k.max_wind_kmh >= WINDY_KMH, yes: `wind up to ${k.max_wind_kmh} km/h`, no: `strong wind (at most ${k.max_wind_kmh} km/h)` };
    case "sun": return { due: (k.clear_share ?? 0) >= 0.5, yes: "mostly clear daytime sky", no: "mostly clear daytime sky" };
  }
}

const series = (items: string[], word: string): string => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${word} ${items[items.length - 1]}`);

const f = (c: number): number => Math.round((c * 9) / 5 + 32);

/** "What will the maximum temperature be tomorrow?" answered with the number first; Fahrenheit when asked. Pure. */
export function extremeSentence(question: string, place: string, span: string, tMin: number | null, tMax: number | null): string | null {
  const q = String(question ?? "").slice(0, 300);
  const high = /\b(?:max(?:imum)?|high(?:est)?|how\s+(?:hot|warm))\b/i.test(q) && /\b(?:temperature|temp|degrees|hot|warm|high)\b/i.test(q);
  const low = /\b(?:min(?:imum)?|low(?:est)?|how\s+(?:cold|cool))\b/i.test(q) && /\b(?:temperature|temp|degrees|cold|cool|low)\b/i.test(q);
  const fahrenheit = /\bfahrenheit\b|°\s?F\b|\bin\s+F\b/i.test(q);
  if (!high && !low && !fahrenheit) return null;
  const say = (c: number): string => (fahrenheit ? `${f(c)}°F (${c}°C)` : `${c}°C`);
  if (tMin === null || tMax === null) return null;
  const what = high && low ? `temperatures for ${place} over ${span} range from a low of ${say(tMin)} to a high of ${say(tMax)}` : high ? `highest temperature forecast for ${place} over ${span} is ${say(tMax)}`
    : low ? `lowest temperature forecast for ${place} over ${span} is ${say(tMin)}` : `temperature forecast for ${place} over ${span} runs from ${say(tMin)} to ${say(tMax)}`;
  return `The ${what}.`;
}

/** The sentence, or null when the question asks for no such answer. `condition` is the window's one-word condition, `mm` its total. */
export function kindsSentence(question: string, place: string, span: string, condition: string, mm: number | null, k: WeatherKinds | undefined): string | null {
  const q = String(question ?? "").slice(0, 300);
  let asked = kindsAsked(q);
  // A storm is thunder or a gale: "is there storm risk" asks for both, and got the whole forecast and no verdict (2026-12-29).
  if (asked.includes("thunder") && !asked.includes("wind") && /\bstorm(?:s|y)?\b/i.test(q) && !/thunder/i.test(q)) asked = [...asked, "wind"];
  if (mm === null || !k || !(YES_NO.test(q) || (AMOUNT.test(q) && asked.length > 1))) return null;
  const where = `for ${place} over ${span}`;
  if (asked.length > 1) {
    const said = asked.map((kind) => reading(kind, k));
    const due = said.filter((s) => s.due).map((s) => s.yes), not = said.filter((s) => !s.due).map((s) => s.no);
    if (AMOUNT.test(q)) return `Forecast ${where}: ${[...due, ...not.map((n) => `no ${n}`)].join(", ")}.`;
    if (!due.length) return `No: ${not.length === 2 ? `neither ${not[0]} nor ${not[1]}` : `no ${series(not, "or")}`} is forecast ${where}.`;
    // "Rain and snow?" asks for all of them, "rain or snow?" for any.
    const all = /\band\b/i.test(q) && !/\bor\b/i.test(q);
    const lead = not.length && all ? (asked.length === 2 ? "Not both" : "Not all") : "Yes";
    return `${lead}: ${series(due, "and")} ${due.length > 1 || due[0] === "thunderstorms" ? "are" : "is"} forecast ${where}${not.length ? `, but no ${series(not, "or")}` : ""}.`;
  }
  const amount = `with ${mm} mm of precipitation`;
  if (asked[0] === "rain" || asked[0] === "snow") {
    const [own, other] = asked[0] === "rain" ? [k.rain_mm + k.sleet_mm, k.snow_mm] : [k.snow_mm + k.sleet_mm, k.rain_mm];
    const that = asked[0] === "rain" ? "snow" : "rain", named = condition.includes(asked[0]);
    if (own >= 0.1) return `Yes: ${named ? condition : `some ${asked[0]}`} is forecast ${where}, ${amount}${other >= 0.1 ? `, part of it as ${that}` : ""}.`;
    if (other >= 0.1) return `No: no ${asked[0]} is forecast ${where}, but ${condition.includes(that) ? condition : that} is, ${amount}.`;
    return `No: no significant precipitation is forecast ${where}.`;
  }
  if (!ANY_WET.test(q)) return null;
  return mm >= 0.1 ? `Yes: ${/rain|snow|thunder/.test(condition) ? condition : "some rain"} is forecast ${where}, ${amount}.` : `No: no significant precipitation is forecast ${where}.`;
}
