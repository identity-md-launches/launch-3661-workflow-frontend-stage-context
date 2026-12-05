# Frontend validation

Site source `web/`, export `dist/`. First round and this revision run on 2026-12-05 against Ethereum mainnet state (executor
deployed at block 26566330, paused, lenders unset, no trades yet).

## Deployment handoff checks

- `docs/abi/FlashLoanArbitrage.json` at source commit 4252862 (HEAD): canonical keccak (sorted keys,
  no whitespace) = `428bb0d9…4ddcc4`, equal to the handoff `abiHash`. `web/scripts/manifest.mjs`
  repeats this check on every build and fails on mismatch; the page repeats it at load.
- `eth_getCode` at `0x512c9c2f…fa54` on chain 1 is non-empty; `paused()` = true, `owner()` =
  `operator()` = 0x683fa5d8…998b.
- `dist/imd-deployment.json`: version, launchId, chainId, sourceCommit, attestationHash and the
  contract entry copied from the handoff; `network` and `walletAddChain` copied from network.json;
  no `poolKey` because the handoff has none. 8 assets with SHA-256, total export about 779 KiB.
- Tokens and factories in `web/src/tokens.ts` checked on chain: each token's `symbol()` matches and
  each factory has code. This caught a malformed WBTC address, fixed before the final build.

## Build and typecheck

- `npm run typecheck` (tsc 7 `--noEmit`): exit 0.
- `npm run build`: success. Vite notes `node:worker_threads` externalized from an unused ox module.

## Interaction test (revision: Playwright Chromium 159, built export, mocked chain)

The revision test serves `dist/` from a local static server and answers both manifest RPC URLs from
a mock chain that decodes Multicall3 `aggregate3` subcalls. That lets it fail individual
`getReserves` / `routeTokens` calls, delay one block's reply and move the head. A mock EIP-6963
wallet records `eth_sendTransaction`. 44/44 passed:

- Trade log: with the first `eth_blockNumber` delayed 2.4 s it reads "Reading latest block…", and
  "No trades yet. Scanned to block 26,566,425" only after the log scan reaches that head.
- Spreads: prices 0.000500000 / 0.000503005, 30 + 30 bps fees: nothing listed, table edge −0.17
  (compounded). A 200 bps gap lists "+138.89 bps estimated edge before price impact and gas". On the
  next head, with prices equalized and that block's Multicall3 delayed 3 s, the board shows "Loading
  quotes for block 26,566,427…" with no number from the previous block, then the new result.
  `success=false` for both `getReserves`: "Pool data unavailable" for USDC/WETH, no "gap closed" text.
- Wallet sheet: Enter on Connect focuses ×; Shift+Tab and Tab stay inside; Escape closes and focus
  returns to Connect.
- Status: "Executor status", "Paused by owner" and "Engine status unavailable"; in a run with
  `paused()=false` it reads "Unpaused" and never "Live". The intro has the authorize wording.
- Rules: pill "Not authorized for WETH"; "Authorize engine" sends `setRules(WETH, {…, maxAmount
  10e18, enabled true})`; no Running / Start / Stop wording before or after. With USDC, Max size
  1.0000009 shows "Use at most 6 decimal places." and disables the action; 1.000001 clears it.
- Route tokens: failed USDC `routeTokens` read: chip disabled with "Permission unavailable" and a
  Reread button; readable chips toggle. Adding 0xd34a…63b7 lists "IMD" (read via `symbol()`), and
  clicking it sends `setRouteToken(IMD, true)`.
- Split: gross 1, cost 0.9 gives "Trade would revert because the cost leaves no user profit." and no
  payouts. Gross 1, cost 0.1 gives operator 0.1, you 0.8.
- Order at 390: sections in DOM order rules, spreads, status, log, split; 12 Tab presses from the
  route-token field reach the footer with focus never moving back up the page.
- Phones (iPhone UA): an EIP-6963-only "Review Wallet" (no `window.ethereum`) is listed first; with
  no wallet, Open in MetaMask / Coinbase Wallet / Rabby / Phantom, then Coinbase Smart Wallet. At
  667x280 the sheet spans y 0–280, × is at y 17–49, the list scrolls (256 vs 202px) and the last
  wallet scrolls into view.
- No horizontal overflow at 320, 390 (connected and not) and 1440; "Authorize engine" ends at
  y 644 on the 390x844 first screen; no page errors. Screenshots at 390 and 1440 were inspected.

