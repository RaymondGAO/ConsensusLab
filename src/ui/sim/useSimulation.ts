import { useCallback, useEffect, useState } from "react";
import type { SimLoop } from "./loop";

/**
 * Keep one experiment for this session (any engine); suspend its animation
 * loop off-route. `create` runs once.
 */
export function useSimulation<S extends SimLoop>(create: () => S, active: boolean) {
  const [sim] = useState(create);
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
