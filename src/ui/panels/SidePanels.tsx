/**
 * Mempool ("waiting room"), wallets, story feed and the developer drawer.
 */
import { useRef } from "react";
import { accountColor } from "../colors";
import type { SimController } from "../sim/controller";

// ------------------------------------------------------------- mempool

export function Mempool({ sim }: { sim: SimController }) {
  const engine = sim.engine;
  const onChain = new Set<string>();
  for (const b of engine.chainOf(0)) for (const t of b.txs) onChain.add(t.id);
  const pending = engine.mempool.filter((t) => !onChain.has(t.id));
  const st = engine.attackStatus();
  const showSecret = st.stage === "payment-pending" || st.stage === "payment-confirmed" || st.stage === "racing";

  return (
    <section className="panel" aria-labelledby="mempool-title">
      <h2 id="mempool-title">
        Waiting room <span className="count">{pending.length}</span>
      </h2>
      <p className="muted small">
        Transactions not in a block yet (the "mempool"). Each block takes up to 5.
      </p>
      <div className="chips">
        {showSecret && (
          <div className="tx-chip secret" title="Signed but kept out of the waiting room">
            🔒 miner-{st.attacker} → miner-{st.attacker} <strong>{st.amount}</strong>
            <span className="small">attacker's secret copy, same coins as the payment</span>
          </div>
        )}
        {pending.slice(0, 24).map((t) =>
          st.stage === "succeeded" && t.id === st.paymentTxId ? (
            <div key={t.id} className="tx-chip secret dead" title="Its coins were already spent">
              ✖ {t.from} → {t.to} <strong>{t.amount}</strong>
              <span className="small">
                the reversed payment. It can never be mined again: the secret transaction already
                spent those coins.
              </span>
            </div>
          ) : (
            <div
              key={t.id}
              className={`tx-chip ${st.stage !== "idle" && t.id === st.paymentTxId ? "payment" : ""}`}
            >
              {t.from} → {t.to} <strong>{t.amount}</strong>
            </div>
          ),
        )}
        {pending.length > 24 && <span className="muted small">+{pending.length - 24} more</span>}
        {pending.length === 0 && !showSecret && <span className="muted small">empty</span>}
      </div>
    </section>
  );
}

// ------------------------------------------------------------- wallets

export function Wallets({ sim, victim, attacker }: { sim: SimController; victim: string; attacker: string }) {
  const balances = sim.engine.balancesAt(0);
  const prev = useRef(new Map<string, { value: number; delta: number; at: number }>());
  const gen = useRef(sim.generation);
  if (gen.current !== sim.generation) {
    gen.current = sim.generation;
    prev.current.clear();
  }
  const now = performance.now();
  const order = [...balances.keys()].sort((a, b) => {
    const rank = (x: string) => (x.startsWith("miner-") ? 1 : 0);
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  for (const m of sim.engine.minerInfo()) if (!balances.has(m.address)) order.push(m.address);

  return (
    <section className="panel" aria-labelledby="wallets-title">
      <h2 id="wallets-title">Wallets</h2>
      <p className="muted small">
        Balances in simulated coins, as the public chain records them. Miners earn {sim.engine.reward} new
        coins per block on the winning chain.
      </p>
      <ul className="wallets">
        {order.map((addr) => {
          const value = balances.get(addr) ?? 0;
          const p = prev.current.get(addr);
          let delta = p?.delta ?? 0;
          let at = p?.at ?? 0;
          if (p && p.value !== value) {
            delta = value - p.value;
            at = now;
          }
          prev.current.set(addr, { value, delta, at });
          const recent = now - at < 1800 && delta !== 0;
          const color = accountColor(addr);
          return (
            <li key={addr} className={addr === victim ? "victim" : ""}>
              <span className="who">
                {color && <i className="dot" style={{ background: color }} />}
                {addr}
                {addr === victim && <em className="tag">victim</em>}
                {addr === attacker && <em className="tag bad">attacker</em>}
              </span>
              <span className="amount mono">
                {recent && (
                  <span className={`delta ${delta > 0 ? "up" : "down"}`}>
                    {delta > 0 ? "+" : ""}
                    {delta}
                  </span>
                )}
                {value}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------- story feed

export function StoryFeed({ sim }: { sim: SimController }) {
  return (
    <section className="panel story" aria-labelledby="story-title">
      <h2 id="story-title">What just happened</h2>
      <ul>
        {sim.story.length === 0 && <li className="muted">Press play to start mining.</li>}
        {sim.story.slice(0, 30).map((l, i) => (
          <li key={`${l.t}-${i}-${sim.story.length}`} className={`tone-${l.tone}`}>
            <span className="icon" aria-hidden>
              {l.icon}
            </span>
            <span className="text">{l.text}</span>
            <span className="t mono">{(l.t / 1000).toFixed(2)}s</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------ developer view

export function DevDrawer({ sim }: { sim: SimController }) {
  const engine = sim.engine;
  const snapshot = engine.metrics.snapshot();
  const finality = engine.metrics.statsOf("pow.finality-ms");
  const events = engine.log.events
    .slice(-40)
    .map((e) => `${e.t.toFixed(1)}ms [${e.type}] ${JSON.stringify(e.data ?? {})}`);
  return (
    <details className="panel dev">
      <summary>Developer view: raw metrics and event log</summary>
      <div className="dev-grid">
        <div>
          <h3>Metrics</h3>
          <table>
            <tbody>
              <tr>
                <td>chain height (node 0)</td>
                <td>{engine.headOf(0)?.height ?? 0}</td>
              </tr>
              {Object.entries(snapshot).map(([k, v]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Finality (node 0)</h3>
          <pre>{JSON.stringify(finality, null, 2)}</pre>
        </div>
        <div>
          <h3>Event log (last 40)</h3>
          <pre className="log">{events.join("\n")}</pre>
        </div>
      </div>
    </details>
  );
}