Unit check: `rankPairs` with prices 0.000500000/0.000502950/0.000502990 and fees 30/1/30 bps picks
A→B at +27.8201 bps; 0.000500000/0.000503005 at 30/30 gives −0.1700591 bps.

The earlier round's test against live mainnet state (25/25) is superseded by this one; the RPC
here is a mock, so live public-RPC behaviour was not re-exercised in this revision.

## taste@1 probe

`node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` on the final
export: 16/16 checks passed, including contrast and share tags (title "Flash Loan Arbitrage:
authorize your engine"). First-screen prose: 37 words at 390, 90 at 1440 (bar 90).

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

Revision (independent review findings, each reproduced from source before fixing):

8. Writing/fidelity: "Start engine", "Running for WETH", "Live" overstated what one `setRules`
   transaction and an unpaused contract prove (`web/src/App.tsx:170`, `:182`, `:282`, `index.html`,
   `og.png`). Fixed: Authorize engine / Revoke authorization / Rules enabled for WETH; Executor
   status Unpaused / Paused by owner; "Engine status unavailable"; new intro, meta and share image.
9. Data: board kept the previous block during reads and treated failed reads as missing liquidity
   (`web/src/hooks.ts:61`). Fixed: no placeholder data; failed pools are counted per pair and shown
   as "Pool data unavailable".
10. Data: fees were subtracted, not compounded, and only the widest gross gap was scored
    (`web/src/board.ts:55`). Fixed: every buy/sell combination scored with both after-fee factors;
    section renamed "Live pool spreads", values "estimated edge before price impact and gas".
11. UI: route tokens limited to presets (`web/src/App.tsx:239`). Fixed: "Other route token address".
12. Accessibility: focus left the wallet dialog (`web/src/wallet/ConnectSheet.tsx:53`). Fixed:
    initial focus, Tab trap, focus restore.
13. UI: phones hid EIP-6963 wallets (`ConnectSheet.tsx:61`). Fixed: announced wallets first,
    open-in links only when no provider is discovered.
14. Layout: sheet clipped on short viewports (`web/src/styles.css:168`). Fixed: dvh cap, scrolling list.
15. Accessibility: CSS `order` made focus order differ from visual order on phones
    (`styles.css:61`). Fixed: DOM order = phone order; desktop uses grid areas.
16. UI: failed route-token read shown as "off" and toggleable (`App.tsx:258`). Fixed: chips stay
    disabled until the read succeeds; "Checking permission" / "Permission unavailable" + Reread.
17. Forms: parseUnits rounded extra decimals (`App.tsx:147`). Fixed: per-field precision errors.
18. Writing: trade log claimed a scan before any query (`App.tsx:370`). Fixed: staged messages.
19. Data: split calculator showed payouts when the contract reverts (`App.tsx:418`). Fixed.
20. Layout (found while fixing 15): desktop grid areas left a 300px gap above the trade log, and
    clearing the board each block collapsed its table. Fixed: areas `"rules board" "rules log"
    "status log" "split log"`; while loading, pair rows render with "…" values.

Accessibility in source: every input has a visible label; status lines use `role="status"`/
`aria-live`; toggles expose `aria-pressed`; the sheet is `role="dialog"` `aria-modal` with a
labelled title; focus ring 2px; targets 36–48px; taste@1 measured text contrast passing.

## Limitations

- WebKit (Safari) was not run: its Playwright build needs GTK4/GStreamer libraries this machine lacks.
- No real wallet was used; signing, inclusion and the success state ("Included in block N") were not
  exercised against a real transaction. The revision's RPC was a mock (see above).
- Rabby's "Open in" link (`go.rabby.io/mobile/dapp?url=`) is not documented by Rabby and is unverified.
- The spreads board computes mid-price spreads from up to 25 pools across five blue-chip tokens,
  compounding both pool fees; it does not include the owner's long-tail routes, price impact, gas
  or builder tip, so it never calls a row an arbitrage opportunity. The engine's own simulated feed
  and process state are local to the owner's server and not reachable from a public page, so the
  site shows "Engine status unavailable". Showing them needs an authenticated, publicly reachable
  feed from the owner.
- The brief places DESIGN.md and the README at the repository root; this job may write only
  `web/`, `dist/` and `docs/`, so they are `web/DESIGN.md` (copy at `docs/DESIGN.md`) and `web/README.md`.
- Publication (IPFS, ENS name) is done later by the publisher.
