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
| Interactive drifting grid & click ripples | `ShapeGrid.tsx` | **React Bits `<ShapeGrid />`** (Canvas 2D, cursor spotlight, rainbow hue, click cascade) |
| Per-character vector outline & wipe fill | `StrokeText.tsx` | Custom SVG stroke-dasharray draw + clipPath left-to-right wipe |
| Liquid-wave hold-to-enter button | `HoldButton.tsx` | **Transitions.dev HoldButton** (animated SVG sine wave + dual-layer `clip-path`) |
| 8,400-particle 3D WebGL stage | `PortalHeroScene.tsx` | Three.js custom particle buffer with Gate -> Portal anchor glide & mode morphing |
| Staggered 3+1 Portal card reveals | `AnimatedContent.tsx` | **React Bits `<AnimatedContent />`** powered by **GSAP** (`power3.out`, `stagger`, `blur`, `clearProps`) |
| Word-by-word streaming headline & tour body | `StreamingText.tsx` / `OnboardingTour.tsx` | **Transitions.dev Streaming text** (`.t-stream-w` opacity + `1px` blur over `--stream-gap`) |
| Smooth tour card width/height morph | `OnboardingTour.tsx` | **Transitions.dev Card resize** (`.t-resize` + `ResizeObserver` on `.tour-card-inner`) |
| Live balance & height digit pop-in | `NumberPopIn.tsx` | **Transitions.dev Number pop-in** (dual-slot `.t-digit-slot` spring overshoot + blur) |
| 3-stop magnetic speed slider | `MagneticSlider.tsx` | **Transitions.dev Magnetic slider** (1:1 drag + spring snap + `clip-path` fill) |
| Elastic segmented control pill | `Term.tsx` (`TermSelect`) | `ResizeObserver` measured sliding block with spring easing |
| PoW particle title FLIP intro | `IntroSplash.tsx` | Canvas particle gather -> DOM clone FLIP glide (`translate3d` + `scale`) |
| Full-screen double-spend shockwave | `ReversalOverlay.tsx` | Canvas radial shockwave + kinetic typography on chain reorganization |
