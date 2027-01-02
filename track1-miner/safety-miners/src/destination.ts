/** PAYMENT_DESTINATION_VERIFY: is this the right address to pay? It must match who it should belong to, and be able to receive the asset on that chain. */
import { encodeFunctionData, getAddress, parseAbi, type Address } from "viem";
import { CHAINS, tokenByAddress, tokenBySymbol, type Chain } from "./chains.js";
import { KNOWN_CONTRACTS, mixer } from "./lists.js";
import { FREEZE_NOTE, ensAddress, ensName, listings, mildFreeze, shape } from "./profile.js";
import { code, read, revertReason, rpc, simulate } from "./rpc.js";
import { NOBODY, meta } from "./simulate.js";
import { BadInput, addressesIn, badChecksum, capital, ensNameIn, list, same } from "./text.js";

const erc20 = parseAbi(["function transfer(address,uint256) returns (bool)"]);
const NULLS = new Set(["0x0000000000000000000000000000000000000000", "0x000000000000000000000000000000000000dead"]);

export interface Resolved { address: Address; how: string; own?: boolean }
/** Who the recipient's words point to: an address, an ENS name, a token's contract or a well-known contract. Null when nothing on chain can say. */
export async function resolveRecipient(recipient: string, chain: Chain): Promise<Resolved | { name: string; missing: true } | null> {
  const direct = addressesIn(recipient)[0];
  if (direct) return { address: direct, how: "the address given" };
  const name = ensNameIn(recipient);
  if (name) { const r = await ensAddress(name, chain); return r ? { address: r.address, how: `${name}${r.own ? `'s own ${chain.label} record` : ""}`, own: r.own || chain.id === 1 } : { name, missing: true }; }
  // "the USDC token contract", "Circle USDC contract address". "Alice's USDC address" is a person's, so any other word in front means no match.
  const sym = recipient.trim().match(/^(?:(?:the|official|real|genuine|native|circle(?:['’]s)?|tether(?:['’]s)?)\s+){0,3}\$?([a-z]{2,8})\s+(?:token|coin|contract)(?:\s+(?:token|coin|contract|address)){0,2}$/i)?.[1];
  const token = sym ? tokenBySymbol(chain, sym) : null;
  if (token) return { address: token.address, how: `the ${token.symbol} token contract on ${chain.label}` };
  const want = recipient.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const known = KNOWN_CONTRACTS.filter(([, n, only]) => (!only || only === chain.name) && want === n.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim());
  return known.length === 1 ? { address: getAddress(known[0]![0]), how: `${known[0]![1]} on ${chain.label}` } : null;
}

export async function verifyDestination(input: { address: string; recipient: string; asset: string }, chain: Chain): Promise<Record<string, unknown>> {
  const typed = input.address.match(/0x[0-9a-fA-F]{40}(?![0-9a-zA-Z])/)?.[0], typedName = typed ? null : ensNameIn(input.address);
  if (!typed && !typedName) throw new BadInput("give the destination as a full 0x address or an ENS name");
  const from = typed ? { address: getAddress(typed.toLowerCase()), how: "" } : await ensAddress(typedName!, chain).then((r) => (r ? { address: r.address, how: typedName! } : null));
  if (!from) return unverified(`${typedName} has no address record, so there is nothing to pay.`, { resolved_address: null });
  const dest = from.address;

  const assetText = input.asset.trim(), nativeAsked = !assetText || [chain.native, "ETH", "ETHER", "NATIVE"].includes(assetText.toUpperCase());
  const assetAddress = addressesIn(assetText)[0], assetSymbol = assetText.replace(/^[\d.,\s$]+/, "").split(/\s/)[0] ?? "";
  const token = nativeAsked ? null : assetAddress ? tokenByAddress(chain, assetAddress) ?? { symbol: (await meta(chain, assetAddress))?.symbol ?? "the token", address: assetAddress, decimals: 0 } : tokenBySymbol(chain, assetSymbol);
  const assetName = token?.symbol ?? (nativeAsked ? chain.native : assetText.slice(0, 20));

  const probe = token ? { from: NOBODY, to: token.address, data: encodeFunctionData({ abi: erc20, functionName: "transfer", args: [dest, 0n] }) } : { from: NOBODY, to: dest, value: 1n };
  const [target, s, l, sent, test, reverse] = await Promise.all([
    resolveRecipient(input.recipient, chain), shape(chain, dest), listings(chain, dest), rpc<string>(chain.rpcs, "eth_getTransactionCount", [dest, "latest"]).then(Number),
    nativeAsked || token ? simulate(chain, [[probe]], { [NOBODY]: 10n ** 18n }).then((x) => x.results[0]![0]!) : null, typedName ? null : ensName(dest),
  ]);
  const problems: string[] = [], notes: string[] = [], resolved = target && "address" in target ? target : null;
  const matches = resolved ? same(resolved.address, dest) : null;
  if (typed && badChecksum(typed)) problems.push("the address's capital letters do not fit its checksum, so a character was probably mistyped");
  if (NULLS.has(dest.toLowerCase())) problems.push("it is a burn address: anything sent there is lost");
  const mild = mildFreeze(l.flags, s.kind);
  for (const f of l.flags) (mild ? notes : problems).push(f.text);
  if (mild) notes.push(FREEZE_NOTE);

  // Can it receive the asset here?
  let canReceive: boolean | null = test ? test.ok : null;
  if (test && !test.ok) problems.push(`a trial transfer of ${assetName} to it fails: ${revertReason(test.errorData, test.error)}`);
  if (!nativeAsked && !token) notes.push(`${assetName} is not a token this service knows on ${chain.label}, so receiving it was not tried; give its contract address`);
  const isToken = tokenByAddress(chain, dest);
  if (s.kind === "contract" && ((token && same(token.address, dest)) || (isToken && !(nativeAsked && same(dest, chain.wrapped))))) { canReceive = false; problems.push("it is a token's own contract: tokens sent there cannot be taken out again"); }
  const safe = s.kind === "contract" ? await read(chain, dest, "0xe75235b8").catch(() => null) : null;
  if (s.kind === "contract" && !isToken && !safe && !l.label) notes.push("it is a contract: only its own code can move what it receives, so confirm the recipient controls it");
  if (safe) notes.push(`it is a multi-signature wallet needing ${Number(BigInt(safe))} signature${BigInt(safe) === 1n ? "" : "s"}`);

  // A contract wallet on one network is nothing on another, though the address looks the same.
  const ownRecord = (resolved?.own && matches) || false;
  if (s.kind === "wallet" && sent === 0) {
    const others = (await Promise.all(Object.values(CHAINS).filter((c) => c.name !== chain.name).map(async (c) => ((await code(c, dest).catch(() => "0x")).replace(/^0xef0100.*/i, "0x") !== "0x" ? c.label : null)))).filter((x): x is string => !!x);
    if (others.length && !(ownRecord && chain.id !== 1)) { canReceive = false; problems.push(`it is a contract on ${list(others)} but has no code on ${chain.label}: funds sent there on ${chain.label} could be out of reach`); }
    else if (!others.length) notes.push(`it has never sent a transaction on ${chain.label}, which is normal for a new address but means nothing confirms it is in use`);
  }
  if (resolved && matches && resolved.own === false) notes.push(`${input.recipient.trim()} sets no separate ${chain.label} address; its main record is used`);

  const who = input.recipient.trim().slice(0, 80) || "the recipient";
  // A list that did not answer may be the one that names the address, so the match alone is not enough for a yes.
  const verified = matches === false || problems.length ? false : !matches ? false : canReceive === true && !l.unread.length ? true : null;
  let lead: string;
  if (matches === false) lead = `No: ${dest} is not ${who}'s address. ${resolved!.how.startsWith("the ") ? capital(resolved!.how) : resolved!.how} is ${resolved!.address}. Do not send.`;
  else if (matches && problems.length) lead = `Do not send: the address matches ${who}, but ${list(problems.slice(0, 2))}.`;
  else if (matches && verified) lead = `Yes: ${dest} is ${who}${resolved!.how === "the address given" ? "" : `'s address (${resolved!.how})`}, and it can receive ${assetName} on ${chain.label}.`;
  else if (matches) lead = `Not fully verified: ${dest} matches ${who}, but ${l.unread.length ? `${list(l.unread)} did not answer, so it was not fully checked` : `receiving ${assetName} on ${chain.label} was not confirmed`}.`;
  else if (target && "missing" in target) lead = `Not verified: ${target.name} has no address record, so it cannot be matched to ${dest}.`;
  else lead = `Not verified: nothing on chain ties ${dest} to "${who}"${problems.length ? `, and ${list(problems.slice(0, 2))}` : ""}. Ask the recipient to confirm the full address another way, or to give an ENS name.`;
  if (reverse && matches !== true) notes.push(`the address calls itself ${reverse} in ENS, which shows a name its owner chose, not who they are`);
  if (!who || who === "the recipient") notes.push("no recipient was named");
  return {
    answer: lead, verified, is_contract: s.kind === "contract", resolved_address: resolved?.address ?? null, summary: lead,
    destination: dest, destination_type: s.kind, recipient: who, matches_recipient: matches, resolved_by: resolved?.how ?? null, can_receive: canReceive, asset: assetName, problems, notes,
    destination_ens_name: reverse ?? typedName, known_as: l.label ?? mixer(dest), lists_checked: l.checked, lists_not_read: l.unread,
    method: "ENS records read on Ethereum; a trial transfer run on a public node without being sent.",
  };
  function unverified(text: string, more: Record<string, unknown>): Record<string, unknown> { return { answer: text, verified: false, is_contract: null, summary: text, ...more }; }
}
