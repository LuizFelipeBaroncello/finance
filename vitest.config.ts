import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // O Next resolve "server-only" no build; fora dele o pacote não existe.
      "server-only": fileURLToPath(new URL("./src/test/empty.ts", import.meta.url)),
    },
  },
  test: {
    include: [
      "src/app/api/**/*.test.ts",
      "src/app/new/**/*.test.ts",
      "src/lib/car/**/*.test.ts",
      "src/lib/housing/**/*.test.ts",
      "src/lib/after-login.test.ts",
      "src/lib/dates.test.ts",
      "src/lib/pluggy/**/*.test.ts",
      "src/lib/push/**/*.test.ts",
      "src/lib/transactions/**/*.test.ts",
    ],
  },
})
