import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  // Public builds must work independently of the developer's environment.
  envPrefix: [],
  esbuild: { drop: ["console"] },
  server: { host: "localhost", port: 5173 },
  build: { target: "esnext" },
});
