/**
 * MINING_HASHPRICE_VERIFY — what one PH/s earns in a day at a Bitcoin block, and
 * what that means for a machine.
 *
 *   hashprice (sats per PH/s per day) = reward x 86400 x 10^15 / (difficulty x 2^32)
 *
 * The reward is that block's subsidy plus fees and the difficulty is derived from
 * its target. Both are read from two independent sources and compared
 * (btc-chain.ts). It is gross expected revenue: no pool fee, no power, no luck.
 *
 * One block's fees are noisy, so a question about now, an average or profit also
 * reads the 144 blocks ending there. A height alone skips that: 144 reads for a
 * figure nobody asked for is load on a free node.
 */
import { btcUsd, esploraBlock, lastBlockBefore, meanReward, rpcBlock, subsidySats, tipHeight, type BlockRead } from "./btc-chain";
import { requestedDate } from "./requested-date";

export interface Machine { efficiency_j_per_th: number | null; power_usd_per_kwh: number | null }

export interface HashpriceResult {
  hashprice_sats_per_ph_day: number | null;
  block_height: number | null;
  block_hash?: string;
  block_time?: string;
  confirmations?: number;
  difficulty?: number;
  hashrate_eh_s?: number;
  reward_sats?: number;
  subsidy_sats?: number;
  fees_sats?: number;
  /** The figure without that block's fees, and which of the two `hashprice_sats_per_ph_day` is. */
  hashprice_excluding_fees_sats_per_ph_day?: number;
  basis?: "subsidy_and_fees" | "subsidy_only";
  /** The UTC day asked about; the block is that day's last. */
  date?: string;
  average_144_blocks_sats_per_ph_day?: number | null;
  hashprice_usd_per_ph_day?: number | null;
  btc_usd?: number | null;
  machine?: { efficiency_j_per_th: number; breakeven_usd_per_kwh: number; power_usd_per_kwh: number | null; margin_usd_per_ph_day: number | null };
  sources_agree?: boolean | null;
  /** Set when the question claimed what an amount of hashrate earns in a day. */
  claim_holds?: boolean;
  sources?: string[];
  formula: string;
  verdict: "verified" | "single_source" | "sources_disagree" | "claim_false" | "not_mined" | "insufficient_input" | "unknown";
  confidence: number;
  reason: string;
  error?: string;
}

const FORMULA = "reward_sats * 86400 * 10^15 / (difficulty * 2^32)";
const round = (n: number, d: number): number => Number(n.toFixed(d));
const say = (n: number, d = 0): string => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Expected satoshis one PH/s earns in a day. Pure. */
export function hashprice(rewardSats: number, difficulty: number): number {
  return (rewardSats * 86_400 * 1e15) / (difficulty * 2 ** 32);
}

