/**
 * A parameter that holds one identifier (a ticker, a currency, a chain, a hash) can arrive holding the whole request: "What is the
 * current share price of AAPL in US dollars?" sent as the symbol found no listed equity, and "Convert 100 USD to EUR" sent as the
 * currency to convert from read as EUR to EUR (2026-12-26). It is then moved to `query`, where each route reads its subject out of
 * the sentence. An identifier, a name of a few words and any request that also sends a question are left as they are. Pure.
 */
const IDENTIFIERS: Record<string, string[]> = {
  "/stock-price": ["symbol", "ticker"], "/financial": ["symbol", "asset"], "/convert": ["from", "to", "from_currency", "to_currency"], "/gas-price": ["chain"],
  "/token-holders": ["token", "chain"], "/wallet-balance": ["address", "chain"], "/tx-lookup": ["hash", "tx_hash", "chain"], "/transfer-verify": ["hash", "tx_hash", "chain"],
  "/cve": ["cve_id", "cve"], "/ip-geolocate": ["ip"], "/dns": ["domain", "name"], "/ssl-check": ["domain", "host"], "/macro": ["indicator", "country"],
};
const ASKS = /^(?:what|which|who|where|when|how|is|are|was|were|will|does|do|did|has|have|can|could|give|get|find|show|tell|check|look|convert|verify|confirm|report|inspect|please|compare|buyer)\b/i;

export function liftRequest(path: string, params: URLSearchParams): void {
  for (const name of IDENTIFIERS[path] ?? []) {
    const v = params.get(name)?.trim() ?? "";
    if (v.split(/\s+/).length < 4 || !(/\?\s*$/.test(v) || ASKS.test(v))) continue;
    params.delete(name);
    if (!["query", "q", "question", "text", "input"].some((k) => params.get(k)?.trim())) params.set("query", v);
  }
}
