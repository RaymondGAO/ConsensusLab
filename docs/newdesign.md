# ConsensusLab — New Design System (`Sharp Modern Tech`)

> **Mandatory Reference**: Read and follow this document before adding or modifying any page, panel, control, canvas renderer, or motion choreography in ConsensusLab.
>
> **Synchronized Adaptation & Zero-Regression Rule**: Whenever any visual, typography, spacing, border, or motion token is changed, **every coupled subsystem MUST be adapted in the same change** (CSS DOM styles, HTML5 Canvas 2D renderers, Three.js WebGL scenes, SVG `StrokeText` offscreen measurement, `readTheme()`). Never allow a style update to introduce regressions such as particle gather shifts, landing jumps, or overlapping overlays.
>
> Current approved behavior: keep Gate and Portal backdrops; use plain backgrounds on PoW, PoS, PBFT and Evaluation. PoW uses a restrained structural entrance, without a particle splash. Tours open once per lab in an app session; switching labs retains state, and PoW pauses off-route. Reset explicitly clears the PoW experiment.

The live source of truth for design tokens is [`src/ui/styles.css`](../src/ui/styles.css) (an ordered stylesheet entry; `:root` custom properties are in `src/ui/styles/foundation.css`). Canvas and WebGL renderers read the same properties via `readTheme()` in [`src/ui/colors.ts`](../src/ui/colors.ts) and stay synced instantaneously via a `MutationObserver` on `document.documentElement[data-theme]`.

---

## 1. Direction: Sharp Modern Tech

ConsensusLab blends the structural discipline of monochrome brutalism with the legibility, calm contrast, and tactile motion of a modern scientific instrument:

- **Warm paper & refined graphite.** Light mode uses warm paper `#f3f1ec` / `#0b0b0b`; dark mode uses warm graphite `#1a1a1c` / `#f1efea` (with uniform +3%–4% lightness steps across surface tiers instead of harsh near-black). Never introduce cool SaaS grey (`#f2f2f7`) as a base surface.
- **Global square geometry.** Every panel, button, slider, switch, badge, tour spotlight, and modal uses `border-radius: 0`.
- **Systematic fixed-Hue semantic colour.** Every accent keeps a constant Hue across Light and Dark modes, lifting lightness by a uniform `+18%–22%` in Dark mode for balanced contrast on graphite:
  - **Electric Violet (`H ≈ 256°`)** (`#5227ff` / `#a78bfa`) — system entry loader, Gate `StrokeText` / `HoldButton`, 3D particle centerpiece, guided Run accents, and `04 Evaluation`.
  - **Signal Red (`H ≈ 3°`)** (`#d9261c` / `#ff5a52`) — adversarial state, errors, and PoW module identity: Miner 3, secret chain, double-spend reversal, slashing, and ≥51% attack controls.
  - **Honest Green (`H ≈ 154°`)** (`#2d6a4f` / `#52b788`) — finalized blocks, `Live` badges, and PoS module accents.
  - **Cyan-Teal (`H ≈ 193°`)** (`#0e7490` / `#22b8dc`) — PBFT module accent.
- **3-tier border hierarchy.** Outer structural frames (`2px`), interactive controls (`1.5px`), and inner hairline dividers (`1px`) create clear depth without heavy visual noise.
- **Natural sentence case & zero AI-filler copy.** Every visible sentence must convey concrete mechanism or state; avoid generic marketing prose or repetitive card descriptions.
- **Honest visuals.** Every block hash, Merkle root, balance, orphan count, and attack metric reflects live deterministic engine state.

---

## 2. Design Tokens

### 2.1 Colour Palette (Fixed-Hue Light ↔ Dark Mapping)

| Token | Light | Dark | Role |
|---|---|---|---|
| `--paper` | `#f3f1ec` | `#1a1a1c` | Page background (warm paper ↔ warm graphite) |
| `--paper-2` | `#e8e5de` | `#232326` | Inset tracks, hover fills |
| `--surface` | `rgba(247, 245, 240, 0.80)` | `rgba(31, 31, 35, 0.80)` | **Tier A** primary glass panels & Portal cards (`0.80` + `blur(8px)`) |
| `--surface-2` | `rgba(232, 229, 222, 0.88)` | `rgba(40, 40, 45, 0.88)` | **Tier B** nested sub-cards, wallet tiles, stat boxes (`0.88`) |
| `--surface-solid` | `#faf8f4` | `#28282d` | **Tier C** solid modals, buttons, block cards, knobs (`1.00`) |
| `--surface-canvas` | `rgba(243, 241, 236, 0.42)` | `rgba(26, 26, 28, 0.42)` | Chain canvas backing (`0.42`) |
| `--ink` | `#0b0b0b` | `#f1efea` | Primary text, solid badges, honest miners |
| `--ink-2` | `#5c5a56` | `#a09c94` | Secondary text, labels, hints |
| `--ink-3` | `#a6a29a` | `#625f59` | Disabled text, orphan outlines |
| `--violet` / `--violet-soft` | `#5227ff` / `9%` | `#a78bfa` / `16%` | `H ≈ 256°` — System accent, Eval, 3D cube, guided CTA |
| `--red` / `--red-soft` | `#d9261c` / `9%` | `#ff5a52` / `15%` | `H ≈ 3°` — Adversary / PoW attack / reversal only |
| `--green` / `--green-soft` | `#2d6a4f` / `11%` | `#52b788` / `16%` | `H ≈ 154°` — Finalized state / Live / PoS |
| `--cyan` / `--cyan-soft` | `#0e7490` / `11%` | `#22b8dc` / `15%` | `H ≈ 193°` — PBFT module accent |

**Miner distinction (`--m0..--m3`)**: Honest miners (`0, 1, 2`) all use full `--ink` differentiated purely by geometric mark (`■ □ ▲`); the attacker (`3`) uses `--red` + `◆`. Never dim honest miners to low-contrast grey.

### 2.2 3-Tier Border & Shadow Hierarchy

