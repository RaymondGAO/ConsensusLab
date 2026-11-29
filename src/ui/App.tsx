/**
 * ConsensusLab: visual Proof-of-Work page, monochrome "luxury terminal".
 *
 *   [ CONTROLS                                  ]
 *   [ CHAIN CANVAS (three.js + 2D) ] [ ATTACK   ]
 *   [ WALLETS                                   ]
 *   [ WAITING ROOM ] [ LOG                      ]
 *   [ DEVELOPER VIEW                            ]
 */
import { useEffect, useState } from "react";
import type { PoWConfig } from "../engine/protocols/pow";
import { ChainCanvas } from "./canvas/ChainCanvas";
import { minerMark } from "./colors";
import { SectionHead, TermButton, TermMeter, TermSelect, TermToggle } from "./components/Term";
import { AttackGuide } from "./panels/AttackGuide";
import { DevDrawer, Mempool, StoryFeed, Wallets } from "./panels/SidePanels";
import { useSimulation } from "./sim/useSimulation";
import { Backdrop } from "./three/Backdrop";

const ATTACKER_ID = 3;
const VICTIM = "bob";
const AMOUNT = 100;
const HONEST_RATE = 1; // three honest miners at 1 each
// Virtual time runs ~30× slower than real time on screen, so trading is
// fast in virtual terms: about one transaction per block.
const TX_RATE = 40;

/** Attacker hashrate giving it `share` of the network next to 3 honest miners. */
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
    // Network delay well under the ~28 ms block time: forks happen, but rarely.
    latencyMs: 8,
    jitterMs: 4,
    dropRate: 0,
  };
}

// Speed is set in blocks per second on screen (log slider). Above about
// 5 blocks/s nothing is readable, so that is the cap.
const BPS_MIN = 0.2;
const BPS_MAX = 5;
const BPS_DEFAULT = 1;
const toBps = (v: number) => BPS_MIN * Math.pow(BPS_MAX / BPS_MIN, v / 100);
const fromBps = (b: number) => (Math.log(b / BPS_MIN) / Math.log(BPS_MAX / BPS_MIN)) * 100;
/** Virtual ms per real ms that gives `bps` blocks per second for this network. */
const speedFor = (bps: number, cfg: PoWConfig) =>
  (bps * Math.pow(2, cfg.difficultyBits)) / (1000 * cfg.miners.reduce((s, m) => s + m.hashrate, 0));

type ThemeName = "light" | "dark";
function initialTheme(): ThemeName {
  try {
    const t = localStorage.getItem("cl-theme");
    if (t === "light" || t === "dark") return t;
  } catch {
    /* storage unavailable: fall through */
  }
  return "light";
}

