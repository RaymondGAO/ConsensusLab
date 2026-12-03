/**
 * Turns raw engine log events into plain-language sentences for the
 * story feed. Pure: no engine access, so it is easy to unit-test.
 */
import type { LogEvent } from "../engine/kernel/types";

export type Tone = "info" | "good" | "warn" | "bad" | "attack";

export interface StoryLine {
  t: number;
  icon: string;
  text: string;
  tone: Tone;
}

export interface NarrateContext {
  /** Who receives the double-spend payment (shown in sentences). */
  victim: string;
  /** Node whose view the page shows; per-node events are reported only for it. */
  viewNode: number;
  reward: number;
  /** Which lab is narrating; routes shared net.* / scenario.* events. Default: PoW/PoS. */
  protocol?: "pbft";
  /** PBFT: replica count and quorum size (2f + 1) for sentences. */
  replicas?: number;
  quorum?: number;
}

const name = (id: unknown) => `miner-${String(id)}`;

export function narrate(e: LogEvent, ctx: NarrateContext): StoryLine | null {
  const d = (e.data ?? {}) as Record<string, unknown>;
  const line = (icon: string, text: string, tone: Tone = "info"): StoryLine => ({
    t: e.t,
    icon,
    text,
    tone,
  });

  if (ctx.protocol === "pbft") return narratePbft(e, d, ctx, line);

  switch (e.type) {
    case "pow.block-mined":
      return line(
        "⛏️",
        `${name(d.miner)} solved the puzzle and found block #${d.height} (+${ctx.reward} coins).`,
      );
    case "pow.selfish-block":
      return line(
        "🤫",
        `${name(d.miner)} secretly found block #${d.height} and is hiding it from everyone.`,
        "attack",
      );
    case "pow.fork-observed":
      if (d.node !== ctx.viewNode) return null;
      return line(
        "🍴",
        `Two miners found a block #${d.height} at almost the same time: a temporary fork. Whichever side grows first wins.`,
        "info",
      );
    case "pow.reorg": {
      if (d.node !== ctx.viewNode) return null;
      const depth = Number(d.depth ?? 0);
      return line(
        "🔀",
        `The network switched to a longer chain. ${depth} block${depth === 1 ? " was" : "s were"} thrown away (orphaned).`,
        depth >= 2 ? "bad" : "info",
      );
    }
    case "scenario.double-spend":
      return line(
        "💸",
        `${name(d.attacker)} paid ${d.amount} coins to ${ctx.victim} — in public. It also secretly signed a second transaction that spends the same coins on itself.`,
        "attack",
      );
    case "scenario.insufficient-funds":
      return line(
        "🚫",
        `${name(d.attacker)} only has ${d.balance} coins and can't pay ${d.amount} yet.`,
        "warn",
      );
    case "scenario.strategy":
      if (d.strategy === "withhold") {
        return line(
          "😈",
          `${name(d.node)} starts mining IN SECRET on a fork that begins before the payment block.`,
          "attack",
        );
      }
      if (d.strategy === "honest") {
        return line("🙂", `${name(d.node)} is mining honestly again.`);
      }
      return line("⚙️", `${name(d.node)} switched to "${d.strategy}" behaviour.`, "warn");
    case "pow.attack-released":
      return line(
        "📢",
        `${name(d.miner)} revealed ${d.blocks} hidden block${d.blocks === 1 ? "" : "s"} at once! Its chain is longer, so every honest node must switch to it.`,
        "attack",
      );
    case "pow.release-skipped":
      return line(
        "⏳",
        `Not yet: the secret chain is at #${d.privateHeight} but the public chain is at #${d.publicHeight}. ${name(d.miner)} keeps hiding.`,
        "warn",
      );
    case "pow.double-spend":
      return line(
        "💥",
        `${ctx.victim}'s payment was REVERSED. The winning chain sends those coins back to the attacker instead.`,
        "bad",
      );
    case "scenario.tx-lambda":
      return line(
        Number(d.lambda) > 0 ? "🔊" : "🔇",
        Number(d.lambda) > 0
          ? "Background trading is ON: users send each other small random amounts."
          : "Background trading is OFF: only the attack moves money now.",
      );
    case "pow.block-rejected":
      return line("🛑", `A block from ${name(d.from)} was rejected: ${d.reason}.`, "bad");
    case "scenario.tamper": {
      const h = `#${String(d.height ?? 0).padStart(3, "0")}`;
      const desc = Number(d.brokenDescendants ?? 0);
      const tail =
        desc === 0
          ? "no descendant blocks yet."
          : `${desc} descendant block${desc === 1 ? "" : "s"} broke.`;
      return line(
        "⚠️",
        `Block ${h} was tampered (${d.originalAmount} → ${d.tamperedAmount} coins). Merkle root changed, verifyBlock() failed, and ${tail}`,
        "bad",
      );
    }
    case "scenario.tamper-restored": {
      if (d.all) {
        return line("✓", "Restored all tampered blocks. Hash verification passes again.", "good");
      }
      const h = `#${String(d.height ?? 0).padStart(3, "0")}`;
      return line("✓", `Restored block ${h} to its original transactions. Hash verification passes again.`, "good");
    }
    default:
      if (e.type.startsWith("pbft.")) return narratePbft(e, d, ctx, line);
      return e.type.startsWith("pos.") || e.type.startsWith("net.") || e.type.startsWith("scenario.")
        ? narratePos(e, d, ctx, line)
        : null;
  }
}

