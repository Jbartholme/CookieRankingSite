import { useEffect, useRef, useState } from "react";
import { load, save } from "../storage";

// Hidden mini game (the tiny cookie in the footer): cookies fall, slide the plate to catch them.
// Golden cookies are worth 5. Catch a lump of coal or drop 3 cookies and it's over.
// Mouse, finger (drag anywhere) or arrow keys. Best score stays on this device.

const BEST = "cookieVote.catchBest";
type Kind = "cookie" | "gold" | "coal";
interface Drop {
  x: number;
  y: number;
  vy: number;
  r: number;
  kind: Kind;
  spin: number;
}

export function CookieCatch({ onClose }: { onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"ready" | "playing" | "over">("ready");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => load<number>(BEST, 0));
  const [round, setRound] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.documentElement.classList.add("no-scroll");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("no-scroll");
    };
  }, [onClose]);

  useEffect(() => {
    if (state !== "playing") return;
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0;
    let H = 0;
    const resize = () => {
      const r = c.getBoundingClientRect();
      W = r.width;
      H = r.height;
      c.width = W * dpr;
      c.height = H * dpr;
    };
    resize();
    window.addEventListener("resize", resize);

    let plateX = W / 2;
    let target = W / 2;
    const keys = { left: false, right: false };
    const plateW = () => Math.max(70, Math.min(120, W * 0.22));
    const drops: Drop[] = [];
    let pts = 0;
    let lives = 3;
    let t = 0;
    let nextDrop = 0;
    let last = performance.now();
    let raf = 0;
    let crumbs: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = [];

    const point = (clientX: number) => {
      const r = c.getBoundingClientRect();
      target = clientX - r.left;
    };
    const onPointer = (e: PointerEvent) => point(e.clientX);
    const onKey = (e: KeyboardEvent, down: boolean) => {
      if (e.key === "ArrowLeft" || e.key === "a") keys.left = down;
      if (e.key === "ArrowRight" || e.key === "d") keys.right = down;
    };
    const kd = (e: KeyboardEvent) => onKey(e, true);
    const ku = (e: KeyboardEvent) => onKey(e, false);
    c.addEventListener("pointermove", onPointer);
    c.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", kd);
    document.addEventListener("keyup", ku);

    const burst = (x: number, y: number, color: string) => {
      for (let i = 0; i < 10; i++) crumbs.push({ x, y, vx: (Math.random() - 0.5) * 4, vy: -Math.random() * 3, life: 1, color });
    };

    const drawCookie = (d: Drop) => {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.spin);
      if (d.kind === "coal") {
        ctx.fillStyle = "#222";
        ctx.beginPath();
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          const rr = d.r * (0.8 + ((i * 37) % 5) / 20);
          ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#555";
        ctx.fillRect(-d.r * 0.3, -d.r * 0.4, d.r * 0.3, d.r * 0.2);
      } else {
        ctx.fillStyle = d.kind === "gold" ? "#f4c430" : "#d99a4e";
        ctx.strokeStyle = d.kind === "gold" ? "#b8860b" : "#b06d2a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = d.kind === "gold" ? "#fff6c8" : "#4e2c16";
        for (const [cx, cy, cr] of [
          [-0.35, -0.3, 0.16],
          [0.3, -0.15, 0.14],
          [-0.1, 0.35, 0.15],
          [0.35, 0.35, 0.11],
        ] as const) {
          ctx.beginPath();
          ctx.arc(cx * d.r, cy * d.r, cr * d.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      const speedUp = 1 + Math.min(1.6, t / 45);
      // Plate follows the finger, or slides with the arrow keys.
      if (keys.left) target -= 520 * dt;
      if (keys.right) target += 520 * dt;
      const pw = plateW();
      target = Math.max(pw / 2, Math.min(W - pw / 2, target));
      plateX += (target - plateX) * Math.min(1, dt * 18);
      const plateY = H - 46;

      nextDrop -= dt;
      if (nextDrop <= 0) {
        const roll = Math.random();
        const kind: Kind = roll < 0.07 ? "gold" : roll < 0.07 + Math.min(0.22, 0.08 + t / 300) ? "coal" : "cookie";
        const r = kind === "coal" ? 15 : 18;
        drops.push({ x: r + Math.random() * (W - 2 * r), y: -r, vy: (120 + Math.random() * 60) * speedUp, r, kind, spin: Math.random() * 6 });
        nextDrop = Math.max(0.32, 0.95 - t / 80) * (0.7 + Math.random() * 0.6);
      }

      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i]!;
        d.y += d.vy * dt;
        d.spin += dt * 2;
        const onPlate = d.y + d.r >= plateY && d.y - d.r <= plateY + 14 && Math.abs(d.x - plateX) < pw / 2 + d.r * 0.4;
        if (onPlate) {
          drops.splice(i, 1);
          if (d.kind === "coal") {
            lives--;
            burst(d.x, plateY, "#333");
          } else {
            pts += d.kind === "gold" ? 5 : 1;
            burst(d.x, plateY, d.kind === "gold" ? "#f4c430" : "#d99a4e");
          }
        } else if (d.y - d.r > H) {
          drops.splice(i, 1);
          if (d.kind !== "coal") lives--;
        }
      }
      crumbs = crumbs.filter((p) => (p.life -= dt * 1.5) > 0);
      for (const p of crumbs) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.25;
      }

      // Draw.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#0b1d3a");
      sky.addColorStop(1, "#1f3f6b");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      for (let i = 0; i < 40; i++) {
        const sx = (i * 97.3) % W;
        const sy = ((i * 53.1 + t * (12 + (i % 5) * 6)) % H + H) % H;
        ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.fillStyle = "#f4f4f0";
      ctx.fillRect(0, H - 18, W, 18);
      drops.forEach(drawCookie);
      for (const p of crumbs) {
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, 3, 3);
      }
      ctx.globalAlpha = 1;
      // The plate: a white platter with a red rim.
      ctx.fillStyle = "#c8102e";
      ctx.beginPath();
      ctx.ellipse(plateX, plateY + 6, pw / 2, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(plateX, plateY + 4, pw / 2 - 6, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      // Score and lives.
      ctx.fillStyle = "#fff";
      ctx.font = "bold 18px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`🍪 ${pts}`, 12, 28);
      ctx.textAlign = "right";
      ctx.fillText("❤️".repeat(Math.max(0, lives)), W - 12, 28);

      if (lives <= 0) {
        setScore(pts);
        setBest((b) => {
          const nb = Math.max(b, pts);
          if (nb !== b) save(BEST, nb);
          return nb;
        });
        setState("over");
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const onHide = () => document.hidden && (last = performance.now());
    document.addEventListener("visibilitychange", onHide);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      c.removeEventListener("pointermove", onPointer);
      c.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", kd);
      document.removeEventListener("keyup", ku);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [state, round]);

  const start = () => {
    setScore(0);
    setRound((r) => r + 1);
    setState("playing");
  };

  return (
    <div className="catch-overlay" role="dialog" aria-modal="true" aria-label="Cookie catch">
      <div className="catch-frame">
        <canvas ref={canvas} className="catch-canvas" />
        {state !== "playing" && (
          <div className="catch-card">
            <h2>{state === "over" ? "Plate's full!" : "Cookie Catch"}</h2>
            {state === "over" ? (
              <p>
                You caught <strong>{score}</strong>. {score > 0 && score >= best ? "New best!" : `Best: ${best}`}
              </p>
            ) : (
              <p>
                Slide the plate to catch the cookies. Golden ones are worth 5. Dodge the coal. Drop 3 cookies and it&rsquo;s over.
                {best > 0 && (
                  <>
                    <br />
                    Your best: <strong>{best}</strong>
                  </>
                )}
              </p>
            )}
            <button type="button" className="btn" onClick={start}>
              {state === "over" ? "Play again" : "Start"}
            </button>
          </div>
        )}
        <button type="button" className="catch-close" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
