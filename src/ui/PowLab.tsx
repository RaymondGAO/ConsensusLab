/**
 * ConsensusLab — Proof-of-Work interactive lab (extracted from App.tsx).
 *
 *   [ Header: ConsensusLab · Module Switcher · Readouts · Tour · Theme ]
 *   [ 01 Controls (single compact toolbar)                             ]
 *   [ 02 Chain (Three.js + 2D)       ] [ 03 51% Attack                 ]
 *   [ 04 Wallets (full-width horizontal strip)                         ]
 *   [ 05 Waiting Room (narrow) ] [ 06 Event Log (wide)                 ]
 *   [ Developer View (collapsible)                                     ]
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { PoWConfig } from "../engine/protocols/pow";
import type { RouteId } from "./Portal";
import { ChainCanvas } from "./canvas/ChainCanvas";
import { minerMark } from "./colors";
import { IntroSplash } from "./components/IntroSplash";
import { MagneticSlider } from "./components/MagneticSlider";
import { NumberPopIn } from "./components/NumberPopIn";
import { OnboardingTour } from "./components/OnboardingTour";
import { ReversalOverlay } from "./components/ReversalOverlay";
import { SectionHead, TermButton, TermSelect, TermToggle } from "./components/Term";
import { AttackGuide } from "./panels/AttackGuide";
import { DevDrawer, Mempool, StoryFeed, Wallets } from "./panels/SidePanels";
import { useSimulation } from "./sim/useSimulation";
import { Backdrop } from "./three/Backdrop";

const ATTACKER_ID = 3;
const VICTIM = "bob";
const AMOUNT = 100;
const HONEST_RATE = 1;
const TX_RATE = 40;

const attackerRate = (share: number) => Math.round(((3 * HONEST_RATE * share) / (1 - share)) * 100) / 100;

const SHARES = [
  { value: 0.25, label: "25%", hint: "Weak: the attack should fail" },
  { value: 0.4, label: "40%", hint: "Under half" },
  { value: 0.51, label: "51%", hint: "Just over half: a close race", danger: true },
  { value: 0.67, label: "67%", hint: "Strong majority", hintAlign: "right" as const, danger: true },
];

const NAV_OPTIONS: { value: RouteId; label: string }[] = [
  { value: "portal", label: "Portal" },
  { value: "pow", label: "PoW" },
  { value: "pos", label: "PoS" },
  { value: "pbft", label: "PBFT" },
  { value: "eval", label: "Eval" },
];

function makeConfig(share: number, txOn: boolean): PoWConfig {
  return {
    seed: 42,
    miners: [
      { id: 0, hashrate: HONEST_RATE, address: "miner-0" },
      { id: 1, hashrate: HONEST_RATE, address: "miner-1" },
      { id: 2, hashrate: HONEST_RATE, address: "miner-2" },
      { id: ATTACKER_ID, hashrate: attackerRate(share), address: `miner-${ATTACKER_ID}` },
    ],
    difficultyBits: 8,
    txLambda: txOn ? TX_RATE : 0,
    blockReward: 50,
    maxBlockTx: 5,
    genesisBalances: { alice: 100, bob: 100, carol: 100, [`miner-${ATTACKER_ID}`]: 1000 },
    latencyMs: 8,
    jitterMs: 4,
    dropRate: 0,
  };
}

const SPEED_STOPS = [
  { value: 0.5, label: "0.5" },
  { value: 1.0, label: "1.0" },
  { value: 1.5, label: "1.5" },
];
const speedFor = (bps: number, cfg: PoWConfig) =>
  (bps * Math.pow(2, cfg.difficultyBits)) / (1000 * cfg.miners.reduce((s, m) => s + m.hashrate, 0));

interface Props {
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onNavigate: (route: RouteId) => void;
  /** Skip the particle intro splash when arriving smoothly from the Portal. */
  skipIntro?: boolean;
}

