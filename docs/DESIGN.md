# ConsensusLab — Design System

> Historical design notes. Superseded by [newdesign.md](newdesign.md).
> Old fonts, colors, and motion guidance below are retained for context only. The source of truth for
values is [`src/ui/styles.css`](../src/ui/styles.css) (CSS custom properties).
The canvas reads the same properties through `readTheme()` in
[`src/ui/colors.ts`](../src/ui/colors.ts).

## 1. Direction: monochrome brutalist "luxury terminal"

- **Paper and ink.** The whole UI is two tones plus one signal colour.
- **One red, one meaning.** Red is reserved for the adversary: the attacker
  (Miner 3), the secret chain, reversed payments, slashing. Never use red for
  decoration, errors in general, or emphasis.
- **Hard edges.** Square corners everywhere (`border-radius: 0` is a global
  reset). Thick ink rules. Shadows are solid offsets, never blurred.
- **Glass panels.** Panels are translucent paper over the animated backdrop,
  with a backdrop blur. This is the only soft effect in the system.
- **Terminal voice.** Monospace body text, uppercase tracked labels, ASCII
  affordances (`[x]`, `▸`, `>`, `■ □ ▲ ◆`, `✓`, `↩`).
- **Honest visuals.** Everything drawn reflects real engine state (real
  SHA-256 hashes, real Merkle roots, real balances). No fake progress bars.

## 2. Tokens

### Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#f3f1ec` | `#0c0c0c` | Page, solid cards, button faces |
| `--paper-2` | `#e8e5de` | `#171717` | Hover fill, hints, inset areas |
| `--ink` | `#0b0b0b` | `#f1efea` | Text, rules, shadows, final blocks |
| `--ink-2` | `#5c5a56` | `#9b978f` | Secondary text, labels |
| `--ink-3` | `#b3afa7` | `#3d3b38` | Disabled, dashed dividers, orphans |
| `--red` | `#e10600` | `#ff3b30` | Adversary only (see §1) |
| `--red-soft` | red 8% | red 12% | Background of a red warning hint |
| `--surface` | paper 30% | paper 32% | Glass panel fill |
| `--surface-canvas` | paper 18% | paper 20% | Chain canvas fill |

Miners are told apart by **mark and grey step, not hue** (`--m0..--m3`): ■ □ ▲
in ink/grey, ◆ in red for the attacker.

`--green`, `--border` and `--border-strong` are aliases of `--ink`. They exist
for compatibility; do not introduce new colours behind them.

### Type

| Token | Family | Use |
|---|---|---|
| `--display` | Archivo 800/900 | Wordmark, panel titles, block numbers, step titles |
| `--mono` (= `--sans`) | IBM Plex Mono 400–700 | Everything else |

- Labels, buttons, chips, meta: **uppercase**, `letter-spacing: 0.04–0.08em`,
  11–12.5px.
- Body copy (lede, tour, event log): sentence case, 12.5–16.5px, line-height 1.5–1.7.
- Hashes and addresses stay lowercase; prefix the PoW zeros in bold.
- Numbers use `font-variant-numeric: tabular-nums` (set on `body`).

### Rules, shadows, glass

| Token | Value | Use |
|---|---|---|
| `--rule` | `2px solid ink` | Panel, button, card and control borders |
| `--hair` | `1px solid ink` | Section heading underline, inner dividers |
| `--shadow-sm` | `3px 3px 0 ink` | Buttons at rest |
| `--shadow` | `5px 5px 0 ink` | Panels, button hover |
| `--shadow-lift` | `7px 7px 0 ink` | Floating cards (block card) |

List rows (transactions, steps, log lines) use `1px dashed var(--ink-3)`.
Glass is `background: var(--surface)` plus `backdrop-filter: blur(var(--glass-blur))`
(1.5px), light enough that the backdrop dot grid stays visible. The mini-bar
uses a stronger 14px blur because it floats over content. Use glass
only on panels, the legend and the mini-bar.

## 3. Layout

- Max width 1640px, padding 14–16px. The masthead is separated by a `--rule`
  bottom border.
- Panels are numbered in reading order with a `SectionHead` badge:
  `01 Controls` · `02 Chain` · `03 51% Attack` · `04 Wallets` ·
  `05 Waiting Room` · `06 Event Log`. New panels continue the sequence.
- Stage grid: chain canvas (fluid) + side guide (300–344px). The bottom row is
  the waiting room (270–340px) + event log (fluid). Everything collapses to one
  column below 1120px.
- **Controls are one row** at ≥1120px: playback buttons, a 2px divider, then
  settings. If a new control would break the row, compact it or move it into
  its protocol's panel.
- Every panel has the 10px ink corner square (`.panel::before`).

## 4. Components

All controls wrap a native element (button, checkbox, radio, range) so
keyboard and screen readers work. They live in
[`src/ui/components/Term.tsx`](../src/ui/components/Term.tsx).

