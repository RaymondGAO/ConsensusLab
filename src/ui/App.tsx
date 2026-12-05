/**
 * ConsensusLab root router & continuous Loader -> Gate -> Portal 3D choreography:
 *   - On the Portal route, runs the Loopsii-inspired architectural ColdIntro ->
 *     PortalGate -> Portal over a single persistent fullscreen 14,000-particle
 *     3D WebGL stage so the cube glides seamlessly from center to upper-right.
 *   - Keeps completed lab sessions mounted while inactive routes are hidden.
 */
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Portal, type RouteId } from "./Portal";
import { ColdIntro } from "./components/ColdIntro";
import { PortalGate } from "./components/PortalGate";
import { PortalHeroScene, type PortalMode } from "./three/PortalHeroScene";

const loadEval = () => import("./EvalLab");
const EvalLab = lazy(() => loadEval().then(m => ({ default: m.EvalLab })));
const loadPow = () => import("./PowLab");
const PowLab = lazy(() => loadPow().then(m => ({ default: m.PowLab })));
const loadPos = () => import("./PosLab");
const PosLab = lazy(() => loadPos().then(m => ({ default: m.PosLab })));
const loadPbft = () => import("./PbftLab");
const PbftLab = lazy(() => loadPbft().then(m => ({ default: m.PbftLab })));

type ThemeName = "light" | "dark";
const THEME_STORAGE_KEY = "cl-theme-override";

function systemTheme(): ThemeName {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function storedTheme(): ThemeName | null {
  try {
    const t = localStorage.getItem(THEME_STORAGE_KEY);
    if (t === "light" || t === "dark") return t;
  } catch {
    /* ignore */
  }
  return null;
}

function initialTheme(): ThemeName {
  return storedTheme() ?? systemTheme();
}

function parseHash(): RouteId {
  const h = window.location.hash.replace(/^#\/?/, "").toLowerCase();
  if (h === "pow" || h === "pos" || h === "pbft" || h === "eval") return h;
  return "portal";
}

export default function App() {
  const [visited, setVisited] = useState<RouteId[]>([parseHash()]);
  const routeTimer = useRef<number>();
  const routeRaf = useRef<number>();
  const navigationId = useRef(0);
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
  }, [theme]);

  // Follow OS light/dark changes automatically unless the user manually toggled the theme.
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => {
      if (storedTheme() === null) {
        setTheme(e.matches ? "dark" : "light");
      }
    };
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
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

  // Prevent accidental Space page-scrolling on Portal and Eval routes
  // (PoW, PoS, and PBFT labs handle Space directly as their Play/Pause shortcut).
  useEffect(() => {
    if (route === "pow" || route === "pos" || route === "pbft") return;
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
    setTheme((t) => {
      const next: ThemeName = t === "light" ? "dark" : "light";
      try {
        if (next === systemTheme()) localStorage.removeItem(THEME_STORAGE_KEY);
        else localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        /* ignore */
      }
      return next;
    });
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
    if (exitTimerRef.current) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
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

  const navigate = useCallback((next: RouteId, fromHistory = false) => {
    const id = ++navigationId.current;
    window.clearTimeout(routeTimer.current);
    cancelAnimationFrame(routeRaf.current ?? 0);
    if (next === route) { setTransitioning(false); return; }
    setTransitioning(true);
    const loaded = next === "pow" ? loadPow() : next === "pos" ? loadPos() : next === "pbft" ? loadPbft() : next === "eval" ? loadEval() : Promise.resolve();
    loaded.catch(() => {});
    routeTimer.current = window.setTimeout(() => {
      void loaded.then(() => {
        if (id !== navigationId.current) return;
        if (next === "portal") {
          setHoveredMode("idle");
          setPortalGatherPending(true);
        }
        setVisited(prev => prev.includes(next) ? prev : [...prev, next]);
        setRoute(next);
        if (!fromHistory) window.history.pushState(null, "", next === "portal" ? "#" : `#${next}`);
        window.scrollTo({ top: 0, behavior: "auto" });
        routeRaf.current = requestAnimationFrame(() => {
          setTransitioning(false);
          routeRaf.current = requestAnimationFrame(() => setPortalGatherPending(false));
        });
      }).catch(() => { if (id === navigationId.current) setTransitioning(false); });
    }, 380);
  }, [route]);

  useEffect(() => {
    const onHash = () => navigate(parseHash(), true);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [navigate]);

  useEffect(() => () => {
    navigationId.current++;
    window.clearTimeout(routeTimer.current);
    cancelAnimationFrame(routeRaf.current ?? 0);
  }, []);

  const onPortalRoute = route === "portal";
  const isGateStage = gateOpen && !gateExiting;
  const activeAnchor = isGateStage ? gateCubeEl : portalStageEl;

  return (
    <>
      <div className={`route-stage ${transitioning ? "is-switching" : ""}`}>
        <Suspense fallback={<p role="status" className="app">Opening lab…</p>}>
          {onPortalRoute && <Portal
            theme={theme} revealed={(!gateOpen || gateExiting) && !transitioning}
            onHoverMode={setHoveredMode} onStageRef={setPortalStageEl}
            onToggleTheme={toggleTheme} onReplayGate={returnToGate} onNavigate={navigate}
          />}
          {visited.includes("pow") && <div hidden={route !== "pow"}>
            <PowLab active={route === "pow"} theme={theme} onToggleTheme={toggleTheme} onNavigate={navigate} />
          </div>}
          {visited.includes("pos") && <div hidden={route !== "pos"}>
            <PosLab active={route === "pos"} theme={theme} onToggleTheme={toggleTheme} onNavigate={navigate} />
          </div>}
          {visited.includes("eval") && <div hidden={route !== "eval"}>
            <EvalLab active={route === "eval"} theme={theme} onToggleTheme={toggleTheme} onNavigate={navigate} />
          </div>}
          {visited.includes("pbft") && <div hidden={route !== "pbft"}>
            <PbftLab active={route === "pbft"} theme={theme} onToggleTheme={toggleTheme} onNavigate={navigate} />
          </div>}
        </Suspense>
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
