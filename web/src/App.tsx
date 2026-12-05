import { Fragment, useEffect, useMemo, useState } from "react";
import { formatUnits, isAddress, parseUnits, type Abi, type Address } from "viem";
import { useAccount, useBytecode, useChainId, useReadContract, useReadContracts, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { useDeployment } from "./context";
import { ConnectSheet } from "./wallet/ConnectSheet";
import { erc20Abi, useBlock, useBoard, useTradeLog } from "./hooks";
import { LENDERS, PLANNED_CHAINS, TOKENS, tokenBy } from "./tokens";
import { pairsOf, split } from "./board";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const ZERO = "0x0000000000000000000000000000000000000000";
/**
 * A plain non-negative decimal with no more fraction digits than the token has. Rejecting extra
 * digits matters: parseUnits would round them, which can raise a cap or lower a minimum.
 */
const amountError = (v: string, decimals: number): string | null => {
  if (v === "") return null;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(v)) return "Use plain numbers, for example 0.05.";
  const frac = v.split(".")[1] ?? "";
  if (frac.length > decimals) return decimals === 0 ? "Use whole numbers." : `Use at most ${decimals} decimal places.`;
  return null;
};
const num = (v: number, max = 2) => v.toLocaleString("en-US", { maximumFractionDigits: max });
const errText = (e: unknown) => {
  const m = (e as { shortMessage?: string; message?: string })?.shortMessage ?? (e as Error)?.message ?? "Failed";
  return /reject|denied/i.test(m) ? "Request declined in the wallet." : m.split("\n")[0];
};

export function App() {
  const { manifest, executor, chain } = useDeployment();
  const explorer = manifest.network.explorer;
  return (
    <>
      <header className="top">
        <a className="brand" href="./" aria-label="Flash Loan Arbitrage home">
          <img src="./favicon.svg" width={28} height={28} alt="" />
          <span>Flash Loan Arbitrage</span>
        </a>
        <ConnectSheet />
      </header>
      <main className="wrap">
        <section className="intro">
          <h1>Flash-loan arbitrage on your rules</h1>
          <p>Authorize your engine’s sender to trade within the limits you set. Keep 90% of every profitable trade; the operator takes 10%.</p>
        </section>
        {/* Document order is the phone reading order; desktop grid areas place the two columns. */}
        <div className="grid">
          <EngineRules />
          <Opportunities />
          <EngineStatus />
          <TradeLog />
          <ProfitSplit />
        </div>
      </main>
      <footer className="foot">
        <p>
          Executor <a className="mono" href={`${explorer}/address/${executor.address}`} target="_blank" rel="noreferrer">{short(executor.address)}</a> on {chain.name}
          {" · "}Source <span className="mono">{manifest.sourceCommit.slice(0, 7)}</span>
          {" · "}Attestation <span className="mono">{manifest.attestationHash.slice(0, 10)}</span>
        </p>
        <p>Prices come only from on-chain pool reads. Trades are sent privately by the owner's engine, never to the public mempool.</p>
      </footer>
    </>
  );
}

/** Contract reads shared by the rules form and the status panel. */
function useExecutor(token?: Address) {
  const { executor } = useDeployment();
  const { address: account } = useAccount();
  const block = useBlock();
  const c = { address: executor.address, abi: executor.abi } as const;
  const calls: { address: Address; abi: Abi; functionName: string; args?: readonly unknown[] }[] = [
      { ...c, functionName: "paused" },
      { ...c, functionName: "lendersLocked" },
      { ...c, functionName: "owner" },
      { ...c, functionName: "operator" },
      { ...c, functionName: "lenders", args: [0] },
      { ...c, functionName: "lenders", args: [1] },
      { ...c, functionName: "lenders", args: [2] },
      { ...c, functionName: "OPERATOR_FEE_BPS" },
      { ...c, functionName: "BPS" },
      ...(account ? [{ ...c, functionName: "nonces", args: [account] }] : []),
      ...(account && token ? [{ ...c, functionName: "rules", args: [account, token] }] : []),
  ];
  const reads = useReadContracts({ allowFailure: true, contracts: calls as never });
  const { refetch } = reads;
  useEffect(() => { if (block) refetch(); }, [block, refetch]);
  const data = reads.data as { status: string; result?: unknown }[] | undefined;
  const r = data?.map((x) => (x.status === "success" ? x.result : undefined));
  const rules = r?.[10] as readonly [Address, bigint, bigint, bigint, bigint, boolean] | undefined;
  return {
    loading: reads.isPending,
    error: reads.error,
    paused: r?.[0] as boolean | undefined,
    lendersLocked: r?.[1] as boolean | undefined,
    owner: r?.[2] as Address | undefined,
    operator: r?.[3] as Address | undefined,
    lenders: [r?.[4], r?.[5], r?.[6]] as (Address | undefined)[],
    feeBps: r?.[7] as bigint | undefined,
    bps: r?.[8] as bigint | undefined,
    nonce: r?.[9] as bigint | undefined,
    rules,
    refetch,
  };
}

