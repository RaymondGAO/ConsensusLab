/**
 * Wallets (ledger), Waiting Room (mempool), Event Log, Developer View.
 */
import { useMemo, useRef } from "react";
import { minerIdOf, minerMark } from "../colors";
import { CollapsibleDrawer } from "../components/CollapsibleDrawer";
import { NumberPopIn } from "../components/NumberPopIn";
import { SectionHead } from "../components/Term";
import type { SimController } from "../sim/controller";
import type { SimLog } from "../../engine/kernel/log";
import type { Metrics } from "../../engine/kernel/metrics";
import type { StoryLine } from "../narrate";

/** What the shared Event Log and Developer View need from any lab's controller. */
interface LogSource {
  story: StoryLine[];
}
interface EngineSource {
  engine: { headOf(node: number): { height: number } | undefined; metrics: Metrics; log: SimLog };
}

// Compact fixed counts keep the bottom row calm and scannable.
const SHOWN_TX = 6;
const SHOWN_LOG = 7;

function formatAddress(addr: string): string {
  const m = /^miner-(\d+)$/.exec(addr);
  if (m) return `Miner ${m[1]}`;
  return addr.charAt(0).toUpperCase() + addr.slice(1);
}

// ------------------------------------------------------------- mempool

export function Mempool({ sim }: { sim: SimController }) {
  const engine = sim.engine;
  const head = engine.headOf(0)?.id;
  const onChain = useMemo(() => new Set(engine.chainOf(0).flatMap(b => b.txs.map(t => t.id))), [engine, head]);
  const pending = engine.mempool.filter((t) => !onChain.has(t.id));
  const st = engine.attackStatus();
  const showSecret = st.stage === "payment-pending" || st.stage === "payment-confirmed" || st.stage === "racing";

  return (
    <section className="panel mempool" aria-labelledby="mempool-title" data-tour="waiting-room">
      <SectionHead
        n="05"
        title="Waiting Room"
        id="mempool-title"
        meta={
          <>
            <NumberPopIn value={pending.length} /> pending
          </>
        }
      />
      <ul className="txlist">
        {showSecret && (
          <li className="tx secret" title="Signed but kept out of the public waiting room">
            <span className="mono">
              ◆ M{st.attacker} → M{st.attacker}
            </span>
            <strong className="mono">{st.amount}</strong>
            <span className="tx-note">Attacker&apos;s secret copy — spends the same coins.</span>
          </li>
        )}
        {pending.slice(0, SHOWN_TX).map((t) =>
          st.stage === "succeeded" && t.id === st.paymentTxId ? (
            <li key={t.id} className="tx dead" title="Its coins were already spent">
              <span className="mono">
                ✕ {formatAddress(t.from)} → {formatAddress(t.to)}
              </span>
              <strong className="mono">{t.amount}</strong>
              <span className="tx-note">Reversed payment — those coins were already spent on the secret chain.</span>
            </li>
          ) : (
            <li key={t.id} className={`tx ${st.stage !== "idle" && t.id === st.paymentTxId ? "payment" : ""}`}>
              <span>
                {formatAddress(t.from)} → {formatAddress(t.to)}
              </span>
              <strong className="mono">{t.amount}</strong>
            </li>
          ),
        )}
        {pending.length > SHOWN_TX && <li className="tx more">+{pending.length - SHOWN_TX} more pending</li>}
        {pending.length === 0 && !showSecret && <li className="tx more">No pending transactions</li>}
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
  const allAddrs = new Set<string>(balances.keys());
  for (const m of sim.engine.minerInfo()) allAddrs.add(m.address);
  // Fixed order: Alice, Bob, Carol, Attacker (Miner 3), then honest miners (Miner 0, 1, 2).
  const order = [...allAddrs].sort((a, b) => {
    const rank = (x: string) => (!x.startsWith("miner-") ? 0 : x === attacker ? 1 : 2);
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    const ia = minerIdOf(a);
    const ib = minerIdOf(b);
    if (ia !== null && ib !== null) return ia - ib;
    return a.localeCompare(b);
  });

  return (
    <section className="panel wallets-panel" aria-labelledby="wallets-title" data-tour="wallets">
      <SectionHead n="04" title="Wallets" id="wallets-title" meta={`Coins · +${sim.engine.reward}/block`} />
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
              <div className="wallet-head">
                <span className="who">
                  {mid !== null && <span className={`mk m${mid}`}>{minerMark(mid)}</span>}
                  {formatAddress(addr)}
                </span>
                {(addr === victim || addr === attacker) && (
                  <em className={`tag ${addr === attacker ? "red" : ""}`}>
                    {addr === victim ? "Victim" : "Attacker"}
                  </em>
                )}
              </div>
              <span className="amount mono">
                {recent && (
                  <span className={`delta ${delta > 0 ? "up" : "down"}`}>
                    {delta > 0 ? "+" : ""}
                    {delta}
                  </span>
                )}
                <NumberPopIn value={value} direction={delta < 0 ? "down" : "up"} />
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------- log

export function StoryFeed({
  sim,
  emptyText = "Press Play to start mining.",
  tourId = "event-log",
  titleId = "story-title",
}: {
  sim: LogSource;
  emptyText?: string;
  tourId?: string;
  titleId?: string;
}) {
  return (
    <section className="panel term" aria-labelledby={titleId} data-tour={tourId}>
      <SectionHead n="06" title="Event Log" id={titleId} meta="Live narration" />
      <ol className="termlog" aria-live="polite">
        {sim.story.length === 0 && <li className="dim">{emptyText}</li>}
        {sim.story.slice(0, SHOWN_LOG).map((l, i) => (
          <li key={`${l.t}-${i}-${sim.story.length}`} className={`tone-${l.tone}`}>
            <span className="t mono">{(l.t / 1000).toFixed(2)}s</span>
            <span className="text">{l.text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ------------------------------------------------------ developer view

export function DevDrawer({
  sim,
  finalityMetric = "pow.finality-ms",
  nodeId = 0,
  nodeLabel,
}: {
  sim: EngineSource;
  finalityMetric?: string;
  nodeId?: number;
  nodeLabel?: string;
}) {
  return <CollapsibleDrawer title="Developer view — Raw metrics and event log">
    {() => <DeveloperData sim={sim} finalityMetric={finalityMetric} nodeId={nodeId} nodeLabel={nodeLabel} />}
  </CollapsibleDrawer>;
}

function DeveloperData({
  sim,
  finalityMetric,
  nodeId,
  nodeLabel,
}: {
  sim: EngineSource;
  finalityMetric: string;
  nodeId: number;
  nodeLabel?: string;
}) {
  const engine = sim.engine;
  const snapshot = engine.metrics.snapshot();
  const finality = engine.metrics.statsOf(finalityMetric);
  const label = nodeLabel ?? `node ${nodeId}`;
  const events = engine.log.events
    .slice(-40)
    .map((e) => `${e.t.toFixed(1)}ms [${e.type}] ${JSON.stringify(e.data ?? {})}`);
  return (
    <>
      <div className="dev-grid">
        <div>
          <h3>Metrics</h3>
          <table className="mono">
            <tbody>
              <tr>
                <td>Chain height ({label})</td>
                <td>{engine.headOf(nodeId)?.height ?? 0}</td>
              </tr>
              {Object.entries(snapshot).map(([k, v]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Finality</h3>
          <pre>{JSON.stringify(finality, null, 2)}</pre>
        </div>
        <div>
          <h3>Event log (last 40)</h3>
          <pre className="log">{events.join("\n")}</pre>
        </div>
      </div>
    </>
  );
}
