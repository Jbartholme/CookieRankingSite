import { useEffect, useRef, useState } from "react";

// An 8-bit Santa drawn in code from a palette-indexed sprite. No external images.
// Each character is one pixel; '.' is transparent. 'T' is the pen tip, which blinks.
const SPRITE = [
  "..........RRRRR.....WW..",
  "........RRRRRRRRR..WWWW.",
  ".......RRRRRRRRRRRRRWWW.",
  "......RRRRRRRRRRRR..WW..",
  ".....WWWWWWWWWWWWWW.....",
  ".....WWWWWWWWWWWWWW.....",
  "......SSSSSSSSSSSS......",
  "......SSKKSSSSKKSS......",
  "......SSSSSNNSSSSS......",
  ".....WWSSSSSSSSSSWW.....",
  "....WWWWWWSSSSWWWWWW....",
  "....WWWWWWWWWWWWWWWW....",
  ".....WWWWWWWWWWWWWW.....",
  "...RRRWWWWWWWWWWWWRRR...",
  "..RRRRRWWWWWWWWWWRRRRR..",
  "..RRRRRRWWWWWWWWRRRRRR..",
  ".RRR.PPPPPPPPPPPPPP.RRR.",
  ".RRR.PllllllllllllP.RRB.",
  ".SSS.PPPPPPPPPPPPPP.SSB.",
  ".SS..PllllllllllPPP..SB.",
  ".....PPPPPPPPPPPPPP...T.",
  ".....PlllllllPPPPPP.....",
  ".....PPPPPPPPPPPPPP.....",
  "..KKKKKKKKKGGGKKKKKKKK..",
  "..RRRRRRRRRGKGRRRRRRRR..",
  "..RRRRRRRRRRRRRRRRRRRR..",
  "...RRRRRRR....RRRRRRR...",
  "...KKKKKKK....KKKKKKK...",
];
const PALETTE: Record<string, string> = {
  R: "#c8102e",
  W: "#f4f4f0",
  S: "#f2c29b",
  K: "#1b1b1b",
  N: "#e2777a",
  P: "#f3e3b5",
  l: "#9c8a5a",
  G: "#e0b25a",
  B: "#6b3f1d",
  T: "#e0b25a",
};

function draw(canvas: HTMLCanvasElement, penOn: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  SPRITE.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === "." || (ch === "T" && !penOn)) return;
      ctx.fillStyle = PALETTE[ch] ?? "transparent";
      ctx.fillRect(x, y, 1, 1);
    }),
  );
}

const LINE = "Ho ho ho! Checking the list twice...";

export function Santa({ reducedMotion }: { reducedMotion: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [typed, setTyped] = useState(reducedMotion ? LINE : "");

  useEffect(() => {
    const canvas = ref.current!;
    draw(canvas, true);
    if (reducedMotion) return; // static frame
    let on = true;
    const blink = window.setInterval(() => {
      on = !on;
      draw(canvas, on);
    }, 400);
    return () => window.clearInterval(blink);
  }, [reducedMotion]);

  useEffect(() => {
    if (reducedMotion) return;
    let i = 0;
    const t = window.setInterval(() => {
      i++;
      setTyped(LINE.slice(0, i));
      if (i >= LINE.length) window.clearInterval(t);
    }, 70);
    return () => window.clearInterval(t);
  }, [reducedMotion]);

  return (
    <div className="santa-screen" role="status" aria-live="polite" aria-label="Checking the list twice">
      <canvas ref={ref} width={SPRITE[0]!.length} height={SPRITE.length} className="santa-sprite" aria-hidden="true" />
      <p className="santa-text" aria-hidden="true">
        {typed}
        <span className="caret">&nbsp;</span>
      </p>
    </div>
  );
}