/** Deployed code present at the manifest address: the check that turns transactions on. */
function useCodeVerified() {
  const { executor } = useDeployment();
  const code = useBytecode({ address: executor.address });
  return { verified: !!code.data && code.data !== "0x", checking: code.isPending, failed: code.isError || code.data === "0x" || (code.isSuccess && !code.data) };
}

function EngineRules() {
  const { executor, chain } = useDeployment();
  const { address: account, isConnected, chainId: walletChain } = useAccount();
  const configured = useChainId();
  const code = useCodeVerified();
  const [tokenChoice, setTokenChoice] = useState<string>(TOKENS[0].address);
  const [custom, setCustom] = useState("");
  const tokenAddr = (tokenChoice === "other" ? custom : tokenChoice) as Address;
  const tokenValid = isAddress(tokenAddr);
  const known = tokenBy(tokenAddr);
  const meta = useReadContracts({
    allowFailure: false,
    query: { enabled: tokenValid && !known },
    contracts: [
      { address: tokenAddr, abi: erc20Abi, functionName: "decimals" },
      { address: tokenAddr, abi: erc20Abi, functionName: "symbol" },
    ],
  });
  const decimals = known?.decimals ?? (meta.data ? Number(meta.data[0]) : undefined);
  const symbol = known?.symbol ?? (meta.data ? String(meta.data[1]) : "token");
  const ex = useExecutor(tokenValid ? tokenAddr : undefined);
  const active = ex.rules?.[5] === true;

  const [form, setForm] = useState({ executor: "", minNetProfit: "", maxAmount: "", maxCost: "0", maxGasPrice: "50" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  // Fill the form from the rules already on chain for this wallet and token.
  useEffect(() => {
    if (!ex.rules || !ex.rules[5] || decimals === undefined) return;
    const [exe, min, max, cost, gas] = ex.rules;
    setForm({ executor: exe, minNetProfit: formatUnits(min, decimals), maxAmount: formatUnits(max, decimals), maxCost: formatUnits(cost, decimals), maxGasPrice: formatUnits(gas, 9) });
  }, [ex.rules, decimals]);

  const fieldErr = useMemo(() => decimals === undefined ? {} : {
    minNetProfit: amountError(form.minNetProfit, decimals),
    maxAmount: amountError(form.maxAmount, decimals),
    maxCost: amountError(form.maxCost, decimals),
    maxGasPrice: amountError(form.maxGasPrice, 9),
  } as Partial<Record<keyof typeof form, string | null>>, [form, decimals]);
  const parsed = useMemo(() => {
    if (decimals === undefined) return { error: tokenValid ? "Reading token decimals…" : "Enter a token contract address." };
    const bad = Object.values(fieldErr).find(Boolean);
    if (bad) return { error: `Fix the highlighted field: ${bad}` };
    if (!isAddress(form.executor) || form.executor === ZERO) return { error: "Enter your engine's sender address." };
    if (form.executor.toLowerCase() === executor.address.toLowerCase()) return { error: "The executor cannot be the contract itself." };
    try {
      const v = {
        executor: form.executor as Address,
        minNetProfit: parseUnits(form.minNetProfit || "0", decimals),
        maxAmount: parseUnits(form.maxAmount || "0", decimals),
        maxCost: parseUnits(form.maxCost || "0", decimals),
        maxGasPrice: parseUnits(form.maxGasPrice || "0", 9),
        enabled: true,
      };
      if (v.minNetProfit === 0n) return { error: "Minimum profit must be above zero." };
      if (v.maxAmount === 0n) return { error: "Maximum size must be above zero." };
      if (v.maxGasPrice === 0n) return { error: "Maximum gas price must be above zero." };
      return { value: v };
    } catch {
      return { error: "Use plain numbers, for example 0.05." };
    }
  }, [form, decimals, tokenValid, executor.address, fieldErr]);

  const write = useWriteContract();
  const receipt = useWaitForTransactionReceipt({ hash: write.data });
  useEffect(() => { if (receipt.isSuccess) ex.refetch(); }, [receipt.isSuccess]); // eslint-disable-line react-hooks/exhaustive-deps

  const wrongChain = isConnected && walletChain !== configured;
  const gate = !isConnected ? "Connect a wallet to authorize your engine." : wrongChain ? `Switch your wallet to ${chain.name}.`
    : code.checking ? "Checking the executor's deployed code…" : code.failed ? "No executor code found at the deployed address; transactions are off."
    : !tokenValid ? "Enter a token contract address." : null;
  const pending = write.isPending || (!!write.data && receipt.isLoading);
  const start = () => parsed.value && write.writeContract({ address: executor.address, abi: executor.abi, functionName: "setRules", args: [tokenAddr, parsed.value], chainId: configured });
  const stop = () => write.writeContract({ address: executor.address, abi: executor.abi, functionName: "revokeRules", args: [tokenAddr], chainId: configured });

  const status = write.isPending ? "Confirm in your wallet…"
    : write.data && receipt.isLoading ? "Waiting for the transaction to be included…"
    : receipt.isSuccess ? `Included in block ${receipt.data.blockNumber}.`
    : write.error ? errText(write.error) : receipt.error ? errText(receipt.error) : null;

  return (
    <section className="card area-rules" aria-labelledby="rules-h">
      <div className="card-head">
        <h2 id="rules-h">Engine rules</h2>
        <span className={`pill ${active ? "ok" : ""}`}>{!account ? "Not connected" : ex.rules === undefined ? "Reading rules…" : active ? `Rules enabled for ${symbol}` : `Not authorized for ${symbol}`}</span>
      </div>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); if (!active) start(); }}>
        <label>Chain
          <select defaultValue={chain.id} aria-describedby="chain-note">
            <option value={chain.id}>{chain.name}</option>
            {PLANNED_CHAINS.map((n) => <option key={n} disabled>{n} (not deployed)</option>)}
          </select>
        </label>
        <label>Loan token
          <select value={tokenChoice} onChange={(e) => setTokenChoice(e.target.value)}>
            {TOKENS.map((t) => <option key={t.address} value={t.address}>{t.symbol}</option>)}
            <option value="other">Other address</option>
          </select>
        </label>
        {tokenChoice === "other" && (
          <label className="wide">Token address
            <input className="mono" inputMode="text" autoComplete="off" spellCheck={false} placeholder="0x…" value={custom} onChange={(e) => setCustom(e.target.value.trim())} />
          </label>
        )}
        <label className="wide">Engine sender address
          <input className="mono" name="executor" autoComplete="off" spellCheck={false} placeholder="0x…" value={form.executor} onChange={set("executor")} />
        </label>
        <label>Min profit ({symbol})
          <input name="minNetProfit" inputMode="decimal" placeholder="0.01" value={form.minNetProfit} onChange={set("minNetProfit")} aria-invalid={!!fieldErr.minNetProfit} aria-describedby={fieldErr.minNetProfit ? "minNetProfit-err" : undefined} />
          {fieldErr.minNetProfit && <span className="field-err" id="minNetProfit-err">{fieldErr.minNetProfit}</span>}
        </label>
        <label>Max size ({symbol})
          <input name="maxAmount" inputMode="decimal" placeholder="10" value={form.maxAmount} onChange={set("maxAmount")} aria-invalid={!!fieldErr.maxAmount} aria-describedby={fieldErr.maxAmount ? "maxAmount-err" : undefined} />
          {fieldErr.maxAmount && <span className="field-err" id="maxAmount-err">{fieldErr.maxAmount}</span>}
        </label>
        <label>Max cost ({symbol})
          <input name="maxCost" inputMode="decimal" value={form.maxCost} onChange={set("maxCost")} aria-invalid={!!fieldErr.maxCost} aria-describedby={fieldErr.maxCost ? "maxCost-err" : undefined} />
          {fieldErr.maxCost && <span className="field-err" id="maxCost-err">{fieldErr.maxCost}</span>}
        </label>
        <label>Max gas (gwei)
          <input name="maxGasPrice" inputMode="decimal" value={form.maxGasPrice} onChange={set("maxGasPrice")} aria-invalid={!!fieldErr.maxGasPrice} aria-describedby={fieldErr.maxGasPrice ? "maxGasPrice-err" : undefined} />
          {fieldErr.maxGasPrice && <span className="field-err" id="maxGasPrice-err">{fieldErr.maxGasPrice}</span>}
        </label>
        <div className="actions wide">
          {active ? (
            <>
              <button type="button" className="btn" disabled={!!gate || pending || !parsed.value} onClick={start}>Update rules</button>
              <button type="button" className="btn secondary" disabled={!!gate || pending} onClick={stop}>Revoke authorization</button>
            </>
          ) : (
            <button type="submit" className="btn" disabled={!!gate || pending || !parsed.value}>{pending ? "Authorizing…" : "Authorize engine"}</button>
          )}
        </div>
        <p className="note wide" role="status" aria-live="polite">{status ?? gate ?? parsed.error ?? (ex.paused ? "Authorization saves now; the executor accepts trades only after the owner unpauses it." : "Ready to authorize.")}</p>
      </form>
      <RouteTokens loanToken={tokenAddr} gate={gate} />
      <p className="hint" id="chain-note">Authorize signs one transaction letting your engine's sender trade under these limits; Revoke removes it. Neither starts or stops an engine process.</p>
    </section>
  );
}

