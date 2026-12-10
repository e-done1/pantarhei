import "./polyfills.ts";
import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";

const rootElement = document.getElementById("root");
const isShotCardView =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("view") === "shot-card";

if (rootElement) {
  if (isShotCardView) {
    import("./components/MobileShotCardView.tsx").then(({ MobileShotCardView }) => {
      ReactDOM.createRoot(rootElement).render(
        <React.StrictMode>
          <MobileShotCardView />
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
