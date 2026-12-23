import { useEffect, useRef } from "react";
import { loadSprite, SPRITE } from "./sprite";

/** A cookie photo shown as a chunky 8-bit sprite. */
export function PixelCookie({ url, label, size = 96 }: { url: string | null; label: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    void loadSprite(url).then((s) => {
      const c = ref.current;
      if (!live || !c) return;
      const g = c.getContext("2d")!;
      g.clearRect(0, 0, SPRITE, SPRITE);
      g.drawImage(s, 0, 0);
    });
    return () => {
      live = false;
    };
  }, [url]);
  return <canvas ref={ref} width={SPRITE} height={SPRITE} className="fmk-sprite" style={{ width: size, height: size }} role="img" aria-label={label} />;
}
