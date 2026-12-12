import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Print } from "./components/Print";
import { Votes } from "./components/Votes";
import "./styles.css";

// /print is the printable QR page (no music). /votes is the "who voted for what" page.
// Everything else is the one-page voting app.
const route = location.pathname.replace(/\/$/, "");
const isPrint = route === "/print";
document.documentElement.classList.toggle("printing", isPrint);

createRoot(document.getElementById("root")!).render(<StrictMode>{isPrint ? <Print /> : route === "/votes" ? <Votes /> : <App />}</StrictMode>);
