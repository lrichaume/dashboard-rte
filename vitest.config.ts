// Unit tests (Vitest): pure code of the backend and of the shared state, run in Node. No LLM, no Electron.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
