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
    // src/lib/pluggy/map.test.ts usa node:test (rode com `node --test`), fica fora do Vitest.
    include: ["src/lib/housing/**/*.test.ts", "src/lib/pluggy/**/*.test.ts", "src/app/api/**/*.test.ts"],
    exclude: ["src/lib/pluggy/map.test.ts"],
  },
})
