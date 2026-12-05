# ConsensusLab — Design System & UI Specification

This document specifies the visual design language, token architecture, layout invariants, 2D/WebGL canvas vocabulary, and motion choreography used across **ConsensusLab**.

The source of truth for CSS custom properties is [`src/ui/styles/foundation.css`](../src/ui/styles/foundation.css), loaded in order via [`src/ui/styles.css`](../src/ui/styles.css). HTML5 Canvas 2D and Three.js WebGL renderers read the identical token values through `readTheme()` in [`src/ui/colors.ts`](../src/ui/colors.ts) and synchronize instantaneously via a `MutationObserver` on `document.documentElement[data-theme]`.

---

## 1. Visual Direction: Sharp Modern Tech

**Sharp Modern Tech** is a synthesis of two complementary design philosophies chosen specifically for a dense, multi-panel consensus instrument:

- **Monochrome Brutalism (Structural Discipline):** Global square geometry (`border-radius: 0`), warm paper and graphite grounds (`#f3f1ec` / `#1a1a1c`), bold `2px` outer ink framing (`--rule`), crisp offset shadows, and distinctive geometric marks give the simulator a tactile, editorial character rather than a generic SaaS template.
- **Soft Minimalism (Clarity & Tactile Polish):** A balanced 3-tier border hierarchy (`2px` / `1.5px` / `1px`), natural sentence-case typography, low-saturation semantic accents, generous panel breathing room, and spring-based micro-interactions (`MagneticSlider`, elastic `TermSelect` pill, sliding `TermToggle`, `NumberPopIn`) keep high-density telemetry calm, legible, and immediately scannable.

Core principles:

- **Warm paper & refined graphite.** Light mode pairs warm paper `#f3f1ec` with deep ink `#0b0b0b`; dark mode pairs warm graphite `#1a1a1c` with `#f1efea` (uniform `+3%–4%` lightness steps across surface tiers). The theme defaults to the operating system preference (`prefers-color-scheme`) with live sync, optional manual override stored in `localStorage` (`cl-theme-override`), and a zero-flash inline initialization script in `index.html`.
- **Global square geometry.** Every panel, button, slider, switch, badge, tour spotlight, and modal uses `border-radius: 0`.
- **Fixed-Hue semantic color.** Each semantic accent preserves a constant Hue across Light and Dark modes, lifting lightness uniformly by `+18%–22%` in Dark mode for consistent contrast:
  - **Electric Violet (`H ≈ 256°`)** (`#5227ff` / `#a78bfa`) — cold intro loader, Gate `StrokeText` / `HoldButton`, 3D particle centerpiece, guided Run cues, and `04 Evaluation`.
  - **Signal Red (`H ≈ 3°`)** (`#d9261c` / `#ff5a52`) — adversarial state, errors, Miner 3 / secret chain, double-spend reversal, PoS slashing, network partition dividers, PBFT faulty replicas, and Safe Stall callouts.
  - **Honest Green (`H ≈ 154°`)** (`#2d6a4f` / `#52b788`) — finalized blocks, reached quorums, completed PBFT rounds, `Live` badges, and PoS module accent.
  - **Cyan-Teal (`H ≈ 193°`)** (`#0e7490` / `#22b8dc`) — PBFT module accent (watched replica dashed frame, leader proposals, active ladder row, active scenario step).
- **Focused lab backdrops.** Gate and Portal carry animated architectural backdrops (`ShapeGrid` and the interactive Three.js particle hero); all four interactive labs (`PoW`, `PoS`, `PBFT`, `Evaluation`) use quiet solid grounds so attention stays on protocol mechanics.
- **Honest visuals.** Every displayed block hash, Merkle root, wallet balance, stake share, orphan count, and benchmark metric reflects live deterministic engine state.

---

## 2. Design Tokens

### 2.1 Color Palette (Fixed-Hue Light ↔ Dark Mapping)

