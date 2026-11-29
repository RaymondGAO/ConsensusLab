/**
 * Wallets (ledger), waiting room (mempool), terminal log, developer drawer.
 */
import { useRef } from "react";
import { minerIdOf, minerMark } from "../colors";
import { SectionHead } from "../components/Term";
import type { SimController } from "../sim/controller";

// Fixed counts instead of scroll areas: the newest items fit, the rest is "+N MORE".
const SHOWN_TX = 10;
const SHOWN_LOG = 12;

// ------------------------------------------------------------- mempool

export function Mempool({ sim }: { sim: SimController }) {
  const engine = sim.engine;
  const onChain = new Set<string>();
  for (const b of engine.chainOf(0)) for (const t of b.txs) onChain.add(t.id);
  const pending = engine.mempool.filter((t) => !onChain.has(t.id));
  const st = engine.attackStatus();
  const showSecret = st.stage === "payment-pending" || st.stage === "payment-confirmed" || st.stage === "racing";

  return (
    <section className="panel mempool" aria-labelledby="mempool-title">
      <SectionHead n="05" title="WAITING ROOM" id="mempool-title" filled={false} meta={`${pending.length} PENDING`} />
      <ul className="txlist mono">
        {showSecret && (
          <li className="tx secret" title="Signed but kept out of the waiting room">
            <span>
              ◆ M{st.attacker} → M{st.attacker}
            </span>
            <strong>{st.amount}</strong>
            <span className="tx-note">Attacker's secret copy. Same coins as the payment.</span>
          </li>
        )}
        {pending.slice(0, SHOWN_TX).map((t) =>
          st.stage === "succeeded" && t.id === st.paymentTxId ? (
            <li key={t.id} className="tx dead" title="Its coins were already spent">
              <span>
                ✕ {t.from.toUpperCase()} → {t.to.toUpperCase()}
              </span>
              <strong>{t.amount}</strong>
              <span className="tx-note">The reversed payment. It can never be mined: the secret tx already spent those coins.</span>
            </li>
          ) : (
            <li key={t.id} className={`tx ${st.stage !== "idle" && t.id === st.paymentTxId ? "payment" : ""}`}>
              <span>
                {t.from.toUpperCase()} → {t.to.toUpperCase()}
              </span>
              <strong>{t.amount}</strong>
            </li>
          ),
        )}
        {pending.length > SHOWN_TX && <li className="tx more">+{pending.length - SHOWN_TX} MORE</li>}
        {pending.length === 0 && !showSecret && <li className="tx more">EMPTY</li>}
      </ul>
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
    <section className="panel wallets-panel" aria-labelledby="wallets-title">
      <SectionHead n="04" title="WALLETS" id="wallets-title" meta={`COINS · +${sim.engine.reward}/BLOCK`} />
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
          const mid = minerIdOf(addr);
          return (
            <li key={addr} className={`${addr === victim ? "victim" : ""} ${addr === attacker ? "attacker" : ""}`}>
              <span className="who mono">
                {mid !== null && <span className={`mk m${mid}`}>{minerMark(mid)}</span>}
                {addr.toUpperCase()}
              </span>
              <em className={`tag ${addr === attacker ? "red" : ""}`}>
                {addr === victim ? "VICTIM" : addr === attacker ? "ATTACKER" : " "}
              </em>
              <span className="amount">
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

// ---------------------------------------------------------------- log

export function StoryFeed({ sim }: { sim: SimController }) {
  return (
    <section className="panel term" aria-labelledby="story-title">
      <SectionHead n="06" title="LOG" id="story-title" meta="WHAT JUST HAPPENED" />
      <ol className="termlog mono" aria-live="polite">
        <li className="cursor-line">
          <span className="prompt">&gt;</span>{" "}
          <span className="cursor" aria-hidden>
            ▌
          </span>
        </li>
        {sim.story.length === 0 && <li className="dim">Press PLAY to start mining.</li>}
        {sim.story.slice(0, SHOWN_LOG).map((l, i) => (
          <li key={`${l.t}-${i}-${sim.story.length}`} className={`tone-${l.tone}`}>
            <span className="t">{(l.t / 1000).toFixed(2)}s</span>
            <span className="text">{l.text}</span>
          </li>
        ))}
      </ol>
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
      <summary className="mono">&gt; DEVELOPER_VIEW — RAW METRICS AND EVENT LOG</summary>
      <div className="dev-grid">
        <div>
          <h3>METRICS</h3>
          <table className="mono">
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
          <h3>FINALITY (NODE 0)</h3>
          <pre>{JSON.stringify(finality, null, 2)}</pre>
        </div>
        <div>
          <h3>EVENT LOG (LAST 40)</h3>
          <pre className="log">{events.join("\n")}</pre>
        </div>
      </div>
    </details>
  );
}
