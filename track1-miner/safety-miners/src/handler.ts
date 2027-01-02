/** Routes for the three miners. MINER names the one a deployment serves; without it all routes answer, for development. */
import type { IncomingMessage, ServerResponse } from "node:http";
import { CHAINS, NETWORKS, pickChain, type Chain } from "./chains.js";
import { verifyDestination } from "./destination.js";
import { parseTx, senderIn } from "./parse.js";
import { peg } from "./peg.js";
import { poisoning } from "./poison.js";
import { Outage, Reverted } from "./rpc.js";
import { addressRisk } from "./risk.js";
import { ensAddress } from "./profile.js";
import { signingRisk } from "./signing.js";
import { simulateTx, simulationAnswer } from "./simulate.js";
import { BadInput, addressesIn, ensNameIn } from "./text.js";
import { tokenSecurity } from "./token.js";

type Params = Record<string, string>;
type Route = { miner: string; intent: string; needs: string; run: (p: Params, chain: Chain, text: string) => Promise<Record<string, unknown>> };
const pick = (p: Params, ...keys: string[]): string => keys.map((k) => p[k]).find((v) => v && !/^(?:null|undefined|none|unknown|n\/a)$/i.test(v.trim())) ?? "";

/** Replaces names a transaction is described with by their addresses: "send 1 ETH from alice.eth to 0x…". */
async function named(text: string, chain: Chain): Promise<string> {
  let out = text;
  for (let i = 0; i < 3; i++) {
    const name = ensNameIn(out);
    if (!name) break;
    const found = await ensAddress(name, chain);
    if (!found) throw new BadInput(`${name} has no address record`);
    out = out.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), found.address);
  }
  return out;
}

