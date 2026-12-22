import "./polyfills.ts";
import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { applyDemoQueryIfRequested } from "./utils/demoSeed.ts";

applyDemoQueryIfRequested();

const rootElement = document.getElementById("root");
const viewParam =
  typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("view")
    : null;
const isShotCardView = viewParam === "shot-card";
const isCompanionView = viewParam === "companion";

if (rootElement) {
  if (isShotCardView) {
    import("./components/MobileShotCardView.tsx").then(({ MobileShotCardView }) => {
      ReactDOM.createRoot(rootElement).render(
        <React.StrictMode>
          <MobileShotCardView />
        </React.StrictMode>
      );
    });
  } else if (isCompanionView) {
    import("./components/MobileCompanionView.tsx").then(({ MobileCompanionView }) => {
      ReactDOM.createRoot(rootElement).render(
        <React.StrictMode>
          <MobileCompanionView />
        </React.StrictMode>
      );
    });
  } else {
    Promise.all([import("./App.tsx"), import("./services/decaidConnection.ts")]).then(
      ([{ App }, { decaid }]) => {
        if (typeof window !== "undefined") {
          (window as any).decaid = decaid;
        }
        ReactDOM.createRoot(rootElement).render(
          <React.StrictMode>
            <App />
          </React.StrictMode>
        );
      }
    );
  }
}
