/** Reads ClinicalTrials.gov v2 (US public domain). An unanswered read is "unavailable", never an empty registry. */
import { readTrial, type CtStudy, type Trial } from "./trial-record";

const CTGOV = "https://clinicaltrials.gov/api/v2/studies";
const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";

export async function readTrials(query: string, timeout: number): Promise<{ total: number; trials: Trial[] } | "unavailable"> {
  try {
    const r = await fetch(`${CTGOV}?${query}&countTotal=true`, { redirect: "follow", headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(timeout) });
    if (!r.ok) return "unavailable";
    const d = (await r.json()) as { studies?: CtStudy[]; totalCount?: number };
    const trials = (d.studies ?? []).flatMap((x) => readTrial(x) ?? []);
    return { total: d.totalCount ?? trials.length, trials };
  } catch {
    return "unavailable";
  }
}
