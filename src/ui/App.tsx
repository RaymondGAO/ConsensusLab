/**
 * ConsensusLab root router & continuous Loader -> Gate -> Portal 3D choreography:
 *   - On the Portal route, runs the Loopsii-inspired architectural ColdIntro ->
 *     PortalGate -> Portal over a single persistent fullscreen 14,000-particle
 *     3D WebGL stage so the cube glides seamlessly from center to upper-right.
 *   - Routes smoothly between Portal, PoW (live with particle IntroSplash),
 *     PoS (partner slot), PBFT (partner slot), and Cross-Protocol Evaluation.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { EvalLab } from "./EvalLab";
import { Portal, type RouteId } from "./Portal";
import { PowLab } from "./PowLab";
import { ColdIntro } from "./components/ColdIntro";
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
  const [replayKey, setReplayKey] = useState(0);
  const [introActive, setIntroActive] = useState(startsOnPortal);
  const [gateRevealed, setGateRevealed] = useState(!startsOnPortal);
  const [gateOpen, setGateOpen] = useState(startsOnPortal);
  const [gateExiting, setGateExiting] = useState(false);
  const [flightActive, setFlightActive] = useState(false);
  const [portalGatherPending, setPortalGatherPending] = useState(false);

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
      setRoute((prev) => {
        if (prev !== "portal" && next === "portal") {
          setPortalGatherPending(true);
          requestAnimationFrame(() => {
            requestAnimationFrame(() => setPortalGatherPending(false));
          });
        }
        return next;
      });
      window.scrollTo({ top: 0, behavior: "auto" });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Keep background scroll locked across the ENTIRE Gate + exit fade so neither Space repeat
  // nor focus transitions can ever scroll the Portal down before it settles at y = 0.
  useEffect(() => {
    const lock = gateOpen && route === "portal";
    if (lock) {
      window.scrollTo({ top: 0, behavior: "auto" });
      document.documentElement.style.overflow = "clip";
      document.body.style.overflow = "clip";
    } else {
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
      window.scrollTo({ top: 0, behavior: "auto" });
    }
    return () => {
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
    };
  }, [gateOpen, route]);

  // Prevent accidental Space page-scrolling across Portal, Eval, and preview routes
  // (PoW Lab handles Space directly as its Play/Pause shortcut).
  useEffect(() => {
    if (route === "pow") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      if (tag === "BUTTON" && !gateOpen) return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [route, gateOpen]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === "light" ? "dark" : "light"));
  }, []);

  const triggerFlightWindow = useCallback((ms = 1100) => {
    if (flightTimerRef.current) window.clearTimeout(flightTimerRef.current);
    setFlightActive(true);
    flightTimerRef.current = window.setTimeout(() => {
      setFlightActive(false);
    }, ms);
  }, []);

  const handleGateEnter = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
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

  const returnToGate = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    setHoveredMode("idle");
    setGateCharge(0);
    setGateExiting(false);
    setIntroActive(false);
    setGateRevealed(true);
    setGateOpen(true);
    setReplayKey((k) => k + 1);
    triggerFlightWindow(950);
  }, [triggerFlightWindow]);

  const navigate = useCallback(
    (next: RouteId) => {
      if (next === route || transitioning) return;
      const returningToPortal = route !== "portal" && next === "portal";
      setTransitioning(true);
      window.setTimeout(() => {
        if (returningToPortal) setPortalGatherPending(true);
        setRoute(next);
        window.location.hash = next === "portal" ? "" : `#${next}`;
        window.scrollTo({ top: 0, behavior: "auto" });
        // Give the newly mounted view one frame at opacity 0 before fading in & triggering particle gather
        requestAnimationFrame(() => {
          setTransitioning(false);
          if (returningToPortal) {
            requestAnimationFrame(() => setPortalGatherPending(false));
          }
        });
      }, 380);
    },
    [route, transitioning],
  );

  const onPortalRoute = route === "portal";
  const isGateStage = gateOpen && !gateExiting;
  const activeAnchor = isGateStage ? gateCubeEl : portalStageEl;

  return (
    <>
      <div className={`route-stage ${transitioning ? "is-switching" : ""}`}>
        {onPortalRoute ? (
          <Portal
            theme={theme}
            revealed={(!gateOpen || gateExiting) && !transitioning}
            hoveredMode={hoveredMode}
            onHoverMode={setHoveredMode}
            onStageRef={setPortalStageEl}
            onToggleTheme={toggleTheme}
            onReplayGate={returnToGate}
            onNavigate={navigate}
          />
        ) : route === "pow" ? (
          <PowLab
            theme={theme}
            onToggleTheme={toggleTheme}
            onNavigate={navigate}
            skipIntro={false}
          />
        ) : route === "eval" ? (
          <EvalLab
            theme={theme}
            onToggleTheme={toggleTheme}
            onNavigate={navigate}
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

      {/* Persistent fullscreen 14,000-particle 3D cube shared across Gate -> Portal */}
      {onPortalRoute && (
        <PortalHeroScene
          fullscreen
          stageKind={isGateStage ? "gate" : "portal"}
          mode={isGateStage ? "idle" : hoveredMode}
          charge={isGateStage ? gateCharge : 0}
          assembled={gateRevealed && !portalGatherPending}
          anchorEl={activeAnchor}
          flightActive={flightActive}
          fading={transitioning}
        />
      )}

      <PortalGate
        open={gateOpen && onPortalRoute}
        exiting={gateExiting}
        revealed={gateRevealed}
        replayKey={replayKey}
        theme={theme}
        onToggleTheme={toggleTheme}
        onChargeChange={setGateCharge}
        onCubeSlotRef={setGateCubeEl}
        onEnter={handleGateEnter}
      />

      <ColdIntro
        key={`cold-intro-${replayKey}`}
        active={introActive && onPortalRoute}
        targetEl={gateCubeEl}
        onRevealStart={() => setGateRevealed(true)}
        onComplete={() => setIntroActive(false)}
      />
    </>
  );
}
