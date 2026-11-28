// Vite: the dev server and bundler for the React app.
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // MapLibre loads its web worker from a file next to itself (maplibre-gl-worker.mjs).
  // Vite's dev pre-bundling would move the library and break that path, so skip it.
  optimizeDeps: { exclude: ["maplibre-gl"] },
  server: {
    host: true, // listen on all interfaces, so Docker can expose the port
    port: 5173,
    // The browser only ever talks to this server. /api/... is forwarded to FastAPI,
    // so there is no CORS setup and no external API is called from the browser.
    proxy: {
      "/api": {
        target: process.env.API_TARGET ?? "http://localhost:8000",
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
    // Docker on Windows doesn't pass file-change events into the container; poll instead.
    watch: process.env.VITE_POLLING ? { usePolling: true, interval: 500 } : undefined,
  },
});