/** The block height a caller named: the parameter, or "block 840,000", "height 840000", "#840000". Pure. */
export function askedHeight(param: string, question: string): number | "bad" | null {
  const p = param.trim().replace(/[,_\s]/g, "");
  if (p && !/^(?:latest|tip|current|now)$/i.test(p)) return /^\d{1,9}$/.test(p) ? Number(p) : "bad";
  const m = /\b(?:block(?:\s+(?:height|number|no\.?))?|height)\s*(?:of|at|is|:|=|#)?\s*#?(\d[\d,]*)\b|#(\d[\d,]{3,})\b/i.exec(question);
  const n = Number((m?.[1] ?? m?.[2] ?? "").replace(/,/g, ""));
  return m && Number.isSafeInteger(n) ? n : null;
}

/** A machine's efficiency in J/TH (or W/TH) and a power price in dollars or cents per kWh. Pure. */
export function machineOf(efficiency: string, power: string, question: string): Machine {
  const eff = /(\d+(?:\.\d+)?)/.exec(efficiency)?.[1] ?? /(\d+(?:\.\d+)?)\s*(?:J|W|joules?|watts?)\s*(?:\/|per\s+)\s*(?:TH?|terahash)/i.exec(question)?.[1];
  const cents = /(\d+(?:\.\d+)?)\s*(?:¢|c|cents?)\s*(?:\/|per\s+|a\s+)\s*(?:kWh|kilowatt)/i.exec(`${power} ${question}`)?.[1];
  const dollars = /^\s*\$?\s*(\d*\.?\d+)/.exec(power)?.[1] ?? /\$\s*(\d*\.?\d+)\s*(?:USD\s*)?(?:\/|per\s+|a\s+)\s*(?:kWh|kilowatt)/i.exec(question)?.[1];
  const worded = /(?<![\d.])(\d{1,6}(?:\.\d{1,6})?|\.\d{1,6})\s*(?:US\s*)?(?:dollars?|USD)\s*(?:\/|per\s+|a\s+)\s*(?:kWh|kilowatt)/i.exec(`${power} ${question}`)?.[1];
  const usd = cents ? Number(cents) / 100 : worded ? Number(worded) : dollars ? Number(dollars) : null;
  const e = eff ? Number(eff) : null;
  return { efficiency_j_per_th: e && e > 1 && e < 10_000 ? e : null, power_usd_per_kwh: usd !== null && usd >= 0 && usd < 5 ? usd : null };
}

const refuse = (verdict: HashpriceResult["verdict"], error: string, reason: string, height: number | null = null): HashpriceResult =>
  ({ hashprice_sats_per_ph_day: null, block_height: height, verdict, confidence: verdict === "not_mined" ? 0.95 : 0, formula: FORMULA, error, reason });

/** "excluding transaction fees", "without fees", "subsidy only". Pool fees are another matter. Pure. */
export const withoutFees = (question: string): boolean =>
  /\b(?:exclud(?:e|es|ing)|without|ignoring|not\s+counting|minus)\s+(?:the\s+|any\s+)?(?:(?:transaction|tx|block|network|miner)\s+)?fees\b|\bsubsidy[\s-]only\b|\bfees\s+excluded\b/i.test(question);

/** Sats per PH/s per day. Past 1e13 a double has no exact cents (block 1 printed 100,582,838,058,471,690,000.00). Pure. */
export const rateText = (v: number): string => (v < 1e13 ? say(v, 2) : `about ${say(Number(v.toPrecision(10)))}`);

/**
 * A claim that some hashrate earns more or less than an amount a day, tested against the figure read. Decided only when
 * the hashrate unit (TH or PH) and the money unit are both written: they differ by a thousand and more. Pure.
 */
export function testClaim(question: string, satsPerPh: number, usdPerPh: number | null): { holds: boolean; lead: string } | null {
  if (/\bnot\b|n't\b/i.test(question) || !/\b(?:day|daily)\b/i.test(question) || !/\b(?:earns?|mines?|pays?|makes?|yields?|produces?|hash\s?price)\b/i.test(question)) return null;
  const rate = /(?<![/\w.])(?:(\d[\d,]*(?:\.\d+)?|one|a|each|per)[\s-]*)?(TH|PH)(?:\/s)?\b/i.exec(question);
  const said = /\b(more than|greater than|over|above|at least|less than|under|below|at most)\s+(\$)?\s*(\d[\d,]{0,19}(?:\.\d{1,12})?|\.\d{1,12})(?![\d.]*\d)(?!\s*(?:(?:dollars?|USD|sats?|BTC)\s*)?(?:per\s|a\s|\/)\s*(?:kWh|kilowatt))\s*(BTC\b|bitcoins?\b|sats?\b|satoshis?\b|dollars?\b|USD\b)?/i.exec(question);
  if (!rate || !said || !(said[2] || said[4])) return null;
  const count = rate[1] && /\d/.test(rate[1]) ? Number(rate[1].replace(/,/g, "")) : 1;
  const unit = rate[2]!.toUpperCase(), share = unit === "TH" ? count / 1000 : count;
  const money = said[2] || /dollar|USD/i.test(said[4] ?? "") ? "USD" : /btc|bitcoin/i.test(said[4]!) ? "BTC" : "sats";
  if (money === "USD" && usdPerPh === null) return null;
  const earns = money === "USD" ? usdPerPh! * share : money === "BTC" ? (satsPerPh * share) / 1e8 : satsPerPh * share;
  const level = Number(said[3]!.replace(/,/g, "")), word = said[1]!.toLowerCase();
  const holds = /at least/.test(word) ? earns >= level : /at most/.test(word) ? earns <= level : /less|under|below/.test(word) ? earns < level : earns > level;
  const show = (v: number): string => (money === "USD" ? `$${say(v, v < 1 ? 4 : 2)}` : `${v < 1 ? v.toPrecision(3) : say(v, 2)} ${money}`);
  return { holds, lead: `${holds ? "Yes" : "No"}: ${say(count)} ${unit}/s earns about ${show(earns)} a day, ${holds ? "which is" : "which is not"} ${word} ${show(level)}.` };
}

/** Everything read, combined and stated. Pure. */
export function stateHashprice(height: number, tip: number | null, reads: BlockRead[], mean: number | null, wantMean: boolean,
  price: { usd: number; at: number } | null, machine: Machine, ask: { noFees?: boolean; date?: string | null; reward?: boolean; question?: string } = {}): HashpriceResult {
  const usable = reads.filter((r) => r.reward_sats !== null);
  const main = usable[0];
  if (!main) return refuse("unknown", "upstream_unavailable", `Unknown: neither Bitcoin source returned block ${say(height)}. This is an outage, not a zero hashprice.`, height);
  const both = usable.length > 1 ? usable.every((r) => r.hash === main.hash && r.reward_sats === main.reward_sats && r.difficulty === main.difficulty) : null;
  const names = usable.map((r) => r.source);
  if (both === false) {
    const sides = usable.map((r) => `${r.source} ${r.hash.slice(-12)} with ${r.reward_sats} sats`).join("; ");
    return { ...refuse("sources_disagree", "sources_disagree", `The two sources disagree about block ${say(height)}: ${sides}. No hashprice is given; a block replaced near the tip is the usual cause, so ask again shortly.`, height), sources_agree: false, sources: names };
  }
  const subsidy = subsidySats(height);
  const bare = hashprice(subsidy, main.difficulty);
  const value = ask.noFees ? bare : hashprice(main.reward_sats!, main.difficulty);
  // The subsidy is the same for the whole day, so without fees the block's figure is the day's.
  const avg = mean === null || ask.noFees ? null : hashprice(mean, main.difficulty);
  const fees = Math.max(0, main.reward_sats! - subsidy);
  // A dollar figure for an old block would pair its reward with today's price, so it is given near the tip only.
  const recent = tip !== null && tip - height <= 144;
  const usd = price && recent ? ((avg ?? value) / 1e8) * price.usd : null;
  const e = machine.efficiency_j_per_th;
  const kwh = e ? e * 24 : null; // one PH/s at e J/TH draws e kilowatts
  const plan = e && kwh && usd !== null ? { efficiency_j_per_th: e, breakeven_usd_per_kwh: round(usd / kwh, 4), power_usd_per_kwh: machine.power_usd_per_kwh,
    margin_usd_per_ph_day: machine.power_usd_per_kwh === null ? null : round(usd - kwh * machine.power_usd_per_kwh, 2) } : undefined;
  const figure = ask.date
    ? `On ${ask.date} (UTC) the Bitcoin hashprice${avg !== null ? ` averaged ${say(avg, 2)} sats per PH/s per day over the 144 blocks ending at block ${say(height)}, the day's last; at that block alone it was ${say(value, 2)}.`
      : `${ask.noFees ? ", excluding transaction fees," : ""} was ${say(value, 2)} sats per PH/s per day at block ${say(height)}, the day's last.`}`
    : `Bitcoin hashprice at block ${say(height)}${ask.noFees ? ", excluding transaction fees," : ""} is ${rateText(value)} sats per PH/s per day${ask.noFees ? `; with that block's fees it is ${rateText(hashprice(main.reward_sats!, main.difficulty))}` : ""}.`;
  const paid = `${ask.reward ? `Bitcoin block ${say(height)}` : "That block"} paid ${say(main.reward_sats!)} sats (${say(subsidy)} subsidy, ${say(fees)} fees) at difficulty ${say(main.difficulty)}, which implies about ${say((main.difficulty * 2 ** 32) / 600 / 1e18, 1)} EH/s.`;
  const parts = ask.reward ? [paid, figure] : [figure, paid];
  if (avg !== null && !ask.date) parts.push(`Over the 144 blocks ending there, about a day, it averages ${say(avg, 2)} sats.`);
  else if (avg === null && wantMean && !ask.noFees) parts.push(`The 144-block average could not be read in full, so none is given.`);
  if (usd !== null) parts.push(`That is about $${say(usd, 2)} per PH/s per day at Chainlink's BTC/USD price of $${say(price!.usd)}${avg !== null ? ", using the average" : ""}.`);
  else if (wantMean || e) parts.push(recent ? `No dollar figure is given because the BTC/USD price could not be read.` : `No dollar figure is given: today's BTC price does not belong to an old block.`);
  if (plan) parts.push(`A machine at ${e} J/TH breaks even at $${plan.breakeven_usd_per_kwh.toFixed(4)} per kWh` +
    (plan.margin_usd_per_ph_day === null ? "." : `; at $${machine.power_usd_per_kwh} per kWh it ${plan.margin_usd_per_ph_day >= 0 ? "makes" : "loses"} $${say(Math.abs(plan.margin_usd_per_ph_day), 2)} per PH/s per day before pool fees and other costs.`));
  if (tip !== null && tip - height < 2) parts.push(`The block has ${Math.max(1, tip - height + 1)} confirmation${tip === height ? "" : "s"} and could still be replaced.`);
  parts.push(`Gross expected revenue: pool fees, power and luck are not deducted.`);
  parts.push(both ? `${names.join(" and ")} agree on the block, its reward and its difficulty.` : `Read from ${names[0]} only; the second source did not answer.`);
  const claim = testClaim(ask.question ?? "", avg !== null && ask.date ? avg : value, usd);
  if (claim) parts.unshift(claim.lead);
  else if (plan && plan.margin_usd_per_ph_day !== null && /\b(?:profit\w*|make(?:s)? money|worth|break[\s-]?even|lose|losing)\b/i.test(ask.question ?? "")) {
    const up = plan.margin_usd_per_ph_day >= 0;
    parts.unshift(`${up ? "Yes, profitable" : "No, not profitable"} before pool fees: at ${e} J/TH and $${machine.power_usd_per_kwh} per kWh the machine ${up ? "makes" : "loses"} $${say(Math.abs(plan.margin_usd_per_ph_day), 2)} per PH/s per day.`);
  }
  return {
    ...(claim ? { claim_holds: claim.holds } : {}),
    hashprice_sats_per_ph_day: round(value, 6), block_height: height, block_hash: main.hash, block_time: new Date(main.time * 1000).toISOString(),
    ...(tip !== null ? { confirmations: Math.max(1, tip - height + 1) } : {}),
    ...(ask.date ? { date: ask.date } : {}), basis: ask.noFees ? "subsidy_only" : "subsidy_and_fees", hashprice_excluding_fees_sats_per_ph_day: round(bare, 6),
    difficulty: main.difficulty, hashrate_eh_s: round((main.difficulty * 2 ** 32) / 600 / 1e18, 6),
    reward_sats: main.reward_sats!, subsidy_sats: subsidy, fees_sats: fees,
    average_144_blocks_sats_per_ph_day: avg === null ? null : round(avg, 6),
    hashprice_usd_per_ph_day: usd === null ? null : round(usd, 4), btc_usd: usd === null ? null : price!.usd,
    ...(plan ? { machine: plan } : {}),
    sources_agree: both, sources: [...names, ...(usd !== null ? ["Chainlink BTC/USD on Ethereum"] : [])], formula: FORMULA,
    verdict: claim && !claim.holds ? "claim_false" : both ? "verified" : "single_source", confidence: both ? 0.97 : 0.8, reason: parts.join(" "),
  };
}

export async function mineHashprice(question: string, heightParam = "", efficiencyParam = "", powerParam = ""): Promise<HashpriceResult> {
  // Bounded before any pattern reads it: a long run of digits must not hold the event loop.
  question = question.slice(0, 1_000);
  efficiencyParam = efficiencyParam.slice(0, 100);
  powerParam = powerParam.slice(0, 100);
  const asked = askedHeight(heightParam, question);
  if (asked === "bad") return refuse("insufficient_input", "invalid_height", `"${heightParam.slice(0, 40)}" is not a Bitcoin block height. Send a whole number such as 840000, or leave it out for the latest block.`);
  if (asked === null && /\b(?:ethereum|litecoin|dogecoin|monero|kaspa|LTC|DOGE|XMR|KAS)\b/i.test(question) && !/\bbitcoin|BTC\b/i.test(question)) {
    return refuse("insufficient_input", "unsupported_network", "Only Bitcoin hashprice is computed here. Ask about Bitcoin, with a block height or without one for the latest block.");
  }
  const machine = machineOf(efficiencyParam, powerParam, question);
  const tip = await tipHeight();
  if (asked === null && tip === null) return refuse("unknown", "upstream_unavailable", "Unknown: neither Bitcoin source returned the current height. This is an outage, not a zero hashprice.");
  const date = asked === null ? requestedDate(question) : null;
  const today = new Date().toISOString().slice(0, 10);
  if (asked === null && !date && /\b(?:in|during|for|of|since)\s+(?:(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+)?20\d{2}\b/i.test(question)) {
    return refuse("insufficient_input", "no_day", "A month or a year has no single hashprice. Send a day, such as 1 January 2025, or a block height.");
  }
  if (date && date > today) return refuse("not_mined", "block_not_mined", `${date} has not happened yet, so there is no block to read.`);
  const dayEnd = date && date < today ? Date.parse(`${date}T00:00:00Z`) / 1000 + 86_400 : null;
  if (dayEnd !== null && !Number.isFinite(dayEnd)) return refuse("insufficient_input", "invalid_date", `"${date}" is not a day. Send one such as 1 January 2025, or a block height.`);
  const found = dayEnd === null ? null : await lastBlockBefore(dayEnd, tip!);
  if (dayEnd !== null && found === null) return refuse("unknown", "upstream_unavailable", `Unknown: the last Bitcoin block of ${date} could not be found because the node did not answer. This is an outage, not a zero hashprice.`);
  const height = asked ?? found ?? tip!;
  if (tip !== null && height > tip) return refuse("not_mined", "block_not_mined", `Bitcoin block ${say(height)} has not been mined: the chain is at ${say(tip)}, so it has no hashprice yet.`, height);
  const wantMean = asked === null || machine.efficiency_j_per_th !== null || /\b(?:average|mean|daily|24[\s-]?h|smooth|profit|break[\s-]?even|margin)/i.test(question);
  const recent = tip !== null && tip - height <= 144;
  const [rpc, esp, mean, price] = await Promise.all([
    rpcBlock(height), esploraBlock(height), wantMean ? meanReward(height) : null, recent ? btcUsd() : null,
  ]);
  return stateHashprice(height, tip, [rpc, esp].filter((r): r is BlockRead => r !== null), mean, wantMean, price, machine,
    { noFees: withoutFees(question), date: found === null ? null : date, reward: !/hash\s?price/i.test(question) && /\b(?:pay|paid|earn|earned|reward|split)\b/i.test(question), question });
}
