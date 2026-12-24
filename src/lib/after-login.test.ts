import { describe, expect, it } from "vitest";
import { afterLogin } from "./after-login";

describe("afterLogin", () => {
  it("volta para a tela da interface nova", () => {
    expect(afterLogin("/new")).toBe("/new");
    expect(afterLogin("/new/analises/categorias")).toBe("/new/analises/categorias");
  });
  it("ignora qualquer outro destino", () => {
    for (const next of [null, "", "/transactions", "/newer", "//evil.test", "https://evil.test", "/new//evil.test?x=1", "/new/../dashboard"]) {
      expect(afterLogin(next)).toBe("/dashboard");
    }
  });
});
