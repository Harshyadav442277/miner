/** One DNS question for /email-security: Cloudflare, then Google when Cloudflare gave no usable answer. */
import { ask, readAnswer, RESOLVERS } from "./dns";

export interface Lookup { status: string; records: string[] }

/** NOERROR or NXDOMAIN with the records, or null when neither resolver gave either: a SERVFAIL is not an empty zone. */
export async function lookup(name: string, type: string): Promise<Lookup | null> {
  for (const r of RESOLVERS) {
    const a = readAnswer(r.name, type, await ask(r.url, name, type));
    if (a.status === "NOERROR" || a.status === "NXDOMAIN") return { status: a.status, records: a.records };
  }
  return null;
}

/**
 * The status a failed lookup ended in when both resolvers answered with one, such as SERVFAIL for a zone whose DNSSEC is
 * broken; null when a resolver could not be reached, which is an outage and says nothing about the name.
 */
export async function failedStatus(name: string, type: string): Promise<string | null> {
  const got = await Promise.all(RESOLVERS.map(async (r) => readAnswer(r.name, type, await ask(r.url, name, type)).status));
  return got.length && got.every((s) => s && s !== "NOERROR" && s !== "NXDOMAIN") ? got[0]! : null;
}
