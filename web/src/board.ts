import type { Address } from "viem";
import type { Token, Venue } from "./tokens";

export type Pool = { venue: Venue; address: Address; token0: Token; token1: Token };
export type PoolState = { pool: Pool; price: number; depth0: number; depth1: number };
export type PairRow = {
  key: string;
  base: Token;
  quote: Token;
  pools: number;
  /** Pools of this pair whose price or balance read failed at this block. */
  unavailable: number;
  buy?: PoolState;
  sell?: PoolState;
  grossBps: number;
  feeBps: number;
  /** Compounded: (sell / buy) x (1 - buy fee) x (1 - sell fee) - 1, in bps. */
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

/** Edge in bps of buying token0 in `buy` and selling it in `sell`, both pool fees compounded. */
export const edgeBps = (buyPrice: number, sellPrice: number, buyFeeBps: number, sellFeeBps: number) =>
  ((sellPrice / buyPrice) * (1 - buyFeeBps / 10_000) * (1 - sellFeeBps / 10_000) - 1) * 10_000;

/**
 * One row per watched pair. Every ordered buy/sell combination of the pair's deep pools is scored
 * by the price ratio times both after-fee factors, and the best one is kept. This is an estimate
 * before price impact, gas and builder tip; Morpho and Balancer lend at 0%, so no flash fee is
 * subtracted. A pair with any failed read is marked unavailable and scores nothing: a failed read
 * is not evidence that a gap closed or liquidity left.
 */
export function rankPairs(states: PoolState[], pairs: [Token, Token][], failed: Pool[] = []): PairRow[] {
  const same = (p: Pool, t0: Token, t1: Token) => p.token0.address === t0.address && p.token1.address === t1.address;
  return pairs.map(([t0, t1]) => {
    const live = states.filter(
      (s) => same(s.pool, t0, t1) && s.price > 0 && s.depth0 >= t0.minDepth && s.depth1 >= t1.minDepth,
    );
    const unavailable = failed.filter((p) => same(p, t0, t1)).length;
    const row: PairRow = { key: `${t0.symbol}/${t1.symbol}`, base: t0, quote: t1, pools: live.length, unavailable, grossBps: 0, feeBps: 0, netBps: -Infinity };
    if (unavailable > 0 || live.length < 2) return row;
    for (const buy of live) for (const sell of live) {
      if (buy === sell) continue;
      const net = edgeBps(buy.price, sell.price, buy.pool.venue.feeBps, sell.pool.venue.feeBps);
      if (net > row.netBps) {
        row.buy = buy; row.sell = sell; row.netBps = net;
        row.grossBps = (sell.price / buy.price - 1) * 10_000;
        row.feeBps = buy.pool.venue.feeBps + sell.pool.venue.feeBps;
      }
    }
    return row;
  }).sort((a, b) => b.netBps - a.netBps || b.pools - a.pools);
}

/** floor(gross / 10) to the operator, the rest minus the caller's cost to the user, as the contract does. */
export function split(gross: bigint, cost: bigint, feeBps = 1000n, bps = 10_000n) {
  const operator = (gross * feeBps) / bps;
  const user = gross - operator - cost;
  /** The contract reverts unless gross > 0 and the user's share strictly exceeds the cost. */
  const settles = gross > 0n && cost >= 0n && user > 0n;
  return { operator, user, settles };
}
