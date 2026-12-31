import { useEffect, useRef, useState } from "react";
import type { ResultsDto } from "../../src/shared/types";
import { api } from "./api";

// Live results: a WebSocket to /api/live, with a polling fallback.
// If the socket can't open, closes, or is silent for 30 s, poll /api/results every 5 s and
// retry the socket with exponential backoff (capped at 60 s). Polling stops while the socket is healthy.
// Payloads carry a version; anything older than what we hold is ignored.

const POLL_MS = 5000;
const SILENCE_MS = 30000;
const PING_MS = 20000;
const MAX_BACKOFF = 60000;

export function useLiveResults(initial: ResultsDto | null) {
  const [results, setResults] = useState<ResultsDto | null>(initial);
  const [mode, setMode] = useState<"live" | "polling">("polling");
  const versionRef = useRef(initial?.version ?? -1);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let poll: number | null = null;
    let retry: number | null = null;
    let ping: number | null = null;
    let silence: number | null = null;
    let backoff = 1000;
    let stopped = false;

    const apply = (r: ResultsDto) => {
      if (r.version < versionRef.current) return;
      versionRef.current = r.version;
      setResults(r);
    };
    // A tab nobody is looking at doesn't need fresh numbers; it catches up on the next tick once shown.
    const fetchOnce = () => (document.hidden ? undefined : api.results().then(apply).catch(() => undefined));
    const startPolling = () => {
      setMode("polling");
      if (poll !== null) return;
      void fetchOnce();
      poll = window.setInterval(fetchOnce, POLL_MS);
    };
    const stopPolling = () => {
      if (poll !== null) window.clearInterval(poll);
      poll = null;
    };
    const armSilence = () => {
      if (silence !== null) window.clearTimeout(silence);
      silence = window.setTimeout(() => ws?.close(), SILENCE_MS);
    };
    const scheduleReconnect = () => {
      if (stopped || retry !== null) return;
      retry = window.setTimeout(() => {
        retry = null;
        connect();
      }, backoff);
      backoff = Math.min(backoff * 2, MAX_BACKOFF);
    };
    const connect = () => {
      if (stopped) return;
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      try {
        ws = new WebSocket(`${proto}//${location.host}/api/live`);
      } catch {
        startPolling();
        scheduleReconnect();
        return;
      }
      ws.onopen = () => {
        backoff = 1000;
        stopPolling();
        setMode("live");
        armSilence();
        ping = window.setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send("ping"), PING_MS);
      };
      ws.onmessage = (e) => {
        armSilence();
        if (e.data === "pong") return;
        try {
          const msg = JSON.parse(String(e.data)) as { type: string; results: ResultsDto };
          if (msg.type === "results") apply(msg.results);
        } catch {
          // ignore junk
        }
      };
      ws.onclose = () => {
        if (ping !== null) window.clearInterval(ping);
        if (silence !== null) window.clearTimeout(silence);
        ping = silence = null;
        ws = null;
        if (stopped) return;
        startPolling();
        scheduleReconnect();
      };
      ws.onerror = () => ws?.close();
    };

    startPolling();
    connect();
    return () => {
      stopped = true;
      stopPolling();
      if (retry !== null) window.clearTimeout(retry);
      if (ping !== null) window.clearInterval(ping);
      if (silence !== null) window.clearTimeout(silence);
      ws?.close();
    };
  }, []);

  return { results, mode };
}