| Tier | Token | Value | Use |
|---|---|---|---|
| **Tier 1 (Structural)** | `--rule` | `2px solid var(--border-strong)` | Masthead bottom rule, primary `.panel`, `.canvas-wrap`, `.mini-bar`, `.block-card`, `.tour-card`, `.reversal-card` |
| **Tier 2 (Interactive)** | `--rule-ctrl` | `1.5px solid var(--border-mid)` | `TermButton`, `TermSelect` track, `TermToggle` track, `MagneticSlider` track, `HoldButton`, wallet tiles, stat boxes |
| **Tier 3 (Divider)** | `--border` | `1px solid var(--border)` | Section heading underlines, list row separators, card spec dividers, ghost button borders |

**Shadows**:
- `--shadow`: subtle ambient lift on panels (`0 1px 2px ... , 0 4px 14px ...`).
- `--shadow-btn`: crisp `2px 2px 0` hard offset on interactive buttons.
- `--shadow-lift`: `3px 3px 0` sharp offset + soft depth on floating overlays (`BlockCard`, `MiniBar`, hovered Portal cards).
- **Unified Surface Opacity & Blur Standard (Light = Dark)**: Every surface tier MUST share identical alpha values in Light and Dark themes (`0.80` + `blur(8px)` for primary `.panel`/cards, `0.88` for nested `--surface-2`, `1.00` for solid modals/controls, `0.42` for canvas backing, `blur(14px)` for floating `.mini-bar`) so Dark mode never looks foggy or mismatched.

### 2.3 Unified Typography & 6-Level Type Scale

All text across Gate, Portal, PoW, and partner modules MUST use these font families and 6 semantic size tokens (defined in `:root`):

| Token | Value | Weight / Tracking | Role |
|---|---|---|---|
| `--font-brand` | `"Geist", -apple-system, BlinkMacSystemFont, system-ui, sans-serif` | `800`, `-0.025em` | **Every `Consensus■Lab` wordmark** (Gate `StrokeText`, Portal header, PoW/PoS/PBFT/Eval mastheads) |
| `--display` | `"Geist", -apple-system, BlinkMacSystemFont, system-ui, sans-serif` | `600–700`, `-0.02em to -0.03em` | Portal hero headline, card titles, modal & section titles, Canvas 2D headers |
| `--sans` | `"Geist", -apple-system, BlinkMacSystemFont, system-ui, sans-serif` | `400–600` | Cross-platform body prose, explanations, buttons, form controls (bundled offline via `@fontsource/geist` so macOS, Windows, and Linux render identically) |
| `--mono` | `"IBM Plex Mono", "SF Mono", ui-monospace, Menlo, monospace` | `400–700`, `tabular-nums` | Cross-platform hashes, block heights, metrics, numbered badges, specs (bundled offline via `@fontsource/ibm-plex-mono`) |

| Size Token | Value | Role |
|---|---|---|
| `--text-hero` | `clamp(38px, 4.2vw, 56px)` | Portal primary headline |
| `--text-brand` | `clamp(26px, 2.4vw, 32px)` | Top-bar `Consensus■Lab` wordmark on every page |
| `--text-title` | `20px` | Module card titles, Tour & Reversal modal titles |
| `--text-section` | `15px` | Panel section headers (`01`–`06`), emphasized metrics |
| `--text-body` | `14px` | Standard body copy, event logs, buttons, controls |
| `--text-meta` | `12.5px` | Badges, spec labels, hints, colophon (**strict DOM minimum**) |

**Hard floor**: Never use sub-`12.5px` DOM text anywhere in the UI. On scaled HTML5 canvases, keep logical font sizes `>= 13px–14.5px` so labels remain crisp on laptop screens.

---

## 3. Cross-Page Structural Invariants

These invariants MUST hold across **Portal**, **PoW**, **PoS**, **PBFT**, and **Evaluation** so switching pages feels like one unified instrument:

1. **Pixel-identical top-left brand, balanced side margins & full-width horizontal rule**:
   - Every outer shell (`.portal-shell`, `.app`) uses `max-width: 1440px; margin: 0 auto; padding: 14px clamp(22px, 3.2vw, 44px) 36px;` (Portal uses `18px` bottom padding to fit one desktop viewport; mobile `<= 720px` uses `14px 18px 28px`).
   - Every top header (`.portal-header`, `.masthead`) uses `padding-bottom: 14px; margin-bottom: 18px; border-bottom: var(--rule);` (`2px` full-width ink rule).
   - Every top-left `Consensus■Lab` wordmark uses `font-family: var(--font-brand); font-weight: 800; font-size: var(--text-brand); letter-spacing: -0.025em; line-height: 1;` with one upright square `.wm-dot` (`0.19em × 0.19em`, `background: var(--red)`).
   - **Result**: Every page shares generous horizontal margins over the architectural grid, and the top-left title and header rule sit at the exact same coordinates across Portal, PoW, PoS, PBFT, and Eval.
2. **Portal layout discipline**:
   - `.portal-body` aligns flush (`padding: 0`) inside `.portal-shell` so the hero headline left edge, `2px` header rule, and card `01` left border share one crisp vertical axis.
   - Hero grid (`1.24fr / 0.76fr`) gives the headline generous horizontal room (`max-width: 24ch`) and the unboxed 3D particle cube a prominent upper-right presence (`height: 310px`).
   - Keep Portal cards free of filler paragraphs (only badge, title, 3-row spec table or 04 bar chart, and CTA) so the entire Portal fits cleanly in a single desktop viewport without scrolling.
3. **Lab page layout discipline**:
   - Number panels sequentially via `SectionHead`: `01 Controls`, `02 Chain`, `03 Attack / Scenario`, `04 Wallets / Validators`, `05 Waiting Room`, `06 Event Log`.
   - Stage grid: fluid chain canvas + `300–344px` side guide; bottom row: `270–340px` waiting room + fluid event log; collapses to 1 column below `1120px`.
   - Keep `01 Controls` to a single compact centered row at `>= 1120px`.

---

## 4. Core UI Components

