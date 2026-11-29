/**
 * ConsensusLab: visual Proof-of-Work page.
 *
 * The live canvas (block tree + miners) sits in the centre. The waiting
 * room and story feed are on the left; the attack guide and wallets on
 * the right. The old metrics/log harness lives in the Developer view.
 */
import { useState } from "react";
import type { PoWConfig } from "../engine/protocols/pow";
import { ChainCanvas } from "./canvas/ChainCanvas";
import { minerColor } from "./colors";
import { AttackGuide } from "./panels/AttackGuide";
import { DevDrawer, Mempool, StoryFeed, Wallets } from "./panels/SidePanels";
import { useSimulation } from "./sim/useSimulation";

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
  { value: 0.25, label: "25%: weak (attack should fail)" },
  { value: 0.4, label: "40%: under half" },
  { value: 0.51, label: "51%: just over half" },
  { value: 0.67, label: "67%: strong majority" },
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

// Speed slider is logarithmic: 0 → 0.005×, 100 → 1× virtual ms per real ms.
const SPEED_MIN = 0.005;
const SPEED_MAX = 1;
const toSpeed = (v: number) => SPEED_MIN * Math.pow(SPEED_MAX / SPEED_MIN, v / 100);
const fromSpeed = (s: number) => (Math.log(s / SPEED_MIN) / Math.log(SPEED_MAX / SPEED_MIN)) * 100;

export default function App() {
  const [share, setShare] = useState(0.67);
  const [txOn, setTxOn] = useState(true);
  const { sim, refresh } = useSimulation(makeConfig(0.67, true), VICTIM);
  const [speedV, setSpeedV] = useState(() => fromSpeed(sim.speed));

  const totalHash = sim.config.miners.reduce((s, m) => s + m.hashrate, 0);
  const blocksPerSec = (sim.speed * 1000 * totalHash) / Math.pow(2, sim.engine.difficulty);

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
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <h1>ConsensusLab</h1>
          <p>Proof-of-Work, live: watch miners race, blocks chain together, and a 51% attack rewrite history.</p>
        </div>
      </header>

      <section className="panel controls" role="toolbar" aria-label="Simulation controls">
        <h2>Controls</h2>
        <div className="control-row">
          <button
            className="btn primary"
            onClick={() => {
              sim.running = !sim.running;
              refresh();
            }}
          >
            {sim.running ? "⏸ Pause" : "▶ Play"}
          </button>
          <button
            className="btn"
            onClick={() => {
              sim.stepBlock();
              refresh();
            }}
            title="Run until the next block is found"
          >
            ⏭ Next block
          </button>
          <button className="btn ghost" onClick={() => reset()}>
            ↺ Reset
          </button>
        </div>
        <label className="speed">
          <span>Speed</span>
          <input
            type="range"
            min={0}
            max={100}
            value={speedV}
            onChange={(e) => {
              const v = Number(e.target.value);
              setSpeedV(v);
              sim.speed = toSpeed(v);
            }}
          />
          <span className="mono small">
            {blocksPerSec < 1 ? `1 block / ${(1 / blocksPerSec).toFixed(1)}s` : `${blocksPerSec.toFixed(1)} blocks/s`}
          </span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={txOn} onChange={(e) => setTx(e.target.checked)} />
          <span>Background trading</span>
        </label>
        <label className="select">
          <span>Attacker hashpower</span>
          <select
            value={share}
            onChange={(e) => {
              const v = Number(e.target.value);
              setShare(v);
              reset(v);
            }}
          >
            {SHARES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </section>

      <main className="stage">
        <div className="col-chain">
          <ChainCanvas sim={sim} />
          <Legend />
        </div>

        <aside className="col-side">
          <AttackGuide
            sim={sim}
            attackerId={ATTACKER_ID}
            victim={VICTIM}
            amount={AMOUNT}
            txOn={txOn}
            onTurnOffTx={() => setTx(false)}
            refresh={refresh}
          />
        </aside>
      </main>

      <Wallets sim={sim} victim={VICTIM} attacker={`miner-${ATTACKER_ID}`} />

      <section className="bottom">
        <Mempool sim={sim} />
        <StoryFeed sim={sim} />
      </section>

      <DevDrawer sim={sim} />
    </div>
  );
}

function Legend() {
  return (
    <div className="legend" aria-label="How to read the canvas">
      {[0, 1, 2, 3].map((id) => (
        <span key={id}>
          <i className="dot" style={{ background: minerColor(id) }} /> miner-{id}
          {id === ATTACKER_ID ? " (attacker)" : ""}
        </span>
      ))}
      <span>
        <b className="good">00</b>… hash proves the work
      </span>
      <span>✓3 = 3 confirmations</span>
      <span>🔒 final (6+ deep)</span>
      <span>
        <i className="swatch dashed-red" /> secret
      </span>
      <span>
        <i className="swatch faded" /> orphaned
      </span>
      <span>💸 the payment</span>
      <span className="muted">Hover or click a block for details</span>
    </div>
  );
}
