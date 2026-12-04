/**
 * 04 Validators & Stake and 05 Checkpoints for the PoS lab.
 */
import { minerMark } from "../colors";
import { NumberPopIn } from "../components/NumberPopIn";
import { SectionHead, TermTip } from "../components/Term";
import { epochLabel } from "../canvas/posFrame";
import type { PosSimController } from "../sim/posController";

const SUPERMAJORITY = 2 / 3;

export function PosValidators({ sim }: { sim: PosSimController }) {
  const engine = sim.engine;
  const vals = engine.validators();
  const totalActive = engine.totalActiveStake();
  const maxInitial = Math.max(...vals.map((v) => v.initialStake), 1);
  const split = sim.isSplit;
  const groups = engine.network.partitions;
  const groupOf = (id: number) => Math.max(0, groups.findIndex((g) => g.includes(id)));
  const pctA =
    split && totalActive > 0
      ? Math.round((vals.filter((v) => !v.slashed && groupOf(v.id) === 0).reduce((s, v) => s + v.stake, 0) / totalActive) * 100)
      : 0;
  const pctB =
    split && totalActive > 0
      ? Math.round((vals.filter((v) => !v.slashed && groupOf(v.id) === 1).reduce((s, v) => s + v.stake, 0) / totalActive) * 100)
      : 0;
  const proposed = new Map<number, number>();
  for (const b of engine.chainOf(0)) {
    const p = Number(b.extra.proposerId ?? -1);
    if (p >= 0) proposed.set(p, (proposed.get(p) ?? 0) + 1);
  }

  // Vote meter: the newest epoch still voting on node 0's chain; otherwise the newest justified one.
  const cps = engine.checkpointStatus(0);
  const newest = [...cps].reverse();
  const pending =
    newest.find((c) => c.blockId && !c.justified && !c.finalized && c.epoch >= engine.epoch - 1) ??
    newest.find((c) => c.justified) ??
    null;
  const share = pending && pending.totalStake > 0 ? pending.votedStake / pending.totalStake : 0;
  const reached = Boolean(pending?.justified) || share >= SUPERMAJORITY;

  return (
    <section className="panel wallets-panel pos-validators" aria-labelledby="validators-title" data-tour="pos-validators">
      <SectionHead
        n="04"
        title="Validators & Stake"
        id="validators-title"
        meta={
          split ? (
            <>
              <span className="pos-split-meta">Split · {pctA}% | {pctB}%</span> · Active stake <NumberPopIn value={totalActive} />
            </>
          ) : (
            <>Active stake <NumberPopIn value={totalActive} /></>
          )
        }
      />
      <ul className="wallets pos-val-grid">
        {vals.map((v) => {
          const online = engine.network.isOnline(v.id);
          const group = groupOf(v.id);
          const pct = totalActive > 0 && !v.slashed ? Math.round((v.stake / totalActive) * 100) : 0;
          const burned = v.initialStake - v.stake;
          const tagLabel = v.slashed ? "Slashed" : !online ? "Offline" : split ? (group === 0 ? "Group A" : "Group B") : "Active";
          const tagTone = v.slashed ? "red" : split && online ? (group === 0 ? "split-a" : "split-b") : "";
          return (
            <li key={v.id} className={`${v.slashed ? "attacker slashed" : ""}`}>
              <div className="wallet-head">
                <span className="who">
                  <span className={`mk m${v.id}`}>{minerMark(v.id)}</span>
                  Validator {v.id}
                </span>
                <em className={`tag ${tagTone}`}>{tagLabel}</em>
              </div>
              <div className="pos-stake-bar" role="img" aria-label={`Stake ${v.stake} of ${v.initialStake}${burned > 0 ? `, ${burned} burned` : ""}`}>
                <span className="pos-stake-fill" style={{ width: `${(v.stake / maxInitial) * 100}%` }} />
                {burned > 0 && (
                  <span className="pos-stake-burn" style={{ left: `${(v.stake / maxInitial) * 100}%`, width: `${(burned / maxInitial) * 100}%` }} />
                )}
              </div>
              <span className="amount mono">
                <span className="pos-stake-num">
                  <NumberPopIn value={v.stake} direction={burned > 0 ? "down" : "up"} />
                  <small> staked</small>
                </span>
                <small className="pos-share">{v.slashed ? "Ejected" : `${pct}% of votes`}</small>
              </span>
              <span className="pos-val-meta mono">
                Proposed <NumberPopIn value={proposed.get(v.id) ?? 0} /> block{(proposed.get(v.id) ?? 0) === 1 ? "" : "s"}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="pos-vote-meter">
        <span className="pos-vote-label">
          <TermTip tip="Minimum ≥ 2/3 active stake required to justify and finalize checkpoints" align="left" up>
            Quorum
          </TermTip>
          {" · "}
          {pending ? <>epoch {pending.epoch} checkpoint</> : "next checkpoint"}
        </span>
        <div className="pos-vote-track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label="Stake that voted for the pending checkpoint">
          <span className={`pos-vote-fill ${reached ? "reached" : ""}`} style={{ width: `${Math.min(100, share * 100)}%` }} />
          <span className="pos-vote-line" style={{ left: `${SUPERMAJORITY * 100}%` }} aria-hidden>
            <span>2/3</span>
          </span>
        </div>
        <span className={`pos-vote-num mono ${reached ? "good" : ""}`}>
          <NumberPopIn value={`${Math.round(share * 100)}%`} />
        </span>
      </div>
    </section>
  );
}

export function PosCheckpoints({ sim }: { sim: PosSimController }) {
  const engine = sim.engine;
  const cps = engine.checkpointStatus(0);
  const finalized = engine.finalizedCheckpoint(0).epoch;
  const rows = [...cps].reverse().slice(0, 6);
  const split = sim.isSplit;
  const activeTotal = Math.max(1, engine.totalActiveStake());
  const node0Group = engine.network.partitions.find((g) => g.includes(0)) ?? [];
  const node0Stake = engine
    .validators()
    .filter((v) => !v.slashed && node0Group.includes(v.id))
    .reduce((s, v) => s + v.stake, 0);
  const splitBlocksQuorum = split && node0Stake * 3 < activeTotal * 2;

  return (
    <section className="panel mempool pos-checkpoints" aria-labelledby="checkpoints-title" data-tour="pos-checkpoints">
      <SectionHead
        n="05"
        title="Checkpoints"
        id="checkpoints-title"
        meta={<>Final up to E<NumberPopIn value={finalized} /></>}
      />
      <ul className="txlist">
        {rows.length === 0 && <li className="tx more">No epochs yet. Press Play.</li>}
        {rows.map((c) => {
          const stalled = splitBlocksQuorum && c.blockId && !c.justified;
          const tone = c.finalized ? "final" : c.justified ? "justified" : stalled ? "stalled" : "";
          return (
            <li key={c.epoch} className={`tx pos-cp ${tone}`}>
              <span className="mono">
                E{c.epoch} · {c.height === null ? "—" : `#${String(c.height).padStart(3, "0")}`}
              </span>
              <strong className="pos-cp-status">
                {stalled ? (
                  <TermTip tip="Finality pauses safely rather than finalizing conflicting branches" align="right" up>
                    Safe Stall
                  </TermTip>
                ) : c.finalized ? (
                  <TermTip tip="Irreversible once the next consecutive epoch is also justified" align="right" up>
                    Finalized
                  </TermTip>
                ) : c.justified ? (
                  <TermTip tip="Checkpoint backed by ≥ 2/3 of active stake in a single epoch" align="right" up>
                    Justified
                  </TermTip>
                ) : (
                  epochLabel(c)
                )}
              </strong>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
