/**
 * ConsensusLab root router & continuous Gate -> Portal 3D choreography:
 *   - On the Portal route, runs ColdIntro (Curtain or Veil) -> PortalGate -> Portal
 *     over a single persistent fullscreen 8,400-particle 3D WebGL stage so the
 *     cube glides naturally from screen center into the Portal's upper-right hero.
 *   - Routes smoothly between Portal, PoW (live), PoS (partner slot),
 *     PBFT (partner slot), and Cross-Protocol Evaluation (preview).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Portal, type RouteId } from "./Portal";
import { PowLab } from "./PowLab";
import { ColdIntro, type IntroVariant } from "./components/ColdIntro";
import { PortalGate } from "./components/PortalGate";
import { PlaceholderLab } from "./panels/PlaceholderLab";
import { PortalHeroScene, type PortalMode } from "./three/PortalHeroScene";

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

  const startsOnPortal = parseHash() === "portal";
  const [introVariant, setIntroVariant] = useState<IntroVariant>("curtain");
  const [introActive, setIntroActive] = useState(startsOnPortal);
  const [gateRevealed, setGateRevealed] = useState(!startsOnPortal);
  const [gateOpen, setGateOpen] = useState(startsOnPortal);
  const [gateExiting, setGateExiting] = useState(false);
  const [flightActive, setFlightActive] = useState(false);

  const [gateCharge, setGateCharge] = useState(0);
  const [hoveredMode, setHoveredMode] = useState<PortalMode>("idle");

  const [gateCubeEl, setGateCubeEl] = useState<HTMLElement | null>(null);
  const [portalStageEl, setPortalStageEl] = useState<HTMLElement | null>(null);

  const flightTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    window.scrollTo({ top: 0, behavior: "auto" });
    return () => {
      if (flightTimerRef.current) window.clearTimeout(flightTimerRef.current);
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    };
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

  const triggerFlightWindow = useCallback((ms = 1150) => {
    if (flightTimerRef.current) window.clearTimeout(flightTimerRef.current);
    setFlightActive(true);
    flightTimerRef.current = window.setTimeout(() => {
      setFlightActive(false);
    }, ms);
  }, []);

  // Lock background scroll while the opening Gate is active so the Portal never drifts mid-page.
  useEffect(() => {
    const lock = gateOpen && !gateExiting && route === "portal";
    if (lock) {
      window.scrollTo({ top: 0, behavior: "auto" });
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
    } else {
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
    }
    return () => {
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
    };
  }, [gateOpen, gateExiting, route]);

  const handleGateEnter = useCallback(() => {
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
    window.scrollTo({ top: 0, behavior: "auto" });
    setGateExiting(true);
    triggerFlightWindow(1100);
    if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    exitTimerRef.current = window.setTimeout(() => {
      setGateOpen(false);
      setGateExiting(false);
      window.scrollTo({ top: 0, behavior: "auto" });
    }, 440);
  }, [triggerFlightWindow]);

  const replayIntro = useCallback(
    (variant?: IntroVariant) => {
      if (variant) setIntroVariant(variant);
      window.scrollTo({ top: 0, behavior: "auto" });
      setHoveredMode("idle");
      setGateCharge(0);
      setGateExiting(false);
      setGateOpen(true);
      setGateRevealed(false);
      setIntroActive(true);
      triggerFlightWindow(900);
    },
    [triggerFlightWindow],
  );

  const navigate = useCallback(
    (next: RouteId) => {
      if (next === route) return;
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

  const onPortalRoute = route === "portal";
  // Switch anchor from Gate center to Portal upper-right the moment exit starts
  const activeAnchor = gateOpen && !gateExiting ? gateCubeEl : portalStageEl;

  return (
    <>
      <div className={`route-stage ${transitioning ? "is-switching" : ""}`}>
        {onPortalRoute ? (
          <Portal
            theme={theme}
            revealed={!gateOpen || gateExiting}
            hoveredMode={hoveredMode}
            onHoverMode={setHoveredMode}
            onStageRef={setPortalStageEl}
            onToggleTheme={toggleTheme}
            onReplayGate={() => replayIntro()}
            onNavigate={navigate}
          />
        ) : route === "pow" ? (
          <PowLab
            theme={theme}
            onToggleTheme={toggleTheme}
            onNavigate={navigate}
            skipIntro={false}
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

      {/* Persistent fullscreen 8,400-particle 3D cube shared across Gate -> Portal */}
      {onPortalRoute && (
        <PortalHeroScene
          fullscreen
          mode={gateOpen && !gateExiting ? "idle" : hoveredMode}
          charge={gateOpen && !gateExiting ? gateCharge : 0}
          assembled={gateRevealed}
          anchorEl={activeAnchor}
          flightActive={flightActive}
        />
      )}

      <PortalGate
        open={gateOpen && onPortalRoute}
        exiting={gateExiting}
        revealed={gateRevealed}
        theme={theme}
        introVariant={introVariant}
        onSelectIntroVariant={(v) => replayIntro(v)}
        onToggleTheme={toggleTheme}
        onChargeChange={setGateCharge}
        onCubeSlotRef={setGateCubeEl}
        onEnter={handleGateEnter}
      />

      <ColdIntro
        active={introActive && onPortalRoute}
        variant={introVariant}
        onRevealStart={() => setGateRevealed(true)}
        onComplete={() => setIntroActive(false)}
      />
    </>
  );
}
