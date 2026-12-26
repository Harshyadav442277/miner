/**
 * The major tokens' contracts, so the common symbol questions skip the resolver
 * (GeckoTerminal's pool search, holders.ts addressForSymbol). Read by
 * /token-supply (G213: 437–3055 ms on production for four fresh symbols,
 * 148–162 ms by address) and /token-holders (G217: GeckoTerminal allows 10 calls
 * a minute free, and the symbol lookup timed out at 6 s on production on
 * 2026-10-27).
 *
 * Each entry was checked on 2026-10-27 against two of: Circle's published USDC
 * addresses, the contract's own symbol(), Blockscout's token record, and the
 * GeckoTerminal resolver this replaces (evidence/g213-token-table-2026-10-27).
 * Anything not listed still goes through addressForSymbol.
 *
 * Added 2026-11-27: AAVE, UNI, COMP, MKR, LDO, SHIB, PEPE and ARB on Ethereum (each read on eth.blockscout.com:
 * symbol, name, ERC-20, AAVE 197,372 holders), ARB on Arbitrum and OP on Optimism (the contract's own symbol() over
 * public RPC). The resolver had answered "AAVE" with 0x96f4…4f9d, a look-alike with 9 holders, where txlens reported
 * 197,292; and "Uniswap" ran 7 s to upstream_unavailable.
 *
 * Added 2026-12-26, after ENA, GRT, FDUSD and AERO all came back "the token index did not answer": the contract with that symbol
 * and by far the most holders on Blockscout that day (ENA 110,915 against 274 for the next, GRT 182,712 against 7,808, AERO
 * 818,797 against 292,423). CAKE's own symbol() was read over BNB Chain's public RPC. Symbols with two real claimants (FRAX) are
 * left to the resolver.
 */