All interactive controls live in [`src/ui/components/Term.tsx`](../src/ui/components/Term.tsx) and wrap native accessible HTML elements:

| Component | Spec | Notes |
|---|---|---|
| `TermButton` | `1.5px` `--rule-ctrl`, `--shadow-btn`, `min-height: 32px`, `14px` sans | Variants: `primary` (ink fill), `danger` (red fill, adversary actions only), `ghost` (transparent, `1px` border). **Mandatory dynamic-label & feedback standard**: Buttons whose changing label would shift adjacent controls use `morphWidth` (smooth `0.3s` `ResizeObserver` width morph + automatic `<NumberPopIn />` text transition); user-action outcomes MUST set `feedback="success"` (Honest Green `--green` / `--green-soft`) or `feedback="error"` (Signal Red `--red` / `--red-soft`) across Light & Dark modes. Passing `title` renders a fast translucent glass tooltip (long content wraps within the viewport) (`--surface` + `blur(10px)`, `var(--sans)` `Geist`, `120ms` delay, `:has(:focus-visible)` so clicks never leave tooltips stuck). |
| `TermToggle` | Square-adapted spring sliding switch (`48×26px` track, `22×22px` knob) | Native `<input type="checkbox">`, uses `--mslider-snap-ease`. |
| `TermSelect` | Square-adapted segmented control with `ResizeObserver`-measured elastic sliding block | Native `<input type="radio">`; `danger: true` highlights active text in `--red`; `hint` renders the same fast wrapping `Geist` glass tooltip (`120ms` delay, `:has(:focus-visible)`). |
| `MagneticSlider` | 3-stop magnetic slider (`0.5 / 1.0 / 1.5 BLK/S`) with `clip-path` fill | Square thumb (`22×22px`), 1:1 pointer drag + spring snap. |
| `SectionHead` | Solid ink number badge (`01`–`06`, mono) + `--text-section` title + right meta | `filled={false}` for secondary/hollow badge. |
| `BlockCard` | Solid paper, `--rule`, `--shadow-lift`, clamped inside canvas bounds | Hover preview; click pins; displays hash leading zeros, nonce, txs. |
| `MiniBar` | Fixed top-center glass toolbar (`blur(14px)`, `--rule`) | Auto-shows when `01 Controls` scrolls out of view; suppressed during post-tour scroll-to-top. |
| `CollapsibleDrawer` | Unnumbered bottom drawer (`--text-body` `14px` `600`, `10×10px` rotating triangle SVG) | Smooth CSS Grid `0fr ↔ 1fr` (`0.42s var(--ease-glide)`) with automatic smooth downward viewport scroll when expanded content overflows. Used by PoW `Developer View` and Eval `Reproducibility & Raw CSV Data`. |
| `OnboardingTour` | Centered/anchored sharp-bordered modal (`--rule`; `.red` / `.green` / `.cyan` protocol accents) | Enters unconditionally via GSAP `<AnimatedContent />` (`distance={64}`, `duration={0.76}`, `scale={0.97}`), uses `StreamingText` for body copy and `.t-resize` for smooth width/height morphing. |
| `ReversalOverlay` | Centered sharp-bordered modal card (`2px solid var(--red)`, hard offset shadow) | Matches `OnboardingTour` DNA; displays real winning branch height, orphan count, Bob's balance, and `Inspect Chain` action. Dismisses via button, backdrop click, or `Esc`. |

---

## 5. Canvas & 3D Particle Language

### 5.1 2D / WebGL Chain Vocabulary (`drawChain.ts`)
- **Genesis**: solid `--ink` fill.
- **Main, unconfirmed**: paper fill, `2px` `--ink` stroke, `✓n` confirmations.
- **Main, final (`>= 6` deep)**: warm card fill (`--surface-solid`) + `2.5px` `--green` border + `--ink` text + green `Confirmed` badge.
- **Private (attacker)**: paper fill, `--red` dashed stroke, `Hidden` label.
- **Competing fork**: paper fill, `--ink-2` dashed stroke, `Fork` label.
- **Orphan**: hollow, `--ink-3` dashed stroke, `Orphan` label.
- **Theme sync**: `ChainCanvas` observes `data-theme` via `MutationObserver` for instant `0ms` Light/Dark redraws.
- **Miner 3 pulse**: when Miner 3 finds a block (public or secret), its miner card emits a crisp red highlight/glow pulse.

### 5.1b PoS Slot Timeline (`drawPosChain.ts`, `PosChainCanvas.tsx`)
- One column per slot (`96px`), epochs as alternating `--paper` / `--paper-2` bands with an `EPOCH n · <status>` header (`Voting n%` / `Justified` / `Finalized` in `--green`).
- Block bodies reuse `blockLook()`: proposed = main card; **checkpoint** = `⚑ CHECKPOINT` flag above the epoch's first block; **justified** = `3.5px` ink rule + ink `JUSTIFIED` chip; **finalized** = the PoW final look + green `FINAL` chip; competing branch = dashed lane below; **missed slot** = dashed `--ink-3` hollow `MISSED`; **slashed proposer** = red dashed stroke + `◆`.
- Same three-layer stack as the PoW chain (bg 2D canvas → `.gl-host` WebGL `ChainScene` → top 2D text/hit canvas, height `498px`), with the 2D fallback when WebGL is unavailable. Shared three.js effects:
  - **Block drop-in**: the PoW tilt and ease (`520ms`); the block text follows the GL tilt. On opening the lab, the chain replays as a left-to-right wave.
  - **Lottery cube**: a spinning wireframe ghost cube in the next slot, labelled `LOTTERY…`, with dashed animated pointers from each validator card. This is the PoS stand-in for PoW's "mining…" ghost.
  - **Validator strip**: drawn at the bottom of the canvas (`POS_STRIP_TOP = 324`, canvas height `470px`, block cards `88×78`). Each card has a spinning cube sized by stake, spinning at a speed set by its share. The cube flashes green when that validator proposes and turns red once it is slashed. Burned stake cells are red.
  - **Vote squares**: after each proposal, packets fly from same-group validators to the new block (`260ms` delay, `620ms` flight).
  - **Fullscreen edge bursts** (`MinerBurstLayer`, now generic over any `SimLoop` with `fx`): green on a proposal, red on slashing.