| Token | Light | Dark | Role |
| :--- | :--- | :--- | :--- |
| `--paper` | `#f3f1ec` | `#1a1a1c` | Page background (warm paper ↔ warm graphite) |
| `--paper-2` | `#e8e5de` | `#232326` | Inset tracks, hover fills, alternating epoch bands |
| `--surface` | `rgba(247, 245, 240, 0.80)` | `rgba(31, 31, 35, 0.80)` | **Tier A** primary panels & Portal cards (`0.80` + `blur(8px)`) |
| `--surface-2` | `rgba(232, 229, 222, 0.88)` | `rgba(40, 40, 45, 0.88)` | **Tier B** nested sub-cards, wallet tiles, stat boxes (`0.88`) |
| `--surface-solid` | `#faf8f4` | `#28282d` | **Tier C** solid modals, buttons, block cards, knobs (`1.00`) |
| `--surface-canvas` | `rgba(243, 241, 236, 0.42)` | `rgba(26, 26, 28, 0.42)` | Chain canvas backing (`0.42`) |
| `--ink` | `#0b0b0b` | `#f1efea` | Primary text, solid badges, honest nodes |
| `--ink-2` | `#5c5a56` | `#a09c94` | Secondary text, labels, hints |
| `--ink-3` | `#a6a29a` | `#625f59` | Disabled text, orphan outlines |
| `--violet` / `--violet-soft` | `#5227ff` / `9%` | `#a78bfa` / `16%` | System accent, Evaluation lab, 3D centerpiece, guided CTA |
| `--red` / `--red-soft` | `#d9261c` / `9%` | `#ff5a52` / `15%` | Adversary, attack controls, slashing, faults, Safe Stall |
| `--green` / `--green-soft` | `#2d6a4f` / `11%` | `#52b788` / `16%` | Finalized state, reached quorums, PoS accent |
| `--cyan` / `--cyan-soft` | `#0e7490` / `11%` | `#22b8dc` / `15%` | PBFT focus (watched replica, proposals, active step) |

**Node distinction (`--m0..--m3`):** Honest participants (`0, 1, 2`) render in full `--ink` differentiated by geometric mark (`■ □ ▲`); node `3` uses `--red` + `◆` for adversarial scenarios so information is never conveyed by color alone.

### 2.2 3-Tier Border & Shadow Hierarchy

| Tier | Token | Value | Use |
| :--- | :--- | :--- | :--- |
| **Tier 1 (Structural)** | `--rule` | `2px solid var(--border-strong)` | Header bottom rule, primary `.panel`, `.canvas-wrap`, `.mini-bar`, `.block-card`, `.tour-card`, `.reversal-card` |
| **Tier 2 (Interactive)** | `--rule-ctrl` | `1.5px solid var(--border-mid)` | `TermButton`, `TermSelect` track, `TermToggle` track, `MagneticSlider` track, `HoldButton`, wallet tiles, stat boxes |
| **Tier 3 (Divider)** | `--border` | `1px solid var(--border)` | Section separators, list dividers, card spec dividers, ghost button borders |

**Shadows & surface parity:** `--shadow` gives soft ambient panel lift, `--shadow-btn` adds a `2px 2px 0` hard offset on buttons, and `--shadow-lift` adds a `3px 3px 0` offset on floating cards (`BlockCard`, `MiniBar`, hovered Portal cards). Surface tiers share identical alpha and blur parameters across Light and Dark modes (`0.80` + `blur(8px)` primary, `0.88` nested, `1.00` solid overlays, `0.42` canvas backing, `blur(14px)` floating `MiniBar`).

### 2.3 Typography & Type Scale

Fonts are bundled offline via `@fontsource/geist` and `@fontsource/ibm-plex-mono` so layout metrics and text rendering stay identical across macOS, Windows, and Linux.