type RouteEntry = { address: Address; symbol?: string };

function RouteTokens({ loanToken, gate }: { loanToken: Address; gate: string | null }) {
  const { executor } = useDeployment();
  const { address: account } = useAccount();
  const block = useBlock();
  const [extra, setExtra] = useState<Address[]>([]);
  const [other, setOther] = useState("");
  const same = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
  const presets: RouteEntry[] = TOKENS.filter((t) => !same(t.address, loanToken));
  const entries: RouteEntry[] = [...presets, ...extra.filter((x) => !same(x, loanToken)).map((address) => ({ address }))];
  const symbols = useReadContracts({
    allowFailure: true,
    query: { enabled: extra.length > 0 },
    contracts: extra.map((x) => ({ address: x, abi: erc20Abi, functionName: "symbol" })),
  });
  const symbolOf = (e: RouteEntry) => {
    if (e.symbol) return e.symbol;
    const r = symbols.data?.[extra.findIndex((x) => same(x, e.address))];
    return r?.status === "success" && typeof r.result === "string" && r.result.length <= 12 ? r.result : short(e.address);
  };
  const reads = useReadContracts({
    allowFailure: true,
    query: { enabled: !!account },
    contracts: entries.map((t) => ({ address: executor.address, abi: executor.abi, functionName: "routeTokens", args: [account ?? ZERO, t.address] })) as never,
  });
  const { refetch } = reads;
  useEffect(() => { if (block && account) refetch(); }, [block, account, refetch]);
  const write = useWriteContract();
  const receipt = useWaitForTransactionReceipt({ hash: write.data });
  const [target, setTarget] = useState<string | null>(null);
  const busy = write.isPending || (!!write.data && receipt.isLoading);
  const results = reads.data as { status: string; result?: unknown }[] | undefined;
  /** Known permission only after a successful read; anything else is checking or unavailable. */
  const stateOf = (i: number): "checking" | "unavailable" | boolean => {
    if (!account) return "checking";
    const res = results?.[i];
    if (res?.status === "success" && typeof res.result === "boolean") return res.result;
    if (res || reads.isError) return "unavailable";
    return "checking";
  };
  const anyUnavailable = entries.some((_, i) => stateOf(i) === "unavailable");
  const otherValid = isAddress(other) && other !== ZERO;
  const otherDup = otherValid && (same(other, loanToken) || entries.some((e) => same(e.address, other)));
  const add = () => { if (otherValid && !otherDup) { setExtra((x) => [...x, other as Address]); setOther(""); } };
  return (
    <div className="route">
      <h3>Route tokens</h3>
      <p className="hint">Swap legs may pass only through tokens you allow.</p>
      <ul className="chips">
        {entries.map((t, i) => {
          const st = stateOf(i);
          const sym = symbolOf(t);
          const known = typeof st === "boolean";
          return (
            <li key={t.address}>
              <button type="button" className={`chip ${st === true ? "on" : ""}`} aria-pressed={known ? st : undefined} disabled={!!gate || busy || !known}
                title={t.address}
                onClick={() => { if (!known) return; setTarget(t.address); write.writeContract({ address: executor.address, abi: executor.abi, functionName: "setRouteToken", args: [t.address, !st] }); }}>
                {sym}{busy && target === t.address ? " …" : st === true ? " allowed" : st === "checking" && account ? " · Checking permission" : st === "unavailable" ? " · Permission unavailable" : ""}
              </button>
            </li>
          );
        })}
      </ul>
      {anyUnavailable && <p className="note err" role="status">A permission read failed, so those tokens cannot be toggled. <button type="button" className="btn secondary small" onClick={() => refetch()}>Reread</button></p>}
      <div className="add-row">
        <label>Other route token address
          <input className="mono" autoComplete="off" spellCheck={false} placeholder="0x…" value={other}
            onChange={(e) => setOther(e.target.value.trim())} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
            aria-invalid={other !== "" && (!otherValid || otherDup)} aria-describedby="other-route-err" />
        </label>
        <button type="button" className="btn secondary" disabled={!otherValid || otherDup} onClick={add}>Add</button>
      </div>
      <p className="note" id="other-route-err">{other === "" ? "Adds a token to the list above; then allow or revoke it." : !otherValid ? "Enter a token contract address." : otherDup ? "That token is already listed or is the loan token." : ""}</p>
      {write.error && <p className="note err" role="status">{errText(write.error)}</p>}
    </div>
  );
}

