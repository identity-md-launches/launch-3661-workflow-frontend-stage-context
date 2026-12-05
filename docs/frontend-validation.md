# Frontend validation

Site source `web/`, export `dist/`, run on 2026-12-05 against Ethereum mainnet state (executor
deployed at block 26566330, paused, lenders unset, no trades yet).

## Deployment handoff checks

- `docs/abi/FlashLoanArbitrage.json` at source commit 4252862 (HEAD): canonical keccak (sorted keys,
  no whitespace) = `428bb0d9…4ddcc4`, equal to the handoff `abiHash`. `web/scripts/manifest.mjs`
  repeats this check on every build and fails on mismatch; the page repeats it at load.
- `eth_getCode` at `0x512c9c2f…fa54` on chain 1 is non-empty; `paused()` = true, `owner()` =
  `operator()` = 0x683fa5d8…998b.
- `dist/imd-deployment.json`: version, launchId, chainId, sourceCommit, attestationHash and the
  contract entry copied from the handoff; `network` and `walletAddChain` copied from network.json;
  no `poolKey` because the handoff has none. 8 assets with SHA-256, total export about 770 KiB.
- Tokens and factories in `web/src/tokens.ts` checked on chain: each token's `symbol()` matches and
  each factory has code. This caught a malformed WBTC address, fixed before the final build.

## Build and typecheck

- `npm run typecheck` (tsc 7 `--noEmit`): exit 0.
- `npm run build`: success. Vite notes `node:worker_threads` externalized from an unused ox module.

## Interaction test (Playwright Chromium 159, built export)

RPC requests to the manifest's public endpoints were answered from Ethereum mainnet through this
machine's RPC; a mock EIP-6963 wallet recorded requests. 25/25 passed:

- 390x844: h1 present; "Connect" at the top right; "Start engine" bottom edge at 644px (first screen).
- Status reads "Paused by owner" from chain. Board shows a block number and the pair table each block;
  toggling tokens to one shows "Pick at least two tokens", re-adding USDC narrows to WETH/USDC.
- Trade log scans from the deployment block and reports "No trades yet. Scanned to block N".
- Split calculator: gross 1, cost 0.1 gives operator 0.1, user 0.8.
- Sheet lists "Test Wallet" (EIP-6963) then "Coinbase Wallet", no "Injected"; bottom sheet at 390;
  Escape closes it. Connect shows "0x1111…1111 · Disconnect".
- Start engine sends `eth_sendTransaction` to the manifest executor; calldata decodes to
  `setRules(WETH, {executor, minNetProfit 1e16, maxAmount 5e18, maxCost 0, maxGasPrice 40 gwei,
  enabled true})`; the pending line shows "Waiting for the transaction to be included…".
- Wallet on chain 0x2105: control reads "Switch to Ethereum", Start is gated, click sends
  `wallet_switchEthereumChain` 0x1.
- iPhone user agent with no injected wallet: Open in MetaMask, Coinbase Wallet, Rabby, Phantom, then
  Coinbase Smart Wallet.
- No horizontal scroll at 320, 390, 1440 (connected and not). No page errors. Console showed HTTP 400
  responses: the RPC used in the test caps `eth_getLogs` at 10 blocks, and the log scanner narrows
  its range and retries, which is the intended behavior.

## taste@1 probe

`node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` on the final
export: 16/16 checks passed. Type sizes at 390: 13, 15, 17, 28px; at 1440: 13, 15, 17, 40px.
First-screen prose: 40 words at 390, 58 at 1440. The first run failed copy-budget at 1440 (106
words); the hints were shortened. The 390 and 1440 screenshots were inspected: product and main
action on the first screen at 390, two columns at 1440.

## Better Interface review

Coverage: the six domains (accessibility, layout, writing, typography, colors, UI) were applied
from the guide's summary in `.imd/reads/skills/better-interface.md`, the design-critic bar and the
wallet-connectors structure. The full 4,275-line REFERENCE.md was not read section by section within
this run's turn budget; that is a coverage limitation. Rendered checks ran in Chromium only.

Findings and fixes:

1. Layout: "Max cost per trade (WETH)" wrapped and misaligned the field grid at 390
   (`web/src/App.tsx:211`). Fixed: labels shortened to "Min profit", "Max size",
   "Max cost", "Max gas".
2. Writing/UI: sender placeholder was clipped at 390 (`web/src/App.tsx:203`).
   Fixed: placeholder "0x…", the label carries the meaning.
3. UI: "Browser wallet" row had no mark (`web/src/wallet/wallet-icons.ts:4`). Fixed:
   generic wallet mark.
4. Layout: connected header overflowed 92px at 390 and 162px at 320 (`web/src/styles.css:52`).
   Fixed: brand name visually hidden at narrow widths while connected, mark stays.
5. Writing: 106 words of prose on the 1440 first screen (`web/src/App.tsx:357`).
   Fixed: three hints shortened.
6. Data: malformed WBTC address (`web/src/tokens.ts:15`). Fixed and verified on chain.
7. Reliability: `eth_getLogs` range refusals stopped the trade log (`web/src/hooks.ts:94`).
   Fixed: adaptive range, Retry button on failure.

Accessibility in source: every input has a visible label; status lines use `role="status"`/
`aria-live`; toggles expose `aria-pressed`; the sheet is `role="dialog"` `aria-modal` with a
labelled title; focus ring 2px; targets 36–48px; taste@1 measured text contrast passing.

## Limitations

- WebKit (Safari) was not run: its Playwright build needs GTK4/GStreamer libraries this machine lacks.
- No real wallet was used; signing, inclusion and the success state ("Saved in block N") were not
  exercised against a real transaction.
- Rabby's "Open in" link (`go.rabby.io/mobile/dapp?url=`) is not documented by Rabby and is unverified.
- The opportunity board computes mid-price gaps from 25 pools across five blue-chip tokens; it does
  not include the owner's long-tail routes, price impact, gas or builder tip. The engine's own
  per-block feed is local to the owner's server and is not reachable from a public page.
- The brief places DESIGN.md and the README at the repository root; this job may write only
  `web/`, `dist/` and `docs/`, so they are `web/DESIGN.md` (copy at `docs/DESIGN.md`) and `web/README.md`.
- Publication (IPFS, ENS name) is done later by the publisher.
