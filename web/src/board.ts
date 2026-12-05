import type { Address } from "viem";
import type { Token, Venue } from "./tokens";

export type Pool = { venue: Venue; address: Address; token0: Token; token1: Token };
export type PoolState = { pool: Pool; price: number; depth0: number; depth1: number };
export type PairRow = {
  key: string;
  base: Token;
  quote: Token;
  pools: number;
  buy?: PoolState;
  sell?: PoolState;
  grossBps: number;
  feeBps: number;
  netBps: number;
};

const Q96 = 2 ** 96;

/** Sorted the way Uniswap sorts pool tokens. */
export const sortTokens = (a: Token, b: Token): [Token, Token] =>
  a.address.toLowerCase() < b.address.toLowerCase() ? [a, b] : [b, a];

export const pairsOf = (tokens: Token[]) => {
  const out: [Token, Token][] = [];
  for (let i = 0; i < tokens.length; i++) for (let j = i + 1; j < tokens.length; j++) out.push(sortTokens(tokens[i], tokens[j]));
  return out;
};

/** token1 per token0, decimal-adjusted, from V2 reserves. */
export const v2Price = (r0: bigint, r1: bigint, d0: number, d1: number) =>
  r0 === 0n ? 0 : (Number(r1) / Number(r0)) * 10 ** (d0 - d1);

/** token1 per token0, decimal-adjusted, from a V3 sqrtPriceX96. */
export const v3Price = (sqrtPriceX96: bigint, d0: number, d1: number) => {
  const r = Number(sqrtPriceX96) / Q96;
  return r * r * 10 ** (d0 - d1);
};

export const units = (raw: bigint, decimals: number) => Number(raw) / 10 ** decimals;

/**
 * One row per watched pair: buy token0 where it is cheapest, sell where it is dearest. The edge is
 * the mid-price gap minus both pools' swap fees, before price impact, gas and builder tip; Morpho
 * and Balancer lend at 0%, so no flash fee is subtracted.
 */
export function rankPairs(states: PoolState[], pairs: [Token, Token][]): PairRow[] {
  return pairs.map(([t0, t1]) => {
    const live = states.filter(
      (s) => s.pool.token0.address === t0.address && s.pool.token1.address === t1.address && s.price > 0
        && s.depth0 >= t0.minDepth && s.depth1 >= t1.minDepth,
    );
    const row: PairRow = { key: `${t0.symbol}/${t1.symbol}`, base: t0, quote: t1, pools: live.length, grossBps: 0, feeBps: 0, netBps: 0 };
    if (live.length < 2) return row;
    let buy = live[0], sell = live[0];
    for (const s of live) { if (s.price < buy.price) buy = s; if (s.price > sell.price) sell = s; }
    if (buy === sell) return row;
    row.buy = buy; row.sell = sell;
    row.grossBps = (sell.price / buy.price - 1) * 10_000;
    row.feeBps = buy.pool.venue.feeBps + sell.pool.venue.feeBps;
    row.netBps = row.grossBps - row.feeBps;
    return row;
  }).sort((a, b) => b.netBps - a.netBps || b.pools - a.pools);
}

/** floor(gross / 10) to the operator, the rest minus the caller's cost to the user, as the contract does. */
export function split(gross: bigint, cost: bigint, feeBps = 1000n, bps = 10_000n) {
  const operator = (gross * feeBps) / bps;
  const user = gross - operator - cost;
  return { operator, user };
}