function EngineStatus() {
  const { manifest } = useDeployment();
  const { address: account } = useAccount();
  const ex = useExecutor();
  const code = useCodeVerified();
  const block = useBlock();
  const explorer = manifest.network.explorer;
  const addr = (a?: Address) => !a ? "…" : a === ZERO ? "Not set" : <a className="mono" href={`${explorer}/address/${a}`} target="_blank" rel="noreferrer">{short(a)}</a>;
  const state = ex.paused === undefined ? "Reading…" : ex.paused ? "Paused by owner" : "Unpaused";
  return (
    <section className="card area-status" aria-labelledby="status-h">
      <div className="card-head">
        <h2 id="status-h">Executor status</h2>
        <span className={`pill ${ex.paused === false ? "ok" : ex.paused ? "warn" : ""}`}>{state}</span>
      </div>
      <dl className="kv">
        <dt>Engine process</dt><dd>Engine status unavailable</dd>
        <dt>Latest block</dt><dd className="mono">{block ? block.toLocaleString("en-US") : "…"}</dd>
        <dt>Executor code</dt><dd>{code.checking ? "Checking…" : code.verified ? "Deployed" : "Missing"}</dd>
        {LENDERS.map((name, i) => (<Fragment key={name}><dt>{name} lender</dt><dd>{addr(ex.lenders[i])}</dd></Fragment>))}
        <dt>Lender slots</dt><dd>{ex.lendersLocked === undefined ? "…" : ex.lendersLocked ? "Locked" : "Editable by owner"}</dd>
        <dt>Owner</dt><dd>{addr(ex.owner)}</dd>
        <dt>Operator (10%)</dt><dd>{addr(ex.operator)}</dd>
        {account && <><dt>Your rule nonce</dt><dd className="mono">{ex.nonce?.toString() ?? "…"}</dd></>}
      </dl>
      {ex.error && <p className="note err">Could not read the executor: {errText(ex.error)}</p>}
      <p className="hint">Contract state, read every block. Whether the owner's engine is running or scanning is reported only to the owner's own server, so this page cannot confirm it.</p>
    </section>
  );
}

