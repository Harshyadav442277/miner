/** Reads from the web address an ENS resolver names. Anyone can set one, so only public https hosts are contacted, at the address that was checked. */
import { request } from "node:https";
import { isIPv6 } from "node:net";
import type { Address, Hex } from "viem";
import { assertPublicHost } from "./guard.js";

const MAX_BYTES = 256_000;

/** One https request to `address`, whatever the name resolves to by then. No redirect is followed, and a long reply is cut off. */
function pinned(url: URL, address: string, body: string | null): Promise<string> {
  return new Promise((resolve, reject) => {
    const family = isIPv6(address) ? 6 : 4;
    const req = request(url, {
      method: body ? "POST" : "GET", timeout: 3_000, signal: AbortSignal.timeout(3_500), agent: false,
      headers: { accept: "application/json", "accept-encoding": "identity", ...(body ? { "content-type": "application/json", "content-length": Buffer.byteLength(body) } : {}) },
      lookup: (_host, options, done) => (options.all ? (done as unknown as (e: null, a: Array<{ address: string; family: number }>) => void)(null, [{ address, family }]) : done(null, address, family)),
    }, (r) => {
      if (r.statusCode !== 200) { r.resume(); reject(new Error(`HTTP ${r.statusCode}`)); return; }
      const parts: Buffer[] = [];
      let size = 0;
      r.on("data", (c: Buffer) => { size += c.length; if (size > MAX_BYTES) req.destroy(new Error("reply too long")); else parts.push(c); });
      r.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
      r.on("error", reject);
    });
    req.on("error", reject).on("timeout", () => req.destroy(new Error("timed out")));
    req.end(body ?? undefined);
  });
}

export async function gatewayRead({ data, sender, urls }: { data: Hex; sender: Address; urls: readonly string[] }): Promise<Hex> {
  for (const template of urls.slice(0, 3)) {
    try {
      const url = new URL(template.replace("{sender}", sender.toLowerCase()).replace("{data}", data));
      if (url.protocol !== "https:" || (url.port && url.port !== "443") || url.username) continue;
      const host = await assertPublicHost(url.hostname.replace(/^\[|\]$/g, ""));
      if (!host.allowed) continue;
      const text = (await pinned(url, host.address, template.includes("{data}") ? null : JSON.stringify({ data, sender }))).trim();
      const answer = text.startsWith("{") ? (JSON.parse(text) as { data?: unknown }).data : text;
      if (typeof answer === "string" && /^0x[0-9a-f]*$/i.test(answer)) return answer as Hex;
    } catch { /* the next gateway */ }
  }
  throw new Error("no ENS gateway answered");
}
