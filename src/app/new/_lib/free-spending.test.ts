import { describe, expect, it } from "vitest";
import { computeFreeSpending, type FreeSpendingPlan } from "./free-spending";
import type { Category, Tx } from "./types";

const plan: FreeSpendingPlan = {
  start_date: "2026-11-01",
  monthly_amount: 3000,
  pay_day: 5,
  daily_estimate: 100,
  warning_pct: 20,
  macro_category_ids: [1],
  category_ids: [30],
};
const categories: Category[] = [
  { id: 10, name: "Bar", type: "debit", macroId: 1, parentId: null },
  { id: 20, name: "Aluguel", type: "debit", macroId: 2, parentId: null },
  { id: 30, name: "Presentes", type: "debit", macroId: 2, parentId: null },
];
const tx = (p: Partial<Tx>): Tx => ({
  id: 1, accountId: 1, date: "2026-12-10", description: "", amount: 100, signed: 100, type: "debit", categoryIds: [10], ...p,
});
const run = (txs: Tx[]) =>
  computeFreeSpending({ plan, monthOverrides: {}, planned: [], txs, categories, today: "2026-12-24" });

describe("uso livre", () => {
  it("conta macro, categoria avulsa e fração de transação dividida", () => {
    const free = run([
      tx({}),
      tx({ categoryIds: [20] }),
      tx({ categoryIds: [30] }),
      tx({ categoryIds: [10, 20] }),
      tx({ type: "credit", amount: 30 }),
    ]);
    expect(free.realByDate["2026-12-10"]).toBe(100 + 100 + 50 - 30);
  });

  it("transferência só conta quando sai", () => {
    const free = run([
      tx({ type: "transfer", signed: -100 }),
      tx({ type: "transfer", signed: 100, date: "2026-12-11" }),
    ]);
    expect(free.realByDate["2026-12-10"]).toBe(100);
    expect(free.realByDate["2026-12-11"]).toBe(-100);
  });

  it("o ciclo vai do último aporte à véspera do próximo", () => {
    const { cycle, summary } = run([]);
    expect(cycle[0].date).toBe("2026-12-05");
    expect(cycle.at(-1)!.date).toBe("2027-01-04");
    expect(summary.nextPayday).toBe("2027-01-05");
  });

  it("ignora gasto com data futura", () => {
    expect(run([tx({ date: "2026-12-30" })]).realByDate).toEqual({});
  });
});
