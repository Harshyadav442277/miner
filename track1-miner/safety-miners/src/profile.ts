/** What the chain and the lists say about one address. Shared by every check, so two checks cannot disagree about it. */
import { createPublicClient, encodeFunctionData, fallback, getAddress, http, parseAbi, size, toCoinType, type Address, type Hex } from "viem";
import { mainnet } from "viem/chains";
import { CHAINS, tokenByAddress, type Chain } from "./chains.js";
import { assertPublicHost } from "./guard.js";
import { knownContract, mixer, sanctionLists, scamReport } from "./lists.js";
import { addressIn, code, read, rpc, slot } from "./rpc.js";

/** Chainalysis's public sanctions contract, and the issuers' own freeze lists. */
const ORACLE: Partial<Record<Chain["name"], Address>> = {
  ethereum: "0x40C57923924B5c5c5455c48D93317139ADDaC8fb", polygon: "0x40C57923924B5c5c5455c48D93317139ADDaC8fb", bsc: "0x40C57923924B5c5c5455c48D93317139ADDaC8fb",
  arbitrum: "0x40C57923924B5c5c5455c48D93317139ADDaC8fb", optimism: "0x40C57923924B5c5c5455c48D93317139ADDaC8fb", base: "0x3A91A31cB3dC49b4db9Ce721F50a9D076c8D739B",
};
const abi = parseAbi(["function isSanctioned(address) view returns (bool)", "function isBlacklisted(address) view returns (bool)", "function isBlackListed(address) view returns (bool)"]);
type Flag = "isSanctioned" | "isBlacklisted" | "isBlackListed";
const ask = async (chain: Chain, to: Address, fn: Flag, who: Address): Promise<boolean | null> => {
  const out = await read(chain, to, encodeFunctionData({ abi, functionName: fn, args: [who] })).catch(() => null);
  return out === null ? null : BigInt(out) === 1n;
};

export type Kind = "contract" | "wallet" | "delegated wallet";
export interface Shape { kind: Kind; code: Hex; delegate: Address | null }
/** An EIP-7702 wallet carries 0xef0100 and the address it runs as its code; it is still a wallet with a private key. */
export async function shape(chain: Chain, address: Address): Promise<Shape> {
  const c = await code(chain, address);
  if (size(c) === 23 && c.startsWith("0xef0100")) return { kind: "delegated wallet", code: c, delegate: getAddress(`0x${c.slice(8)}`) };
  return { kind: c === "0x" ? "wallet" : "contract", code: c, delegate: null };
}

export interface Flagged { severity: "critical" | "high"; text: string; source: string }
export interface Listing { flags: Flagged[]; checked: string[]; unread: string[]; label: string | null }

/** Every list an address can be on. `unread` names the ones that did not answer, so a clean result is never claimed for them. */
export async function listings(chain: Chain, address: Address): Promise<Listing> {
  const key = address.toLowerCase();
  const oracle = ORACLE[chain.name], usdc = chain.name === "bsc" ? undefined : chain.tokens.find((t) => t.symbol === "USDC"), usdt = chain.name === "ethereum" ? chain.tokens.find((t) => t.symbol === "USDT") : undefined;
  const [lists, sanctioned, circle, tether] = await Promise.all([
    sanctionLists(), oracle ? ask(chain, oracle, "isSanctioned", address) : undefined, usdc ? ask(chain, usdc.address, "isBlacklisted", address) : undefined, usdt ? ask(chain, usdt.address, "isBlackListed", address) : undefined,
  ]);
  const flags: Flagged[] = [], checked = [`OFAC SDN wallets (list of ${lists.ofac_published ?? lists.built_at.slice(0, 10)})`], unread: string[] = [];
  const row = lists.ofac[key];
  if (row) flags.push({ severity: "critical", text: `OFAC lists it as a wallet of ${row[0]}${row[1] ? ` (${row[1]})` : ""}`, source: `https://sanctionssearch.ofac.treas.gov/Details.aspx?id=${row[2]}` });
  const onChain = (v: boolean | null | undefined, name: string, text: string, source: string, severity: Flagged["severity"]): void => {
    if (v === undefined) return;
    if (v === null) unread.push(name); else checked.push(name);
    if (v) flags.push({ severity, text, source });
  };
  // Issuers block their own and each other's token contracts, so that nobody loses coins by sending them there. That is no mark against a token.
  const isToken = !!tokenByAddress(chain, address) || (((circle || tether) && (await read(chain, address, "0x18160ddd").catch(() => null)) !== null));
  onChain(sanctioned, "Chainalysis sanctions contract", "the Chainalysis sanctions contract marks it as sanctioned", `contract ${oracle}`, "critical");
  onChain(isToken ? circle && false : circle, "Circle's USDC freeze list", "Circle has blacklisted it: it cannot send or receive USDC", `contract ${usdc?.address}`, "critical");
  onChain(isToken ? tether && false : tether, "Tether's USDT freeze list", "Tether has blacklisted it: its USDT is frozen", `contract ${usdt?.address}`, "critical");
  const mix = mixer(key), scam = scamReport(key);
  if (mix) flags.push({ severity: "high", text: `it is a contract of ${mix}`, source: "contract address" });
  if (scam) flags.push({ severity: "critical", text: `reported as a scam${scam.date ? ` on ${scam.date}` : ""}: ${scam.comment}`, source: "MyEtherWallet ethereum-lists" });
  checked.push("known mixer contracts", "MyEtherWallet's scam reports");
  const token = tokenByAddress(chain, address);
  return { flags, checked, unread, label: knownContract(address, chain.name) ?? (token ? `the ${token.symbol} token contract` : null) };
}

