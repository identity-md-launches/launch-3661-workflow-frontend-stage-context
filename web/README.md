# Flash Loan Arbitrage website

Static dapp for the deployed `FlashLoanArbitrage` executor on Ethereum (chain 1,
`0x512c9c2f5705fa0f049df5f47192f38edc1afa54`). A visitor connects a wallet, picks the chain, sets
engine rules (`setRules` / `revokeRules` / `setRouteToken`), and watches a per-block board of live
pool spreads, the executor's status, the `ArbitrageExecuted` trade log and the 90/10 profit split.
"Authorize engine" grants the visitor's engine sender permission on chain; it does not start a
process, and the page says so ("Engine status unavailable") because the owner's engine feed is not
reachable from a public page.

Vite 8, React 19, TypeScript, wagmi 3 and viem 2. Source lives in `web/`; the committed static export
lives in the repository-root `dist/`. Design notes: [DESIGN.md](DESIGN.md). Validation record:
[../docs/frontend-validation.md](../docs/frontend-validation.md).

## Install, preview, rebuild

```sh
cd web
npm ci                 # exact versions from package-lock.json
npm run typecheck      # tsc --noEmit
npm run build          # typecheck, vite build into ../dist, then scripts/manifest.mjs
npm run preview        # serves ../dist at http://localhost:4173
```

`npm run build` empties `dist/`, rebuilds it, copies `docs/abi/FlashLoanArbitrage.json` to
`dist/abi/`, checks the ABI's canonical keccak against the handoff's `abiHash` (the build fails on a
mismatch), and writes `dist/imd-deployment.json` with the SHA-256 of every exported file. Commit
`dist/` after every rebuild. `npm run dev` serves the source but has no `imd-deployment.json`;
use `build` + `preview` to see the working site.

## Runtime configuration

The page loads `./imd-deployment.json` at start, then the ABI at its `abiPath`, and verifies the
ABI hash before rendering. Chain id, chain name, public RPCs (`network.rpcUrls`), explorer, executor
address and ABI all come from that file; there is no second address map. `walletAddChain` from the
same file is passed to `wallet_addEthereumChain` when the wallet does not know the chain.
`web/handoff/` holds unchanged copies of the deployment handoff and `network.json` that the
manifest script reads, so the export can be rebuilt without the job's input folder.

`web/src/tokens.ts` holds market data only: the five tokens offered as loan/route tokens, the
Uniswap V2, SushiSwap V2 and Uniswap V3 factories the board reads, the chains planned for later
(shown disabled), and the first block to scan for events (the handoff's deployment block).

## What each part reads or sends

| Part | Source |
|---|---|
| Engine rules | `rules(user, token)`, `routeTokens` for the presets and any added "Other route token address"; sends `setRules` (Authorize engine / Update rules), `revokeRules` (Revoke authorization), `setRouteToken`. Amounts with more decimals than the token are refused before signing. A route chip toggles only after its permission read succeeds. Disabled until a wallet is connected on chain 1 and code exists at the executor address. |
| Executor status | `paused` (Unpaused / Paused by owner), `lendersLocked`, `owner`, `operator`, `lenders(0..2)`, `nonces(user)`, `eth_getCode`, refreshed every block. |
| Live pool spreads | One Multicall3 call per block: V2 `getReserves`, V3 `slot0`, both token balances of every pool. For every buy/sell pool combination, edge = price ratio × (1 − buy fee) × (1 − sell fee) − 1; the best is kept. Only pairs with a positive estimated edge (before price impact and gas) are listed. A new head clears the previous block's numbers until its reads succeed; a pair with a failed read shows "Pool data unavailable". |
| Trade log | `eth_getLogs` for `ArbitrageExecuted` from the deployment block, in ranges that shrink when an RPC refuses a wide range. "No trades yet" appears only after the scan reaches the head. |
| Profit split | `OPERATOR_FEE_BPS` and `BPS` from the contract; calculator mirrors `operator = gross/10`, `user = gross - operator - cost`, and shows "Trade would revert" when `user <= 0`, as the contract reverts. |

The owner-run engine's status server binds to 127.0.0.1 and rejects cross-origin requests by
design, so the page shows on-chain state, not the engine's private feed.

## Checks run (2026-12-05, revision)

- `npm run typecheck`: exit 0. `npm run build`: success; 8 exported assets, about 779 KiB.
- Interaction test (Playwright Chromium 159 on the built export, mocked Ethereum RPC that decodes
  Multicall3, mock EIP-6963 wallet): 44/44 passed. WebKit was not run on this machine.
- `rankPairs` unit check (Node, type stripping): the reviewer's fixtures give −0.1700591 bps and
  +27.8201 bps (pools A→B).
- taste@1 probe: 16/16 passed.

Details, limitations and the design review are in `docs/frontend-validation.md`.