| Component | Look | Notes |
|---|---|---|
| `TermButton` | Ruled box, hard shadow; lifts −2px on hover, presses in on click | Variants: `primary` (ink), `danger` (red, adversary actions only), `ghost` (no shadow). Disabled is dashed. |
| `TermToggle` | `[x] LABEL` | Checkbox. |
| `TermSelect` | `> LABEL` + ruled boxes, checked = ink fill with `▸` | Mark options with `danger: true` to fill red when chosen (attacker ≥51%). |
| `TermMeter` | `> LABEL ▮▮▮▯▯▯ READOUT` | Range drawn as cells; the readout is tabular mono. |
| `SectionHead` | Ink number badge + Archivo 900 uppercase title + meta | `filled={false}` gives a hollow badge for inactive sections. |
| Chip | 1.5px ruled, uppercase 10.5px | Red fill for the attacker. |
| Wallet role tag | Tab pinned to the card's top-right corner | Ink tab (paper on the ink victim card), red tab for the attacker. |
| Hint | Dashed ruled box on `--paper-2` | `.warn` is a solid red rule on `--red-soft`. |
| Block card | Solid paper, `--rule`, `--shadow-lift` | Hover preview; click pins. Clamped inside the canvas. |
| Mini-bar | Glass ruled bar, fixed top centre | Appears when the controls scroll out of view. |
| Tour card | Paper, rule, 8px hard shadow; red variant for attack steps | The target ring is square with a hard offset shadow. |

## 5. Canvas language

Block bodies (`blockLook()` in
[`drawChain.ts`](../src/ui/canvas/drawChain.ts)) are shared by the 2D and
WebGL renderers:

| Kind | Fill | Stroke | Meaning |
|---|---|---|---|
| Genesis | ink | ink | Starting balances |
| Main, unconfirmed | paper | ink 2px, hard shadow | On the public chain, `✓n` confirmations |
| Main, final | ink | ink, hard shadow | ≥6 deep: `FINAL` in paper text |
| Private | paper | red dashed | Attacker's secret chain (`HIDDEN`) |
| Competing | paper | ink-2 dashed | Live fork (`FORK`) |
| Orphan | none | ink-3 dashed | Lost the race (`ORPHAN`) |

- Lanes top to bottom: secret (−1) · public (0) · forks (+1, +2). Lane labels
  are uppercase mono on a paper chip.
- Miner cards: paper with an ink shadow. A miner that finds a block flips its
  card while the find is fresh: honest miners to solid ink, Miner 3 to solid red.
- Mining placeholders size their spinning cube with `ghostCube()` so it never
  overlaps the `MINING #` label, in either lane height.
- Canvas text is uppercase except hashes. Use `MONO`/`DISPLAY` from
  `drawChain.ts`, never a hard-coded font string.

**Extending to PoS and PBFT** (see [PLAN.md](PLAN.md)) reuses the same
vocabulary:

- **PoS:** justified = paper with a thick rule, finalized = ink, slashed
  validator = red.
- **PBFT:** replica states in ink/grey, faulty replicas red, a committed block
  = ink immediately (deterministic finality, no `✓n` countdown).

## 6. Motion

- `--ease` `cubic-bezier(0.2, 0.7, 0.1, 1)` for UI, `--ease-glide` for long
  travel (tour card, camera).
- Buttons: 120ms transform/shadow. Hint collapse: 380ms grid-rows.
- Canvas uses frame-rate-independent exponential smoothing
  (`1 - exp(-dt·k)`).
- Big moments only: intro splash, the reversal shockwave, block-found
  ripples. Do not add motion to static information.
- Respect `prefers-reduced-motion`: skip the intro and disable pulses and
  transitions.

### Intro splash contract

[`IntroSplash.tsx`](../src/ui/components/IntroSplash.tsx) samples particles
from the real masthead `<h1>` (computed font, Range positions of each text
run, the `.wm-dot` rect) after `document.fonts` is ready. Its DOM clone copies
the h1's computed typography. **If you change the wordmark markup or font,
keep it plain text nodes + one `.wm-dot` span**, or the handoff will jump.

## 7. Copy and accessibility

- Short, concrete, present tense: "Miner 3 pays Bob, then secretly builds a
  longer chain." Explain the concept, not the button.
- Every interactive element has a visible label; focus is a 2px dashed ink
  outline offset 3–5px and must never be removed.
- Colour is never the only signal: pair red with a mark (◆), a word
  (`HIDDEN`, `SLASHED`) or a dash pattern.
- Minimum text size is 10.5px for chips and 11.5px for controls.

## 8. Do / don't

| Do | Don't |
|---|---|
| Square corners, solid offset shadows | Rounded corners, blurred drop shadows |
| Ink for state, red for the adversary | Green for success, new accent colours |
| Uppercase labels, mono body | Title Case headings, system/SF fonts |
| Reuse `Term*` controls | Custom sliders, switches, pills |
| Translucent paper panels | Opaque white cards, coloured gradients |
