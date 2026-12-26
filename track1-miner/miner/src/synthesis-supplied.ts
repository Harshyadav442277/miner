/**
 * A synthesis of results the request itself states. "Three studies of a tutoring programme report effect sizes +0.31, +0.27 and
 * +0.35 standard deviations … give the mean" was searched for in PubMed and answered with no source (2026-12-26). What can be
 * computed from the stated figures is computed; nothing else about the studies is claimed. Pure.
 */
import type { SynthesisResult } from "./synthesis";

const body = (q: string): string => q.replace(/^\s*[A-Za-z ]{0,40}\bon\s+\d{4}-\d\d-\d\d\s*:\s*/, "").trim();

/** Signed figures of one unit: "+0.31, +0.27 and +0.35 standard deviations", "+5% (2021), +3% (2022), +4% (2023)". */
function effects(text: string): { values: number[]; unit: string; places: number } | null {
  const percent = [...text.matchAll(/(?<![\w.])([+\-−]\d+(?:\.\d+)?)\s*%/g)].map((m) => m[1]!);
  const plain = percent.length ? percent : [...text.matchAll(/(?<![\w.])([+\-−]\d+(?:\.\d+)?)(?!\s*%|[\w])/g)].map((m) => m[1]!);
  if (plain.length < 2) return null;
  const unit = percent.length ? "%" : /\bstandard deviations?\b|\bSDs?\b/i.test(text) ? " standard deviations" : "";
  return { values: plain.map((v) => Number(v.replace("−", "-"))), unit, places: Math.max(...plain.map((v) => (v.split(".")[1] ?? "").length)) };
}

const signed = (n: number, places: number): string => `${n > 0 ? "+" : ""}${Number(n.toFixed(places))}`;

function averaged(text: string): SynthesisResult | null {
  if (!/\b(?:mean|average|direction|pooled|overall)\b/i.test(text) || !/\b(?:stud(?:y|ies)|trials?|experiments?|surveys?)\b/i.test(text)) return null;
  const e = effects(text);
  if (!e) return null;
  const mean = e.values.reduce((a, b) => a + b, 0) / e.values.length;
  const shown = `${signed(mean, e.places + 1)}${e.unit}`;
  const all = e.values.every((v) => v > 0) ? "positive" : e.values.every((v) => v < 0) ? "negative" : null;
  const yes = /\byes\s+or\s+no\b|\bdoes\s+the\s+evidence\b/i.test(text) ? (all === "positive" ? "Yes: " : all === "negative" && /\bpositive\b/i.test(text) ? "No: " : "") : "";
  const said = all ? `all ${e.values.length} reported effects are ${all}` : `the ${e.values.length} reported effects point in different directions`;
  const lead = `${yes}${said}, and their mean is ${shown}.`;
  const answer = lead.charAt(0).toUpperCase() + lead.slice(1);
  const lowest = Math.min(...e.values), highest = Math.max(...e.values);
  return { verdict: "synthesis", confidence: 0.85, sources: ["the results stated in the request"], brief: answer.length <= 80 ? answer : `${yes}mean effect ${shown}, ${all ?? "mixed"} across ${e.values.length} studies.`,
    mean_effect: Number(mean.toFixed(e.places + 2)), direction: all ?? "mixed",
    reason: `${answer} They run from ${signed(lowest, e.places)} to ${signed(highest, e.places)}${e.unit}. This is the unweighted mean of the figures as stated: no sample size or error was given to weight them by, and the studies themselves were not read.` };
}

/** "trial A (n=40) finds benefit, trial B (n=2,000, pre-registered) finds no effect. Which should carry more weight?" */
function weighed(text: string): SynthesisResult | null {
  if (!/\bwhich\b[^?]*\b(?:weight|trust|reliable|stronger|rely)/i.test(text)) return null;
  const arms = [...text.matchAll(/\b((?:trial|study)\s+[A-Z0-9])\s*\(([^)]*\bn\s*=\s*([\d,]+)[^)]*)\)\s*([^,.;]*)/gi)]
    .map((m) => ({ name: m[1]!, note: m[2]!, n: Number(m[3]!.replace(/,/g, "")), found: m[4]!.trim() }));
  if (arms.length !== 2) return null;
  const pre = (a: { note: string }): boolean => /pre-?registered/i.test(a.note);
  const [big, small] = arms[0]!.n >= arms[1]!.n ? [arms[0]!, arms[1]!] : [arms[1]!, arms[0]!];
  // A larger trial against a pre-registered smaller one is a judgment the stated facts do not settle.
  if (big.n < 2 * small.n || (pre(small) && !pre(big))) return null;
  const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
  const why = `it has ${big.n.toLocaleString("en-US")} participants against ${small.n.toLocaleString("en-US")}${pre(big) && !pre(small) ? " and was pre-registered" : ""}`;
  return { verdict: "synthesis", confidence: 0.85, sources: ["the results stated in the request"], brief: `${cap(big.name)} should carry more weight: it is far larger${pre(big) && !pre(small) ? " and pre-registered" : ""}.`,
    reason: `${cap(big.name)} should carry more weight: ${why}.${big.found ? ` It ${big.found}, so the two together lean that way.` : ""} A small trial's estimate is imprecise, and a benefit seen only there is more likely to be chance; registration in advance limits choosing the outcome afterwards. Only the facts stated were used: neither trial was read.` };
}

export function suppliedSynthesis(question: string): SynthesisResult | null {
  const text = body(question);
  return weighed(text) ?? averaged(text);
}
