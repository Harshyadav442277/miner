/**
 * Does an /onchain-metric request ask for something this route reads? "Total value locked at block 24000000" was answered with
 * that block's gas used, verified at confidence 1 (2026-12-29): the word "block" chose the read, and nothing checked that the
 * figure asked for was the figure given. Here the words of the request are accounted for, and what is left over is named in
 * the refusal. Pure.
 */

/** What the route reads, as people write it. Longer phrases first: each is taken out of the text before the next is tried. */
const READ = [
  String.raw`(?:gas\s*(?:units?\s+)?(?:used|usage|consumed|consumption|limit)|how\s+much\s+gas|base\s*fee(?:\s*per\s*gas)?|(?:transaction|tx)\s+(?:fee|status|receipt))`,
  String.raw`(?:(?:block\s+)?(?:tx|txs|transactions?)\s+(?:count|sent)|(?:number|count)\s+of\s+(?:txs?|transactions?)|how\s+many\s+(?:txs?|transactions?)|nonce)`,
  String.raw`(?:(?:native|token|eth|erc\s*-?\s*20)?\s*balance(?:\s*of)?|(?:total|outstanding|circulating|token)?\s*supply)`,
  String.raw`(?:storage(?:\s+(?:slot|value|at))?|slot)(?:\s+(?:0x[\da-f]+|\d+))?`,
  String.raw`(?:transfer|event)s?(?:\s+(?:event|log|amount|value)s?)?(?:\s+(?:field|index))?|logs?(?:\s+index)?|receipt`,
].map((p) => new RegExp(String.raw`(?<![\w-])${p}(?![\w-])`, "gi"));

/** Words of a request that name no figure: the question's own, the block, the chain and the coin. */
const PLAIN = new Set(("a an the of at in on for from to by with and or as did does do is are was were be been has have had what which how much many when where " +
  "tell me about show give get find state check verify confirm establish determine report look up read query return please exact exactly recorded stated latest " +
  "current currently now right today moment then it its this that these there any all value values amount amounts metric metrics data detail details info information summary " +
  "summarize overview describe happened happen stats statistics block blocks height number no hash time timestamp mined chain id network mainnet ledger onchain on-chain rpc node " +
  "ethereum eth ether base arbitrum one optimism op polygon matic pol bsc bnb binance smart avalanche wei gwei units unit address account wallet contract " +
  "holder held hold holds holding own owns owned token erc20 erc721 transaction transactions tx txs txn evm eoa ens used use uses consume consumed carry carried " +
  "say says between utc full fullness utilisation utilization").split(" "));

/** What the text asks for beyond what is read here, or null when every word is accounted for. */
export function unreadWords(text: string, known: string[] = []): string | null {
  let s = ` ${String(text ?? "").slice(0, 600)} `.replace(/\b0x[\da-f]+\b|\b[\w-]+\.eth\b|\beip155:\d+/gi, " ")
    .replace(/([a-z])([A-Z][a-z])/g, "$1 $2").replace(/_/g, " ");
  for (const re of READ) s = s.replace(re, " ");
  const skip = new Set(known.map((k) => k.toLowerCase()));
  const left = s.split(/[^\p{L}\p{N}'’-]+/u).map((w) => w.replace(/^['’-]+|['’-]+$|['’]s$/g, "")).filter((w) => w && !/^\d+$/.test(w) && !PLAIN.has(w.toLowerCase()) && !skip.has(w.toLowerCase()));
  return left.length ? left.join(" ").slice(0, 80) : null;
}

/** What a receipt answers: did it succeed, and which tokens went from whom to whom. */
const RECEIPT = /\b(?:succe\w+|fail\w*|revert\w*|confirmed|status|transfer\w*|mov(?:e|ed|es)|send|sent|sender|receiv\w+|recipient|[Ww]hom?|pay|paid|cost|costs|fees?|gas|[A-Z][A-Z0-9]{1,9})\b/g;
/** The words of a question about a transaction that its receipt does not answer, or null. Pure. */
export const unreadOfReceipt = (question: string): string | null => unreadWords(String(question ?? "").replace(/\b0x[\da-f]+\b/gi, " ").replace(RECEIPT, " "));

/** Does the text name one of the reads? */
export const namesRead = (text: string): boolean => { const s = String(text ?? "").replace(/([a-z])([A-Z][a-z])/g, "$1 $2").replace(/_/g, " "); return READ.some((re) => s.search(re) >= 0); };

/** The token a balance question counts ("How many RPL did 0x… hold?"), upper case as written, or null. */
export function countedToken(question: string): string | null {
  return /\bhow\s+(?:many|much)\s+([A-Z][A-Za-z]?[A-Z0-9]{1,9})\b/.exec(question.replace(/^How/, "how"))?.[1] ?? /\b([A-Z][A-Z0-9]{1,9})\s+(?:token\s+)?balance\b/.exec(question)?.[1] ?? null;
}