- Ring pulse when a checkpoint is justified or finalized (`900ms`). Every effect above is static under reduced motion.
- PoS lab panel `05` is **Checkpoints** (epoch → block → status) instead of Waiting Room: for PoS the finality pipeline is the state worth watching. `04` is **Validators & Stake** (wallet-strip layout, stake bar with red-hatched burned part, 2/3 vote meter).

### 5.1c PBFT Replicas & Messages (`drawPbft.ts`, `PbftCanvas.tsx`)
- Same three-layer stack (`useLayeredCanvas`, shared with PoS; height `476px`, committed blocks `88×78`) and the same 2D fallback.
- **Palette = PoW/PoS + restrained PBFT `--cyan`.** Ink for structure, subtle `--cyan` for PBFT module focus (watched replica dashed frame, leader proposals, active ladder row, active scenario step), `--green` for COMMIT votes, finality and reached quorum, `--red` for faulty replicas and Safe Stall.
- **Ring** (left half): N = 4 or 7 replica cards evenly spaced on a circle over a faint full-mesh of links. Each card holds a spinning `MinerCube` (the leader spins faster). The leader has a `3.5px` ink rule and an ink `LEADER` chip; a faulty replica is red with `R# · Crashed / Silent / Lying / Two-faced`; a crashed one is dashed. Every honest card flashes with a light translucent green wash + green border when a block finalizes, and the new leader gets a cyan ring pulse after a view change.
- **Watched replica (teaching focus).** All-to-all traffic is N² squares, which is unreadable at full strength, so the page follows one replica: by default the first honest backup, or any honest replica the learner clicks (on the canvas or in `04 Replicas`; click again to return to automatic). It carries a dashed cyan frame and `R# · watched`, and drives the phase ladder, the `04` meters and the "heard n PREPARE votes" narration, so every readout tells one story.
- **Message squares**: every network send is one flying square over its real (virtual) delay, so the speed slider slows them. **Highlighted** (full size and opacity): the leader's PRE-PREPARE (`11px` cyan), NEW-VIEW (`9px` cyan), and every vote arriving at the watched replica (PREPARE `8px` ink, COMMIT `8px` green, faulty red). **Background**: every other vote is a `4px` dot at `16%` opacity, drawn beneath the highlighted squares, so the N² cost stays visible without competing. Each kind bends on its own arc.
- **Phase ladder** (right half, shown for `W >= 620`): `ROUND #seq · AS R# SEES IT`, then `1 PRE-PREPARE`, `2 PREPARE` and `3 COMMIT` (one cell per replica, ink while counting and green once `2f + 1` is reached, with a `2px` ink line after cell `2f + 1`), then `FINAL`. The active row has a `2.5px` cyan rule; FINAL takes a light green wash + `2.5px` green rule when a block finalizes. During a view change an ink-ruled overlay reads `VIEW CHANGE → leader R#`. Two footer lines state the quorum rule and the verdict (`≤ f → still works` in green, `> f → no quorum, Safe Stall` in red).
- **Committed chain** (bottom strip): every block uses the light final look (`--surface-solid` fill + `2.5px --green` border, `R# · v#`, `#height`, hash), with PoW drop-in, wave replay, horizontal drag/wheel panning + `→ Latest`, and click-to-inspect block cards showing `✓ Hash verified · Immutable` (hover tooltip explaining SHA-256 chain immutability). The next slot holds the spinning wireframe `VOTING…` cube, which turns red and reads `STALLED` when more than `f` replicas are faulty.
- Panels: `04` is **Replicas** (clickable/keyboard-accessible honest cards, inverse-ink `Leader` tag, cyan dashed outline on the watched card, PREPARE and COMMIT meters against `2f + 1` that fill grey and turn green when reached, as in PoS); `05` is **Rounds** (seq → view → leader → `Final in nms` / cyan `View change` / red `Safe Stall` tooltip, `↻` when the leader was replaced first). The active scenario step uses a `--cyan` mark.

### 5.2 Interactive Adaptive Particle 3D Centerpiece (`PortalHeroScene.tsx`)
- 14,000 particles on desktop and mobile, with pixel ratio capped at 2. Single persistent fullscreen Three.js WebGL canvas shared across `ColdIntro -> PortalGate -> Portal` (zero unmount seam during Gate → Portal flight).
- **Focused local cursor physics**: local-space ray-plane projection with tightened `repRadius = 0.58`, quadratic repulsion `force = falloff² * 0.60` + tangential swirl (`0.24`) + Z push (`0.78`), engagement bound `localHit.lengthSq() < 3.6`, and 3D tilt parallax (`0.44` X / `0.32` Y) so only particles near the pointer part while the silhouette stays crisp.
- **Strict 0ms hard anchor lock (zero scroll lag, zero overlap)**:
  - Smooth exponential position/scale glide (`k = 5.2`) is allowed **ONLY** while `flightActive === true` (Gate ↔ Portal spatial transition).
  - Once settled (`flightActive === false`), `root.position` and `root.scale` MUST hard-lock directly to `anchorEl.getBoundingClientRect()` with **0ms damping** so scrolling keeps the 3D scene rigidly pinned inside `.portal-hero-stage` with zero lag and zero overlap onto surrounding cards.
  - Gate stage: `worldBox / 2.86` (clamped `0.42..1.22`); Portal stage: `worldBox / 3.12` (clamped `0.42..1.08`). Returning from any lab sub-page (`PoW / PoS / PBFT / Eval`) back to Portal MUST trigger a particle nebula re-gather into the cube (`assembled: false -> true`).
