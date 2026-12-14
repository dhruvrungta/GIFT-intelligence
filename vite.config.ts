import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// `npm run build` emits a static site (dist/) for any CDN or web server.
// `npm run build:single` inlines everything into one HTML file for hosts that take a single document.
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [react(), ...(mode === "single" ? [viteSingleFile()] : [])],
  build: { outDir: mode === "single" ? "dist-single" : "dist", sourcemap: mode !== "single", chunkSizeWarningLimit: 3000 },
  test: { globals: true, environment: "node" },
}));
