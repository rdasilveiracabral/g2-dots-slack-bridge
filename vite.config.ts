import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  esbuild: { drop: ["console"] },
  server: { host: "localhost", port: 5173 },
  build: { target: "esnext" },
});
