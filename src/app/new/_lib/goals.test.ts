import { describe, expect, it } from "vitest";
import { elapsedShare, goalProgress, goalsFor, type PeriodGoal } from "./goals";
import type { Category, Tx } from "./types";

const goal = (p: Partial<PeriodGoal>): PeriodGoal => ({
  id: 1,
  macroId: 1,
  categoryId: null,
  unit: "quarter",
  year: null,
  index: null,
  kind: "cap",
  amount: 100,
  ...p,
});
const t4 = { unit: "quarter", year: 2026, index: 4 } as const;

describe("goalsFor", () => {
  it("a meta do período substitui a que se repete, em qualquer ordem", () => {
    const template = goal({ id: 1 });
    const only = goal({ id: 2, year: 2026, index: 4, amount: 50 });
    expect(goalsFor([template, only], t4).map((g) => g.id)).toEqual([2]);
    expect(goalsFor([only, template], t4).map((g) => g.id)).toEqual([2]);
    expect(goalsFor([only, template], { ...t4, index: 3 }).map((g) => g.id)).toEqual([1]);
  });
  it("teto e alvo do mesmo item convivem; outras unidades ficam de fora", () => {
    const list = [goal({ id: 1 }), goal({ id: 2, kind: "target" }), goal({ id: 3, unit: "year" })];
    expect(goalsFor(list, t4).map((g) => g.id)).toEqual([1, 2]);
  });
});

describe("goalProgress", () => {
  const categories: Category[] = [
    { id: 10, name: "Viagem", type: "debit", macroId: 1, parentId: null },
    { id: 11, name: "Bar", type: "debit", macroId: 1, parentId: null },
    { id: 12, name: "Salário", type: "credit", macroId: null, parentId: null },
  ];
  const base = { id: 1, accountId: 1, date: "2026-11-01", description: "" };
  const txs: Tx[] = [
    { ...base, amount: 40, signed: 40, type: "debit", categoryIds: [10] },
    { ...base, amount: 20, signed: 20, type: "debit", categoryIds: [11] },
    { ...base, amount: 900, signed: 900, type: "credit", categoryIds: [12] },
  ];
  it("soma macro, categoria e receita", () => {
    const [macro, cat, income] = goalProgress(
      [
        goal({ macroId: 1 }),
        goal({ macroId: null, categoryId: 11, amount: 10 }),
        goal({ macroId: null, categoryId: 12, kind: "target", amount: 1000 }),
      ],
      txs,
      categories,
    );
    expect(macro.done).toBe(60);
    expect(cat.ratio).toBe(2);
    expect(income.ratio).toBe(0.9);
  });
});

describe("elapsedShare", () => {
  it("vai de quase zero a um e some fora do período", () => {
    expect(elapsedShare(t4, "2026-12-31")).toBe(1);
    expect(elapsedShare(t4, "2026-10-01")).toBeCloseTo(1 / 92);
    expect(elapsedShare(t4, "2027-01-01")).toBeNull();
  });
});
