// Turns a cookie photo into a 32x32 "8-bit" sprite: shrunk, then each color squeezed to 4 levels.
// Photos come from our own /img route, so the canvas is never tainted. If anything fails we draw a plain pixel cookie.

export const SPRITE = 32;
const cache = new Map<string, Promise<HTMLCanvasElement>>();

function plainCookie(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = SPRITE;
  const g = c.getContext("2d")!;
  g.fillStyle = "#c98a3c";
  for (let y = 0; y < SPRITE; y++) for (let x = 0; x < SPRITE; x++) if ((x - 15.5) ** 2 + (y - 15.5) ** 2 < 14 ** 2) g.fillRect(x, y, 1, 1);
  g.fillStyle = "#5a3318";
  for (const [x, y] of [[10, 10], [19, 9], [14, 17], [22, 18], [9, 21], [17, 24], [24, 13]] as const) g.fillRect(x, y, 3, 3);
  return c;
}

function build(url: string | null): Promise<HTMLCanvasElement> {
  if (!url) return Promise.resolve(plainCookie());
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const big = document.createElement("canvas");
        big.width = big.height = SPRITE * 2;
        const gb = big.getContext("2d")!;
        const s = Math.min(big.width / img.width, big.height / img.height);
        gb.drawImage(img, (big.width - img.width * s) / 2, (big.height - img.height * s) / 2, img.width * s, img.height * s);
        const c = document.createElement("canvas");
        c.width = c.height = SPRITE;
        const g = c.getContext("2d")!;
        g.drawImage(big, 0, 0, SPRITE, SPRITE);
        const data = g.getImageData(0, 0, SPRITE, SPRITE);
        const d = data.data;
        for (let i = 0; i < d.length; i += 4) {
          d[i + 3] = d[i + 3]! > 100 ? 255 : 0; // crisp edges, no soft fade
          for (let k = 0; k < 3; k++) d[i + k] = Math.round(d[i + k]! / 85) * 85;
        }
        g.putImageData(data, 0, 0);
        resolve(c);
      } catch {
        resolve(plainCookie());
      }
    };
    img.onerror = () => resolve(plainCookie());
    img.src = url;
  });
}

export function loadSprite(url: string | null): Promise<HTMLCanvasElement> {
  const key = url ?? "";
  let p = cache.get(key);
  if (!p) {
    p = build(url);
    cache.set(key, p);
  }
  return p;
}