| Token | Value | Weight / Tracking | Role |
| :--- | :--- | :--- | :--- |
| `--font-brand` | `"Geist", -apple-system, BlinkMacSystemFont, system-ui, sans-serif` | `800`, `-0.025em` | `Consensus■Lab` wordmark across Gate, Portal, and all labs |
| `--display` | `"Geist", -apple-system, BlinkMacSystemFont, system-ui, sans-serif` | `600–700`, `-0.02em to -0.03em` | Hero headlines, card titles, modal & section titles, Canvas 2D headings |
| `--sans` | `"Geist", -apple-system, BlinkMacSystemFont, system-ui, sans-serif` | `400–600` | Body prose, controls, explanations, tooltips |
| `--mono` | `"IBM Plex Mono", "SF Mono", ui-monospace, Menlo, monospace` | `400–700`, `tabular-nums` | Hashes, block heights, metrics, numbered badges, specs |

| Size Token | Value | Role |
| :--- | :--- | :--- |
| `--text-hero` | `clamp(38px, 4.2vw, 56px)` | Portal primary headline |
| `--text-brand` | `clamp(26px, 2.4vw, 32px)` | Top-bar `Consensus■Lab` wordmark |
| `--text-title` | `20px` | Module card titles, modal headings (`.tour-card` titles scale to `23px` with `16.5px` body copy) |
| `--text-section` | `15px` | Panel section headers (`01`–`06`), emphasized metrics |
| `--text-body` | `14px` | Standard body copy, logs, buttons, controls |
| `--text-meta` | `12.5px` | Badges, spec labels, hints, colophon (strict DOM minimum; canvas labels `>= 13px`) |

---

## 3. Cross-Page Structural Invariants

All five routes (**Portal**, **PoW**, **PoS**, **PBFT**, **Evaluation**) share consistent geometry so switching labs feels like one continuous instrument:

1. **Identical outer shell & masthead:** `.portal-shell` and `.app` share `max-width: 1440px; margin: 0 auto; padding: 14px clamp(22px, 3.2vw, 44px) 36px;` (Portal uses `18px` bottom padding to fit a single desktop viewport; mobile `<= 720px` uses `14px 18px 28px`). Top headers lock the `Consensus■Lab` wordmark (with its upright square `--red` `.wm-dot`), centered `Module` switcher (zero horizontal shift across tabs), right readouts, `? Tour`, and theme toggle above a full-width `2px` `--rule`.
2. **Portal layout:** `.portal-body` sits flush inside `.portal-shell` so the hero headline left edge, `2px` header rule, and card `01` share one vertical axis. A `1.24fr / 0.76fr` hero grid pairs the display headline (`max-width: 24ch`) with the unboxed `310px` 3D particle stage above concise metric-driven module cards.
3. **Lab layout:** Panels are numbered sequentially via `SectionHead` (`01 Controls`, `02 Chain / Replicas & Messages`, `03 Attack / Scenarios`, `04 Wallets / Validators / Replicas`, `05 Waiting Room / Checkpoints / Rounds`, `06 Event Log`). The primary `.stage` grid pairs a fluid canvas column with a `320–368px` side scenario panel aligned cleanly to the canvas height; the bottom row pairs a `270–340px` left status panel with a fluid Event Log. Below `1120px`, grids collapse cleanly to a single column. `01 Controls` renders as a single centered toolbar on desktop (`>= 1120px`) with unified `▶ Play`, `▸| Next`, and `↺ Reset` buttons.

---

## 4. Core UI Components

Interactive primitives in [`src/ui/components/Term.tsx`](../src/ui/components/Term.tsx) wrap native accessible HTML elements:

