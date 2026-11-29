import { useEffect, useState } from "react";
import type { PoWConfig } from "../../engine/protocols/pow";
import { SimController } from "./controller";

/**
 * Owns one SimController for the page. The canvas redraws every frame on
 * its own; React panels re-render ~10×/s via the returned `tick`.
 */
export function useSimulation(config: PoWConfig, victim: string) {
  const [sim] = useState(() => new SimController(config, victim));
  const [tick, setTick] = useState(0);

  useEffect(() => {
    sim.start();
    const id = window.setInterval(() => setTick((t) => t + 1), 100);
    return () => {
      sim.stop();
      window.clearInterval(id);
    };
  }, [sim]);

  return { sim, tick, refresh: () => setTick((t) => t + 1) };
}
