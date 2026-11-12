/**
 * Minimal developer harness for the PoW engine.
 * The polished UI (canvas animation, tabs, attack playground) comes in
 * milestone M3 — this page exists to exercise the backend end-to-end.
 */
import { useState } from "react";
import { PowEngine } from "../engine/protocols/pow";

const BASE_CONFIG = {
  seed: 42,
  miners: [
    { id: 0, hashrate: 1, address: "miner-0" },
    { id: 1, hashrate: 1, address: "miner-1" },
    { id: 2, hashrate: 1, address: "miner-2" },
    { id: 3, hashrate: 6, address: "miner-3" }, // attacker
  ],
  difficultyBits: 8,
  txLambda: 2,
  blockReward: 50,
  maxBlockTx: 5,
  genesisBalances: { alice: 100, bob: 100, carol: 100, "miner-3": 1000 },
  latencyMs: 30,
  jitterMs: 10,
  dropRate: 0,
};

function makeEngine() {
  return new PowEngine(BASE_CONFIG);
}

export default function App() {
  const [engine, setEngine] = useState<PowEngine>(makeEngine);
  const [snapshot, setSnapshot] = useState<Record<string, number>>({});
  const [events, setEvents] = useState<string[]>([]);

  const [releaseMsg, setReleaseMsg] = useState("");
  const [txOn, setTxOn] = useState(true);

  const toggleTx = () => {
    const next = !txOn;
    setTxOn(next);
    engine.setTxLambda(next ? 2 : 0);
    setReleaseMsg(
      next
        ? "Background transactions ON — user balances drift from normal trading."
        : "Background transactions OFF — only the attack moves money now.",
    );
  };

  const refresh = () => {
    setSnapshot(engine.metrics.snapshot());
    setEvents(
      engine.log.events
        .slice(-40)
        .map((e) => `${e.t}ms [${e.type}] ${JSON.stringify(e.data ?? {})}`),
    );
  };

  const run = (ms: number) => {
    engine.run(engine.clock.time + ms);
    refresh();
  };

  const step = (n: number) => {
    for (let i = 0; i < n; i++) engine.step();
    refresh();
  };

  const reset = () => {
    setEngine(makeEngine());
    setSnapshot({});
    setEvents([]);
    setReleaseMsg("");
    setTxOn(true);
  };

  const sendPayment = () => {
    const tx = engine.prepareDoubleSpend(3, "bob", 100);
    setReleaseMsg(
      tx
        ? "Stage 1/3: payment of 100 broadcast (miner-3 → bob). Run time until bob's balance rises by 100, then begin the attack."
        : "Attacker has no funds yet — run more time so miner-3 earns block rewards, then retry.",
    );
    refresh();
  };

  const beginAttack = () => {
    engine.setStrategy(3, "withhold");
    setReleaseMsg(
      "Stage 2/3: miner-3 is secretly mining on a fork BEHIND the payment block. " +
        "Keep running — it auto-releases once 2 blocks ahead (or press Release).",
    );
    refresh();
  };

  const release = () => {
    const status = engine.releasePrivateChain(3);
    setReleaseMsg(
      status === "released"
        ? "Stage 3/3: secret chain released — the payment to bob is reversed!"
        : "Secret chain not ahead yet — keep running time (it auto-releases at +2 blocks).",
    );
    run(5000);
  };

  const chainHeight = engine.headOf(0)?.height ?? 0;

  return (
    <div style={{ fontFamily: "monospace", padding: 16, maxWidth: 1000, margin: "0 auto" }}>
      <h1>ConsensusLab — engine harness (M1)</h1>
      <p>
        Backend-first milestone: this page drives the pure-TS PoW engine. UI polish comes in M3.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <button onClick={() => step(100)}>Step ×100</button>
        <button onClick={() => run(1000)}>Run +1s</button>
        <button onClick={() => run(10000)}>Run +10s</button>
        <button onClick={() => run(60000)}>Run +60s</button>
        <button onClick={sendPayment}>1️⃣ Send payment to bob (100)</button>
        <button onClick={beginAttack}>2️⃣ Begin 51% attack</button>
        <button onClick={release}>3️⃣ Release private chain</button>
        <button onClick={toggleTx}>{txOn ? "🔇 Turn off transactions" : "🔊 Turn on transactions"}</button>
        <button onClick={reset}>Reset</button>
      </div>
      {releaseMsg && (
        <p style={{ background: "#eef4ff", padding: "6px 10px", borderRadius: 4 }}>{releaseMsg}</p>
      )}
      <div style={{ display: "flex", gap: 24 }}>
        <div style={{ minWidth: 320 }}>
          <h3>Metrics</h3>
          <table>
            <tbody>
              <tr>
                <td>chain height (node 0)</td>
                <td>{chainHeight}</td>
              </tr>
              {Object.entries(snapshot).map(([k, v]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Finality stats (node 0)</h3>
          <pre>{JSON.stringify(engine.metrics.statsOf("pow.finality-ms"), null, 2)}</pre>
          <h3>Balances (node 0 view)</h3>
          <pre>
            {JSON.stringify(Object.fromEntries(engine.balancesAt(0).entries()), null, 2)}
          </pre>
        </div>
        <div style={{ flex: 1 }}>
          <h3>Event log (last 40)</h3>
          <pre style={{ height: 480, overflow: "auto", background: "#f5f5f5", padding: 8 }}>
            {events.join("\n")}
          </pre>
        </div>
      </div>
    </div>
  );
}
