/**
 * ConsensusLab Portal — streamlined "3 + 1" landing hub:
 *   - Quiet architectural <ShapeGrid /> backdrop continuing Gate's square-grid language.
 *   - Top bar: unified Geist 800 wordmark, Gate return, Theme toggle.
 *   - Upper Hero: two-line headline staggered line-by-line via <AnimatedContent />
 *     on the left + 0ms scroll-locked 14,000-particle 3D WebGL stage on the right.
 *   - Lower "3 + 1" Grid: 01 PoW (Red), 02 PoS (Green), 03 PBFT (Cyan-Teal), and
 *     full-width 04 Cross-Protocol Evaluation (Electric Violet).
 */
import { ShapeGrid } from "./components/ShapeGrid";
import AnimatedContent from "./components/AnimatedContent";
import { TermButton } from "./components/Term";
import type { PortalMode } from "./three/PortalHeroScene";

import type { RouteId } from "./navigation";
export type { RouteId } from "./navigation";

interface Props {
  theme: "light" | "dark";
  revealed: boolean;
  onHoverMode: (mode: PortalMode) => void;
  onStageRef: (el: HTMLElement | null) => void;
  onToggleTheme: () => void;
  onReplayGate: () => void;
  onNavigate: (route: RouteId) => void;
}

interface ModuleCard {
  id: Exclude<RouteId, "portal">;
  n: string;
  title: string;
  badge: string;
  live?: boolean;
  accent?: "red" | "green" | "cyan";
  specs: { k: string; v: string }[];
  cta: string;
}

const PROTOCOLS: ModuleCard[] = [
  {
    id: "pow",
    n: "01",
    title: "Proof of Work",
    badge: "Live",
    live: true,
    accent: "red",
    specs: [
      { k: "Finality", v: "Probabilistic (6+ blocks)" },
      { k: "Tolerance", v: "< 50% hashpower" },
      { k: "Key Attack", v: "51% Double-Spend" },
    ],
    cta: "Enter PoW Lab →",
  },
  {
    id: "pos",
    n: "02",
    title: "Proof of Stake",
    badge: "Live",
    live: true,
    accent: "green",
    specs: [
      { k: "Finality", v: "Checkpoint (2 epochs)" },
      { k: "Tolerance", v: "< 33% offline / Byzantine" },
      { k: "Key Attack", v: "Nothing-at-Stake" },
    ],
    cta: "Enter PoS Lab →",
  },
  {
    id: "pbft",
    n: "03",
    title: "PBFT",
    badge: "Live",
    live: true,
    accent: "cyan",
    specs: [
      { k: "Finality", v: "Final on commit" },
      { k: "Tolerance", v: "N ≥ 3f + 1 replicas" },
      { k: "Complexity", v: "O(N²) messages / block" },
    ],
    cta: "Enter PBFT Lab →",
  },
];

