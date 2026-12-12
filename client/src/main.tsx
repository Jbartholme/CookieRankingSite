import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Print } from "./components/Print";
import "./styles.css";

// /print is the printable QR page (no music). Everything else is the one-page voting app.
const isPrint = location.pathname.replace(/\/$/, "") === "/print";
document.documentElement.classList.toggle("printing", isPrint);

createRoot(document.getElementById("root")!).render(<StrictMode>{isPrint ? <Print /> : <App />}</StrictMode>);
