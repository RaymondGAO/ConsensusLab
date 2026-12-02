# `tradeoff` Branch Notes — Sharp Modern Tech & Motion Choreography

This document summarizes the visual direction, new entry flow (Loader -> Gate -> Portal), and interactive motion work on the `tradeoff` branch relative to `main`.

---

## 1. Why a Style Trade-off?

During UI iteration, our team explored two distinct visual directions:

### Direction A: Monochrome Brutalist "Luxury Terminal" (`main`)
- **Strengths**: Distinct editorial identity, zero "AI-template" feel, sharp `border-radius: 0` geometry, clear `2px` ink rules, warm paper/ink palette (`#f3f1ec` / `#0b0b0b`), and strong demo-stage presence.
- **Trade-offs**: In a high-density interactive simulator with 6 simultaneous panels, live canvas blocks, 4 miner cards, and streaming logs, applying `2px` solid black borders, `5px` hard offset shadows, all-caps monospace labels, and `[x]`/`▮▮▮▯▯▯` ASCII controls everywhere creates heavy visual noise and slower scannability. Removing green finality cues also makes honest vs. adversarial states slightly less immediate for first-time viewers.

### Direction B: Soft macOS-Inspired Simplism (`mod_GYM`)
- **Strengths**: High readability, clear visual hierarchy, natural casing, intuitive green/red state semantics, and tactile spring micro-interactions (`MagneticSlider`, elastic segmented pill, sliding switch, `NumberPopIn`).
- **Trade-offs**: Rounded corners (`12px` / `999px` pills), soft blurred drop shadows, and cool light-grey surfaces (`#f2f2f7`) can look closer to a generic modern web/SaaS template and feel less distinctive for a blockchain consensus lab.

### The Compromise: **Sharp Modern Tech** (`tradeoff`)
Rather than choosing one extreme over the other, `tradeoff` merges the strongest structural traits of `main` with the readability and tactile polish of `mod_GYM`:

- **What we kept from `main`**:
  - Global square geometry (`border-radius: 0` across panels, buttons, sliders, switches, tour spotlight/cards, and `HoldButton`).
  - Warm paper & deep ink palette (`#f3f1ec` / `#0b0b0b` in light mode; `#0c0c0c` / `#f1efea` in dark mode) with signal red (`#e10600` / `#ff3b30`) strictly reserved for the attacker, secret chain, and double-spend reversal.
  - Structural `2px` outer ink framing (`--rule`) on primary panels, canvas, and floating overlays so the square geometry holds crisp architectural edges.
- **What we kept from `mod_GYM` (adapted to square geometry)**:
  - **3-tier border hierarchy** instead of uniform heavy ink boxes: `2px` outer frames (`--rule`), `1.5px` interactive controls (`--rule-ctrl`), and `1px` subtle inner dividers (`--border`), keeping dense panels breathable without losing structure.
  - **Natural sentence-case typography** (SF Pro Display / Text + SF Mono with Archivo / IBM Plex Mono fallbacks) and enforced minimum readable font sizes (`>= 12.5px` in DOM, `>= 13–14.5px` logical px on scaled canvas).
  - **Restrained low-saturation honest green** (`#2d6a4f` light / `#40916c` dark) for finalized blocks and live status badges, giving immediate semantic contrast against attacker red without neon saturation.
  - **Square-adapted spring micro-interactions**: `MagneticSlider` (square thumb & clip-path fill), elastic sliding segmented control (`TermSelect`), sliding switch (`TermToggle`), and `NumberPopIn`.
  - **Instant canvas theme sync**: replaced 30-frame polling in `ChainCanvas` with a `MutationObserver` on `data-theme`, eliminating the ~0.5s lag between DOM and canvas during Light/Dark switching.

---

## 2. What Was Added in Gate & Portal

Beyond the PoW simulator itself, `tradeoff` introduces a cohesive multi-module entry experience before entering the labs:

### Architectural Loader (`ColdIntro.tsx`)
- A **Loopsii-inspired two-act architectural loader** on an Electric Violet curtain (`#C4B5FD` light / `#5227FF` dark):
  - **Act 1**: Four corner dots fly in simultaneously, vertical and horizontal hairline scaffolds extend from center, the `1px` frame fades in, and an isometric cube emblem draws via `SVG strokeDashoffset`.
  - **Act 2**: The emblem reverse-erases while the center scaffold box morphs directly onto the Gate's 3D cube slot as the curtain slides upward (`translate3d`), syncing seamlessly with the Gate reveal.

