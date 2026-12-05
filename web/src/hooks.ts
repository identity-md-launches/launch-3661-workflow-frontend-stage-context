import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAbiItem, type AbiEvent, type Address, type Log } from "viem";
import { useBlockNumber, usePublicClient } from "wagmi";
import { useDeployment } from "./context";
import { TOKENS, VENUES, LOG_START_BLOCK, type Token } from "./tokens";
import { pairsOf, rankPairs, units, v2Price, v3Price, type Pool, type PoolState } from "./board";

const ZERO = "0x0000000000000000000000000000000000000000";
const factoryAbi = [
  { type: "function", name: "getPair", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }], outputs: [{ type: "address" }] },
  { type: "function", name: "getPool", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }, { type: "uint24" }], outputs: [{ type: "address" }] },
] as const;
const poolAbi = [
  { type: "function", name: "getReserves", stateMutability: "view", inputs: [], outputs: [{ type: "uint112" }, { type: "uint112" }, { type: "uint32" }] },
  { type: "function", name: "slot0", stateMutability: "view", inputs: [], outputs: [{ type: "uint160" }, { type: "int24" }, { type: "uint16" }, { type: "uint16" }, { type: "uint16" }, { type: "uint8" }, { type: "bool" }] },
] as const;
export const erc20Abi = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
] as const;

/** The latest block, polled through the manifest's public RPCs. */
export const useBlock = () => useBlockNumber({ watch: true }).data;

/** Pools for every watched pair on every venue, found once through the factories. */
function usePools(tokens: Token[]) {
  const client = usePublicClient();
  const pairs = useMemo(() => pairsOf(tokens), [tokens]);
  return useQuery({
    queryKey: ["pools", pairs.map(([a, b]) => a.symbol + b.symbol).join(",")],
    enabled: !!client && pairs.length > 0,
    staleTime: Infinity,
    queryFn: async () => {
      const wanted = pairs.flatMap(([t0, t1]) => VENUES.map((venue) => ({ venue, t0, t1 })));
      const res = await client!.multicall({
        allowFailure: true,
        contracts: wanted.map(({ venue, t0, t1 }) => venue.kind === "v2"
          ? { address: venue.factory, abi: factoryAbi, functionName: "getPair", args: [t0.address, t1.address] } as const
          : { address: venue.factory, abi: factoryAbi, functionName: "getPool", args: [t0.address, t1.address, venue.fee] } as const),
      });
      const pools: Pool[] = [];
      res.forEach((r, i) => {
        if (r.status === "success" && r.result && r.result !== ZERO) pools.push({ venue: wanted[i].venue, address: r.result as Address, token0: wanted[i].t0, token1: wanted[i].t1 });
      });
      return pools;
    },
  });
}

/**
 * Every pool's price and depth at the latest block, in one Multicall3 call per block. Results are
 * keyed by block and never carried into the next one: when a new head is observed the previous
 * block's rows are dropped until that block's reads succeed.
 */
export function useBoard(tokens: Token[]) {
  const client = usePublicClient();
  const block = useBlock();
  const pools = usePools(tokens);
  const pairs = useMemo(() => pairsOf(tokens), [tokens]);
  const states = useQuery({
    queryKey: ["board", block?.toString(), pools.data?.map((p) => p.address).join(",") ?? "", pairs.map(([a, b]) => a.symbol + b.symbol).join(",")],
    enabled: !!client && !!block && !!pools.data,
    queryFn: async () => {
      const list = pools.data!;
      const calls = list.flatMap((p) => [
        p.venue.kind === "v2"
          ? { address: p.address, abi: poolAbi, functionName: "getReserves" } as const
          : { address: p.address, abi: poolAbi, functionName: "slot0" } as const,
        { address: p.token0.address, abi: erc20Abi, functionName: "balanceOf", args: [p.address] } as const,
        { address: p.token1.address, abi: erc20Abi, functionName: "balanceOf", args: [p.address] } as const,
      ]);
      const res = await client!.multicall({ allowFailure: true, contracts: calls, blockNumber: block });
      const out: PoolState[] = [];
      const failed: Pool[] = [];
      list.forEach((pool, i) => {
        const [px, b0, b1] = res.slice(i * 3, i * 3 + 3);
        if (px.status !== "success" || b0.status !== "success" || b1.status !== "success") { failed.push(pool); return; }
        const raw = px.result as readonly bigint[];
        const price = pool.venue.kind === "v2"
          ? v2Price(raw[0], raw[1], pool.token0.decimals, pool.token1.decimals)
          : v3Price(raw[0], pool.token0.decimals, pool.token1.decimals);
        out.push({ pool, price, depth0: units(b0.result as bigint, pool.token0.decimals), depth1: units(b1.result as bigint, pool.token1.decimals) });
      });
      return { block: block!, rows: rankPairs(out, pairs, failed), poolCount: list.length, failed: failed.length, at: Date.now() };
    },
  });
  return { block, pools, board: states };
}