- **Enlarged, Uniform-Density Protocol Silhouettes** (coprime index permutation `perm = (i * 7919) % count` mixes brightness/size evenly across all sub-parts, and length/area-proportional sampling guarantees uniform density without overflowing `.portal-hero-stage`):
  - `pow` (Signal Red): Bold 3-block canonical chain + 2-block upper-right secret attacker fork (explicit 12-edge + 6-face architectural cubes + length-weighted connecting bridges).
  - `pos` (Honest Green): Enlarged twin intersecting tilted staking rings (circumference-weighted for equal ring density) + airy hollow 12-edge wireframe core cube + 6 bright validator node clusters.
  - `pbft` (Cyan-Teal): Enlarged 4-replica Byzantine regular tetrahedron + 6 uniform-density pairwise `O(N²)` broadcast beams.
  - `eval` (Electric Violet): 3 enlarged architectural 3D pillars of distinct heights with strict **edge-length-weighted** 12-edge wireframes (`46%`) + **surface-area-weighted** 6-face coverage (`47%`) + crisp horizontal baseline (`7%`), ensuring 100% uniform density and zero missing edges/faces across all 3 heights.

---

## 6. Page Transitions & Fluency Standards

Every route change and overlay transition MUST obey these 6 fluency rules:

1. **Unified 380ms cross-fade across routes (`Gate ↔ Portal ↔ PoW`)**:
   - `.route-stage` and `.portal-gl-host--fixed` both transition `opacity` over `0.38s var(--ease)`.
   - Navigating from `Portal → PoW` fades out the Portal UI **and** the 3D particle cube together (`380ms`) before mounting `PowLab` and the same restrained structural entrance as Evaluation — never snap-unmount WebGL canvases.
2. **Never put `transform` on `.route-stage` or `.portal-shell.is-masked`**:
   - CSS `transform` creates a containing block that breaks `position: fixed` descendants (`PortalGate`, `MiniBar`) and causes 6px–14px landing/entry jumps. Use pure `opacity` for route/shell visibility.
3. **Zero scrollbar width shift**:
   - Set `scrollbar-gutter: stable` on `html`, and lock scrolling during `ColdIntro` / `PortalGate` with `overflow: clip` (never `overflow: hidden` without gutter reservation) until the Gate exit fade finishes.
4. **Always land at `y = 0` on Portal & Lab entry**:
   - Intercept `Space` keydown (including OS key-repeat and during exit fade) on Gate & Portal so holding `Space` never scrolls the page underneath.
   - Blur the active button and call `window.scrollTo({ top: 0, behavior: "auto" })` on entry and exit completion.
5. **GPU-composited properties only**:
   - Animate `transform`, `opacity`, `clip-path`, and `filter` (short-lived). Measured button widths, card resizing, drawer grid tracks and tour spotlight geometry are bounded exceptions; keep these local and disable motion in reduced-motion mode. Never animate `top`/`left`/`margin` on high-frequency frames except inside isolated absolute loaders.
6. **Universal `prefers-reduced-motion` compliance**:
   - Every animation component MUST detect `(prefers-reduced-motion: reduce)` and degrade immediately to crisp static reveals.

---

## 7. Motion & Animation Module Templates

Reuse these verified, zero-surprise modules whenever building new pages (PoS, PBFT, Evaluation) or refining existing flows.

### 7.1 Loopsii-Inspired Architectural Loader (`src/ui/components/ColdIntro.tsx`)
- **When to use**: Initial cold load / browser refresh on root Portal route ONLY (never when returning from Portal via `← Gate`).
- **Act 1 (`0.00s → 1.98s`)**: Electric Violet curtain (`#C4B5FD` light / `#5227FF` dark) → 4 corner dots fly in **simultaneously** (`0.10s`, `1.0s`, `power3.inOut`, zero stagger) → vertical (`0.50s`) & horizontal (`0.60s`) full-bleed `1px` lines scale from center → `1px` frame fades in (`1.10s`) → **only after dots settle (`1.14s`)**, center isometric cube emblem fades in (`opacity: 0 → 1`) and draws via `strokeDashoffset` (`0.74s` linear; prevents premature round-cap dots). No percentage counter.
- **Act 2 (`0.00s → 1.65s`)**: Cube emblem reverse-erases (`0.47s`) → box morphs (`0.30s`, `0.80s`, `power3.inOut`) onto Gate's 3D cube slot → curtain slides upward `translate3d(0, -100%, 0)` (`0.60s`, `1.0s`, `power3.inOut`) → triggers `onRevealStart()` at `0.68s`.

### 7.2 React Bits `<ShapeGrid />` (`src/ui/components/ShapeGrid.tsx`)
- **When to use**: Both the interactive Gate backdrop (vivid rainbow, `excludePurple`) and the quiet Portal architectural backdrop (muted monochrome/violet, `rainbow={false}` — preferred over a second Three.js WebGL `Backdrop` to preserve GPU headroom and crisp contrast against the adaptive 3D hero).
- **Gate Template (Active)**:
```tsx
<ShapeGrid
  shape="square"
  direction="diagonal"
  lineColor={isDark ? "#2a2734" : "rgba(29, 29, 31, 0.075)"}
  hoverColor={isDark ? "#ffffff" : "#7c5cff"}
  hoverFillColor={isDark ? "#ffffff" : "#a78bfa"}
  fillOpacity={0.1}
  cellSize={40}
  speed={0.5 + charge * 1.3}
  rainbow
  excludePurple
  trail={0.5}
  glow={0.2 + charge * 0.32}
  fade={0.7}
  clickCascade
  intro
/>
```
- **Portal Template (Quiet Architectural Continuation — 100% Geometry/Motion Parity with Gate)**:
```tsx
<ShapeGrid
  shape="square"
  direction="diagonal"
  cellSize={40}
  lineWidth={1}
  speed={0.5}
  tiltX={0}
  tiltY={0}
  lineColor={isDark ? "rgba(241, 239, 234, 0.055)" : "rgba(11, 11, 11, 0.045)"}
  hoverColor={isDark ? "rgba(167, 139, 250, 0.24)" : "rgba(124, 92, 255, 0.16)"}
  hoverFillColor={isDark ? "#a78bfa" : "#7c5cff"}
  fillOpacity={0.045}
  rainbow={false}
  radius={1.5}
  trail={0.5}
  glow={0.14}
  fade={0.7}
  clickCascade={false}
  intro={false}
  paused={!revealed}
/>
```
- **Contract**: On Gate, always enable `excludePurple` so rainbow highlights never clash with the Electric Violet 3D cube and `HoldButton`. On Portal, keep `cellSize`, `speed`, `radius`, `trail`, `fade`, `direction`, and `tilt` **identical** to Gate, changing ONLY opacity, `rainbow={false}`, `clickCascade={false}`, and subtle violet hover glow.