export const KNOWN_TOKENS: Record<string, Record<string, string>> = {
  ethereum: { USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7", DAI: "0x6B175474E89094C44Da98b954EedeAC495271d0F", WETH: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", WBTC: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", LINK: "0x514910771AF9Ca656af840dff83E8264EcF986CA",
    AAVE: "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", UNI: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", COMP: "0xc00e94Cb662C3520282E6f5717214004A7f26888", MKR: "0x9f8F72aA9304c8B593d555F12eF6589cC3A579A2",
    LDO: "0x5A98FcBEA516Cf06857215779Fd812CA3beF1B32", SHIB: "0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE", PEPE: "0x6982508145454Ce325dDbE47a25d4ec3d2311933", ARB: "0xB50721BCf8d664c30412Cfbc6cf7a15145234ad1",
    FDUSD: "0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409", ENA: "0x57e114B691Db790C35207b2e685D4A43181e6061", GRT: "0xc944E90C64B2c07662A292be6244BDf05Cda44a7", USDE: "0x4c9EDD5852cd905f086C759E8383e09bff1E68B3",
    PYUSD: "0x6c3ea9036406852006290770BEdFcAbA0e23A0e8", CRV: "0xD533a949740bb3306d119CC777fa900bA034cd52", STETH: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", WSTETH: "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0",
    EURC: "0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c", USDS: "0xdC035D45d973E3EC169d2276DDab16f1e407384F", SNX: "0xC011a73ee8576Fb46F5E1c5751cA3B9Fe0af2a6F", SUSHI: "0x6B3595068778DD592e39A122f4f5a5cF09C90fE2",
    "1INCH": "0x111111111117dC0aa78b770fA6A738034120C302", ENS: "0xC18360217D8F7Ab5e7c516566761Ea12Ce7F9D72", APE: "0x4d224452801ACEd8B2F0aebE155379bb5D594381", SAND: "0x3845badAde8e6dFF049820680d1F14bD3903a5d0",
    MANA: "0x0F5D2fB29fb7d3CFeE444a200298f468908cC942", FET: "0xaea46A60368A7bD060eec7DF8CBa43b7EF41Ad85", ONDO: "0xfAbA6f8e4a5E8Ab82F62fe7C39859FA577269BE3", TUSD: "0x0000000000085d4780B73119b644AE5ecd22b376",
    GHO: "0x40D16FC0246aD3160Ccc09B8D0D3A2cD28aE6C2f", CBBTC: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", WEETH: "0xCd5fE23C85820F7B72D0926FC9b05b43E359b7ee", RLUSD: "0x8292Bb45bf1Ee4d140127049757C2E0fF06317eD",
    USD1: "0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d", IMX: "0xF57e7e7C23978C3cAEC3C3548E3D615c346e79fF" },
  bsc: { CAKE: "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82" },
  base: { USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", WETH: "0x4200000000000000000000000000000000000006", DAI: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb",
    AERO: "0x940181a94A35A4569E4529A3CDfB74e38FD98631", CBBTC: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", EURC: "0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42" },
  arbitrum: { USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", USDT: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", WETH: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", DAI: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", ARB: "0x912CE59144191C1204E64559FE8253a0e49E6548" },
  optimism: { USDC: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", USDT: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", WETH: "0x4200000000000000000000000000000000000006", DAI: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", OP: "0x4200000000000000000000000000000000000042" },
  polygon: { USDC: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", WETH: "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619", DAI: "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063" },
};

/**
 * The mints of the SPL tokens asked for by symbol, read on 2026-12-26 from Jupiter's token list: each is marked verified there and
 * has at least 100 times the holders of the next token of that symbol. "USDC on Solana" was refused as "not an EVM chain".
 */
export const SOLANA_TOKENS: Record<string, string> = {
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", PYUSD: "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
  JUP: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", BONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", WIF: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  PYTH: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", RAY: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", JTO: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL",
  POPCAT: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", TRUMP: "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", PENGU: "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv",
  PUMP: "pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn", FARTCOIN: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump",
};

/** Said with the answer when a listed symbol has a look-alike on the same chain. */
export const TABLE_NOTE: Record<string, string> = {
  USDC: "Circle's native USDC contract was read; a bridged USDC.e, where one exists, is a separate contract.",
  USDT: "Tether's contract was read; on Arbitrum and Polygon it now reports its symbol as USDT0.",
};

/** Token names asked for in place of their symbols. A name is never sent to the resolver, which matched one to a look-alike. */
export const TOKEN_NAMES: Record<string, string> = {
  TETHER: "USDT", TETHERUSD: "USDT", USDCOIN: "USDC", CHAINLINK: "LINK", WRAPPEDETHER: "WETH", WRAPPEDETHEREUM: "WETH",
  WRAPPEDBITCOIN: "WBTC", DAISTABLECOIN: "DAI",
  UNISWAP: "UNI", COMPOUND: "COMP", MAKER: "MKR", LIDO: "LDO", LIDODAO: "LDO", SHIBAINU: "SHIB",
};

export interface NativeCoin { symbol: string; of: string; wrapped: string | null; note: string }

/**
 * Chains' own coins, by symbol and by name. None is an ERC-20 contract, so none has a totalSupply() to read, and
 * the resolver must not be asked: token=ethereum read a contract named "ETHEREUM" (1,000,000,000) and
 * token=solana a meme token (888,888,888,888,888), comparison with the top miners, 2026-11-08.
 */
const NATIVE: NativeCoin[] = [
  { symbol: "ETH", of: "Ethereum (and the gas coin of Base, Arbitrum and Optimism)", wrapped: "WETH", note: "Its supply is set by protocol issuance and the EIP-1559 burn, which is not a contract value." },
  { symbol: "BTC", of: "Bitcoin", wrapped: "WBTC", note: "Bitcoin is not an EVM chain, and its supply is set by the protocol's issuance schedule." },
  { symbol: "SOL", of: "Solana", wrapped: null, note: "SOL is Solana's native coin, whose supply is set by the protocol's issuance schedule, not by a token mint." },
  { symbol: "BNB", of: "BNB Smart Chain", wrapped: null, note: "An ERC-20 representation on another chain is a separate contract: send its address to read it." },
  { symbol: "POL", of: "Polygon PoS (formerly MATIC)", wrapped: null, note: "POL and MATIC also exist as ERC-20 contracts on Ethereum: send the contract address to read one." },
  { symbol: "AVAX", of: "Avalanche C-Chain", wrapped: null, note: "An ERC-20 representation on another chain is a separate contract: send its address to read it." },
];
const NATIVE_ALIASES: Record<string, string> = {
  ETH: "ETH", ETHER: "ETH", ETHEREUM: "ETH", BTC: "BTC", XBT: "BTC", BITCOIN: "BTC", SOL: "SOL", SOLANA: "SOL",
  BNB: "BNB", MATIC: "POL", POL: "POL", POLYGON: "POL", AVAX: "AVAX", AVALANCHE: "AVAX",
};

/** The native coin a symbol or name stands for, or null. Pure. */
export function nativeCoin(symbolOrName: string): NativeCoin | null {
  const s = NATIVE_ALIASES[symbolOrName.replace(/[\s-]+/g, "").toUpperCase()];
  return s ? NATIVE.find((c) => c.symbol === s) ?? null : null;
}

/** The listed contract for a symbol on a chain, in any letter case, or null. Pure. */
export function knownToken(chain: string, symbol: string): string | null {
  return KNOWN_TOKENS[chain]?.[symbol.trim().toUpperCase()] ?? null;
}
