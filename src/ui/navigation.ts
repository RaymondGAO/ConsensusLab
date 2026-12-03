export type RouteId = "portal" | "pow" | "pos" | "pbft" | "eval";
export const NAV_OPTIONS: { value: RouteId; label: string }[] = [
  { value: "portal", label: "Portal" },
  { value: "pow", label: "PoW" },
  { value: "pos", label: "PoS" },
  { value: "pbft", label: "PBFT" },
  { value: "eval", label: "Eval" },
];
