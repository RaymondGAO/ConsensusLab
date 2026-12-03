/**
 * 04 Replicas (cards + 2f+1 quorum meter) and 05 Rounds for the PBFT lab.
 */
import { NumberPopIn } from "../components/NumberPopIn";
import { SectionHead } from "../components/Term";
import { strategyWord } from "../canvas/pbftFrame";
import type { PbftSimController } from "../sim/pbftController";

const PHASE_WORD: Record<string, string> = {
  idle: "Waiting",
  "pre-prepared": "Checking block",
  prepared: "Prepared",
  committed: "Committed",
  "view-change": "Replacing leader",
};

export function PbftReplicas({ sim }: { sim: PbftSimController }) {
  const engine = sim.engine;
  const view = engine.currentView();
  const primary = engine.primaryOf(view);
  const snaps = engine.replicaSnapshots();
  const watched = sim.viewNode();
  const round = engine.roundStatus(watched);
  const q = sim.quorum;
  const n = sim.n;

  return (
    <section className="panel wallets-panel pbft-replicas" aria-labelledby="replicas-title" data-tour="replicas">
      <SectionHead
        n="04"
        title="Replicas"
        id="replicas-title"
        meta={
          <>
            N=<NumberPopIn value={n} /> · f=<NumberPopIn value={sim.f} /> · quorum <NumberPopIn value={q} />
          </>
        }
      />
      <ul className={`wallets pbft-rep-grid n${n}`}>
        {snaps.map((s) => {
          const faulty = !s.online || s.strategy !== "honest";
          const isPrimary = s.id === primary;
          return (
            <li key={s.id} className={`${faulty ? "attacker" : ""} ${s.id === watched ? "watched" : ""}`.trim()}>
              <div className="wallet-head">
                <span className="who">
                  Replica {s.id}
                  {s.id === watched && <small className="pbft-watched"> · watched</small>}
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
      <div className="pbft-quorum" data-tour="quorum">
        <QuorumRow label="PREPARE" votes={round?.prepares ?? 0} n={n} q={q} />
        <QuorumRow label="COMMIT" votes={round?.commits ?? 0} n={n} q={q} />
        <span className="pbft-quorum-note">
          Votes Replica {watched} has received for round #{String(round?.seq ?? 0).padStart(3, "0")}. It needs {q} matching votes (2f+1) in each round. Click a
          replica on the canvas to watch another one.
        </span>
      </div>
    </section>
  );
}

function QuorumRow({ label, votes, n, q }: { label: string; votes: number; n: number; q: number }) {
  const share = Math.min(1, votes / n);
  const reached = votes >= q;
  return (
    <div className="pos-vote-meter pbft-quorum-row">
      <span className="pos-vote-label mono">{label}</span>
      <div className="pos-vote-track" role="meter" aria-valuemin={0} aria-valuemax={n} aria-valuenow={votes} aria-label={`${label} votes`}>
        <span className={`pos-vote-fill ${reached ? "reached" : ""}`} style={{ width: `${share * 100}%` }} />
        <span className="pos-vote-line" style={{ left: `${(q / n) * 100}%` }} aria-hidden>
          <span>2f+1</span>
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
  const over = sim.faulty > sim.f;
  return (
    <section className="panel mempool pbft-rounds" aria-labelledby="rounds-title" data-tour="rounds">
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
          const label =
            r.finalAt !== null
              ? `Final in ${r.afterMs} ms`
              : over
                ? "Stalled"
                : r.viewChanges > 0
                  ? "View change"
                  : r.bad
                    ? "Bad proposal"
                    : "Voting…";
          return (
            <li key={r.seq} className={`tx pos-cp pbft-round ${state}`}>
              <span className="mono">
                #{String(r.seq).padStart(3, "0")} · view {r.view} · R{r.primary}
                {r.viewChanges > 0 && r.finalAt !== null ? " ↻" : ""}
              </span>
              <strong className="pos-cp-status">{label}</strong>
            </li>
          );
        })}
      </ul>
      <p className="pos-cp-note">Each round finishes with one block that is final at once. ↻ = the leader was replaced first.</p>
    </section>
  );
}
