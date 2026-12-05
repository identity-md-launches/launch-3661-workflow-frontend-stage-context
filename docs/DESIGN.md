# DESIGN.md: Flash Loan Arbitrage website

Written from the final source (`web/src/styles.css`, `web/src/App.tsx`, `web/src/wallet/ConnectSheet.tsx`).
It belongs at the repository root by the brief; this job may only write `web/`, `dist/` and `docs/`,
so it lives here and is copied to `docs/DESIGN.md`.

## Idea

A dark operator console: one green accent (#3ddc97) marks money that is yours (profit, active
state, primary action); everything else is neutral grey on near-black.

## Color tokens (`:root` in styles.css)

| Token | Value | Use |
|---|---|---|
| --bg | #0f1115 | page, input fields |
| --surface | #161a21 | cards, connect sheet |
| --raise | #1e232c | pills, secondary buttons, operator share |
| --line | #2b313c | card borders, table rules, dividers |
| --text | #e9ecf1 | primary text, focus ring |
| --muted | #a3acba | labels, hints, captions |
| --accent | #3ddc97 | primary button, positive edge, user share, active chips |
| --accent-ink | #07130d | text on accent |
| --warn | #f5b94a | "Paused by owner" pill |
| --err | #ff8a8a | errors, field errors and invalid-field borders, "Trade would revert" |

Hover states lighten (#5fe6ab on accent, #262c37 / #3a4250 on neutral); pressed lightens again
(#8af0c2). `color-scheme: dark`.

## Typography

System sans (`ui-sans-serif, system-ui, …`) for all prose and controls; system mono
(`ui-monospace, …`, tabular numbers) only for addresses, block numbers and amounts. Weights 400 and
600. One scale of five sizes: 13px (`--fs-s`, labels, hints, tables), 15px (`--fs-b`, body and
controls; inputs render at 16px so iOS does not zoom), 17px (`--fs-m`, card titles, desktop
lead), 22px (`--fs-l`, fatal-error title only), and `clamp(28px, …, 40px)` (`--fs-xl`, the h1,
-0.02em tracking, line-height 1.1). No uppercase or tracked labels.

## Space and shape

4/8/12/16/24/32px steps (`--s1`…`--s6`). Radius 10px on cards and the sheet, 6px on inputs,
buttons and the split bar; pills and chips are fully rounded. Cards have a 1px border and no
shadow; nothing is nested inside a card except dividers.

## Components

- **Header**: mark and name at the left (home link), the connect control at the right.
- **Connect control** (`ConnectSheet`): "Connect" opens a modal sheet listing EIP-6963 wallets by
  their own name and icon first (also on phones), then Coinbase Wallet; "Browser wallet" only when
  none were announced. On a phone with no discovered provider: Open in MetaMask / Coinbase Wallet /
  Rabby / Phantom, then Coinbase Smart Wallet. 48px rows, 28px marks, one × (32px). Focus moves to
  × on open, Tab/Shift+Tab stay inside, Escape or the backdrop closes it, and focus returns to
  Connect. The sheet is capped at the dynamic viewport height minus the top safe area; the header
  stays fixed and the wallet list (`.sheet-list`) scrolls. Connected: "0x1234…abcd · Disconnect".
  Wrong chain: "Switch to Ethereum".
- **Engine rules card**: 2-column field grid (chain, loan token, sender address full width, min
  profit, max size, max cost, max gas). Amounts with more decimals than the token allows get a red
  border and a 13px error under the field ("Use at most 6 decimal places.") and disable the action.
  Full-width "Authorize engine" (becomes "Update rules" + "Revoke authorization" when rules are
  enabled); pill "Rules enabled for WETH" / "Not authorized for WETH"; one live status line. Then
  route tokens: chips whose permission is shown only after a successful read ("· Checking
  permission", "· Permission unavailable" with a Reread button, otherwise a toggle), and an
  "Other route token address" field with an Add button (`.add-row`) that adds any token to the chips.
- **Executor status card**: definition list, label left, value right; pill shows Unpaused / Paused
  by owner; the first row states "Engine status unavailable" because no owner feed is reachable.
- **Live pool spreads**: token chips (toggle buttons, `aria-pressed`), the list of pairs with a
  positive "estimated edge before price impact and gas", then one table of every watched pair
  (Pair, Route, Gap, Fees, Est. edge; numbers right-aligned, mono). While a new block's quotes
  load, the same rows show "Loading…" and "…" so the layout holds without old numbers. A pair with
  a failed read shows "Pool data unavailable". Tables scroll inside their own wrapper, never the page.
- **Trade log**: table (Block, User, Lender, Loan, Gross, User 90%, Operator 10%), or "Reading
  latest block…", "Scanning executor events…", then "No trades yet. Scanned to block N"; "Only
  mine" checkbox when connected; Retry on a failed scan.
- **Profit split**: 36px bar (90% accent, 10% raise), two inputs, two computed values, or one red
  line ("Trade would revert because the cost leaves no user profit.") when the contract would revert.
- **Buttons**: 44px minimum height, 600 weight, four visible states (rest, hover, pressed,
  `:focus-visible` 2px ring offset 2px), disabled at 60% opacity. Chips 36px high with 8px gaps.

## Responsive behavior

- Below 960px: one column in document order: rules, spreads, status, trade log, split, so
  keyboard and screen-reader order match what is seen. 16px page padding. At 390x844 the h1, the
  sentence, every rules field and "Authorize engine" (bottom edge near 644px) are on the first screen.
- 960px and up: CSS grid areas `"rules board" "rules log" "status log" "split log"` (rows
  auto auto auto 1fr): 340–420px rules/status/split on the left, spreads and log on the right;
  24px padding and gaps.
- Below 640px the connect sheet is a bottom sheet; above it is centered. At any height it fits
  the viewport (667x280 measured: sheet 0–280px, × fully visible, list scrolls).
- Below 360px, and below 520px while a wallet is connected, the brand name is visually hidden
  (still read by screen readers) so the wallet control fits; the mark remains the home link.
- Reduced motion removes the 120ms color transitions; there is no other motion.
