import { useEffect, useState } from "react";
import type { ContestDto } from "../../../src/shared/types";
import { api } from "../api";
import { pacificDateTime } from "../time";

// Printable QR page (/print). One US Letter page, black on white, no header band, no music.
// The QR code is drawn by our own Worker at /api/qr.svg from the PUBLIC_URL setting.
export function Print() {
  const [contest, setContest] = useState<ContestDto | null>(null);
  useEffect(() => {
    api.contest().then(setContest, () => undefined);
  }, []);
  const url = contest?.publicUrl ?? "";
  return (
    <main className="print-page">
      <h1>{contest?.title ?? "The Reed Christmas Cookie Thing"}</h1>
      <img className="qr" src="/api/qr.svg" alt={`QR code for ${url}`} />
      <p className="print-url">{url.replace(/^https?:\/\//, "")}</p>
      <ol className="print-steps">
        <li>Scan the code with your phone camera.</li>
        <li>Pick your favorites (and your least favorites).</li>
        <li>Press Send.</li>
      </ol>
      {contest && <p className="print-close">Voting closes {pacificDateTime(contest.closesAt)}.</p>}
      <button type="button" className="btn no-print" onClick={() => window.print()}>
        Print this page
      </button>
    </main>
  );
}