### Opening Gate (`PortalGate.tsx`)
- A clean 3-band full-screen entry stage:
  - **Interactive Backdrop (`ShapeGrid.tsx`)**: Adapted from **React Bits `<ShapeGrid />`** — a drifting square grid with cursor spotlight trail, non-purple rainbow hover highlights, radial intro wave, and click-triggered ripple cascades. A soft radial mask behind the center cube keeps the 3D particles crisp while preserving full rainbow vibrancy around the perimeter.
  - **Hero Wordmark (`StrokeText.tsx`)**: Per-character SVG vector outline draw with staggered timing followed by a smooth left-to-right solid wipe fill.
  - **Center 3D Stage (`PortalHeroScene.tsx`)**: Persistent fullscreen **8,400-particle 3D WebGL cube** (Three.js) that assembles in center, rotates faster as the user charges the enter button, and glides smoothly into the Portal's upper-right stage upon entry.
  - **Hold-to-Enter (`HoldButton.tsx`)**: Adapted from **Transitions.dev HoldButton** — a `1300ms` liquid-wave SVG fill button with dual-layer clipped text contrast, subtle press scale (`0.97`), glow feedback, and Space-key hold support (plus quick click/Esc/Enter skip).

### 3 + 1 Module Hub (`Portal.tsx` & `PlaceholderLab.tsx`)
- **Consistent Top Bar**: Unified `max-width: 1640px` header and top-left `Consensus■Lab` wordmark sizing/placement across Portal, PoW, and module preview pages.
- **Clean Editorial Hero**: Centered `1280px` content container with generous side margins, unboxed floating 3D particle cube on the right (reacting in real time to hovered protocol cards: PoW fork mode, PoS validator ring, PBFT all-to-all mesh, and Eval triad), and clutter-free copy.
- **3 + 1 Navigation Grid**: Equal-width top triad for **01 Proof of Work** (Live), **02 Proof of Stake**, and **03 PBFT**, plus a full-width **04 Cross-Protocol Evaluation** card below, with hash routing (`#pow`, `#pos`, `#pbft`, `#eval`) and preview pages (`PlaceholderLab`) ready for partner module integration.

---

## 3. Motion & Animation Inventory

| Feature | Component / File | Source / Technique |
|---|---|---|
| Two-act architectural curtain loader | `ColdIntro.tsx` | **Loopsii-inspired** SVG `strokeDashoffset` + box morph + `translate3d` curtain reveal |
| Interactive drifting grid & click ripples | `ShapeGrid.tsx` | **React Bits `<ShapeGrid />`** (Canvas 2D, cursor spotlight, non-purple rainbow hue, click cascade) |
| Per-character vector outline & wipe fill | `StrokeText.tsx` | Custom SVG stroke-dasharray draw + clipPath left-to-right wipe (`Archivo 800`) |
| Liquid-wave hold-to-enter button | `HoldButton.tsx` | **Transitions.dev HoldButton** (animated SVG sine wave + dual-layer `clip-path`) |
| 8,400-particle 3D WebGL stage | `PortalHeroScene.tsx` | Three.js particle cube with tactile cursor repulsion, Gate -> Portal glide, top-edge clamp & smooth route fade |
| Unified Portal headline & 3+1 card reveals | `AnimatedContent.tsx` | **React Bits `<AnimatedContent />`** powered by **GSAP** (`power3.out`, `stagger`, `clearProps`) |
| Word-by-word streaming tour body | `StreamingText.tsx` / `OnboardingTour.tsx` | **Transitions.dev Streaming text** (`.t-stream-w` opacity + `1px` blur over `--stream-gap`) |
| Smooth tour card width/height morph | `OnboardingTour.tsx` | **Transitions.dev Card resize** (`.t-resize` + `ResizeObserver` on `.tour-card-inner`) |
| Live balance & height digit pop-in | `NumberPopIn.tsx` | **Transitions.dev Number pop-in** (dual-slot `.t-digit-slot` spring overshoot + blur) |
| 3-stop magnetic speed slider | `MagneticSlider.tsx` | **Transitions.dev Magnetic slider** (1:1 drag + spring snap + `clip-path` fill) |
| Elastic segmented control pill | `Term.tsx` (`TermSelect`) | `ResizeObserver` measured sliding block with spring easing |
| PoW particle title FLIP intro | `IntroSplash.tsx` | Canvas particle gather (`Archivo 800`) -> DOM clone FLIP glide (`translate3d` + `scale`) |
| Double-spend reversal summary card | `ReversalOverlay.tsx` | Centered sharp-bordered modal card (Tour DNA) with live reorg metrics & `Inspect Chain` action |

---

## 4. Point-by-Point Comparison Against `docs/design.md`

To make review straightforward, below is a section-by-section mapping against `main`'s [`docs/design.md`](./design.md) showing where `tradeoff` **aligns** and where it **proposes a refined standard**.