### 7.3 Vector `<StrokeText />` (`src/ui/components/StrokeText.tsx`)
- **When to use**: Gate hero wordmark (`Consensus■Lab`). Plays **once** on reveal (`hoverRedraw={false}`).
- **Template**:
```tsx
<StrokeText
  size="hero"
  strokeColor="#A78BFA"
  strokeWidth={1.4}
  drawDuration={1.6}
  fillDelay={0.2}
  stagger={0.05}
  fontSize={128}
  fontWeight={800}
  letterSpacing={-4}
  hoverRedraw={false}
/>
```
- **Contract**: Offscreen canvas glyph measurement MUST use `"Geist"` at matching `fontWeight={800}` and re-measure on `document.fonts.ready` so SVG outline and solid wipe fill align with `--font-brand` across all platforms.

### 7.4 Transitions.dev `<HoldButton />` (`src/ui/components/HoldButton.tsx`)
- **When to use**: Primary Gate entry trigger (pointer hold, `Space` hold, or quick click `<220ms` skip).
- **Template**:
```tsx
<HoldButton
  doneLabel="Entered"
  backgroundColor={isDark ? "#27272a" : "#ffffff"}
  fillColor="#5227FF"
  textColor={isDark ? "#f5f5f5" : "#1d1d1f"}
  fillTextColor="#ffffff"
  size="md"
  radius={0}
  fillDirection="right"
  holdTime={1300}
  releaseTime={200}
  pressScale={0.97}
  wave
  waveAmplitude={6}
  glow
  resetAfter={0}
  externalHolding={spaceHeld}
  onProgress={handleProgress}
  onQuickClick={triggerEnter}
  onHold={triggerEnter}
>
  Hold to enter the lab
</HoldButton>
```
- **Contract**: Centered label only (no `00%` text); mirrored light (`#ffffff` bg / `#1d1d1f` text) vs. dark (`#27272a` bg / `#f5f5f5` text) resting palette, flipping to `#ffffff` text inside the `#5227FF` liquid wave clip.

### 7.5 React Bits `<AnimatedContent />` (`src/ui/components/AnimatedContent.tsx`, GSAP)
- **When to use (Page-Level Structural Entrance)**: Unified entrance for page headlines (staggered line-by-line via block `<span>` children, e.g. `stagger={0.14}`) and structural card grids (`portal-triad`, `04 Evaluation`, and future PoS/PBFT/Eval sections).
- **Template**:
```tsx
<AnimatedContent
  className="portal-headline-lines"
  active={revealed}
  trigger="mount"
  distance={48}
  direction="vertical"
  duration={0.82}
  ease="power3.out"
  initialOpacity={0}
  delay={0.12}
  stagger={0.14}
>
  <span className="portal-headline-line">Three consensus engines.</span>
  <span className="portal-headline-line">One live network.</span>
</AnimatedContent>
```
- **Contract**: Always gate with `active={revealed}` so elements wait for parent transitions, and rely on `settle()` (`clearProps: "filter,transform"`) so CSS `:hover` lift works cleanly after landing.

### 7.6 Transitions.dev `Streaming text` (`src/ui/components/StreamingText.tsx`)
- **When to use (Unified Modal & Explanatory Card Body Reveal)**: Optional skippable body-text reveal for explanatory modals; static text is required in reduced-motion mode. Used by, onboarding tour, and event-result card (`OnboardingTour`, `ReversalOverlay`, and all future PoS/PBFT/Eval guide or outcome modals). Avoid animating routine instructions; never use `StreamingText` on Portal display headlines (which use `AnimatedContent`).
- **Tokens**: `--stream-gap: 60ms` (or `42ms` for short alert modals), `--stream-fade: 350ms`, `--stream-blur: 1px`, `--stream-ease: cubic-bezier(0.22, 1, 0.36, 1)`.
- **Interaction Contract**:
  1. Title enters with crisp `tourFadeIn` (`0.55s–0.60s`).
  2. Body streams word-by-word via `<StreamingText text={...} active={...} gapMs={42..60} instant={instantReveal} onComplete={...} />`.
  3. First click on the card (or `Space`/`Enter`) while streaming snaps all words to `100%` (`instant={true}`); secondary stat strips or checklists fade in smoothly on `onComplete`.
- **Template**:
```tsx
<StreamingText
  text={body}
  active={open && !closing}
  delayMs={180}
  gapMs={42}
  instant={instantReveal}
  onComplete={() => setBodyComplete(true)}
/>
```

### 7.7 Transitions.dev `Card resize` (`.t-resize` + `ResizeObserver`)
- **When to use**: Any card or modal whose content height/width changes between steps (`OnboardingTour`, collapsible attack guides, dynamic inspectors).
- **Tokens**: `--resize-dur: 300ms` (or `0.62s` on Tour cards), `--resize-ease: var(--ease-glide)`.
- **Pattern**:
  1. Outer container has `.t-resize` (`overflow: hidden; transition: width var(--resize-dur) var(--resize-ease), height var(--resize-dur) var(--resize-ease); will-change: width, height;`).
  2. Inner wrapper (`.tour-card-inner`) holds padding and dynamic content.
  3. Attach a `ResizeObserver` to the inner wrapper and write its `offsetHeight` to the outer container's inline `height` so step switches morph smoothly without snapping.

