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

if ((isShotCardView || isCompanionView) && typeof document !== "undefined") {
  document.body.classList.remove("overflow-hidden", "h-screen", "w-screen", "select-none");
  document.documentElement.style.overflowY = "auto";
  document.documentElement.style.height = "auto";
  document.body.style.overflowY = "auto";
  document.body.style.overflowX = "hidden";
  document.body.style.height = "auto";
  document.body.style.minHeight = "100dvh";
  document.body.style.touchAction = "pan-y";
  if (rootElement) {
    rootElement.classList.remove("h-full");
    rootElement.style.height = "auto";
    rootElement.style.minHeight = "100dvh";
  }
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error || "Unexpected render error"),
    };
  }

  componentDidCatch(error: unknown) {
    console.error("[PantaRhei] Uncaught render error:", error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        data-keep-dark="true"
        style={{
          minHeight: "100vh",
          width: "100vw",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#0b0c0e",
          color: "#f1f3f7",
          padding: "24px",
          fontFamily: "system-ui, -apple-system, sans-serif",
          textAlign: "center",
          gap: "12px",
        }}
      >
        <div style={{ fontSize: "18px", fontWeight: 700, color: "#fbbf24" }}>
          PantaRhei Display Recovery
        </div>
        <div style={{ fontSize: "13px", color: "#94a3b8", maxWidth: "460px" }}>
          {this.state.message || "The interface hit an unexpected rendering issue."}
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            marginTop: "8px",
            padding: "10px 20px",
            borderRadius: "12px",
            border: "1px solid #f59e0b",
            backgroundColor: "#f59e0b",
            color: "#0b0c0e",
            fontWeight: 700,
            fontSize: "13px",
            cursor: "pointer",
          }}
        >
          Reload PantaRhei
        </button>
      </div>
    );
  }
}

if (rootElement) {
  if (isShotCardView) {
    import("./components/MobileShotCardView.tsx").then(({ MobileShotCardView }) => {
      ReactDOM.createRoot(rootElement).render(
        <React.StrictMode>
          <AppErrorBoundary>
            <MobileShotCardView />
          </AppErrorBoundary>
        </React.StrictMode>
      );
    });
  } else if (isCompanionView) {
    import("./components/MobileCompanionView.tsx").then(({ MobileCompanionView }) => {
      ReactDOM.createRoot(rootElement).render(
        <React.StrictMode>
          <AppErrorBoundary>
            <MobileCompanionView />
          </AppErrorBoundary>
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
            <AppErrorBoundary>
              <App />
            </AppErrorBoundary>
          </React.StrictMode>
        );
      }
    );
  }
}