### §1. Direction
- **`design.md` (`main`)**: Monochrome brutalist "luxury terminal" — paper/ink + red, hard edges, thick ink rules, hard offset shadows, ASCII terminal voice.
- **`tradeoff` standard**: **Sharp Modern Tech** — keeps the warm paper/ink + single adversary-red foundation, global square edges (`border-radius: 0`), translucent glass panels, and honest engine-driven visuals, while softening the ASCII-heavy terminal chrome into a cleaner, high-readability scientific instrument UI.

### §2. Tokens (Colour, Type, Rules, Shadows, Glass)
| Area | `docs/design.md` (`main`) | `tradeoff` Standard | Rationale |
|---|---|---|---|
| **Base palette** | Light `#f3f1ec` / `#0b0b0b`, Dark `#0c0c0c` / `#f1efea`, Red `#e10600` / `#ff3b30` | **Aligned** (exact same warm paper, deep ink, and signal red) | Preserves the warm editorial tone and eliminates cool SaaS grey. |
| **State / semantic colour** | `--green` aliased to `--ink`; no green anywhere | Restrained low-saturation honest green (`#2d6a4f` light / `#40916c` dark) for finalized blocks & live badges; cyan (`#0e7490` / `#22d3ee`) reserved for PBFT module preview | Gives immediate visual separation between finalized/honest state and adversarial red without neon clutter. |
| **Miner distinction (`--m0..--m3`)** | Shape + grey step (`--m2` dimmed to grey) | **Shape only for honest miners** (`■ □ ▲` unified to full `--ink`); attacker remains red `◆` | Avoids making Miner 2 look dimmed/disabled in dark mode while keeping shapes distinct. |
| **Typography** | `Archivo 800/900` + `IBM Plex Mono` for all body; uppercase labels (`0.04–0.08em`) | Unified **`Archivo 800`** (`--font-brand`) for every `Consensus■Lab` wordmark + `SF Pro Display / Text` for UI prose + `SF Mono / IBM Plex Mono` for numbers/hashes; natural sentence case & strict 6-level type scale | Guarantees consistent cross-OS brand identity while keeping dense panels readable and typographically structured. |
| **Borders** | Uniform `2px solid ink` (`--rule`) on panels, buttons, cards, controls; dashed `1px` list rows | **3-tier hierarchy**: `2px` outer ink frames (`--rule`), `1.5px` interactive controls (`--rule-ctrl`), `1px` subtle inner dividers (`--border`) | Preserves sharp architectural framing without visual heaviness inside dense panels. |
| **Shadows** | Hard unblurred offset shadows (`3px`, `5px`, `7px 0 ink`) | Subtle layered elevation on panels + light crisp offset (`2–3px`) only on buttons & floating cards | Prevents high-density grid clutter while maintaining sharp modern depth. |
| **Glass panels** | Translucent paper (`30–32%`) + `1.5px` blur (`14px` on mini-bar) | Translucent paper (`58–62%`) + `4px` blur (`14px` on mini-bar), keeping subtle backdrop visibility with higher text contrast | Improves legibility over the animated background in both themes. |

### §3. Layout
- **Aligned**: `max-width: 1640px`, `14–16px` page padding, `--rule` masthead divider, numbered `01–06` `SectionHead` sequence, fluid canvas + `300–344px` side guide, `270–340px` waiting room + fluid event log, and `<1120px` single-column collapse.
- **Refinements on `tradeoff`**:
  - Removed the `10px` solid corner square (`.panel::before`) for a cleaner silhouette.
  - Controls bar stays compact and centered while allowing clean wrap if needed instead of forcing tight shrinkage.
  - Added a centered `max-width: 1280px` `.portal-body` inside the `1640px` Portal shell so the top-left `Consensus■Lab` wordmark aligns pixel-for-pixel with PoW while the 3+1 cards breathe with generous side margins.

### §4. Components
| Component | `docs/design.md` (`main`) | `tradeoff` Standard |
|---|---|---|
| `TermButton` | `2px` ink box, `3px` hard shadow, uppercase mono | `1.5px` crisp square box, light offset shadow, natural case; retains `primary` / `danger` / `ghost` / disabled semantics |
| `TermToggle` | `[x] LABEL` ASCII checkbox | Square-adapted spring sliding switch (native `<input type="checkbox">` underneath) |
| `TermSelect` | `> LABEL [▸opt\|opt\|opt]` ruled radio boxes | Square-adapted segmented control with elastic sliding block (native `<input type="radio">` underneath, red accent on `danger`) |
| Speed control | `TermMeter` 14-cell `▮▮▮▯▯▯` (`0.2–5` log scale) | Square-adapted `MagneticSlider` (`0.5 / 1.0 / 1.5 BLK/S` discrete stops with 1:1 drag & spring snap) |
| `SectionHead` / Chip / Wallet tag / Block card / Mini-bar / Tour card | Brutalist uppercase + hard offset shadows | Square `0px` geometry + `2px` / `1.5px` framing + natural casing; mini-bar suppressed during post-tour scroll-to-top |

