import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // The demo is served from https://<user>.github.io/<repo>/, so use relative URLs.
  ...(mode === "demo" ? { base: "./", publicDir: "demo-public" } : {}),
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
}));