export function PowLab({ theme, onToggleTheme, onNavigate, skipIntro = false }: Props) {
  const [share, setShare] = useState(0.67);
  const [txOn, setTxOn] = useState(true);
  const [introOpen, setIntroOpen] = useState(!skipIntro);
  const [introStage, setIntroStage] = useState<"hidden" | "flying" | "done">(skipIntro ? "done" : "hidden");
  const [tourOpen, setTourOpen] = useState(false);
  const [showMiniBar, setShowMiniBar] = useState(false);
  const [suppressMiniBar, setSuppressMiniBar] = useState(false);

  const controlsRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLElement>(null);

  const { sim, refresh } = useSimulation(makeConfig(0.67, true), VICTIM);
  const [speedIdx, setSpeedIdx] = useState(1); // default 1.0 BLK/S
  const bps = SPEED_STOPS[speedIdx].value;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  useEffect(() => {
    sim.speed = speedFor(bps, sim.config);
  }, [sim, bps, share]);

  useEffect(() => {
    if ((introOpen || tourOpen) && sim.running) {
      sim.running = false;
      refresh();
    }
  }, [introOpen, tourOpen, sim, refresh]);

  useEffect(() => {
    const el = controlsRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setShowMiniBar(!entry.isIntersecting);
        if (entry.isIntersecting) setSuppressMiniBar(false);
      },
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const handleIntroFlyStart = useCallback(() => setIntroStage("flying"), []);
  const handleIntroLanded = useCallback(() => setIntroStage("done"), []);

  const handleIntroComplete = useCallback(() => {
    setIntroOpen(false);
    setIntroStage("done");
    setTourOpen(true);
  }, []);

  const finishTour = useCallback(() => {
    if (window.scrollY > 20) setSuppressMiniBar(true);
    setTourOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
    refresh();
  }, [refresh]);

  const openTour = () => {
    sim.running = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTourOpen(true);
    refresh();
  };

  const togglePlay = useCallback(() => {
    const starting = !sim.running;
    if (starting) setSuppressMiniBar(false);
    sim.running = starting;
    refresh();
    if (starting && stageRef.current) {
      const stageTop = window.scrollY + stageRef.current.getBoundingClientRect().top;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const targetY = Math.max(0, Math.min(maxScroll, stageTop - 10));
      window.scrollTo({ top: targetY, behavior: "smooth" });
    }
  }, [sim, refresh]);

  // Space bar toggles Play/Pause in PoW Lab (without scrolling the page).
  useEffect(() => {
    if (introOpen || tourOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      if (document.querySelector(".reversal-overlay")) return;
      e.preventDefault();
      if (!e.repeat) togglePlay();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [introOpen, tourOpen, togglePlay]);

  const scrollToControls = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const height = sim.engine.headOf(0)?.height ?? 0;

  const setTx = (on: boolean) => {
    setTxOn(on);
    sim.engine.setTxLambda(on ? TX_RATE : 0);
    sim.config = { ...sim.config, txLambda: on ? TX_RATE : 0 };
    refresh();
  };

  const reset = (nextShare = share) => {
    sim.reset(makeConfig(nextShare, txOn));
    refresh();
  };

  return (
    <>
      <Backdrop sim={sim} />

      <div className={`mini-bar ${showMiniBar && !suppressMiniBar && !introOpen && !tourOpen ? "visible" : ""}`} role="toolbar" aria-label="Quick simulation controls">
        <TermButton variant="primary" morphWidth onClick={togglePlay} title="Play / Pause (Space)">
          {sim.running ? "‖ Pause" : "▶ Play"}
        </TermButton>
        <TermButton
          onClick={() => {
            sim.stepBlock();
            refresh();
          }}
        >
          ▸| Next
        </TermButton>
        <TermButton variant="ghost" onClick={() => reset()}>
          ↺ Reset
        </TermButton>
        <span className="mini-divider" aria-hidden />
        <span className="mini-stat mono">
          <NumberPopIn value={`#${String(height).padStart(3, "0")}`} />
        </span>
        <TermButton variant="ghost" onClick={scrollToControls}>
          ↑ Controls
        </TermButton>
      </div>

      <div className={`app ${introStage === "hidden" ? "intro-hidden" : introStage === "flying" ? "intro-flying" : ""}`}>
        <header className="masthead">
          <div className="wordmark">
            <button
              type="button"
              className="wordmark-home-btn"
              onClick={() => onNavigate("portal")}
              title="Back to Portal"
            >
              <h1 data-intro-target="wordmark">
                Consensus<span className="wm-dot" aria-hidden />Lab
              </h1>
            </button>
          </div>
          <div className="mast-meta">
            <TermSelect
              label="Module"
              options={NAV_OPTIONS}
              value="pow"
              onChange={onNavigate}
            />
            <dl className="readout mono">
              <div>
                <dt>Protocol</dt>
                <dd>PoW / SHA-256</dd>
              </div>
              <div>
                <dt>Height</dt>
                <dd>
                  <NumberPopIn value={`#${String(height).padStart(3, "0")}`} />
                </dd>
              </div>
              <div>
                <dt>Time</dt>
                <dd>{(sim.simNow / 1000).toFixed(2)}s</dd>
              </div>
            </dl>
            <div className="mast-actions">
              <TermButton variant="ghost" onClick={openTour}>
                ? Tour
              </TermButton>
              <TermButton variant="ghost" morphWidth onClick={onToggleTheme}>
                {theme === "light" ? "◐ Dark" : "◑ Light"}
              </TermButton>
            </div>
          </div>
        </header>

        <section ref={controlsRef} className="panel controls" aria-labelledby="controls-title" data-tour="controls">
          <SectionHead n="01" title="Controls" id="controls-title" meta={<NumberPopIn value={sim.running ? "Running" : "Paused"} />} />
          <div className="controls-bar">
            <div className="control-group" role="toolbar" aria-label="Simulation" data-tour="ctrl-playback">
              <TermButton variant="primary" morphWidth onClick={togglePlay} title="Play / Pause (Space)">
                {sim.running ? "‖ Pause" : "▶ Play"}
              </TermButton>
              <TermButton
                onClick={() => {
                  sim.stepBlock();
                  refresh();
                }}
                title="Run until the next block is found"
              >
                ▸| Next
              </TermButton>
              <TermButton variant="ghost" onClick={() => reset()}>
                ↺ Reset
              </TermButton>
            </div>

            <div className="controls-divider" aria-hidden />

            <div className="controls-settings">
              <MagneticSlider
                label="Speed"
                stops={SPEED_STOPS}
                unit="BLK/S"
                valueIndex={speedIdx}
                onChange={setSpeedIdx}
                tourId="ctrl-speed"
              />
              <TermToggle
                label="Background Trading"
                checked={txOn}
                onChange={setTx}
                tourId="ctrl-trading"
              />
              <TermSelect
                label="Attacker Hashpower"
                options={SHARES}
                value={share}
                onChange={(v) => {
                  setShare(v);
                  reset(v);
                }}
                tourId="ctrl-hashpower"
              />
            </div>
          </div>
        </section>

        <main ref={stageRef} className="stage">
          <section className="panel col-chain" aria-labelledby="chain-title" data-tour="chain">
            <SectionHead n="02" title="Chain" id="chain-title" meta="Target 00… · 4 miners" metaAlign="left" />
            <ChainCanvas sim={sim} />
          </section>
          <section className="panel col-side guide" aria-labelledby="guide-title" data-tour="attack">
            <SectionHead n="03" title="51% Attack" id="guide-title" meta={<NumberPopIn value={attackMeta(sim)} />} />
            <AttackGuide
              sim={sim}
              attackerId={ATTACKER_ID}
              victim={VICTIM}
              amount={AMOUNT}
              txOn={txOn}
              onTurnOffTx={() => setTx(false)}
              refresh={refresh}
            />
          </section>
          <Legend />
        </main>

        <Wallets sim={sim} victim={VICTIM} attacker={`miner-${ATTACKER_ID}`} />

        <section className="bottom">
          <Mempool sim={sim} />
          <StoryFeed sim={sim} />
        </section>

        <DevDrawer sim={sim} />

        <footer className="colophon">
          <span>ConsensusLab</span>
          <span>Simulated coins · No real currency</span>
        </footer>
      </div>

      <ReversalOverlay sim={sim} />
      <IntroSplash open={introOpen} onFlyStart={handleIntroFlyStart} onLanded={handleIntroLanded} onComplete={handleIntroComplete} />
      <OnboardingTour open={tourOpen} onFinish={finishTour} />
    </>
  );
}

function attackMeta(sim: { engine: { attackStatus(): { stage: string } } }): string {
  const stage = sim.engine.attackStatus().stage;
  const step = { idle: 1, "payment-pending": 1, "payment-confirmed": 2, racing: 3, succeeded: 4 }[stage] ?? 1;
  return step > 3 ? "Complete" : `Step ${step} of 3`;
}

function Legend() {
  return (
    <ul className="legend" aria-label="How to read the canvas">
      {[0, 1, 2, 3].map((id) => (
        <li key={id} className={id === ATTACKER_ID ? "red" : ""}>
          <span className={`mk m${id}`}>{minerMark(id)}</span> M{id}
          {id === ATTACKER_ID ? " Attacker" : ""}
        </li>
      ))}
      <li>
        <b className="mono">00…</b> PoW hash
      </li>
      <li>✓3 Confirmations</li>
      <li>
        <span className="sw solid" /> Final (6+ deep)
      </li>
      <li className="red">
        <span className="sw dashed-red" /> Secret
      </li>
      <li>
        <span className="sw hollow" /> Orphan
      </li>
      <li>
        <span className="sw brackets" /> Payment
      </li>
      <li className="muted">Click any block for details</li>
    </ul>
  );
}
