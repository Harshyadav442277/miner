/** One DNS question for /email-security: Cloudflare, then Google when Cloudflare gave no usable answer. */
import { ask, readAnswer, RESOLVERS } from "./dns";

export interface Lookup { status: string; records: string[] }

/** NOERROR or NXDOMAIN with the records, or null when neither resolver gave either: a SERVFAIL is not an empty zone. */
export async function lookup(name: string, type: "TXT" | "MX"): Promise<Lookup | null> {
  for (const r of RESOLVERS) {
    const a = readAnswer(r.name, type, await ask(r.url, name, type));
    if (a.status === "NOERROR" || a.status === "NXDOMAIN") return { status: a.status, records: a.records };
  }
  return null;
}
