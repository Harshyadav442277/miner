/** Chains written by their id. */
const BY_ID: Record<string, string> = {
  "1": "ethereum", "8453": "base", "42161": "arbitrum", "10": "optimism", "137": "polygon", "56": "bsc", "43114": "avalanche",
  "100": "gnosis", "59144": "linea", "534352": "scroll", "324": "zksync", "146": "sonic", "42220": "celo",
};

const NUMBER = "(?:0x[0-9a-f]+|\\d+)";
/** "chain 8453", "chain id: 10", "eip155:137", "chain 1 and chain 8453". "on-chain 10" is not a chain id. */
const IDS = new RegExp(`(?<![-\\w])(?:chains?(?:[\\s_-]*ids?)?|eip155)\\s*[:=#]?\\s*${NUMBER}\\b(?:\\s*(?:,|and|&|vs\\.?|versus)\\s*(?:chain\\s*(?:id\\s*)?)?${NUMBER}\\b)*`, "gi");

/** The chains a text names by id, with where each stands. Pure. */
export function chainIdsIn(text: string): Array<{ chain: string; i: number }> {
  const out: Array<{ chain: string; i: number }> = [];
  for (const m of String(text ?? "").matchAll(IDS)) {
    for (const n of m[0].matchAll(/0x[0-9a-f]+|(?<![\w])\d+/gi)) {
      const chain = BY_ID[String(Number(n[0]))];
      // "eip155:1": the 155 is the namespace, not an id.
      if (chain) out.push({ chain, i: m.index! + n.index! });
    }
  }
  return out;
}

/** Every chain id a text writes, known here or not. A longer hex value is an address or a hash. Pure. */
export function chainNumbersIn(text: string): string[] {
  return [...String(text ?? "").matchAll(IDS)].flatMap((m) => m[0].match(/0x[0-9a-f]+|(?<!\w)\d+/gi) ?? []).filter((n) => n.length <= 12);
}

export const chainIdIn = (text: string): string | null => chainIdsIn(text)[0]?.chain ?? null;
