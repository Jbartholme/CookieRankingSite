import { useState } from "react";
import { api, ApiError } from "../api";
import { Dialog } from "./Dialog";

/** "I already voted": see results by name (read-only), or paste a personal link to edit. */
export function AlreadyVoted({ onClose, onViewer, onClaimed }: { onClose: () => void; onViewer: () => void; onClaimed: () => void }) {
  const [name, setName] = useState("");
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="I already voted" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api.lookup(name);
            onViewer();
          });
        }}
      >
        <label htmlFor="lookup-name">See the results: enter the name you voted under</label>
        <div className="row">
          <input id="lookup-name" type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          <button type="submit" className="btn" disabled={busy || name.trim().length < 2}>
            See results
          </button>
        </div>
      </form>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const token = (link.trim().match(/\/b\/([A-Za-z0-9_-]+)/)?.[1] ?? link.trim()).replace(/[^A-Za-z0-9_-]/g, "");
          void run(async () => {
            await api.claim(token);
            onClaimed();
          });
        }}
      >
        <label htmlFor="claim-link">Change your votes: paste your personal link</label>
        <div className="row">
          <input id="claim-link" type="text" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…/b/…" />
          <button type="submit" className="btn" disabled={busy || link.trim().length < 10}>
            Open my ballot
          </button>
        </div>
      </form>
      {msg && (
        <p className="hint error" role="alert">
          {msg}
        </p>
      )}
    </Dialog>
  );
}
