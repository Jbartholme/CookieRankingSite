import { useEffect, useRef, useState } from "react";
import { caption, H, SCENE_MS, SCENES, W, type Verdict } from "./scenes";
import { loadSprite } from "./sprite";
import { sfx } from "./sfx";

/** Plays one cartoon, then calls onDone. With reduced motion it just holds the last frame for a moment. */
export function Scene({ verdict, cookieName, photoUrl, reduced, onDone }: { verdict: Verdict; cookieName: string; photoUrl: string | null; reduced: boolean; onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [cap, setCap] = useState("");
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    let raf = 0;
    let live = true;
    void loadSprite(photoUrl).then((sprite) => {
      const g = ref.current?.getContext("2d");
      if (!live || !g) return;
      g.imageSmoothingEnabled = false;
      const draw = SCENES[verdict];
      if (reduced) {
        draw(g, SCENE_MS - 100, sprite);
        setCap(caption(verdict, SCENE_MS - 100, cookieName));
        window.setTimeout(() => live && done.current(), 1800);
        return;
      }
      sfx[verdict]();
      const t0 = performance.now();
      let lastCap = "";
      const frame = () => {
        if (!live) return;
        const t = performance.now() - t0;
        g.clearRect(0, 0, W, H);
        draw(g, Math.min(t, SCENE_MS), sprite);
        const c = caption(verdict, t, cookieName);
        if (c !== lastCap) {
          lastCap = c;
          setCap(c);
        }
        if (t >= SCENE_MS + 600) done.current();
        else raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    });
    return () => {
      live = false;
      cancelAnimationFrame(raf);
    };
  }, [verdict, cookieName, photoUrl, reduced]);

  return (
    <div className="fmk-scene">
      <canvas ref={ref} width={W} height={H} className="fmk-canvas" role="img" aria-label={`${verdict} scene with ${cookieName}`} />
      <p className="fmk-caption" aria-live="polite">
        {cap}
      </p>
    </div>
  );
}
