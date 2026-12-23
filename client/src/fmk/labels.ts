import type { Verdict } from "./scenes";

// The words on the buttons live here, so they are easy to change in one place.
export const VERDICTS: { key: Verdict; label: string; color: string; icon: string }[] = [
  { key: "fuck", label: "FUCK", color: "#ff4f9a", icon: "♥" },
  { key: "marry", label: "MARRY", color: "#f0d060", icon: "♦" },
  { key: "kill", label: "KILL", color: "#ff5a4a", icon: "✖" },
];
export const verdictOf = (k: Verdict) => VERDICTS.find((v) => v.key === k)!;
