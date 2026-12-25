import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" so the built index.html loads correctly from Electron's file:// URL.
export default defineConfig({
  plugins: [react()],
  base: "./",
  build: { outDir: "dist", emptyOutDir: true },
});
