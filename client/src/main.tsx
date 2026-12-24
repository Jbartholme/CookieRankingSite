import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Print } from "./components/Print";
import { Trophies } from "./components/Trophies";
import { Votes } from "./components/Votes";
import { Eggs } from "./components/Eggs";
import { SiteMenu } from "./components/SiteMenu";
import { Secrets } from "./components/Secrets";
import { Fmk } from "./fmk/Fmk";
import { FmkResults } from "./fmk/FmkResults";
import "./styles.css";

// /print is the printable QR page (no music). /votes is the "who voted for what" page,
// /achievements the "who unlocked what" page, /secrets the hidden guide to the Easter eggs.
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

// /FMK and /FMK/results are secret: nothing links to them. Case does not matter.
const route = location.pathname.replace(/\/$/, "");
const secretRoute = route.toLowerCase();
const isPrint = route === "/print";
document.documentElement.classList.toggle("printing", isPrint);

const isFmk = secretRoute === "/fmk" || secretRoute === "/fmk/results";
const page = secretRoute === "/fmk" ? <Fmk /> : secretRoute === "/fmk/results" ? <FmkResults /> : isPrint ? <Print /> : route === "/votes" ? <Votes /> : route === "/achievements" ? <Trophies /> : route === "/secrets" ? <Secrets /> : <App />;
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {page}
    {!isPrint && !isFmk && <Eggs />}
    {!isPrint && !isFmk && <SiteMenu />}
  </StrictMode>,
);
