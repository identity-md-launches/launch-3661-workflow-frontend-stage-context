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
| --err | #ff8a8a | errors, negative user share |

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
- **Connect control** (`ConnectSheet`): "Connect" opens a sheet listing EIP-6963 wallets by their
  own name and icon, then Coinbase Wallet; "Browser wallet" only when none were announced. On a
  phone with no injected wallet: Open in MetaMask / Coinbase Wallet / Rabby / Phantom, then Coinbase
  Smart Wallet. 48px rows, 28px marks, one × (32px), closes by backdrop and Escape. Connected:
  "0x1234…abcd · Disconnect". Wrong chain: "Switch to Ethereum".
- **Engine rules card**: 2-column field grid (chain, loan token, sender address full width, min
  profit, max size, max cost, max gas), full-width "Start engine" (becomes "Update rules" + "Stop
  engine" when rules are active), one live status line under it, then route-token chips.
- **Status card**: definition list, label left, value right; pill shows Live / Paused by owner.
- **Opportunity board**: token chips (toggle buttons, `aria-pressed`), the list of gaps that clear
  fees, then one table of every watched pair (Pair, Route, Gap, Fees, Edge; numbers right-aligned,
  mono). Tables scroll inside their own wrapper, never the page.
- **Trade log**: table (Block, User, Lender, Loan, Gross, User 90%, Operator 10%) or an empty line
  stating the scanned block; "Only mine" checkbox when connected; Retry on a failed scan.
- **Profit split**: 36px bar (90% accent, 10% raise), two inputs, two computed values.
- **Buttons**: 44px minimum height, 600 weight, four visible states (rest, hover, pressed,
  `:focus-visible` 2px ring offset 2px), disabled at 60% opacity. Chips 36px high with 8px gaps.

## Responsive behavior

- Below 960px: one column in task order: rules, opportunities, status, trade log, split (CSS
  `order` on flattened columns). 16px page padding. At 390x844 the h1, the sentence, every rules
  field and "Start engine" (bottom edge near 644px) are on the first screen.
- 960px and up: two columns, 340–420px rules/status/split on the left, board and log on the right;
  24px padding and gaps.
- Below 640px the connect sheet is a bottom sheet; above it is centered.
- Below 360px, and below 520px while a wallet is connected, the brand name is visually hidden
  (still read by screen readers) so the wallet control fits; the mark remains the home link.
- Reduced motion removes the 120ms color transitions; there is no other motion.
