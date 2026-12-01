/**
 * ConsensusLab: interactive Proof-of-Work lab in monochrome macOS simplism.
 *
 *   [ Header: ConsensusLab · Readouts · Tour · Theme      ]
 *   [ 01 Controls (single compact toolbar)                ]
 *   [ 02 Chain (Three.js + 2D)       ] [ 03 51% Attack    ]
 *   [ 04 Wallets (full-width horizontal strip)            ]
 *   [ 05 Waiting Room (narrow) ] [ 06 Event Log (wide)    ]
 *   [ Developer View (collapsible)                        ]
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { PoWConfig } from "../engine/protocols/pow";
import { ChainCanvas } from "./canvas/ChainCanvas";
import { minerMark } from "./colors";
import { IntroSplash } from "./components/IntroSplash";
import { NumberPopIn } from "./components/NumberPopIn";
import { OnboardingTour } from "./components/OnboardingTour";
import { ReversalOverlay } from "./components/ReversalOverlay";
import { SectionHead, TermButton, TermMeter, TermSelect, TermToggle } from "./components/Term";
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
  { value: 0.51, label: "51%", hint: "Just over half: a close race" },
  { value: 0.67, label: "67%", hint: "Strong majority" },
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

const BPS_MIN = 0.2;
const BPS_MAX = 5;
const BPS_DEFAULT = 1;
const toBps = (v: number) => BPS_MIN * Math.pow(BPS_MAX / BPS_MIN, v / 100);
const fromBps = (b: number) => (Math.log(b / BPS_MIN) / Math.log(BPS_MAX / BPS_MIN)) * 100;
const speedFor = (bps: number, cfg: PoWConfig) =>
  (bps * Math.pow(2, cfg.difficultyBits)) / (1000 * cfg.miners.reduce((s, m) => s + m.hashrate, 0));

type ThemeName = "light" | "dark";
function initialTheme(): ThemeName {
  try {
    const t = localStorage.getItem("cl-theme");
    if (t === "light" || t === "dark") return t;
  } catch {
    /* ignore */
  }
  return "light";
}

export default function App() {
  const [share, setShare] = useState(0.67);
  const [txOn, setTxOn] = useState(true);
  const [theme, setTheme] = useState<ThemeName>(initialTheme);
  // Play the particle intro splash on every page load/refresh (click anywhere to skip).
  const [introOpen, setIntroOpen] = useState(true);
  const [introStage, setIntroStage] = useState<"hidden" | "flying" | "done">("hidden");
  const [tourOpen, setTourOpen] = useState(false);
  const [showMiniBar, setShowMiniBar] = useState(false);

  const controlsRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLElement>(null);

  const { sim, refresh } = useSimulation(makeConfig(0.67, true), VICTIM);
  const [speedV, setSpeedV] = useState(() => fromBps(BPS_DEFAULT));
  const bps = toBps(speedV);

  // Always start pinned to the very top of the page on initial load.
  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  useEffect(() => {
    sim.speed = speedFor(bps, sim.config);
  }, [sim, bps, share]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("cl-theme", theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  // Keep simulation paused during the intro splash or onboarding tour.
  useEffect(() => {
    if ((introOpen || tourOpen) && sim.running) {
      sim.running = false;
      refresh();
    }
  }, [introOpen, tourOpen, sim, refresh]);

  // Show floating mini control pill whenever 01 Controls scrolls out of view.
  useEffect(() => {
    const el = controlsRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setShowMiniBar(!entry.isIntersecting),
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
    setTourOpen(false);
    // Smoothly scroll back to the very top so 01 Controls & Play are ready.
    window.scrollTo({ top: 0, behavior: "smooth" });
    refresh();
  }, [refresh]);

  const openTour = () => {
    sim.running = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTourOpen(true);
    refresh();
  };

  const togglePlay = () => {
    const starting = !sim.running;
    sim.running = starting;
    refresh();
    if (starting && stageRef.current) {
      // Pin 02 Chain near the top (its left-aligned meta clears the centered mini-bar)
      // while ensuring 04 Wallets stays 100% visible at the bottom.
      const stageTop = window.scrollY + stageRef.current.getBoundingClientRect().top;
      const walletsEl = document.querySelector<HTMLElement>('[data-tour="wallets"]');
      const walletsBottom = walletsEl
        ? window.scrollY + walletsEl.getBoundingClientRect().bottom
        : stageTop + window.innerHeight;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const showWalletsY = walletsBottom - window.innerHeight + 14;
      const targetY = Math.max(0, Math.min(maxScroll, Math.max(stageTop - 10, showWalletsY)));
      window.scrollTo({ top: targetY, behavior: "smooth" });
    }
  };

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

      {/* Floating mini control pill when 01 Controls is scrolled above the viewport */}
      <div className={`mini-bar ${showMiniBar && !introOpen && !tourOpen ? "visible" : ""}`} role="toolbar" aria-label="Quick simulation controls">
        <TermButton variant="primary" onClick={togglePlay}>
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
            <h1 data-intro-target="wordmark">
              Consensus<span className="wm-dot" aria-hidden />Lab
            </h1>
            <p>
              Proof-of-Work, live. Watch miners race, blocks chain together, and a 51% attack rewrite history.
            </p>
          </div>
          <div className="mast-meta">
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
              <TermButton variant="ghost" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>
                {theme === "light" ? "◐ Dark" : "◑ Light"}
              </TermButton>
            </div>
          </div>
        </header>

        <section ref={controlsRef} className="panel controls" aria-labelledby="controls-title" data-tour="controls">
          <SectionHead n="01" title="Controls" id="controls-title" meta={sim.running ? "Running" : "Paused"} />
          <div className="controls-bar">
            <div className="control-group" role="toolbar" aria-label="Simulation" data-tour="ctrl-playback">
              <TermButton variant="primary" onClick={togglePlay}>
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
              <TermMeter
                label="Speed"
                value={speedV}
                onChange={setSpeedV}
                readout={bps < 1 ? `1 blk/${(1 / bps).toFixed(1)}s` : `${bps.toFixed(1)} BLK/S`}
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
            <SectionHead n="03" title="51% Attack" id="guide-title" meta={attackMeta(sim)} />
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
          <span>ConsensusLab — CSCI2730</span>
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
