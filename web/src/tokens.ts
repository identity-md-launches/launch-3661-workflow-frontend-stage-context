import type { Address } from "viem";

/**
 * Ethereum mainnet market data the page reads directly from pools: the tokens it offers as loan and
 * route tokens, and the public factories whose pools feed the opportunity board. None of this is
 * the deployment; the executor address, chain and ABI come only from imd-deployment.json.
 */
export type Token = { symbol: string; address: Address; decimals: number; minDepth: number };

export const TOKENS: Token[] = [
  { symbol: "WETH", address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", decimals: 18, minDepth: 5 },
  { symbol: "USDC", address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6, minDepth: 10_000 },
  { symbol: "USDT", address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6, minDepth: 10_000 },
  { symbol: "DAI", address: "0x6B175474E89094C44Da98b954EedeAC495271d0F", decimals: 18, minDepth: 10_000 },
  { symbol: "WBTC", address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", decimals: 8, minDepth: 0.2 },
];

export const tokenBy = (address: string) => TOKENS.find((t) => t.address.toLowerCase() === address.toLowerCase());

export type Venue =
  | { id: string; name: string; kind: "v2"; factory: Address; feeBps: number }
  | { id: string; name: string; kind: "v3"; factory: Address; fee: number; feeBps: number };

const UNI_V3: Address = "0x1F98431c8aD98523631AE4a59f267346ea31F984";
export const VENUES: Venue[] = [
  { id: "univ2", name: "Uniswap V2", kind: "v2", factory: "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f", feeBps: 30 },
  { id: "sushi", name: "SushiSwap", kind: "v2", factory: "0xC0AEe478e3658e2610c5F7A4A2E1777cE9e4f2Ac", feeBps: 30 },
  { id: "univ3-1", name: "Uniswap V3 0.01%", kind: "v3", factory: UNI_V3, fee: 100, feeBps: 1 },
  { id: "univ3-5", name: "Uniswap V3 0.05%", kind: "v3", factory: UNI_V3, fee: 500, feeBps: 5 },
  { id: "univ3-30", name: "Uniswap V3 0.3%", kind: "v3", factory: UNI_V3, fee: 3000, feeBps: 30 },
];

/** Chains the architecture is built to support later. Only the manifest's chain has a deployment. */
export const PLANNED_CHAINS = [
  "Arbitrum", "Base", "Optimism", "zkSync Era", "BNB Chain", "Polygon", "Avalanche", "Linea", "Scroll",
];

/** Lender enum order in FlashLoanArbitrage: 0 Morpho, 1 Balancer V2, 2 Aave V3. */
export const LENDERS = ["Morpho Blue", "Balancer V2", "Aave V3"] as const;

/** First block to scan for executor events: the handoff's deployment block for this contract. */
export const LOG_START_BLOCK = 26566330n;