| Component | Spec | Behavior |
| :--- | :--- | :--- |
| `TermButton` | `1.5px` `--rule-ctrl`, `--shadow-btn`, `min-height: 32px`, `14px` sans | Variants: `primary` (ink fill), `danger` (red fill), `ghost` (`1px` border). Dynamic labels use `morphWidth` (`ResizeObserver` width transition + `<NumberPopIn />`); action outcomes use `feedback="success" \| "error"`. Passing `title` renders a fast translucent glass tooltip (`120ms` delay, `:has(:focus-visible)`). |
| `TermToggle` | Square spring switch (`48×26px` track, `22×22px` knob) | Native `<input type="checkbox">` with `--mslider-snap-ease` motion and optional `labelHint` hover tooltip. |
| `TermSelect` | Square segmented control with elastic sliding pill | Native `<input type="radio">`; `ResizeObserver`-measured pill; `danger: true` highlights adversarial options in `--red`; optional `hint` tooltips per option and `labelHint` on the `<legend>` (centered vertically in row mode, `flex-start` left-aligned in vertical scenario guides). |
| `MagneticSlider` | 3-stop discrete slider with `clip-path` fill | Square `22×22px` thumb, 1:1 pointer drag, spring snap (`420ms`). Speed stops: `0.5 / 1.0 / 1.5` (PoW/PoS) and `0.25 / 0.5 / 1.0` (PBFT). |
| `SectionHead` | Solid ink number badge (`01`–`06`, mono) + title + meta slot | Supports `filled={false}` hollow badge and left/right meta alignment. |
| `BlockCard` | Solid `--surface-solid`, `--rule`, `--shadow-lift`, canvas-clamped | Hover preview and click-to-pin inspector displaying SHA-256 hash, Merkle/header metadata, transactions, and `✓ Hash verified · Immutable` tooltip. |
| `MiniBar` | Fixed top-center glass toolbar (`blur(14px)`, `--rule`) | Appears automatically when `01 Controls` scrolls out of view. |
| `CollapsibleDrawer` | Unnumbered bottom drawer (`14px` `600`, rotating triangle glyph) | Smooth CSS Grid `0fr ↔ 1fr` expansion (`0.42s var(--ease-glide)`) with smooth scroll-into-view. Used by `Developer View` and Evaluation's `Reproducibility & Raw CSV Data`. |
| `OnboardingTour` | Sharp-bordered Spotlight modal (`--rule` + protocol accent) | GSAP `<AnimatedContent />` entrance, skippable `<StreamingText />` body reveal, `.t-resize` smooth step morphing, bottom-right docked fallback for tall targets, and `180ms` click-through dismissal. |
| `ReversalOverlay` | Sharp-bordered alert modal (`2px solid var(--red)`) | Displays winning branch height, orphan count, updated balance, and `Inspect Chain` action on a completed PoW 51% double-spend reorganization. |

---

## 5. Canvas & 3D Visualization Language

All three protocol labs use a synchronized three-layer stack (`useLayeredCanvas.ts`): a bottom 2D background canvas (guides, links, static cards), a middle Three.js WebGL `ChainScene` (tilting 3D block bodies, spinning cubes, flying packets), and a top 2D foreground canvas (crisp typography, borders, pointer hit-testing), with an automatic 2D fallback when WebGL is unavailable.

### 5.1 PoW Chain (`drawChain.ts`, `ChainCanvas.tsx` — height `616px`)
- **Block states:** `Genesis` (solid `--ink`), `Main unconfirmed` (paper fill, `2px --ink`, `✓n`), `Main final (≥ 6 deep)` (`--surface-solid` + `2.5px --green` + `Confirmed` badge), `Private attacker` (`--red` dashed, `Hidden`), `Competing fork` (`--ink-2` dashed, `Fork`), and `Orphan` (hollow `--ink-3` dashed).
- **Miner strip:** Each miner displays its live engine `Hash:` readout alongside a spinning wireframe cube proportional to hash share. Miner 0 includes a dashed-underlined rolling animation preview tooltip. Winning public broadcasts emit radial square bursts across a fullscreen `z-index: 0` `MinerBurstLayer`.

