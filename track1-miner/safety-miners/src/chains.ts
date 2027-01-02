/** The networks read, their public nodes, and the contracts every check relies on. */
import { getAddress, type Address } from "viem";

export type ChainName = "ethereum" | "base" | "arbitrum" | "optimism" | "polygon" | "bsc";
export interface Token { symbol: string; address: Address; decimals: number }
export interface Chain {
  name: ChainName; id: number; label: string; native: string; rpcs: string[];
  /** Nodes that serve eth_getLogs without a contract address, and the block span each call may cover. */
  logs: { url: string; span: number } | null;
  blockSeconds: number;
  wrapped: Address;
  tokens: Token[];
  v2Routers: Array<{ name: string; address: Address }>;
  v3: { quoter: Address; router: Address } | null;
}

const list = (rows: Array<[string, string, number]>): Token[] => rows.map(([symbol, address, decimals]) => ({ symbol, address: getAddress(address), decimals }));
const a = (x: string): Address => getAddress(x);

export const CHAINS: Record<ChainName, Chain> = {
  ethereum: {
    name: "ethereum", id: 1, label: "Ethereum", native: "ETH", blockSeconds: 12,
    rpcs: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org", "https://rpc.mevblocker.io"],
    logs: { url: "https://rpc.mevblocker.io", span: 9_000 },
    wrapped: a("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"),
    tokens: list([
      ["WETH", "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", 18], ["USDC", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", 6],
      ["USDT", "0xdAC17F958D2ee523a2206206994597C13D831ec7", 6], ["DAI", "0x6B175474E89094C44Da98b954EedeAC495271d0F", 18],
      ["WBTC", "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", 8], ["CBBTC", "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", 8],
      ["LINK", "0x514910771AF9Ca656af840dff83E8264EcF986CA", 18], ["UNI", "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", 18],
      ["AAVE", "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", 18], ["PYUSD", "0x6c3ea9036406852006290770BEdFcAbA0e23A0e8", 6],
      ["USDS", "0xdC035D45d973E3EC169d2276DDab16f1e407384F", 18], ["USDE", "0x4c9EDD5852cd905f086C759E8383e09bff1E68B3", 18],
      ["GHO", "0x40D16FC0246aD3160Ccc09B8D0D3A2cD28aE6C2f", 18], ["CRVUSD", "0xf939E0A03FB07F59A73314E73794Be0E57ac1b4E", 18],
      ["FRAX", "0x853d955aCEf822Db058eb8505911ED77F175b99e", 18], ["LUSD", "0x5f98805A4E8be255a32880FDeC7F6728C6568bA0", 18],
      ["TUSD", "0x0000000000085d4780B73119b644AE5ecd22b376", 18], ["RLUSD", "0x8292Bb45bf1Ee4d140127049757C2E0fF06317eD", 18],
      ["FDUSD", "0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409", 18], ["USDP", "0x8E870D67F660D95d5be530380D0eC0bd388289E1", 18],
      ["EURC", "0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c", 6], ["SHIB", "0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE", 18],
      ["PEPE", "0x6982508145454Ce325dDbE47a25d4ec3d2311933", 18], ["STETH", "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", 18],
    ]),
    v2Routers: [{ name: "Uniswap v2", address: a("0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D") }, { name: "SushiSwap v2", address: a("0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F") }],
    v3: { quoter: a("0x61fFE014bA17989E743c5F6cB21bF9697530B21e"), router: a("0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45") },
  },
  base: {
    name: "base", id: 8453, label: "Base", native: "ETH", blockSeconds: 2,
    rpcs: ["https://base-rpc.publicnode.com", "https://mainnet.base.org", "https://base.drpc.org"],
    logs: null,
    wrapped: a("0x4200000000000000000000000000000000000006"),
    tokens: list([
      ["WETH", "0x4200000000000000000000000000000000000006", 18], ["USDC", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", 6],
      ["DAI", "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb", 18], ["CBBTC", "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", 8],
      ["EURC", "0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42", 6], ["AERO", "0x940181a94A35A4569E4529A3CDfB74e38FD98631", 18],
    ]),
    v2Routers: [{ name: "Uniswap v2", address: a("0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24") }],
    v3: { quoter: a("0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a"), router: a("0x2626664c2603336E57B271c5C0b26F421741e481") },
  },
  arbitrum: {
    name: "arbitrum", id: 42161, label: "Arbitrum One", native: "ETH", blockSeconds: 0.25,
    rpcs: ["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"],
    logs: { url: "https://arb1.arbitrum.io/rpc", span: 29_000 },
    wrapped: a("0x82aF49447D8a07e3bd95BD0d56f35241523fBab1"),
    tokens: list([
      ["WETH", "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", 18], ["USDC", "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", 6],
      ["USDT", "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", 6], ["DAI", "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", 18],
      ["WBTC", "0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f", 8], ["ARB", "0x912CE59144191C1204E64559FE8253a0e49E6548", 18],
    ]),
    v2Routers: [{ name: "SushiSwap v2", address: a("0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506") }],
    v3: { quoter: a("0x61fFE014bA17989E743c5F6cB21bF9697530B21e"), router: a("0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45") },
  },
  optimism: {
    name: "optimism", id: 10, label: "OP Mainnet", native: "ETH", blockSeconds: 2,
    rpcs: ["https://optimism-rpc.publicnode.com", "https://mainnet.optimism.io"],
    logs: { url: "https://mainnet.optimism.io", span: 9_000 },
    wrapped: a("0x4200000000000000000000000000000000000006"),
    tokens: list([
      ["WETH", "0x4200000000000000000000000000000000000006", 18], ["USDC", "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", 6],
      ["USDT", "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", 6], ["DAI", "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", 18], ["OP", "0x4200000000000000000000000000000000000042", 18],
    ]),
    v2Routers: [],
    v3: { quoter: a("0x61fFE014bA17989E743c5F6cB21bF9697530B21e"), router: a("0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45") },
  },
  polygon: {
    name: "polygon", id: 137, label: "Polygon", native: "POL", blockSeconds: 2,
    rpcs: ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org"],
    logs: null,
    wrapped: a("0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270"),
    tokens: list([
      ["WPOL", "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", 18], ["USDC", "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", 6],
      ["USDT", "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", 6], ["DAI", "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063", 18], ["WETH", "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619", 18],
    ]),
    v2Routers: [{ name: "QuickSwap v2", address: a("0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff") }],
    v3: { quoter: a("0x61fFE014bA17989E743c5F6cB21bF9697530B21e"), router: a("0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45") },
  },
  bsc: {
    name: "bsc", id: 56, label: "BNB Chain", native: "BNB", blockSeconds: 0.75,
    rpcs: ["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.bnbchain.org"],
    logs: null,
    wrapped: a("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c"),
    tokens: list([
      ["WBNB", "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", 18], ["USDC", "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", 18],
      ["USDT", "0x55d398326f99059fF775485246999027B3197955", 18], ["CAKE", "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82", 18],
      ["FDUSD", "0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409", 18],
    ]),
    v2Routers: [{ name: "PancakeSwap v2", address: a("0x10ED43C718714eb63d5aA57B78B54704E256024E") }],
    v3: null,
  },
};

const NAMES: Record<ChainName, string[]> = {
  ethereum: ["ethereum", "eth", "ether", "mainnet", "1", "0x1", "erc20", "erc-20"],
  base: ["base", "8453", "0x2105"],
  arbitrum: ["arbitrum", "arbitrum one", "arb", "42161", "0xa4b1"],
  optimism: ["optimism", "op", "10", "0xa"],
  polygon: ["polygon", "polygon pos", "matic", "pol", "137", "0x89"],
  bsc: ["bsc", "bnb", "bnb smart", "binance smart", "56", "0x38", "bep20", "bep-20"],
};
export const NETWORKS = "Ethereum, Base, Arbitrum One, OP Mainnet, Polygon and BNB Chain";

/** The chain a `chain` parameter names, or null when it is not one read here ("base sepolia" is not Base). Pure. */
export function chainNamed(name: string): ChainName | null {
  let n = name.toLowerCase().replace(/[-_()\s]+/g, " ").trim().replace(/^(?:the |eip155:|chain ?id ?[:=]? ?)/, "");
  while (/ (?:mainnet|network|chain|blockchain|l1|l2)$/.test(n)) n = n.slice(0, n.lastIndexOf(" "));
  return (Object.keys(NAMES) as ChainName[]).find((c) => NAMES[c].includes(n)) ?? null;
}

const IN_TEXT: Array<[ChainName, RegExp]> = [
  ["base", /\bon\s+base\b|\bbase\s+(?:mainnet|chain|network)\b/i], ["arbitrum", /\barbitrum\b/i], ["optimism", /\boptimism\b|\bop mainnet\b/i],
  ["polygon", /\bpolygon\b|\bmatic\b/i], ["bsc", /\bbsc\b|\bbnb (?:smart )?chain\b|\bbinance smart chain\b/i], ["ethereum", /\bethereum\b|\beth mainnet\b/i],
];
const TESTNET = /\b(?:sepolia|goerli|holesky|hoodi|amoy|mumbai|testnet)\b/i;
const ELSEWHERE = /\b(solana|tron|bitcoin|avalanche|fantom|gnosis|linea|scroll|zksync|sui|aptos|ton)\b/i;

/** The chain to read. `refused` names one that was asked for and is not read, so no other network's answer is given instead. Pure. */
export function pickChain(param: string, text: string): { chain: Chain; assumed: boolean } | { refused: string } {
  const p = param.trim();
  if (p && !/^(?:unknown|null|none|n\/a|undefined|any|not specified|unspecified)$/i.test(p)) {
    const found = chainNamed(p);
    return found ? { chain: CHAINS[found], assumed: false } : { refused: p.slice(0, 40) };
  }
  const test = text.match(TESTNET)?.[0];
  if (test) return { refused: test };
  const hit = IN_TEXT.find(([, re]) => re.test(text));
  if (hit) return { chain: CHAINS[hit[0]], assumed: false };
  const other = text.match(new RegExp(`\\bon\\s+${ELSEWHERE.source}`, "i"))?.[1];
  return other ? { refused: other } : { chain: CHAINS.ethereum, assumed: true };
}

/** "USD₮", "usdc.e": the listed token a symbol names on this chain. Pure. */
export function tokenBySymbol(chain: Chain, symbol: string): Token | null {
  const s = symbol.trim().replace(/^\$/, "").toUpperCase();
  return chain.tokens.find((t) => t.symbol === s) ?? null;
}
export const tokenByAddress = (chain: Chain, address: string): Token | null => chain.tokens.find((t) => t.address.toLowerCase() === address.toLowerCase()) ?? null;
