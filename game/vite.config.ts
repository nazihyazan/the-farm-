import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" so the built index.html loads correctly from Electron's file:// URL.
export default defineConfig({
  plugins: [react()],
  base: "./",
  // The live preview host is allowed for the dev server only; the build ignores this.
  server: { host: "0.0.0.0", allowedHosts: true },
  build: { outDir: "dist", emptyOutDir: true },
});
