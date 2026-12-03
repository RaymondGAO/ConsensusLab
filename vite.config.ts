import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// ConsensusLab build config.
// The simulation engine (src/engine) is pure TypeScript and runs in both
// Node (tests via node:test + tsx, bench.ts) and the browser (dev server /
// GitHub Pages build). Tests are intentionally tool-free: node's built-in
// test runner needs no native modules and works on every machine.
export default defineConfig({
  plugins: [react()],
  base: "./", // relative paths so the build works on GitHub Pages sub-paths
  build: {
    outDir: "dist",
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          react: ["react", "react-dom"],
          gsap: ["gsap", "gsap/ScrollTrigger"],
        },
      },
    },
  },
});