### 5.2 PoS Slot Timeline (`drawPosChain.ts`, `PosChainCanvas.tsx` — height `470px`, cards `88×78`)
- **Timeline & canonical view:** One column per slot (`108px`), grouped into alternating 4-slot epoch bands (`EPOCH n · Voting % / Justified / Finalized`). The top lane tracks **Validator 0's canonical view (`V0's view`)**. Newly proposed blocks from `V1–V3` briefly appear in the lower lane (`PROPAGATING TO V0…`) during simulated network transit, then glide smoothly upward into the canonical lane via exponential damping (`1 - Math.exp(-dt * 8.5)`) synchronized across WebGL bodies, 2D foreground text, and Bezier parent links (switching from dashed to solid ink as they cross the midpoint).
- **Checkpoints & finality:** Epoch-start checkpoints carry a `⚑ CHECKPOINT` flag, `3.5px` ink border + `JUSTIFIED` chip at $\ge 2/3$ stake, and `--green` border + `FINAL` chip once finalized. A `900ms` expanding ring pulses on justification and finalization.
- **Partition & validator strip:** The bottom validator strip (`POS_STRIP_TOP = 324`) renders stake-weighted spinning cubes, 20-cell stake bars with hatched red burned cells, and animated lottery pointers to the pending `LOTTERY…` ghost cube. During an active Scenario B split, a vertical dashed `--red` divider with a centered `✂ SPLIT` pill separates **Group A (`V0+V1`)** and **Group B (`V2+V3`)** with live stake percentages, mirrored by `Group A` / `Group B` tags in `04 Validators & Stake`.

### 5.3 PBFT Replicas & Messages (`drawPbft.ts`, `PbftCanvas.tsx` — height `476px`, cards `88×78`)
- **Replica ring:** `N = 4` or `7` replica cards positioned around a circle over a full-mesh graph. The leader displays a `3.5px` ink border and `LEADER` chip; faulty replicas turn `--red` (`Crashed / Silent / Lying / Two-faced`, dashed when offline). Clicking any honest replica highlights it as the **watched replica** (dashed `--cyan` frame) driving the phase ladder, `04 Replicas` meters, and live narration.
- **Message flight:** Every simulated peer-to-peer send renders as a curved flying square over its virtual delay: highlighted leader `PRE-PREPARE` (`11px` cyan), `NEW-VIEW` (`9px` cyan), and votes arriving at the watched replica (`PREPARE` `8px` ink, `COMMIT` `8px` green, faulty red) ride above dimmed `4px` background dots (`16%` opacity) so $O(N^2)$ traffic stays legible.
- **Phase ladder & View Change overlay:** Displays `1 PRE-PREPARE`, `2 PREPARE`, `3 COMMIT` (discrete replica cells split by the `2px` quorum mark at `2f + 1`), and `FINAL`, holding completed green rounds cleanly before advancing. During view changes, a solid, fully opaque `fg`-layer overlay card displays `VIEW CHANGE → leader R#` and the vote count toward `2f + 1`.
- **Committed chain:** Horizontal pannable strip of finalized blocks (`R# · v#`, `#height`, short SHA-256 hash) leading into a spinning `VOTING…` cube (or red dashed `STALLED` cube when faulty replicas exceed `f`).

### 5.4 Adaptive 3D Particle Centerpiece (`PortalHeroScene.tsx`)
- 14,000 particles rendered on a single persistent fullscreen Three.js WebGL canvas shared across `ColdIntro → PortalGate → Portal` (pixel ratio capped at 2).
- Local-space ray-plane cursor physics (`repRadius = 0.58`, quadratic repulsion + tangential swirl + tilt parallax).
- Smooth exponential glide (`k = 5.2`) during Gate ↔ Portal spatial flight, hard-locking (`0ms` damping) to `.portal-hero-stage` once settled so scrolling exhibits zero lag or overlap.
- Hovering Portal cards morphs the particle cloud using uniform-density coprime permutation sampling into protocol-specific silhouettes: `pow` (red canonical chain + secret fork), `pos` (green twin tilted staking rings + validator nodes), `pbft` (cyan 4-replica tetrahedron with `O(N²)` beams), and `eval` (violet 3-pillar architectural bar chart).

