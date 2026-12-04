import type { ReactNode } from "react";
import { NAV_OPTIONS, type RouteId } from "../navigation";
import { TermButton, TermSelect } from "./Term";

export function LabHeader({ route, theme, onNavigate, onToggleTheme, onTour, children }: {
  route: RouteId;
  theme: "light" | "dark";
  onNavigate: (route: RouteId) => void;
  onToggleTheme: () => void;
  onTour?: () => void;
  children?: ReactNode;
}) {
  return <header className="masthead">
    <div className="wordmark">
      <button type="button" className="wordmark-home-btn" onClick={() => onNavigate("portal")} aria-label="ConsensusLab — back to Portal">
        <h1>Consensus<span className="wm-dot" aria-hidden />Lab</h1>
      </button>
    </div>
    <div className="mast-nav">
      <TermSelect label="Module" options={NAV_OPTIONS} value={route} onChange={onNavigate} />
    </div>
    <div className="mast-meta">
      {children}
      <div className="mast-actions">
        {onTour && <TermButton variant="ghost" onClick={onTour}>? Tour</TermButton>}
        <TermButton variant="ghost" morphWidth onClick={onToggleTheme}>{theme === "light" ? "◐ Dark" : "◑ Light"}</TermButton>
      </div>
    </div>
  </header>;
}
