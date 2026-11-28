import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Only what is necessary: the "@/" alias from tsconfig (components import through it) and
// where to look for tests. Everything else is the vitest default (node environment).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}", "party/**/*.test.ts"],
  },
});