---

## 6. Motion & Route Fluency

1. **Cross-fades & fixed positioning:** `.route-stage` and `.portal-gl-host--fixed` cross-fade over `380ms var(--ease)` using pure `opacity` (never `transform` on route wrappers, preserving `position: fixed` descendants without landing jumps).
2. **Scrollbar stability:** `scrollbar-gutter: stable` on `html`, locking scroll during `ColdIntro` and `PortalGate` with `overflow: clip` until exit completion, and resetting scroll to `y = 0` on route transitions.
3. **Staggered lab entrances (`LabEntrance`):** Anchors `LabHeader` while panels rise smoothly via GPU-only `translate3d` + `opacity` (`44px`, `680ms`, `power3.out`, `68ms` stagger) alongside a left-to-right drop-in wave across visible chain blocks.
4. **Session retention:** Visited lab components stay mounted (semantically hidden off-route with animation loops paused) so switching tabs preserves experiment history and off-thread Evaluation Worker jobs.
5. **Key motion primitives:**
   - `ColdIntro.tsx` — two-act architectural curtain loader on initial cold load at the root route.
   - `ShapeGrid.tsx` — diagonal square canvas grid active on Gate (`rainbow`, `excludePurple`) and muted monochrome/violet on Portal.
   - `StrokeText.tsx` — vector-drawn `Consensus■Lab` hero wordmark calibrated to offline `Geist` metrics.
   - `HoldButton.tsx` — liquid wave hold-to-enter button (pointer hold, `Space` hold, or quick click `<220ms`).
   - `NumberPopIn.tsx` — dual-mode anti-ghosting character/phrase transition (`tabular-nums` stays static for high-frequency millisecond timers).
   - `CallChip.tsx` — self-calibrating elapsed-time chip with inline SVG glyphs (`CommandLineGlyph`, `Tick02Glyph`, `RefreshGlyph`) for off-thread Web Worker benchmarks.
6. **Reduced motion:** Every animated DOM, Canvas, and WebGL component respects `(prefers-reduced-motion: reduce)` and degrades cleanly to crisp static states.

---

## 7. Evaluation Lab & Custom SVG Charts

- **Standby entry:** Opens idle (`Standby`) without running unsolicited CPU work; pending parameter adjustments highlight `▶ Run All` or `▶ Run Compare` with `.tbtn.is-guided`.
- **Shared environment bar:** Interactive `Latency` (`15 / 60 / 120ms`), `Nodes` (`4 / 7 / 10`), and `Tx Rate` (`5 / 10 / 25 tx/s`) controls compute live deltas against baseline while keeping the 20 fixed scenario presets independent.
- **Atomic result snapshots:** Completed datasets commit atomically; cancelling a run preserves the previous finished dataset. Each record binds its parameters, seed range, and exact `pnpm bench` command.
- **Zero-dependency SVG charts (`EvalCharts.tsx`):** Square `0px` bars and data points, automatic Light/Dark token reactivity, strict `>= 12.5px` tick floor, and interactive hover crosshairs.

---

## 8. Copy & Accessibility Standards

- **Copy:** Concise, concrete, present-tense English explaining protocol mechanics directly (hover tooltips avoid semicolons; interactive instructions reside inside onboarding tours and scenario callouts).
- **Keyboard & focus:** All controls wrap semantic native elements with visible `2px solid var(--ink)` `:focus-visible` outlines. `Space` toggles Play/Pause inside active labs; `Esc` dismisses pinned block cards and modal overlays.
- **Color-independent encoding:** Semantic colors are always paired with shape (`■ □ ▲ ◆`), stroke pattern (solid vs. dashed), or explicit status labels (`Final`, `Justified`, `Hidden`, `Orphan`, `Safe Stall`).
