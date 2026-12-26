import { describe, expect, it } from "vitest";
import { baselineOf } from "./baseline";
import type { Period } from "./periods";
import type { Tx } from "./types";

const december: Period = { unit: "month", year: 2026, index: 12 };
let id = 0;
const tx = (date: string, amount: number, categoryId = 1, type: Tx["type"] = "debit"): Tx => ({
  id: ++id, accountId: 1, date, description: "", amount, signed: amount, type, categoryIds: [categoryId],
});
const month = (m: number, year = 2026) => `${year}-${String(m).padStart(2, "0")}`;
/** Onze meses de 2026 com R$ 600 no dia 5 e R$ 400 no dia 20. */
const usual = () =>
  Array.from({ length: 11 }, (_, i) => [tx(`${month(i + 1)}-05`, 600), tx(`${month(i + 1)}-20`, 400, 2)]).flat();

describe("média dos últimos 12 meses", () => {
  it("acumula a média dia a dia e não conta o próprio mês", () => {
    const base = baselineOf([...usual(), tx("2026-12-01", 9999)], december)!;
    expect(base.months).toBe(11);
    expect(base.curve[3]).toBe(0);
    expect(base.curve[4]).toBe(600);
    expect(base.curve[30]).toBe(1000);
    expect(base.total).toBe(1000);
  });

  it("tira o gasto atípico, mas mantém o resto daquele mês", () => {
    const car = tx("2026-09-10", 40000, 3);
    const base = baselineOf([...usual(), car], december)!;
    expect(base.outliers).toEqual([car]);
    expect(base.months).toBe(11);
    expect(base.total).toBe(1000);
  });

  it("gasto alto que se repete é rotina", () => {
    const base = baselineOf(usual(), december)!;
    // R$ 600 é 60% do mês, mas acontece em todos.
    expect(base.outliers).toEqual([]);
  });

  it("deixa de fora o mês quase sem dados e o que gastou demais em muitas compras", () => {
    const party = Array.from({ length: 20 }, (_, i) => tx(`2026-08-${String(i + 1).padStart(2, "0")}`, 150, 4));
    const base = baselineOf([...usual(), ...party, tx("2025-12-30", 20)], december)!;
    expect(base.skipped.map((s) => [s.month.year, s.month.index])).toEqual([[2025, 12], [2026, 8]]);
    expect(base.total).toBe(1000);
  });

  it("entradas e transferências não contam; sem histórico devolve null", () => {
    expect(baselineOf([tx("2026-10-01", 50, 1, "credit"), tx("2026-10-01", 50, 1, "transfer")], december)).toBeNull();
  });
});