export const ROUTES: Record<string, Route> = {
  "/simulate": { miner: "presign", intent: "TRANSACTION_SIMULATION_GENERAL", needs: "transaction", run: async (p, chain, text) => {
    const given = pick(p, "transaction", "tx", "payload") || (pick(p, "to", "data") ? JSON.stringify({ from: p.from, to: p.to, data: p.data, value: p.value }) : "") || text;
    const source = /^\s*[{[]/.test(given) ? given : await named(given, chain);
    let tx;
    try { tx = parseTx(source, chain, true); } catch (e) { if (!(e instanceof BadInput) || given === text || !text) throw e; tx = parseTx(await named(text, chain), chain, true); }
    // The sender is often only in the question.
    if (!tx.from && text && given !== text) { const from = senderIn(text); if (from && !(tx.to && from.toLowerCase() === tx.to.toLowerCase())) tx.from = addressesIn(from)[0]!; }
    // What arrived, without its content: enough to see whether the network passed the question on.
    console.log(JSON.stringify({ path: "/simulate", given: Object.keys(p).sort(), question: text.length > 0, sender: !!tx.from }));
    return simulationAnswer(await simulateTx(tx, chain), chain);
  } },
  "/signing-risk": { miner: "presign", intent: "TRANSACTION_SIGNING_RISK_GENERAL", needs: "payload", run: (p, chain, text) => {
    // Only the origin parameter can vouch for a site. Every site the question or payload names is judged too, and can only add a warning.
    const payload = pick(p, "payload", "transaction", "message", "typed_data") || text;
    const named = [...new Set([...`${text} ${payload}`.slice(0, 20_000).matchAll(/(?<![\w.@-])(?:https?:\/\/[^\s"'<>\\]{1,300}|(?:[a-z0-9-]{1,63}\.){1,6}(?!eth\b)[a-z]{2,24}(?![\w.-]*\w))/gi)].map((m) => m[0].replace(/[),.;!?]+$/, "")))];
    return signingRisk(payload, chain, pick(p, "origin", "site", "url", "domain"), named);
  } },
  "/verify-destination": { miner: "payee", intent: "PAYMENT_DESTINATION_VERIFY_GENERAL", needs: "address", run: (p, chain, text) => {
    const address = pick(p, "address", "destination") || (addressesIn(text)[0] ?? ensNameIn(text) ?? "");
    return verifyDestination({ address, recipient: pick(p, "recipient", "expected_recipient", "owner") || (ensNameIn(text) ?? ""), asset: pick(p, "asset", "token") }, chain);
  } },
  "/address-poisoning": { miner: "payee", intent: "ADDRESS_POISONING_DETECTION_GENERAL", needs: "address", run: (p, chain, text) =>
    poisoning({ address: pick(p, "address", "suspect_address"), intended: pick(p, "intended_address", "expected_address", "intended"), wallet: pick(p, "wallet"), text }, chain) },
  "/address-risk": { miner: "payee", intent: "BLOCKCHAIN_ADDRESS_RISK_GENERAL", needs: "address", run: async (p, chain, text) => {
    const asked = pick(p, "address", "wallet", "contract") || text, name = ensNameIn(asked), address = addressesIn(asked)[0] ?? addressesIn(text)[0] ?? (name ? (await ensAddress(name, chain))?.address : undefined);
    if (!address) throw new BadInput(name ? `${name} has no address record` : "give a full 0x address of 40 hex characters, or an ENS name");
    return addressRisk(address, chain);
  } },
  "/token-security": { miner: "token", intent: "TOKEN_SECURITY_VERIFY_GENERAL", needs: "token", run: (p, chain, text) => tokenSecurity(pick(p, "token", "address", "contract", "symbol"), text, chain) },
  "/stablecoin-peg": { miner: "token", intent: "STABLECOIN_PEG_VERIFY_GENERAL", needs: "stablecoin", run: (p, chain, text) => peg(pick(p, "stablecoin", "token", "symbol") || text, pick(p, "chain") ? chain.label : null) },
};
export const MINERS: Record<string, string> = { presign: "PreSign", payee: "PayeeCheck", token: "TokenProof" };
const serving = process.env.MINER ?? "";

async function body(req: IncomingMessage): Promise<Params> {
  const parsed = (req as IncomingMessage & { body?: unknown }).body;
  let raw: unknown = parsed;
  if (raw === undefined) {
    const parts: Buffer[] = [];
    let size = 0;
    for await (const c of req) { size += (c as Buffer).length; if (size > 200_000) throw new BadInput("the request is larger than 200 KB"); parts.push(c as Buffer); }
    raw = Buffer.concat(parts).toString("utf8");
  }
  if (typeof raw === "string") { if (!raw.trim()) return {}; try { raw = JSON.parse(raw); } catch { throw new BadInput("the request body is not JSON"); } }
  return raw && typeof raw === "object" ? flat(raw as Record<string, unknown>) : {};
}
const flat = (o: Record<string, unknown>): Params => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));

export async function answer(path: string, p: Params): Promise<{ status: number; body: Record<string, unknown> }> {
  const route = ROUTES[path], started = Date.now();
  if (!route || (serving && route.miner !== serving)) return { status: 404, body: { error: "not_found", endpoints: Object.keys(ROUTES).filter((r) => !serving || ROUTES[r]!.miner === serving) } };
  const text = (p.query ?? p.question ?? "").slice(0, 8_000), stamp = { intent: route.intent, checked_at: new Date().toISOString() };
  const refuse = (status: number, error: string, message: string): { status: number; body: Record<string, unknown> } => ({ status, body: { answer: message, error, summary: message, ...stamp } });
  const limit = Object.entries(p).find(([, v]) => v.length > 100_000);
  if (limit) return refuse(400, "too_large", `${limit[0]} is longer than 100,000 characters.`);
  let chosen = pickChain(pick(p, "chain", "network"), text);
  // A peg is measured on Ethereum whichever network is named, so an unread one is a note and not a refusal.
  const elsewhere = path === "/stablecoin-peg" && "refused" in chosen ? chosen.refused : null;
  if (elsewhere) chosen = { chain: CHAINS.ethereum, assumed: true };
  if ("refused" in chosen) return refuse(400, "chain_not_read", `${chosen.refused} is not read by this service. It reads ${NETWORKS}.`);
  try {
    const out = await route.run(p, chosen.chain, text);
    if (elsewhere) out.notes = [`measured on Ethereum; a copy of the coin on ${elsewhere} can trade differently`, ...((out.notes as string[] | undefined) ?? [])];
    const { outage, ...rest } = out;
    return { status: outage ? 503 : 200, body: { ...rest, chain: chosen.chain.name, ...(chosen.assumed && path !== "/stablecoin-peg" ? { chain_assumed: true } : {}), ...stamp, took_ms: Date.now() - started } };
  } catch (e) {
    if (e instanceof BadInput) return refuse(400, "needs_input", `Cannot check this: ${e.message}.`);
    if (e instanceof Outage || e instanceof Reverted) return refuse(503, "upstream_unavailable", `No public ${chosen.chain.label} node answered in time, so nothing was checked. Try again.`);
    console.error(JSON.stringify({ path, error: (e as Error).stack?.slice(0, 600) }));
    return refuse(503, "check_failed", "The check did not finish, so nothing is claimed. Try again.");
  }
}

export async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost"), path = (url.searchParams.get("__path") ?? url.pathname).replace(/\/+$/, "") || "/";
  const send = (status: number, value: unknown): void => { res.statusCode = status; res.setHeader("content-type", "application/json; charset=utf-8"); res.setHeader("cache-control", "no-store"); res.end(JSON.stringify(value)); };
  if (path === "/" || path === "/healthz") return send(200, { ok: true, miner: MINERS[serving] ?? "all", endpoints: Object.entries(ROUTES).filter(([, r]) => !serving || r.miner === serving).map(([r, x]) => ({ path: r, intent: x.intent })), networks: NETWORKS });
  if (req.method !== "GET" && req.method !== "POST") return send(405, { error: "method_not_allowed" });
  try {
    const query = Object.fromEntries([...url.searchParams].filter(([k]) => k !== "__path"));
    const r = await answer(path, { ...query, ...(req.method === "POST" ? await body(req) : {}) });
    send(r.status, r.body);
  } catch (e) { send(400, { error: "bad_request", answer: e instanceof BadInput ? e.message : "the request could not be read" }); }
}