export function Portal({
  theme,
  revealed,
  onHoverMode,
  onStageRef,
  onToggleTheme,
  onReplayGate,
  onNavigate,
}: Props) {
  const isDark = theme === "dark";
  return (
    <>
      {/* Quiet architectural square grid backdrop (same motion/geometry as Gate, muted contrast) */}
      <div className={`portal-bg-grid ${revealed ? "" : "is-masked"}`} aria-hidden>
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
      </div>

      <div {...(!revealed ? { inert: "" } : {})} className={`portal-shell ${revealed ? "is-revealed" : "is-masked"}`}>
        <header className="portal-header">
          <button
            type="button"
            className="portal-wordmark"
            onClick={() => onHoverMode("idle")}
            aria-label="ConsensusLab Portal"
          >
            Consensus<span className="wm-dot" aria-hidden />Lab
          </button>
          <div className="portal-nav-right">
            <TermButton variant="ghost" onClick={onReplayGate}>
              ← Gate
            </TermButton>
            <TermButton variant="ghost" morphWidth onClick={onToggleTheme}>
              {theme === "light" ? "◐ Dark" : "◑ Light"}
            </TermButton>
          </div>
        </header>

        <div className="portal-body">
          {/* Upper Hero: two-line staggered headline + 0ms locked 3D particle dock */}
          <section className="portal-hero">
            <div className="portal-hero-copy">
              <h1 className="portal-headline">
                <AnimatedContent
                  className="portal-headline-lines"
                  active={revealed}
                  trigger="mount"
                  distance={48}
                  direction="vertical"
                  duration={0.82}
                  ease="power3.out"
                  initialOpacity={0}
                  blur={0}
                  delay={0.12}
                  stagger={0.14}
                >
                  <span className="portal-headline-line">Three consensus engines.</span>
                  <span className="portal-headline-line">One live network.</span>
                </AnimatedContent>
              </h1>
            </div>

            <div className="portal-hero-stage" ref={onStageRef} aria-hidden />
          </section>

          {/* Lower "3 + 1" Navigation Grid — unified GSAP AnimatedContent entrance */}
          <section className="portal-grid-section" aria-label="Consensus modules">
            <AnimatedContent
              className="portal-triad"
              active={revealed}
              trigger="mount"
              distance={64}
              direction="vertical"
              duration={0.85}
              ease="power3.out"
              initialOpacity={0}
              scale={0.985}
              blur={0}
              delay={0.32}
              stagger={0.09}
            >
              {PROTOCOLS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`panel portal-card ${m.accent ? `accent-${m.accent}` : ""}`}
                  onMouseEnter={() => onHoverMode(m.id)}
                  onMouseLeave={() => onHoverMode("idle")}
                  onFocus={() => onHoverMode(m.id)}
                  onBlur={() => onHoverMode("idle")}
                  onClick={() => onNavigate(m.id)}
                >
                  <div className="portal-card-head">
                    <span className="shead-badge mono">{m.n}</span>
                    <span className={`portal-status mono ${m.live ? "is-live" : ""}`}>
                      {m.live && <i className="portal-live-dot" aria-hidden />}
                      {m.badge}
                    </span>
                  </div>

                  <h2 className="portal-card-title">{m.title}</h2>

                  <dl className="portal-specs">
                    {m.specs.map((s) => (
                      <div key={s.k}>
                        <dt>{s.k}</dt>
                        <dd className="mono">{s.v}</dd>
                      </div>
                    ))}
                  </dl>

                  <div className="portal-card-foot">
                    <span className="portal-cta">{m.cta}</span>
                  </div>
                </button>
              ))}
            </AnimatedContent>

            {/* Full-width 04 Cross-Protocol Evaluation banner */}
            <AnimatedContent
              active={revealed}
              trigger="mount"
              distance={64}
              direction="vertical"
              duration={0.85}
              ease="power3.out"
              initialOpacity={0}
              scale={0.985}
              blur={0}
              delay={0.58}
            >
              <button
                type="button"
                className="panel portal-eval-card"
                onMouseEnter={() => onHoverMode("eval")}
                onMouseLeave={() => onHoverMode("idle")}
                onFocus={() => onHoverMode("eval")}
                onBlur={() => onHoverMode("idle")}
                onClick={() => onNavigate("eval")}
              >
                <div className="portal-eval-left">
                  <div className="portal-card-head">
                    <span className="shead-badge mono">04</span>
                    <span className="portal-status mono is-live">
                      <i className="portal-live-dot" aria-hidden />
                      Live
                    </span>
                  </div>
                  <h2 className="portal-card-title">Cross-Protocol Evaluation</h2>
                </div>

                <div className="portal-eval-visual" aria-hidden>
                  <div className="eval-bar-row">
                    <span className="mono">PoW</span>
                    <span className="eval-track">
                      <i className="eval-fill is-red" style={{ width: "86%" }} />
                    </span>
                    <span className="mono eval-val">6+ blk</span>
                  </div>
                  <div className="eval-bar-row">
                    <span className="mono">PoS</span>
                    <span className="eval-track">
                      <i className="eval-fill is-green" style={{ width: "44%" }} />
                    </span>
                    <span className="mono eval-val">2 ep</span>
                  </div>
                  <div className="eval-bar-row">
                    <span className="mono">PBFT</span>
                    <span className="eval-track">
                      <i className="eval-fill is-cyan" style={{ width: "16%" }} />
                    </span>
                    <span className="mono eval-val">1 rnd</span>
                  </div>
                  <span className="portal-cta eval-cta">Enter Evaluation Lab →</span>
                </div>
              </button>
            </AnimatedContent>
          </section>
        </div>

        <footer className="colophon portal-colophon">
          <span>ConsensusLab</span>
          <span>PoW · PoS · PBFT · Cross-Protocol Evaluation</span>
        </footer>
      </div>
    </>
  );
}
