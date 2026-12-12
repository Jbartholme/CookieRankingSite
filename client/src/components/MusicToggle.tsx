import { useSyncExternalStore } from "react";
import { music } from "../audio";

export function MusicToggle() {
  const on = useSyncExternalStore(
    (fn) => {
      const unsub = music.subscribe(fn);
      return () => void unsub();
    },
    () => music.enabled,
  );
  return (
    <button
      type="button"
      className="music-toggle"
      aria-pressed={on}
      aria-label={on ? "Music on. Tap to turn music off." : "Music off. Tap to turn music on."}
      onClick={() => music.toggle()}
    >
      <span aria-hidden="true">{on ? "♪" : "♪̸"}</span> Music {on ? "on" : "off"}
    </button>
  );
}
