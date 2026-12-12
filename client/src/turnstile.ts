// Invisible Turnstile check, run on Send. Tokens are single-use, so every submit gets a fresh one.

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  execute(id: string): void;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;

function loadScript(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing")));
    s.onerror = () => {
      loading = null;
      reject(new Error("turnstile failed to load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export async function getTurnstileToken(siteKey: string): Promise<string> {
  const ts = await loadScript();
  let host = document.getElementById("turnstile-host");
  if (!host) {
    host = document.createElement("div");
    host.id = "turnstile-host";
    host.className = "turnstile-host";
    document.body.appendChild(host);
  }
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("turnstile timeout")), 30000);
    const id = ts.render(host!, {
      sitekey: siteKey,
      execution: "execute",
      appearance: "interaction-only",
      callback: (token: string) => {
        clearTimeout(timer);
        resolve(token);
        setTimeout(() => ts.remove(id), 0);
      },
      "error-callback": () => {
        clearTimeout(timer);
        reject(new Error("turnstile error"));
        setTimeout(() => ts.remove(id), 0);
      },
    });
    ts.execute(id);
  });
}