const val = (id: unknown) => `Validator ${String(id)}`;

/** Proof-of-Stake and network events (PoS lab). */
function narratePos(
  e: LogEvent,
  d: Record<string, unknown>,
  ctx: NarrateContext,
  line: (icon: string, text: string, tone?: Tone) => StoryLine,
): StoryLine | null {
  switch (e.type) {
    case "pos.block-proposed":
      if (d.malicious) {
        return line("🛑", `${val(d.proposer)} sent a forged block for slot ${d.slot}. Its hash doesn't match, so everyone rejects it.`, "bad");
      }
      return line("📦", `Slot ${d.slot}: the stake lottery picked ${val(d.proposer)}, who proposed block #${d.height}.`);
    case "pos.slot-missed":
      if (d.reason === "no-active-validators") return line("⏸", `Slot ${d.slot} is empty: no validator has stake left.`, "warn");
      return line("⏸", `Slot ${d.slot} is empty: ${val(d.proposer)} was picked but is offline.`, "warn");
    case "pos.checkpoint-justified":
      if (d.node !== ctx.viewNode) return null;
      return line(
        "☑",
        `Epoch ${d.epoch} checkpoint (block #${d.height}) is JUSTIFIED: validators holding ${pct(d.votedStake, d.totalStake)} of the stake voted for it (2/3 needed).`,
        "good",
      );
    case "pos.checkpoint-finalized":
      if (d.node !== ctx.viewNode) return null;
      return line(
        "🔒",
        `Epoch ${d.epoch} checkpoint (block #${d.height}) is FINALIZED: the next epoch was justified on top of it. It and every block before it can never be reversed.`,
        "good",
      );
    case "pos.fork-observed":
      if (d.node !== ctx.viewNode) return null;
      return line("🍴", `Two different blocks #${d.height} exist: the chain has forked. Votes decide which branch wins.`);
    case "pos.reorg": {
      if (d.node !== ctx.viewNode) return null;
      const depth = Number(d.depth ?? 0);
      return line(
        "🔀",
        `The network switched to the branch with more stake behind it. ${depth} block${depth === 1 ? " was" : "s were"} dropped.`,
        depth >= 2 ? "bad" : "info",
      );
    }
    case "pos.equivocation-attempt":
      return line(
        "◆",
        `${val(d.validator)} signed two votes for two DIFFERENT checkpoints in epoch ${d.epoch}, like signing two contradicting contracts.`,
        "attack",
      );
    case "pos.equivocation-proposal":
      return line("◆", `${val(d.proposer)} proposed two different blocks for the same slot ${d.slot}.`, "attack");
    case "pos.slashed":
      return line(
        "🔥",
        `${val(d.validator)} was caught (${d.reason === "double-proposal" ? "two blocks in one slot" : "two votes in one epoch"}) and SLASHED: ${d.burned} staked coins burned and it is removed from the validator set.`,
        "bad",
      );
    case "pos.equivocation-unpunished":
      return line(
        "⚠️",
        `${val(d.validator)} backed two conflicting ${d.reason === "double-proposal" ? "blocks" : "checkpoints"}${d.epoch !== undefined ? ` in epoch ${d.epoch}` : ""}. Slashing is off, so it lost nothing.`,
        "warn",
      );
    case "pos.block-rejected":
      return null;
    case "scenario.slashing":
      return d.enabled
        ? line("⚖️", "Slashing is ON: a validator caught double-voting loses half its stake.")
        : line("⚖️", "Slashing is OFF: double-voting now costs nothing.", "warn");
    case "scenario.nothing-at-stake":
      return d.enabled
        ? line("🎲", "Nothing-at-stake behaviour is ON: with no penalty, validators vote for every competing branch just in case.", "warn")
        : line("🎲", "Nothing-at-stake behaviour is OFF: each validator votes for one branch only.");
    case "net.partition": {
      const groups = (d.groups as number[][] | undefined) ?? [];
      const text = groups.map((g) => g.map((id) => `V${id}`).join("+")).join(" | ");
      return line("✂️", `The network split into two groups (${text}) that can't hear each other. Each group keeps building its own branch.`, "warn");
    }
    case "net.heal":
      return line("🔗", "The network reconnected. Everyone sees both branches and must agree on one.");
    case "net.node-crash":
      return line("⏻", `${val(d.node)} went offline.`, "warn");
    case "net.node-recover":
      return line("⏻", `${val(d.node)} is back online.`);
    default:
      return null;
  }
}

