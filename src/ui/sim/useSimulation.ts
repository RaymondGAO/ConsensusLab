import { useCallback, useEffect, useState } from "react";
import type { PoWConfig } from "../../engine/protocols/pow";
import { SimController } from "./controller";

/** Keep the experiment for this session; suspend its animation loop off-route. */
export function useSimulation(config: PoWConfig, victim: string, active: boolean) {
  const [sim] = useState(() => new SimController(config, victim));
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => { sim.revision++; setTick(t => t + 1); }, [sim]);
  useEffect(() => {
    if (!active) { sim.running = false; return; }
    sim.start();
    let last = "";
    const id = window.setInterval(() => {
      const snapshot = `${sim.revision}:${sim.running}:${sim.simNow}`;
      if (snapshot !== last) { last = snapshot; setTick(t => t + 1); }
    }, 100);
    return () => { sim.stop(); window.clearInterval(id); };
  }, [sim, active]);
  return { sim, tick, refresh };
}
