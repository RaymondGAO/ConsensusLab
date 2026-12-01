/**
 * ConsensusLab Portal — editorial "3 + 1" landing hub:
 *   - Top bar: StrokeText wordmark (hoverRedraw), CSCI2730 tag, Replay Intro, Theme.
 *   - Upper Hero: clean editorial headline & subtitle on the left; dedicated
 *     upper-right anchor stage where the persistent 8,400-particle 3D cube docks
 *     seamlessly after gliding from the opening Gate.
 *   - Lower "3 + 1" Grid:
 *       Top row (3 equal cards): 01 Proof of Work (Red), 02 Proof of Stake (Green),
 *       03 PBFT (Cyan-Teal).
 *       Bottom row (full-width): 04 Cross-Protocol Evaluation (Electric Violet).
 */
import { StrokeText } from "./components/StrokeText";
import { TermButton } from "./components/Term";
import type { PortalMode } from "./three/PortalHeroScene";

export type RouteId = "portal" | "pow" | "pos" | "pbft" | "eval";

interface Props {
  theme: "light" | "dark";
  revealed: boolean;
  hoveredMode: PortalMode;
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
  summary: string;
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
    summary:
      "Nakamoto longest-chain consensus with real SHA-256 nonces, competing forks, and a guided 51% double-spend attack.",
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
    badge: "Partner Module",
    accent: "green",
    summary:
      "Casper-lite checkpoint finality with stake-weighted proposers, 2/3 supermajority attestations, and equivocation slashing.",
    specs: [
      { k: "Finality", v: "Economic (2 epochs)" },
      { k: "Tolerance", v: "< 33% offline / Byzantine" },
      { k: "Key Attack", v: "Nothing-at-Stake" },
    ],
    cta: "Preview PoS Module →",
  },
  {
    id: "pbft",
    n: "03",
    title: "PBFT",
    badge: "Partner Module",
    accent: "cyan",
    summary:
      "Three-phase Byzantine agreement (Pre-Prepare, Prepare, Commit) with deterministic instant finality and leader view changes.",
    specs: [
      { k: "Finality", v: "Deterministic (Instant)" },
      { k: "Tolerance", v: "N ≥ 3f + 1 replicas" },
      { k: "Complexity", v: "O(N²) messages / block" },
    ],
    cta: "Preview PBFT Module →",
  },
];

export function Portal({
  theme,
  revealed,
  hoveredMode,
  onHoverMode,
  onStageRef,
  onToggleTheme,
  onReplayGate,
  onNavigate,
}: Props) {
  return (
    <div className={`portal-shell ${revealed ? "is-revealed" : "is-masked"}`}>
      <header className="portal-header">
        <div className="portal-brand" onClick={() => onHoverMode("idle")}>
          <StrokeText
            size="nav"
            strokeColor="#A78BFA"
            strokeWidth={1.4}
            drawDuration={1.4}
            fillDelay={0.18}
            stagger={0.045}
            fontSize={72}
            fontWeight={800}
            letterSpacing={-2}
            hoverRedraw={false}
          />
        </div>
        <div className="portal-nav-right">
          <span className="portal-course mono">CSCI2730 · Blockchain</span>
          <TermButton variant="ghost" onClick={onReplayGate}>
            ↺ Intro
          </TermButton>
          <TermButton variant="ghost" onClick={onToggleTheme}>
            {theme === "light" ? "◐ Dark" : "◑ Light"}
          </TermButton>
        </div>
      </header>

      {/* Upper Hero: editorial typography + persistent 3D particle cube landing dock */}
      <section className="portal-hero">
        <div className="portal-hero-copy">
          <span className="portal-eyebrow mono">GENESIS 0x00A4-CL · INTERACTIVE CONSENSUS LAB</span>
          <h1 className="portal-headline">
            Watch consensus break, fork, and converge in real time.
          </h1>
          <p className="portal-lede">
            Explore three foundational consensus engines under identical network conditions, adversarial attacks, and deterministic seeds — then compare their finality, communication cost, and fault thresholds side by side.
          </p>
          <div className="portal-hero-pills mono">
            <span>SHA-256 PoW</span>
            <span>Casper-lite PoS</span>
            <span>3-Phase PBFT</span>
            <span>Deterministic Seed</span>
          </div>
        </div>

        <div className="portal-hero-stage" ref={onStageRef} aria-hidden>
          <span className="portal-stage-caption mono">
            {hoveredMode === "pow"
              ? "MODE 01 · POW LONGEST-CHAIN & SECRET FORK"
              : hoveredMode === "pos"
                ? "MODE 02 · POS VALIDATOR RING & CHECKPOINT"
                : hoveredMode === "pbft"
                  ? "MODE 03 · PBFT O(N²) ALL-TO-ALL MESH"
                  : hoveredMode === "eval"
                    ? "MODE 04 · CROSS-PROTOCOL BENCHMARK TRIAD"
                    : "INTERACTIVE PARTICLE CUBE · MOVE CURSOR OR HOVER A MODULE"}
          </span>
        </div>
      </section>

      {/* Lower "3 + 1" Navigation Grid */}
      <section className="portal-grid-section" aria-label="Consensus modules">
        <div className="portal-triad">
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
              <p className="portal-card-desc">{m.summary}</p>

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
        </div>

        {/* Full-width 04 Cross-Protocol Evaluation banner */}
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
              <span className="portal-status mono">Preview · Engine Ready</span>
            </div>
            <h2 className="portal-card-title">Cross-Protocol Evaluation</h2>
            <p className="portal-card-desc">
              Benchmark PoW, PoS, and PBFT under matched latency, partitions, and Byzantine thresholds — comparing finality latency, O(N²) message scaling, and energy proxy.
            </p>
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
            <span className="portal-cta eval-cta">Open Evaluation Preview →</span>
          </div>
        </button>
      </section>

      <footer className="colophon portal-colophon">
        <span>ConsensusLab — CSCI2730 Introduction to Blockchain</span>
        <span>PoW · PoS · PBFT · Cross-Protocol Evaluation</span>
      </footer>
    </div>
  );
}