const IMPLEMENTATION: Hex = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const ADMIN: Hex = "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103";
const BEACON: Hex = "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50";
const OLD_ZEPPELIN: Hex = "0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3";
export interface Proxy { implementation: Address; kind: string; upgradeable: boolean; admin: Address | null }

/** Where a proxy's logic lives, and whether it can be replaced. An EIP-1167 clone is fixed for good. */
export async function proxyOf(chain: Chain, address: Address, bytecode: Hex): Promise<Proxy | null> {
  const clone = bytecode.match(/^0x363d3d373d3d3d363d73([0-9a-f]{40})5af43d82803e903d91602b57fd5bf3/i)?.[1];
  if (clone) return { implementation: getAddress(`0x${clone}`), kind: "EIP-1167 clone", upgradeable: false, admin: null };
  const [impl, admin, beacon, old] = (await Promise.all([IMPLEMENTATION, ADMIN, BEACON, OLD_ZEPPELIN].map((s) => slot(chain, address, s)))).map(addressIn);
  if (impl) return { implementation: getAddress(impl), kind: "EIP-1967 proxy", upgradeable: true, admin: admin ?? null };
  if (old) return { implementation: getAddress(old), kind: "OpenZeppelin proxy", upgradeable: true, admin: null };
  if (beacon) {
    const target = addressIn(await read(chain, beacon, "0x5c60da1b"));
    if (target) return { implementation: getAddress(target), kind: "beacon proxy", upgradeable: true, admin: beacon };
  }
  return null;
}

export interface Activity { sent: number; balance: bigint; sentAgo: { days: number; sent: number } | null }
/** Transactions sent now and a year ago. Only some public nodes keep old state; where none does, `sentAgo` is null. */
export async function activity(chain: Chain, address: Address): Promise<Activity> {
  const count = (at: string): Promise<number> => rpc<Hex>(chain.rpcs, "eth_getTransactionCount", [address, at], 3_000).then(Number);
  const [sent, balance, head] = await Promise.all([count("latest"), rpc<Hex>(chain.rpcs, "eth_getBalance", [address, "latest"]).then(BigInt), rpc<Hex>(chain.rpcs, "eth_blockNumber", []).then(Number)]);
  if (!sent || chain.name === "arbitrum" || chain.name === "bsc") return { sent, balance, sentAgo: null };
  const at = (days: number): Promise<{ days: number; sent: number } | null> => count(`0x${Math.max(1, Math.round(head - (days * 86_400) / chain.blockSeconds)).toString(16)}`).then((n) => ({ days, sent: n }), () => null);
  const [year, month] = await Promise.all([at(365), at(30)]);
  return { sent, balance, sentAgo: year && year.sent > 0 ? year : month ?? null };
}

/** Whether a contract was already there so many days ago; null where no public node keeps state that old. */
export async function existedAgo(chain: Chain, address: Address, days: number): Promise<boolean | null> {
  if (chain.name === "arbitrum" || chain.name === "bsc") return null;
  const head = Number(await rpc<Hex>(chain.rpcs, "eth_blockNumber", []));
  return rpc<Hex>(chain.rpcs, "eth_getCode", [address, `0x${Math.round(head - (days * 86_400) / chain.blockSeconds).toString(16)}`], 3_000).then((c) => !!c && c !== "0x", () => null);
}

/** An ENS resolver may name any web address to read from; only public https hosts are contacted, and redirects are refused. */
async function gateway({ data, sender, urls }: { data: Hex; sender: Address; urls: readonly string[] }): Promise<Hex> {
  for (const template of urls.slice(0, 3)) {
    try {
      const url = new URL(template.replace("{sender}", sender.toLowerCase()).replace("{data}", data));
      if (url.protocol !== "https:" || (url.port && url.port !== "443") || !(await assertPublicHost(url.hostname)).allowed) continue;
      const get = template.includes("{data}");
      const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(3_000), ...(get ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ data, sender }) }) });
      const text = await r.text();
      const answer = text.trim().startsWith("{") ? (JSON.parse(text) as { data?: string }).data : text.trim();
      if (r.ok && /^0x[0-9a-f]*$/i.test(answer ?? "")) return answer as Hex;
    } catch { /* the next gateway */ }
  }
  throw new Error("no ENS gateway answered");
}
const ens = createPublicClient({ chain: mainnet, ccipRead: { request: gateway }, transport: fallback(CHAINS.ethereum.rpcs.map((u) => http(u, { timeout: 4_000, retryCount: 0 }))) });

/** The address an ENS name points to on this network: its own record for the network when it has one, else the main record. */
export async function ensAddress(name: string, chain: Chain): Promise<{ address: Address; own: boolean } | null> {
  const [main, own] = await Promise.all([ens.getEnsAddress({ name }), chain.id === 1 ? null : ens.getEnsAddress({ name, coinType: toCoinType(chain.id) }).catch(() => null)]);
  const address = own ?? main;
  return address ? { address: getAddress(address), own: !!own } : null;
}
/** The name an address calls itself, when that name points back to it. */
export const ensName = (address: Address): Promise<string | null> => ens.getEnsName({ address }).catch(() => null);
