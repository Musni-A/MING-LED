import { createRoot } from "react-dom/client";
import App from "./App";
import "./App.css";
import { androidApp, installedApp } from "./mobile";

if (installedApp) document.documentElement.classList.add("ming-installed");
if (import.meta.env.PROD && !androidApp && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      console.warn("The offline connection page is unavailable.");
    });
  });
}

createRoot(document.getElementById("root")).render(<App />);
