/**
 * ConsensusLab root router:
 *   - Opens with PortalGate (Hold-to-enter / Space charge + quick click skip)
 *     on the Portal route, then reveals the "3 + 1" ConsensusLab Portal.
 *   - Routes smoothly between Portal, PoW (live), PoS (partner slot),
 *     PBFT (partner slot), and Cross-Protocol Evaluation (preview).
 *   - Syncs with URL hash (#portal, #pow, #pos, #pbft, #eval) and persists theme.
 */
import { useCallback, useEffect, useState } from "react";
import { Portal, type RouteId } from "./Portal";
import { PowLab } from "./PowLab";
import { PortalGate } from "./components/PortalGate";
import { PlaceholderLab } from "./panels/PlaceholderLab";

type ThemeName = "light" | "dark";

function initialTheme(): ThemeName {
  try {
    const t = localStorage.getItem("cl-theme");
    if (t === "light" || t === "dark") return t;
  } catch {
    /* ignore */
  }
  return "light";
}

function parseHash(): RouteId {
  const h = window.location.hash.replace(/^#\/?/, "").toLowerCase();
  if (h === "pow" || h === "pos" || h === "pbft" || h === "eval") return h;
  return "portal";
}

export default function App() {
  const [route, setRoute] = useState<RouteId>(parseHash);
  const [transitioning, setTransitioning] = useState(false);
  const [theme, setTheme] = useState<ThemeName>(initialTheme);
  // Show the Hold-to-enter gate on every fresh load of the Portal.
  const [gateOpen, setGateOpen] = useState(() => parseHash() === "portal");
  const [cameFromPortal, setCameFromPortal] = useState(false);

  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("cl-theme", theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  useEffect(() => {
    const onHash = () => {
      const next = parseHash();
      setRoute(next);
      window.scrollTo({ top: 0, behavior: "auto" });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === "light" ? "dark" : "light"));
  }, []);

  const navigate = useCallback(
    (next: RouteId) => {
      if (next === route) return;
      if (route === "portal") setCameFromPortal(true);
      setTransitioning(true);
      window.setTimeout(() => {
        setRoute(next);
        window.location.hash = next === "portal" ? "" : `#${next}`;
        window.scrollTo({ top: 0, behavior: "auto" });
        setTransitioning(false);
      }, 220);
    },
    [route],
  );

  return (
    <>
      <div className={`route-stage ${transitioning ? "is-switching" : ""}`}>
        {route === "portal" ? (
          <Portal
            theme={theme}
            onToggleTheme={toggleTheme}
            onReplayGate={() => setGateOpen(true)}
            onNavigate={navigate}
          />
        ) : route === "pow" ? (
          <PowLab
            theme={theme}
            onToggleTheme={toggleTheme}
            onNavigate={navigate}
            skipIntro={cameFromPortal}
          />
        ) : (
          <PlaceholderLab
            moduleId={route}
            theme={theme}
            onToggleTheme={toggleTheme}
            onNavigate={navigate}
          />
        )}
      </div>

      <PortalGate
        open={gateOpen && route === "portal"}
        theme={theme}
        onToggleTheme={toggleTheme}
        onEnter={() => setGateOpen(false)}
      />
    </>
  );
}