### 7.8 Transitions.dev `Number pop-in` & Global In-Place Text/Number Switching (`src/ui/components/NumberPopIn.tsx`)
- **In-place value changes**: Use animation for meaningful discrete changes (step counters `1 / 8 → 2 / 8`, tour section badges & footer hints `Click anywhere to …`, panel status badges `Running / Paused` / `Baseline / Pending Run`, dynamic button labels, live block heights `#004`, wallet balances, pending counts, seed/env readouts) using `<NumberPopIn />` when the transition improves tracking; routine copy may remain static.
  - **Exemption**: Continuous 60fps timers (`Time: 12.34s`, `CallChip` millisecond ticker) stay crisp `tabular-nums` so they do not jitter every frame.
- **Dual-Mode Anti-Ghosting Contract (`mode="auto" | "char" | "phrase"`)**:
  - **Character mode** (numeric tokens & short same/similar-length tokens): Unchanged leading characters get `data-same`; changed characters spring in per `.t-digit-slot` (`600ms` enter, `155ms` exit).
  - **Clipped Phrase mode** (auto-selected for multi-word phrases or length jumps `> 2` chars like `▶ Run All ↔ ■ Stop` or `Click anywhere to reveal all ↔ continue`): Whole old phrase exits cleanly upward (`160ms`) and new phrase enters from below (`320ms`) inside an `overflow: hidden` `.t-phrase-slot`, guaranteeing zero overlapping blurred ghosts.
- **Template**:
```tsx
<NumberPopIn value={`#${String(height).padStart(3, "0")}`} />
```

### 7.9 Transitions.dev `Magnetic slider` (`src/ui/components/MagneticSlider.tsx`)
- **When to use**: Discrete-stop continuous sliders (e.g. `0.5 / 1.0 / 1.5 BLK/S` speed control).
- **Tokens**: `--mslider-snap: 420ms`, `--mslider-grab: 180ms`, `--mslider-grab-scale: 1.06`, `--mslider-h: 26px`, `--mslider-thumb: 22px`, `--mslider-snap-ease: cubic-bezier(0.34, 1.45, 0.64, 1)`.
- **Contract**: Square `0px` track and thumb; 1:1 pointer tracking while grabbed (`is-grabbed`), spring snap + `clip-path` fill on release (`is-snapping`).

### 7.10 Lab Entrance and Session Continuity
- PoW, PoS, PBFT and Evaluation share `LabEntrance`: keeps `LabHeader` anchored at the top while each panel card rises sequentially on GPU-only `translate3d` + `opacity` (`44px`, `680ms`, `power3.out`, `stagger: 68ms`, matching Portal's smooth rise while suspending `backdrop-filter` during motion for 60fps fluidity). Replayed on initial load, refresh, and return visits. In PoW, PoS and PBFT, each route activation also replays a left-to-right staggered block wave on visible chain blocks without resetting experiment state. Inside `02 Chain`, `.canvas-wrap` stays transparent (no double-stacked backdrop) and the public-chain band stays translucent so background edge-origin bursts remain visible through the unified `0.80` glass panel. The previous PoW `IntroSplash` remains removed.
- Keep visited PoW, PoS, PBFT and Evaluation components mounted. Hide inactive routes semantically as well as visually; stop the PoW, PoS and PBFT animation loops off-route.
- Open a tour automatically on the first lab visit in the app session (after staggered cards settle, ~`1050ms`). Later visits retain the experiment; `? Tour` replays guidance.
- Evaluation workers may finish off-route; results remain attached to the run that produced them.
- Preserve the original Portal spacing, decorative comparison bars, and particle quality. The PBFT lab uses a plain page background like the other labs.
- Keep PoW drawing continuously while the lab is visible, including when simulation time is paused. Mark Miner 0's rolling hash with a dashed underline and hover tooltip explaining it is an animation preview, and display each miner's latest real engine hash separately (`Hash:`). On block broadcasts, emit 10–12 solid squares from the winning miner card's four outer border edges across a fullscreen `z-index: 0` background canvas behind the translucent `0.80` glass panels all the way to the viewport edges.
- Clicking Play scrolls to the chain view. Block inspection uses the mouse, with Escape to dismiss; no block selector or keyboard cycling. Evaluation charts retain their original hover interactions.
- Retain the original Space/Enter handling. Do not add modal focus trapping, focus restoration, or automatic background isolation. Keep existing component-level reduced-motion behavior without adding reactive or global adaptations.

### 7.11 Modal Card Pattern (`OnboardingTour` & `ReversalOverlay`)
- **Look & Entrance**: `border: var(--rule)` (or `2px solid var(--red)` for adversarial events), `border-radius: 0`, `background: var(--surface-solid)`, soft backdrop (`rgba(12, 12, 14, 0.48)` light / `rgba(0, 0, 0, 0.66)` dark). `OnboardingTour` unconditionally wraps its card in GSAP `<AnimatedContent trigger="mount" distance={64} direction="vertical" duration={0.76} ease="power3.out" scale={0.97} initialOpacity={0} />` across all labs (resting `.tour-card` MUST NOT declare CSS `opacity`/`transform` transitions or `animation: cardEnter`, so CSS never fights GSAP). `ReversalOverlay` uses `cardEnter` (`translateY(52px) scale(0.985) -> 0`, `0.72s`).
- **Smart Docked Placement for Tall Full-Width Targets**: When a spotlighted target is too wide for side placement (`spaceLeft < 310 && spaceRight < 310`) and `target.height + GAP + cardH > viewport.height - 32`, `OnboardingTour` scrolls the target top into view and docks `.tour-card.docked` cleanly at bottom-right inside the viewport so both target and card remain visible on one screen.
- **Zero-Lag Dismissal & Crisp Copy**: Clicking `Skip` / close immediately sets `pointer-events: none` on the overlay and fades out cleanly in `180ms`. Keep tour copy concise and instrument-like (no tutorial filler); wrap section badge, step counter, and footer hint in `<NumberPopIn />`.

### 7.12 Cross-Protocol Evaluation Lab & Custom SVG Charts (`EvalLab.tsx`, `EvalCharts.tsx`, `benchWorker.ts`)
- **Standby entry & delayed Spotlight OnboardingTour**: Opens in a clean standby state (never auto-runs on mount) and launches the shared `OnboardingTour` component after a `700ms` pause (cancelled if the user clicks Run / `? Tour` early), preserving 100% motion parity with PoW Lab (GSAP `<AnimatedContent />` rising entrance, `<StreamingText />`, `.t-resize`, `180ms` zero-lag Skip).
- **Symmetric `01 Benchmark Controls` & manual execution (`Run All` vs `Run Compare`)**: `01` uses a `1fr auto 1fr` 3-column grid so the `▶ Run All` + `Seeds (3/10/20/50)` group stays dead-center regardless of title vs. `<CallChip />` width (wrapping cleanly via flex below `980px`). Changing `Seeds` or `02` environment controls never auto-triggers a run; pending changes highlight `▶ Run All` or `▶ Run Compare` with restrained `.tbtn.is-guided` (monochrome ink fill + `--violet` border + soft pulse ring). A warm reusable Web Worker runs off-thread and self-calibrates `ms/seed` for `<CallChip />`'s `expectedMs`.
- **Unified unnumbered bottom drawer (`CollapsibleDrawer`)**: All CSV / full `.zip` exports live in the unnumbered `Reproducibility & Raw CSV Data` drawer (sharing `CollapsibleDrawer` with PoW's `Developer View`: `14px` `--text-body`, `10×10px` rotating triangle SVG, `0fr ↔ 1fr` transition, automatic smooth downward viewport scroll). Dynamic buttons (`Copy CLI`, `Copy CSV`, `↓ Download <name>.csv`, `▶ Run All / ■ Stop`, theme toggles) all use `TermButton` `morphWidth` + `<NumberPopIn />` and fixed-Hue `feedback="success" | "error"` states.
- **Interactive shared-environment sandbox**: `02 Cross-Protocol Comparison` exposes shared network controls (`Latency: 15/60/120ms`, `Nodes: 4/7/10`, `Tx Rate: 5/10/25 tx/s`), `▶ Run Compare`, `↺ Reset`, `Baseline` / `vs Baseline` status, and automatic baseline-delta indicators.
- **Completed-result integrity**: Commit a run atomically on success. Cancellation or failure retains the prior completed result. Each dataset owns its parameters, seed range and reproduction command. Comparison-only runs leave fixed scenario sweeps unchanged.
- **Sharp Modern Tech SVG charts**: Zero third-party chart libraries; `0px` square nodes/bars, CSS-variable Light/Dark reactivity, strict `>= 12.5px` SVG tick/label floor, hover crosshairs + compact mono inspection strips, and zero redundant filler captions.

### 7.13 React Bits `<CallChip />` (`src/ui/components/CallChip.tsx`, `src/ui/components/CallChip.css`)
- **When to use**: Off-thread worker runs, async benchmarks, or command-style tasks where honest elapsed-time feedback is clearer than a determinate percentage bar.
- **Exact React Bits behavior**: Uses the verbatim `CallChip.css` transitions (`transform var(--cc-expected) linear` wipe to `90%`, `done` fill-to-100% + green wash + `clip-path: inset(100% 0 0 0)` dismiss, `blur(3px)` vertical glyph roll, `450ms` horizontal error shake, and `.call-chip__retry` overlay button) with `radius={0}` and `size={34}` (`surfaceColor`: `#27272a` dark / `var(--surface-2)` light).
- **Minimal inline icons**: Replaces `@hugeicons/*` with three inline SVGs (`CommandLineGlyph`, `Tick02Glyph`, `RefreshGlyph`) while preserving all original props and DOM classes.

