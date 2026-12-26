import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import ConnectionStatus from "./features/network/ConnectionStatus";
import { LanguageProvider } from "./features/language/LanguageProvider";
import { ThemeProvider } from "./features/theme/ThemeProvider";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider>
      <LanguageProvider>
        <App />
        <ConnectionStatus />
      </LanguageProvider>
    </ThemeProvider>
  </React.StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/service-worker.js").catch((error: unknown) => {
      console.error("Service worker registration failed:", error);
    });
  });
}