export default function App() {
  const [share, setShare] = useState(0.67);
  const [txOn, setTxOn] = useState(true);
  const [theme, setTheme] = useState<ThemeName>(initialTheme);
  const { sim, refresh } = useSimulation(makeConfig(0.67, true), VICTIM);
  const [speedV, setSpeedV] = useState(() => fromBps(BPS_DEFAULT));
  const bps = toBps(speedV);
  // Keep blocks/s constant when the hashpower (and so the network) changes.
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
      <div className="app">
        <header className="masthead">
          <div className="wordmark">
            <h1>
              CONSENSUS<span className="wm-sq" aria-hidden />LAB
            </h1>
            <p>Proof-of-Work, live. Watch miners race, blocks chain together, and a 51% attack rewrite history.</p>
          </div>
          <div className="mast-meta">
            <dl className="readout mono">
              <div>
                <dt>PROTOCOL</dt>
                <dd>POW / SHA-256</dd>
              </div>
              <div>
                <dt>HEIGHT</dt>
                <dd>#{String(height).padStart(3, "0")}</dd>
              </div>
              <div>
                <dt>T+</dt>
                <dd>{(sim.simNow / 1000).toFixed(2)}S</dd>
              </div>
            </dl>
            <TermButton variant="ghost" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>
              {theme === "light" ? "◐ DARK" : "◑ LIGHT"}
            </TermButton>
          </div>
          <SineRule />
        </header>

        <div className="top-row">
          <section className="panel controls" aria-labelledby="controls-title">
            <SectionHead n="01" title="CONTROLS" id="controls-title" />
            <div className="controls-grid">
              <div className="control-stack" role="toolbar" aria-label="Simulation">
                <TermButton
                  variant="primary"
                  onClick={() => {
                    sim.running = !sim.running;
                    refresh();
                  }}
                >
                  {sim.running ? "‖ PAUSE" : "▶ PLAY"}
                </TermButton>
                <TermButton
                  onClick={() => {
                    sim.stepBlock();
                    refresh();
                  }}
                  title="Run until the next block is found"
                >
                  ▸| NEXT
                </TermButton>
                <TermButton variant="ghost" onClick={() => reset()}>
                  ↺ RESET
                </TermButton>
              </div>
              <div className="setting-stack">
                <TermMeter
                  label="SPEED"
                  value={speedV}
                  onChange={setSpeedV}
                  readout={bps < 1 ? `1 BLK/${(1 / bps).toFixed(1)}S` : `${bps.toFixed(1)} BLK/S`}
                />
                <TermToggle label="BACKGROUND_TRADING" checked={txOn} onChange={setTx} />
                <TermSelect
                  label="ATTACKER_HASHPOWER"
                  options={SHARES}
                  value={share}
                  onChange={(v) => {
                    setShare(v);
                    reset(v);
                  }}
                />
              </div>
            </div>
          </section>
          <Wallets sim={sim} victim={VICTIM} attacker={`miner-${ATTACKER_ID}`} />
        </div>

        <main className="stage">
          <section className="col-chain" aria-labelledby="chain-title">
            <SectionHead n="02" title="CHAIN" id="chain-title" meta="LIVE · TARGET 00… · 4 MINERS" />
            <ChainCanvas sim={sim} />
          </section>
          <section className="col-side" aria-labelledby="guide-title">
            <SectionHead n="03" title="51% ATTACK" id="guide-title" meta={attackMeta(sim)} />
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

        <section className="bottom">
          <Mempool sim={sim} />
          <StoryFeed sim={sim} />
        </section>

        <DevDrawer sim={sim} />

        <footer className="colophon mono">
          <span>CONSENSUSLAB — CSCI2730</span>
          <span>SIMULATED COINS · NO REAL CURRENCY</span>
        </footer>
      </div>
    </>
  );
}

function attackMeta(sim: { engine: { attackStatus(): { stage: string } } }): string {
  const stage = sim.engine.attackStatus().stage;
  const step = { idle: 1, "payment-pending": 1, "payment-confirmed": 2, racing: 3, succeeded: 4 }[stage] ?? 1;
  return step > 3 ? "COMPLETE" : `STEP ${step}/3`;
}

function Legend() {
  return (
    <ul className="legend mono" aria-label="How to read the canvas">
      {[0, 1, 2, 3].map((id) => (
        <li key={id} className={id === ATTACKER_ID ? "red" : ""}>
          <span className={`mk m${id}`}>{minerMark(id)}</span> M{id}
          {id === ATTACKER_ID ? " ATTACKER" : ""}
        </li>
      ))}
      <li>
        <b>00</b>… HASH = PROOF OF WORK
      </li>
      <li>✓3 CONFIRMATIONS</li>
      <li>
        <span className="sw solid" /> FINAL (6+ DEEP)
      </li>
      <li className="red">
        <span className="sw dashed-red" /> SECRET
      </li>
      <li>
        <span className="sw hollow" /> ORPHAN
      </li>
      <li>
        <span className="sw brackets" /> PAYMENT
      </li>
      <li className="muted">CLICK A BLOCK FOR DETAILS</li>
    </ul>
  );
}

/** A thin sine-wave rule: the trigonometry motif as a divider. */
function SineRule() {
  const w = 1200;
  const pts: string[] = [];
  for (let x = 0; x <= w; x += 6) pts.push(`${x},${(6 + Math.sin(x / 28) * 4).toFixed(2)}`);
  return (
    <svg className="sine-rule" viewBox={`0 0 ${w} 12`} preserveAspectRatio="none" aria-hidden>
      <polyline points={pts.join(" ")} />
    </svg>
  );
}
