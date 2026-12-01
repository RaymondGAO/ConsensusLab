/**
 * ConsensusLab Portal — editorial "3 + 1" landing hub:
 *   - Top bar: StrokeText wordmark (hoverRedraw), CSCI2730 tag, Replay Gate, Theme.
 *   - Upper Hero: editorial headline + interactive ScrambledText cryptographic lede
 *     on the left; sculpted Three.js PortalHeroScene on the right that morphs live
 *     whenever you hover over any of the four module cards below.
 *   - Lower "3 + 1" Grid:
 *       Top row (3 equal cards): 01 Proof of Work (Live), 02 Proof of Stake, 03 PBFT.
 *       Bottom row (full-width): 04 Cross-Protocol Evaluation.
 */
import { useState } from "react";
import { ScrambledText } from "./components/ScrambledText";
import { StrokeText } from "./components/StrokeText";
import { TermButton } from "./components/Term";
import { PortalHeroScene, type PortalMode } from "./three/PortalHeroScene";

export type RouteId = "portal" | "pow" | "pos" | "pbft" | "eval";

interface Props {
  theme: "light" | "dark";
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
  accent?: "red" | "green";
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

export function Portal({ theme, onToggleTheme, onReplayGate, onNavigate }: Props) {
  const [hovered, setHovered] = useState<PortalMode>("idle");

  return (
    <div className="portal-shell">
      <header className="portal-header">
        <div className="portal-brand" onClick={() => setHovered("idle")}>
          <StrokeText size="nav" drawDuration={1.1} fillDelay={0.12} hoverRedraw />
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

      {/* Upper Hero: editorial typography + live hover-morphing 3D consensus monolith */}
      <section className="portal-hero">
        <div className="portal-hero-copy">
          <span className="portal-eyebrow mono">
            <ScrambledText intro duration={700}>
              GENESIS 0x00A4-CL · INTERACTIVE CONSENSUS LAB
            </ScrambledText>
          </span>
          <h1 className="portal-headline">
            Watch consensus break, fork, and converge in real time.
          </h1>
          <p className="portal-lede">
            <ScrambledText intro duration={1050} radius={100}>
              Explore three foundational consensus engines under identical network conditions, adversarial attacks, and deterministic seeds — then compare their finality, communication cost, and fault thresholds side by side.
            </ScrambledText>
          </p>
          <div className="portal-hero-pills mono">
            <span>SHA-256 PoW</span>
            <span>Casper-lite PoS</span>
            <span>3-Phase PBFT</span>
            <span>Deterministic Seed</span>
          </div>
        </div>

        <div className="portal-hero-stage" aria-hidden>
          <PortalHeroScene mode={hovered} />
          <span className="portal-stage-caption mono">
            {hovered === "pow"
              ? "MODE 01 · POW LONGEST-CHAIN & SECRET FORK"
              : hovered === "pos"
                ? "MODE 02 · POS VALIDATOR RING & CHECKPOINT"
                : hovered === "pbft"
                  ? "MODE 03 · PBFT O(N²) ALL-TO-ALL MESH"
                  : hovered === "eval"
                    ? "MODE 04 · CROSS-PROTOCOL BENCHMARK TRIAD"
                    : "INTERACTIVE 3D MONOLITH · HOVER ANY MODULE BELOW"}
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
              onMouseEnter={() => setHovered(m.id)}
              onMouseLeave={() => setHovered("idle")}
              onFocus={() => setHovered(m.id)}
              onBlur={() => setHovered("idle")}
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
          onMouseEnter={() => setHovered("eval")}
          onMouseLeave={() => setHovered("idle")}
          onFocus={() => setHovered("eval")}
          onBlur={() => setHovered("idle")}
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
                <i className="eval-fill" style={{ width: "16%" }} />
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