---

## 8. Copy, Accessibility & Pre-Execution Checklist

### Copy Rules
- Short, concrete, present tense. Explain what the protocol did, not how to click a button.
- No marketing buzzwords, no course tags, no redundant card blurbs when a spec table already states the metrics.
- All code, comments, UI copy, tests, docs, and commit messages MUST be in clean English.

### Accessibility Rules
- Every interactive control wraps a native semantic HTML element with visible `:focus-visible` outline (`2px solid var(--ink)`).
- Never rely on colour alone: pair red/green/cyan with shape (`◆`, `■`, `□`, `▲`), dash pattern, or explicit text badge (`Final`, `Hidden`, `Orphan`, `Live`).

### Do / Don't Quick Reference

| Do | Don't |
|---|---|
| Use `Geist` (`400–800`) + `IBM Plex Mono` (`400–700`) offline across all pages & canvases | Rely on OS-divergent `SF Pro` / `Segoe UI` or mix mismatched brand fonts across routes |
| Keep `1440px` shell, `14px clamp(22px, 3.2vw, 44px)` padding, and `2px` header rule identical on every route | Shift top-left wordmark position or header rule thickness between pages |
| Use the 6-level type scale (`--text-hero` .. `--text-meta`, `>= 12.5px`) | Hard-code stray `10.5px`, `11px`, `13.5px`, or `16.5px` sizes |
| Use the 3-tier border system (`2px` / `1.5px` / `1px`) with `0px` square corners | Mix rounded pills (`12px` / `999px`) or uniform heavy black boxes everywhere |
| Cross-fade routes + fullscreen WebGL (`380ms` pure `opacity`) | Put `transform` on `.route-stage` or snap-unmount 3D scenes |
| Use `AnimatedContent` for Portal entrances & modal cards for major events (`ReversalOverlay`) | Add noisy full-screen zooming text or duplicate marketing paragraphs |

### Pre-Execution Verification Checklist
Before committing any UI or motion change:
1. Checked tokens against `docs/newdesign.md` (no stray font sizes, border radii, or off-palette colours).
2. Verified top-left `Consensus■Lab` + header rule alignment across Portal, PoW, PoS, PBFT, and Eval routes.
3. Tested both **Light** and **Dark** themes.
4. Verify `pnpm typecheck`, `node --import tsx --test tests/*.test.ts`, and `pnpm build`; record actual results.
5. Verify existing shortcuts, Escape dismissal, hidden controls, history navigation and matching lab entrances. Keep source and project documentation in English.
