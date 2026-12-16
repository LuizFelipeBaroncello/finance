import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    // src/lib/pluggy/map.test.ts usa node:test (rode com `node --test`), fica fora do Vitest.
    include: ["src/lib/housing/**/*.test.ts"],
  },
})
