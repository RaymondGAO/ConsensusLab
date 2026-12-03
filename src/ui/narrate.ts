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
      return null;
  }
}
