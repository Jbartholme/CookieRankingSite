import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Print } from "./components/Print";
import { Trophies } from "./components/Trophies";
import { Votes } from "./components/Votes";
import "./styles.css";

// /print is the printable QR page (no music). /votes is the "who voted for what" page,
// /achievements the "who unlocked what" page.
// Everything else is the one-page voting app.
// /reset (handled by the Worker) clears this device's cookies and lands here with ?fresh=1.
// Finish the job: drop everything this site saved in the browser, then tidy the address bar.
if (new URLSearchParams(location.search).has("fresh")) {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("cookieVote.")) localStorage.removeItem(k);
  } catch {
    // storage blocked: nothing saved to clear
  }
  history.replaceState(null, "", "/");
}

const route = location.pathname.replace(/\/$/, "");
const isPrint = route === "/print";
document.documentElement.classList.toggle("printing", isPrint);

createRoot(document.getElementById("root")!).render(<StrictMode>{isPrint ? <Print /> : route === "/votes" ? <Votes /> : route === "/achievements" ? <Trophies /> : <App />}</StrictMode>);