function Opportunities() {
  const [watch, setWatch] = useState<string[]>(TOKENS.map((t) => t.symbol));
  const tokens = useMemo(() => TOKENS.filter((t) => watch.includes(t.symbol)), [watch]);
  const { block, pools, board } = useBoard(tokens);
  const rows = board.data?.rows ?? [];
  const live = rows.filter((r) => r.buy && r.netBps > 0);
  const failed = board.data?.failed ?? 0;
  const toggle = (s: string) => setWatch((w) => (w.includes(s) ? w.filter((x) => x !== s) : [...w, s]));
  const route = (r: (typeof rows)[number]) => r.unavailable > 0 ? "Pool data unavailable"
    : r.buy && r.sell ? `Buy on ${r.buy.pool.venue.name}, sell on ${r.sell.pool.venue.name}` : "Fewer than two deep pools";
  return (
    <section className="card area-board" aria-labelledby="board-h">
      <div className="card-head">
        <h2 id="board-h">Live pool spreads</h2>
        <span className="pill">{board.data ? `Block ${board.data.block.toLocaleString("en-US")}` : block ? `Loading block ${block.toLocaleString("en-US")}` : "Loading…"}</span>
      </div>
      <div className="chips-row" role="group" aria-label="Tokens to watch">
        {TOKENS.map((t) => (
          <button key={t.symbol} type="button" className={`chip ${watch.includes(t.symbol) ? "on" : ""}`} aria-pressed={watch.includes(t.symbol)} onClick={() => toggle(t.symbol)}>{t.symbol}</button>
        ))}
      </div>
      {tokens.length < 2 ? <p className="empty">Pick at least two tokens to watch.</p>
        : pools.isError || board.isError ? <p className="empty err">Pool reads failed: {errText(pools.error ?? board.error)}. Retrying on the next block.</p>
        : !board.data ? <p className="empty" role="status">{block && pools.data ? `Loading quotes for block ${block.toLocaleString("en-US")}…` : `Reading ${pools.data ? `${pools.data.length} pools` : "pool addresses"}…`}</p>
        : live.length === 0 ? <p className="empty">{failed > 0
            ? `Pool data unavailable for ${failed} ${failed === 1 ? "pool" : "pools"} at block ${board.data.block.toLocaleString("en-US")}; those pairs are marked below. No pair with complete reads has a positive estimated edge.`
            : `No spread clears both pool fees at block ${board.data.block.toLocaleString("en-US")}. Spreads appear here the block they open and vanish the block they close.`}</p>
        : (
          <ul className="opps">
            {live.map((r) => (
              <li key={r.key}>
                <strong>{r.key}</strong>
                <span>{route(r)}</span>
                <span className="mono pos">+{num(r.netBps, 2)} bps estimated edge before price impact and gas</span>
              </li>
            ))}
          </ul>
        )}
      {!board.data && block && pools.data && tokens.length >= 2 && !board.isError && (
        <div className="table-wrap" aria-hidden="true">
          {/* Same rows as the result table, values withheld: the previous block's numbers are never shown. */}
          <table>
            <caption>Loading quotes for block {block.toLocaleString("en-US")}…</caption>
            <thead><tr><th scope="col">Pair</th><th scope="col">Route</th><th scope="col" className="num">Gap</th><th scope="col" className="num">Fees</th><th scope="col" className="num">Est. edge</th></tr></thead>
            <tbody>
              {pairsOf(tokens).map(([a, b]) => (
                <tr key={a.symbol + b.symbol}><th scope="row">{a.symbol}/{b.symbol}</th><td className="muted">Loading…</td><td className="num mono">…</td><td className="num mono">…</td><td className="num mono">…</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {board.data && rows.length > 0 && (
        <div className="table-wrap">
          <table>
            <caption>Every watched pair at block {board.data.block.toLocaleString("en-US")}</caption>
            <thead><tr><th scope="col">Pair</th><th scope="col">Route</th><th scope="col" className="num">Gap</th><th scope="col" className="num">Fees</th><th scope="col" className="num">Est. edge</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <th scope="row">{r.key}</th>
                  <td>{route(r)}</td>
                  <td className="num mono">{r.buy ? num(r.grossBps, 1) : "–"}</td>
                  <td className="num mono">{r.buy ? r.feeBps : "–"}</td>
                  <td className={`num mono ${r.netBps > 0 ? "pos" : ""}`}>{r.buy ? num(r.netBps, 2) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">Mid prices from {board.data?.poolCount ?? "the"} pools, read every block. Estimated edge in basis points compounds both pool fees, before price impact, gas and tip; it is not a simulated trade.</p>
    </section>
  );
}

function TradeLog() {
  const { manifest } = useDeployment();
  const { address: account } = useAccount();
  const { trades, scanned, block, covered, error, retry } = useTradeLog();
  const [mine, setMine] = useState(false);
  const shown = mine && account ? trades.filter((t) => t.user.toLowerCase() === account.toLowerCase()) : trades;
  const explorer = manifest.network.explorer;
  const fmt = (v: bigint, token: Address) => { const t = tokenBy(token); return t ? `${num(Number(formatUnits(v, t.decimals)), 6)} ${t.symbol}` : `${v} raw`; };
  return (
    <section className="card area-log" aria-labelledby="log-h">
      <div className="card-head">
        <h2 id="log-h">Trade log</h2>
        {account && (
          <label className="toggle"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only mine</label>
        )}
      </div>
      {error ? <p className="empty err">Log scan stopped: {error} <button type="button" className="btn secondary small" onClick={retry}>Retry</button></p>
        : shown.length === 0 ? <p className="empty">{block === undefined ? "Reading latest block…" : !covered ? "Scanning executor events…" : `No trades yet. Scanned to block ${scanned.toLocaleString("en-US")}.`}</p>
        : (
          <div className="table-wrap">
            <table>
              <thead><tr><th scope="col">Block</th><th scope="col">User</th><th scope="col">Lender</th><th scope="col" className="num">Loan</th><th scope="col" className="num">Gross</th><th scope="col" className="num">User 90%</th><th scope="col" className="num">Operator 10%</th></tr></thead>
              <tbody>
                {shown.map((t) => (
                  <tr key={t.key}>
                    <th scope="row"><a className="mono" href={`${explorer}/tx/${t.tx}`} target="_blank" rel="noreferrer">{t.block.toString()}</a></th>
                    <td className="mono">{short(t.user)}</td>
                    <td>{LENDERS[t.lender] ?? t.lender}</td>
                    <td className="num mono">{fmt(t.amount, t.token)}</td>
                    <td className="num mono">{fmt(t.grossProfit, t.token)}</td>
                    <td className="num mono pos">{fmt(t.userProfit, t.token)}</td>
                    <td className="num mono">{fmt(t.operatorProfit, t.token)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}

function ProfitSplit() {
  const { executor } = useDeployment();
  const fee = useReadContract({ address: executor.address, abi: executor.abi, functionName: "OPERATOR_FEE_BPS" });
  const bps = useReadContract({ address: executor.address, abi: executor.abi, functionName: "BPS" });
  const feeBps = (fee.data as bigint | undefined) ?? 1000n;
  const base = (bps.data as bigint | undefined) ?? 10_000n;
  const operatorPct = Number((feeBps * 10_000n) / base) / 100;
  const [gross, setGross] = useState("1");
  const [cost, setCost] = useState("0.1");
  const result = useMemo(() => {
    const bad = amountError(gross, 18) ?? amountError(cost, 18);
    if (bad) return { msg: bad };
    const g = parseUnits(gross || "0", 18), c = parseUnits(cost || "0", 18);
    if (g === 0n) return { msg: "Enter a gross profit above zero." };
    const s = split(g, c, feeBps, base);
    if (!s.settles) return { msg: "Trade would revert because the cost leaves no user profit." };
    return { op: formatUnits(s.operator, 18), user: formatUnits(s.user, 18) };
  }, [gross, cost, feeBps, base]);
  return (
    <section className="card area-split" aria-labelledby="split-h">
      <div className="card-head">
        <h2 id="split-h">Profit split</h2>
        <span className="pill">{fee.data !== undefined ? "Read from contract" : "Reading…"}</span>
      </div>
      <div className="bar" role="img" aria-label={`You ${100 - operatorPct}%, operator ${operatorPct}%`}>
        <span className="you" style={{ flexBasis: `${100 - operatorPct}%` }}>You {100 - operatorPct}%</span>
        <span className="op" style={{ flexBasis: `${operatorPct}%` }}>{operatorPct}%</span>
      </div>
      <div className="fields">
        <label>Gross profit
          <input inputMode="decimal" value={gross} onChange={(e) => setGross(e.target.value)} />
        </label>
        <label>Cost repaid to caller
          <input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
        </label>
      </div>
      <div aria-live="polite">
        {"msg" in result ? <p className="note err split-msg">{result.msg}</p> : (
          <dl className="kv">
            <dt>Operator gets</dt><dd className="mono">{result.op}</dd>
            <dt>You get</dt><dd className="mono pos">{result.user}</dd>
          </dl>
        )}
      </div>
      <p className="hint">Gross profit is what remains after repaying the loan and its fee. The operator's {operatorPct}% is taken first; the caller's cost comes out of your share, and a trade reverts unless your remainder is above zero and meets your minimum.</p>
    </section>
  );
}
