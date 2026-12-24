import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: [
      "src/lib/housing/**/*.test.ts",
      "src/lib/dates.test.ts",
      "src/lib/pluggy/**/*.test.ts",
      "src/lib/transactions/**/*.test.ts",
    ],
  },
})
