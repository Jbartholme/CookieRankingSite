import { useEffect, useRef } from "react";

// Full-screen snow burst after a successful submit (about 2.5 seconds). Skipped with reduced motion.
export function Snow({ onDone, durationMs = 2500 }: { onDone: () => void; durationMs?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx?.scale(dpr, dpr);
    const flakes = Array.from({ length: Math.round(Math.min(220, (w * h) / 2500)) }, () => ({
      x: Math.random() * w,
      y: Math.random() * -h,
      r: 1.5 + Math.random() * 3.5,
      vy: 90 + Math.random() * 160,
      drift: Math.random() * Math.PI * 2,
    }));
    // White flakes vanish on the light page background, so in light mode each flake gets a soft
    // evergreen outline. It still reads as white snow on the dark green band.
    const light = !window.matchMedia("(prefers-color-scheme: dark)").matches;
    const start = performance.now();
    let last = start;
    let raf = 0;
    const frame = (t: number) => {
      const dt = (t - last) / 1000;
      last = t;
      const elapsed = t - start;
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      // Fade out over the last half second.
      const alpha = Math.min(1, Math.max(0, (durationMs - elapsed) / 500));
      ctx.fillStyle = `rgba(255,255,255,${0.95 * alpha})`;
      ctx.strokeStyle = `rgba(29,74,57,${0.55 * alpha})`;
      ctx.lineWidth = 1.25;
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.drift += dt * 2;
        f.x += Math.sin(f.drift) * 0.6;
        if (f.y > h + 10) f.y = -10;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
        if (light) ctx.stroke();
      }
      if (elapsed < durationMs) raf = requestAnimationFrame(frame);
      else onDone();
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [onDone, durationMs]);
  return <canvas ref={ref} className="snow" aria-hidden="true" />;
}
