/**
 * What Groq last said about each model's daily requests, and which calls may spend them.
 *
 * On 2026-12-14 Groq cut its free plan from 1,000 requests a day per model to 100, and from 30 a minute to 10
 * (console.groq.com/docs/rate-limits, read 2026-12-25). Three models are 300 calls a day, shared by every instance, and
 * about 20 routes ask for one. The routes with no answer of their own lost out to the ones that only wanted a better
 * sentence, so a call now says which it is.
 *
 * `x-ratelimit-*-requests` are the daily figures and arrive on every reply; `retry-after` arrives on a 429.
 */
const DEFAULT_BLOCK_MS = 60_000;

const blockedUntil = new Map<string, number>();
const today = new Map<string, { limit: number; remaining: number }>();

const positive = (v: string | null): number | null => {
  const n = v === null || v.trim() === "" ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Records what one reply said. A 429 blocks its model until `retry-after`, or for a minute when none is given. */
export function noteReply(model: string, status: number, headers: Headers, now = Date.now()): void {
  const limit = positive(headers.get("x-ratelimit-limit-requests"));
  const remaining = positive(headers.get("x-ratelimit-remaining-requests"));
  if (limit && remaining !== null) today.set(model, { limit, remaining });
  if (status !== 429) return;
  const seconds = positive(headers.get("retry-after"));
  blockedUntil.set(model, now + (seconds ? seconds * 1_000 : DEFAULT_BLOCK_MS));
}

export const blocked = (model: string, now = Date.now()): boolean => now < (blockedUntil.get(model) ?? 0);

/**
 * Whether a call that only improves an answer we already have may use this model: only when Groq has said, on this
 * instance, that more than half of the model's day is left. Unknown counts as no: instances are short-lived, so a
 * yes would let each new one spend a call before learning. `LLM_POLISH=always` lifts this on a plan with room.
 */
export function sparePolish(model: string): boolean {
  if (process.env.LLM_POLISH === "always") return true;
  const seen = today.get(model);
  return !!seen && seen.remaining > seen.limit / 2;
}

/** Routes whose model answer depends on the request alone, so the same request can be served again for a day. */
const REPEATABLE = new Set(["/translate", "/code-review", "/contract-audit", "/generate"]);

/**
 * How long Vercel's CDN may keep an answer, or null. Instances are short-lived and share no memory, so a repeated
 * translation spent a model call on each one. Only a complete answer is kept: never an error or an `unknown`. The
 * answer keeps the `checked_at` it was written at. Pure.
 */
export function cdnMaxAge(path: string | undefined, status: number, body: unknown): string | null {
  const b = body as { error?: unknown; verdict?: unknown } | null;
  if (!path || !REPEATABLE.has(path) || status !== 200 || !b || typeof b !== "object") return null;
  return b.error || b.verdict === undefined || b.verdict === "unknown" || b.verdict === "insufficient_input" ? null : "max-age=86400";
}

/** The spare provider's account (llm.ts), or null when either variable is missing or the id is not one. */
export function spareAccount(): { id: string; key: string } | null {
  const id = process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? "", key = process.env.CLOUDFLARE_AI_TOKEN?.trim() ?? "";
  return /^[0-9a-f]{32}$/i.test(id) && key ? { id, key } : null;
}

/** Who runs the models, for an answer's `source`. Read once: a deployment's variables do not change under it. */
export const MODEL_HOST = spareAccount() ? "Groq or Cloudflare Workers AI" : "Groq";

/** Test hook: this state is process-wide. */
export function resetQuota(): void {
  blockedUntil.clear();
  today.clear();
}