export type Trade = {
  key: string; block: bigint; tx: `0x${string}`; user: Address; token: Address; lender: number;
  amount: bigint; loanFee: bigint; grossProfit: bigint; cost: bigint; operatorProfit: bigint; userProfit: bigint;
};

/** Start wide; public RPCs cap eth_getLogs ranges differently, so a refused range is narrowed and retried. */
const FIRST_CHUNK = 5_000n;
const MIN_CHUNK = 10n;

/** ArbitrageExecuted events from the deployment block onward, scanned in chunks and then per block. */
export function useTradeLog() {
  const { executor } = useDeployment();
  const client = usePublicClient();
  const block = useBlock();
  const event = useMemo(() => getAbiItem({ abi: executor.abi, name: "ArbitrageExecuted" }) as AbiEvent, [executor.abi]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [scanned, setScanned] = useState<bigint>(LOG_START_BLOCK - 1n);
  const [error, setError] = useState<string | null>(null);
  /** True once a scan has reached a head; before that an empty list proves nothing. */
  const [covered, setCovered] = useState(false);
  const busy = useRef(false);
  const chunk = useRef(FIRST_CHUNK);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!client || !block || busy.current || error) return;
    if (scanned >= block) return;
    busy.current = true;
    (async () => {
      let from = scanned + 1n;
      try {
        while (from <= block) {
          const to = from + chunk.current - 1n > block ? block : from + chunk.current - 1n;
          let logs: Log[];
          try {
            logs = await client.getLogs({ address: executor.address, event, fromBlock: from, toBlock: to });
          } catch (e) {
            if (chunk.current <= MIN_CHUNK) throw e;
            chunk.current = chunk.current / 8n > MIN_CHUNK ? chunk.current / 8n : MIN_CHUNK;
            continue;
          }
          if (logs.length) setTrades((t) => [...logs.map(toTrade), ...t].sort((a, b) => Number(b.block - a.block)));
          setScanned(to);
          from = to + 1n;
        }
        setCovered(true);
      } catch (e) {
        setError((e as { shortMessage?: string }).shortMessage ?? (e as Error).message.split("\n")[0]);
      } finally {
        busy.current = false;
      }
    })();
  }, [client, block, scanned, executor.address, event, error, retry]);

  return { trades, scanned, block, covered, error, retry: () => { setError(null); setRetry((n) => n + 1); } };
}

function toTrade(log: Log): Trade {
  const a = (log as unknown as { args: Record<string, unknown> }).args;
  return {
    key: `${log.transactionHash}-${log.logIndex}`, block: log.blockNumber!, tx: log.transactionHash!,
    user: a.user as Address, token: a.token as Address, lender: Number(a.lender),
    amount: a.amount as bigint, loanFee: a.loanFee as bigint, grossProfit: a.grossProfit as bigint,
    cost: a.cost as bigint, operatorProfit: a.operatorProfit as bigint, userProfit: a.userProfit as bigint,
  };
}

export { TOKENS };