### §5. Canvas Language
- **Aligned**: Shared 2D/WebGL `blockLook()` semantics (Genesis solid ink, Public unconfirmed paper card with `✓n`, Private red dashed, Competing dashed, Orphan hollow dashed), lane ordering (`-1` secret, `0` public, `+1/+2` forks), Miner 3 red glow/pulse, and PoS/PBFT visual mapping.
- **Refinements on `tradeoff`**:
  - Finalized main-chain blocks keep solid ink fill with a restrained honest-green border & `Final` badge.
  - Canvas labels use natural casing (e.g., `Genesis`, `Final`, `Hidden`, `Miner 0`) instead of all-caps, with logical font sizes lifted (`13–14.5px+`) so scaled canvas text stays sharp on laptop screens.
  - Theme updates in `ChainCanvas` use a `MutationObserver` on `data-theme` for instant 0ms Light/Dark sync (no 30-frame lag).

### §6. Motion
- **Aligned**: `prefers-reduced-motion` respected across all animations, frame-rate-independent canvas smoothing, and restrained motion reserved for meaningful state changes and entry moments.
- **Additions on `tradeoff`**:
  - Full entry choreography (`ColdIntro` -> `PortalGate` -> `Portal` -> `PowLab`) using GPU-composited transforms, GSAP `AnimatedContent` for staggered 3+1 Portal cards, and Transitions.dev `Streaming text`, `Card resize`, `Number pop-in`, `Magnetic slider`, and `HoldButton`.
  - Tuned `IntroSplash` pacing (`1.5s` gather + `0.6s` hold + `1.0s` FLIP glide + `0.9s` pause before tour) and softer `0.62s` / `0.78s` tour entrance.

### §7. Copy & Accessibility
- **Aligned**: Short, concrete, present-tense explanations; every interactive control wraps native accessible HTML elements with visible focus outlines; colour is always paired with shape/text/dash cues.
- **Refinements on `tradeoff`**:
  - Raised minimum DOM font size to **`12.5px`** (up from `10.5–11.5px`) and lifted canvas logical minimums to **`13–14.5px`**.
  - Removed redundant filler/course labels (e.g., `CSCI2730` tags, `Plain-English` phrasing, decorative captions) so every visible line carries direct utility.

### §7.5 Unified Typography & 6-Level Type Scale Standard
Just like the 3-tier border hierarchy (`--rule` / `--rule-ctrl` / `--border`), all text across Gate, Portal, PoW, and partner modules follows a single tokenized font & size scale defined in `src/ui/styles.css` (`:root`):

| Token | Value | Role |
|---|---|---|
| `--font-brand` | `"Archivo", system-ui, sans-serif` (`800`, `-0.025em`) | All `Consensus■Lab` wordmarks (Gate `StrokeText`, Portal header, PoW masthead, `IntroSplash`, `PlaceholderLab`) |
| `--display` | `"SF Pro Display", "Archivo", system-ui, sans-serif` | Portal hero headline, card titles, modal & section titles |
| `--sans` | `"SF Pro Text", "SF Pro Display", system-ui, sans-serif` | Body prose, explanations, buttons, and form controls |
| `--mono` | `"SF Mono", "IBM Plex Mono", ui-monospace, monospace` | Tabular metrics, hashes, block heights, specs, and numbered badges |
| `--text-hero` | `clamp(38px, 4.2vw, 56px)` | Portal primary headline (`Three consensus engines. One live network.`) |
| `--text-brand` | `clamp(26px, 2.4vw, 32px)` | Top-bar `Consensus■Lab` wordmark across all views |
| `--text-title` | `20px` | Module card titles, tour & reversal modal titles |
| `--text-section` | `15px` | Panel section headers (`01`–`06`) and emphasized callouts |
| `--text-body` | `14px` | Standard body copy, event logs, and interactive controls |
| `--text-meta` | `12.5px` | Badges, spec labels, hints, and colophon (strict DOM minimum) |

### §8. Revised Do / Don't Summary (`tradeoff`)
| Do | Don't |
|---|---|
| Square corners (`border-radius: 0`) with 3-tier `2px / 1.5px / 1px` border hierarchy | Heavy rounded pills (`12px / 999px`) or uniform heavy black boxes everywhere |
| Warm paper/ink palette + attacker-only red + muted honest green | Generic cool SaaS grey or bright neon accent colours |
| Natural sentence case, clean sans headings, mono tabular numbers, `>= 12.5px` minimum | All-caps prose/labels or sub-`12px` micro-text |
| Tactile square-adapted controls (`MagneticSlider`, elastic `TermSelect`, spring `TermToggle`) | Rigid ASCII-only controls or unstyled default browser inputs |
| Translucent paper glass panels + purposeful GPU-composited motion | Opaque flat white cards or laggy/unthrottled animations |

