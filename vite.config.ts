import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { resolveAppVersion, syncManifestFiles } from "./scripts/sync-version.mjs";

const gatewayHost = process.env.GATEWAY_HOST || "localhost:8080";
const appVersion = resolveAppVersion();

function syncSkinManifestVersionPlugin(version: string): Plugin {
  return {
    name: "sync-skin-manifest-version",
    closeBundle() {
      syncManifestFiles(version);
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), syncSkinManifestVersionPlugin(appVersion)],
  base: "./",
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  build: {
    target: ["chrome69", "es2018"],
    outDir: "dist",
    assetsDir: "assets",
    sourcemap: false,
  },
  server: {
    host: "0.0.0.0", // Listen on all network interfaces so LAN devices/tablets can connect
    port: 3000,
    proxy: {
      "/api": {
        target: `http://${gatewayHost}`,
        changeOrigin: true,
      },
      "/ws": {
        target: `ws://${gatewayHost}`,
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