function pct(part: unknown, total: unknown): string {
  const t = Number(total);
  if (!t) return "0%";
  return `${Math.round((Number(part) / t) * 100)}%`;
}

const rep = (id: unknown) => `Replica ${String(id)}`;
const blk = (seq: unknown) => `#${String(seq ?? 0).padStart(3, "0")}`;

const STRATEGY_TEXT: Record<string, string> = {
  honest: "is honest again and follows the rules",
  crash: "crashed: it is offline and sends nothing",
  silent: "went silent: it is online but never speaks",
  lie: "turned traitor: it sends fake votes and forged blocks",
  equivocate: "turned two-faced: it tells different replicas different things",
  delay: "is now slow: its messages arrive late",
};

/** PBFT and its network events (PBFT lab). Per-node events arrive pre-filtered by the controller. */
function narratePbft(
  e: LogEvent,
  d: Record<string, unknown>,
  ctx: NarrateContext,
  line: (icon: string, text: string, tone?: Tone) => StoryLine,
): StoryLine | null {
  const n = ctx.replicas ?? 4;
  const q = ctx.quorum ?? 3;
  switch (e.type) {
    case "pbft.pre-prepare":
      if (d.malicious) {
        return line("🛑", `Leader ${rep(d.primary)} sent a forged block ${blk(d.seq)}. Its fingerprint doesn't match, so nobody votes for it.`, "attack");
      }
      return line("📦", `Leader ${rep(d.primary)} proposed block ${blk(d.seq)} (PRE-PREPARE). Every replica now checks it and votes.`);
    case "pbft.equivocate-proposal":
      return line("◆", `Leader ${rep(d.primary)} sent two DIFFERENT blocks ${blk(d.seq)} to different replicas, hoping to split them.`, "attack");
    case "pbft.prepared":
      return line("☑", `${rep(d.node)} heard ${d.votes} matching PREPARE votes (${q} needed) and sent COMMIT.`);
    case "pbft.finalized":
      return line("🔒", `Block ${blk(d.seq)} is FINAL after ${d.afterMs} ms: ${q} of ${n} replicas agreed in both voting rounds. It can never be undone.`, "good");
    case "pbft.rejected":
      return line("🛑", `${rep(d.node)} rejected a block from ${rep(d.from)}: ${String(d.reason ?? "invalid")}.`, "bad");
    case "pbft.view-change-start":
      return line("⏱", `No block arrived in time. Replicas vote to replace the leader (view ${d.fromView} → ${d.toView}).`, "warn");
    case "pbft.new-view":
      return line("👑", `${rep(d.primary)} collected ${d.votes} view-change votes and is the new leader (view ${d.newView}).`, "good");
    case "scenario.strategy":
      return line(d.strategy === "honest" ? "✓" : "◆", `${rep(d.node)} ${STRATEGY_TEXT[String(d.strategy)] ?? `now behaves as "${String(d.strategy)}"`}.`, d.strategy === "honest" ? "good" : "attack");
    case "net.partition": {
      const groups = (d.groups as number[][] | undefined) ?? [];
      const text = groups.map((g) => g.map((id) => `R${id}`).join("+")).join(" | ");
      return line("✂️", `The network split (${text}). No side has ${q} replicas, so nobody can finish a vote.`, "warn");
    }
    case "net.heal":
      return line("🔗", "The network reconnected. Replicas catch up and voting resumes.");
    case "net.node-crash":
    case "net.node-recover":
      return null; // scenario.strategy already tells the story
    default:
      return null;
  }
}
