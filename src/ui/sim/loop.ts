/**
 * Engine-agnostic real-time driver shared by every lab.
 *
 * One requestAnimationFrame loop advances virtual time by `realDt * speed`
 * through the subclass's `advance()`, then notifies frame subscribers
 * (canvases) every frame. React panels poll `revision` through
 * `useSimulation`.
 */
import type { StoryLine } from "../narrate";

const MAX_STORY = 80;

export abstract class SimLoop {
  /** Virtual ms advanced per real ms. */
  speed = 0.03;
  /** Starts paused so first-time visitors can orient themselves or follow the tour. */
  running = false;
  /** Display time (virtual ms); never behind the engine clock. */
  simNow = 0;
  story: StoryLine[] = [];
  /** Bumped on reset so components can drop per-engine caches. */
  generation = 0;
  revision = 0;

  private raf = 0;
  private lastReal = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- keeps SimLoop subclasses assignable to SimLoop
  private frameSubs = new Set<(c: any) => void>();

  /** Advance the engine by `virtualMs` of simulated time. */
  abstract advance(virtualMs: number): void;

  start(): void {
    if (this.raf) return;
    this.lastReal = performance.now();
    const loop = (now: number) => {
      const dt = Math.max(0, Math.min(100, now - this.lastReal));
      this.lastReal = now;
      this.raf = requestAnimationFrame(loop); // schedule first: an error below can't stop the loop
      if (this.running) {
        try {
          this.advance(dt * this.speed);
        } catch (err) {
          console.error(err);
          this.running = false;
        }
      }
      for (const f of this.frameSubs) {
        try {
          f(this);
        } catch (err) {
          console.error(err);
        }
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  onFrame(f: (c: this) => void): () => void {
    this.frameSubs.add(f);
    return () => this.frameSubs.delete(f);
  }

  protected pushStory(line: StoryLine): void {
    this.story.unshift(line);
    if (this.story.length > MAX_STORY) this.story.length = MAX_STORY;
  }

  /** Clear per-run display state; subclasses rebuild their engine. */
  protected resetLoopState(): void {
    this.simNow = 0;
    this.story = [];
    this.generation++;
    this.revision++;
  }
}
