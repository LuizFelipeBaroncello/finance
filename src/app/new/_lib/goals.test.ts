import { describe, expect, it } from "vitest";
import { elapsedShare, goalProgress, goalsFor, resultIn, type PeriodGoal } from "./goals";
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
  description: "",
  results: [],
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
  it("metas só com descrição não se substituem", () => {
    const free = { macroId: null, amount: null };
    const list = [
      goal({ id: 1, ...free, description: "Quitar o cartão" }),
      goal({ id: 2, ...free, description: "Abrir uma poupança" }),
      goal({ id: 3, ...free, description: "Só no T3", year: 2026, index: 3 }),
    ];
    expect(goalsFor(list, t4).map((g) => g.id)).toEqual([1, 2]);
  });
  it("sem ano mas com índice vale só naquele trimestre, em qualquer ano", () => {
    expect(goalsFor([goal({ index: 3 })], t4)).toEqual([]);
    expect(goalsFor([goal({ index: 4 })], t4)).toHaveLength(1);
  });
});

describe("resultIn", () => {
  it("a meta que se repete é marcada período a período", () => {
    const g = goal({ results: [{ year: 2026, index: 3, achieved: false }] });
    expect(resultIn(g, { ...t4, index: 3 })).toBe(false);
    expect(resultIn(g, t4)).toBeNull();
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
  it("sem valor ou sem categoria não há percentual", () => {
    const [free, open] = goalProgress(
      [goal({ macroId: null, amount: 500, description: "x" }), goal({ amount: null })],
      txs,
      categories,
    );
    expect(free).toMatchObject({ done: 0, ratio: null });
    expect(open).toMatchObject({ done: 60, ratio: null });
  });
});

describe("elapsedShare", () => {
  it("vai de quase zero a um e some fora do período", () => {
    expect(elapsedShare(t4, "2026-12-31")).toBe(1);
    expect(elapsedShare(t4, "2026-10-01")).toBeCloseTo(1 / 92);
    expect(elapsedShare(t4, "2027-01-01")).toBeNull();
  });
});
