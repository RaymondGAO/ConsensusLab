/**
 * 04 Replicas (cards + 2f+1 quorum meter) and 05 Rounds for the PBFT lab.
 */
import { NumberPopIn } from "../components/NumberPopIn";
import { SectionHead, TermTip } from "../components/Term";
import { strategyWord } from "../canvas/pbftFrame";
import type { PbftSimController } from "../sim/pbftController";

const PHASE_WORD: Record<string, string> = {
  idle: "Waiting",
  "pre-prepared": "Checking block",
  prepared: "Prepared",
  committed: "Committed",
  "view-change": "Replacing leader",
};

export function PbftReplicas({ sim, refresh }: { sim: PbftSimController; refresh: () => void }) {
  const engine = sim.engine;
  const view = engine.currentView();
  const primary = engine.primaryOf(view);
  const snaps = engine.replicaSnapshots();
  const watched = sim.viewNode();
  const round = engine.roundStatus(watched);
  const q = sim.quorum;
  const n = sim.n;

  const watchReplica = (id: number) => {
    sim.watch(id);
    refresh();
  };

  return (
    <section className="panel wallets-panel pbft-replicas" aria-labelledby="replicas-title" data-tour="pbft-replicas">
      <SectionHead
        n="04"
        title="Replicas"
        id="replicas-title"
        meta={
          <>
            N = <NumberPopIn value={n} /> · f = <NumberPopIn value={sim.f} /> ·{" "}
            <TermTip tip="Minimum 2f + 1 matching votes required in both PREPARE and COMMIT phases" align="right">
              Quorum
            </TermTip>{" "}
            <NumberPopIn value={q} />
          </>
        }
      />
      <ul className={`wallets pbft-rep-grid n${n}`}>
        {snaps.map((s) => {
          const faulty = !s.online || s.strategy !== "honest";
          const isPrimary = s.id === primary;
          const isWatched = s.id === watched;
          return (
            <li
              key={s.id}
              className={`${faulty ? "attacker" : "is-watchable"} ${isWatched ? "watched" : ""}`.trim()}
              role={faulty ? undefined : "button"}
              tabIndex={faulty ? undefined : 0}
              aria-pressed={faulty ? undefined : isWatched}
              aria-label={faulty ? undefined : `Watch Replica ${s.id}`}
              onClick={faulty ? undefined : () => watchReplica(s.id)}
              onKeyDown={
                faulty
                  ? undefined
                  : (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        watchReplica(s.id);
                      }
                    }
              }
            >
              <div className="wallet-head">
                <span className="who">
                  Replica {s.id}
                  {isWatched && <small className="pbft-watched"> · watched</small>}
                </span>
                <em className={`tag ${faulty ? "red" : isPrimary ? "lead" : ""}`}>{faulty ? strategyWord(s) : isPrimary ? "Leader" : "Backup"}</em>
              </div>
              <span className="amount mono">
                <span>
                  <NumberPopIn value={s.committedCount} />
                  <small> final</small>
                </span>
                <small>view {s.view}</small>
              </span>
              <span className="pbft-rep-phase mono">{faulty ? (s.online ? "Votes don't count" : "Offline") : PHASE_WORD[s.phase] ?? s.phase}</span>
            </li>
          );
        })}
      </ul>
      <div className="pbft-quorum">
        <div className="pbft-quorum-grid">
          <QuorumRow
            label="PREPARE"
            tip="Phase 2: all-to-all echo confirming replicas received the same leader proposal"
            votes={round?.prepares ?? 0}
            n={n}
            q={q}
          />
          <QuorumRow
            label="COMMIT"
            tip="Phase 3: all-to-all confirmation locking the block permanently at 2f + 1 votes"
            votes={round?.commits ?? 0}
            n={n}
            q={q}
          />
        </div>
        <span className="pbft-quorum-note">
          Replica {watched} votes for round #{String(round?.seq ?? 0).padStart(3, "0")} ({q} matching votes / 2f + 1 per phase) · click any honest replica to watch.
        </span>
      </div>
    </section>
  );
}

function QuorumRow({ label, tip, votes, n, q }: { label: string; tip: string; votes: number; n: number; q: number }) {
  const share = Math.min(1, votes / n);
  const reached = votes >= q;
  return (
    <div className="pos-vote-meter pbft-quorum-row">
      <span className="pos-vote-label mono">
        <TermTip tip={tip} align="left" up>
          {label}
        </TermTip>
      </span>
      <div className="pos-vote-track" role="meter" aria-valuemin={0} aria-valuemax={n} aria-valuenow={votes} aria-label={`${label} votes`}>
        <span className={`pos-vote-fill ${reached ? "reached" : ""}`} style={{ width: `${share * 100}%` }} />
        <span className="pos-vote-line" style={{ left: `${(q / n) * 100}%` }} aria-hidden>
          <span>2f + 1</span>
        </span>
      </div>
      <span className={`pos-vote-num mono ${reached ? "good" : ""}`}>
        <NumberPopIn value={`${Math.min(votes, n)}/${q}`} />
      </span>
    </div>
  );
}

export function PbftRounds({ sim }: { sim: PbftSimController }) {
  const rows = sim.recentRounds(6);
  const over = sim.engine.faultyCount() > sim.f;
  return (
    <section className="panel mempool pbft-rounds" aria-labelledby="rounds-title" data-tour="pbft-rounds">
      <SectionHead
        n="05"
        title="Rounds"
        id="rounds-title"
        meta={
          <>
            Final <NumberPopIn value={`#${String(sim.blocks).padStart(3, "0")}`} />
          </>
        }
      />
      <ul className="txlist">
        {rows.length === 0 && <li className="tx more">No rounds yet. Press Play.</li>}
        {rows.map((r) => {
          const state = r.finalAt !== null ? "final" : over ? "stalled" : r.viewChanges > 0 ? "vc" : "";
          return (
            <li key={r.seq} className={`tx pos-cp pbft-round ${state}`}>
              <span className="mono">
                #{String(r.seq).padStart(3, "0")} · view {r.view} · R{r.primary}
                {r.viewChanges > 0 && r.finalAt !== null ? " ↻" : ""}
              </span>
              <strong className="pos-cp-status">
                {r.finalAt !== null ? (
                  `Final in ${r.afterMs}ms`
                ) : over ? (
                  <TermTip tip="Halts safely when fewer than 2f + 1 honest replicas remain" align="right" up>
                    Safe Stall
                  </TermTip>
                ) : r.viewChanges > 0 ? (
                  "View change"
                ) : r.bad ? (
                  "Bad proposal"
                ) : (
                  "Voting…"
                )}
              </strong>
            </li>
          );
        })}
      </ul>
      <p className="pos-cp-note">Each round finishes with one block that is final at once. ↻ = the leader was replaced first.</p>
    </section>
  );
}
