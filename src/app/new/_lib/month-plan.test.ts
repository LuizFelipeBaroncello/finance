import { describe, expect, it } from "vitest";
import { cellsOf, type Bill, type BillData, type BillMonth, cellKey } from "./bills";
import { bufferBalance, monthPlan, monthsToClose, plannedCurve, type Allocation, type BufferEntry } from "./month-plan";
import type { Category, Tx } from "./types";

const today = "2026-06-15";
const bill = (p: Partial<Bill>): Bill => ({
  id: 1, direction: "out", name: "Aluguel", amount: 1500, dueDay: 5, payment: "debit", months: [], start: "2026-05", end: null, categoryId: null, matchText: "", notify: true, fixed: true, house: false, ...p,
});
const bills = [bill({}), bill({ id: 2, name: "Internet", amount: 100, dueDay: 20 }), bill({ id: 3, name: "Salário", direction: "in", amount: 6000, dueDay: 1 })];
const own: BillMonth[] = [
  { billId: 1, month: "2026-06", amount: null, skipped: false, paid: false, txId: 11 },
  { billId: 3, month: "2026-06", amount: null, skipped: false, paid: true, txId: null },
];
const data: BillData = { bills, months: new Map(own.map((m) => [cellKey(m.billId, m.month), m])) };
const categories: Category[] = [
  { id: 10, name: "Mercado", type: "debit", macroId: 1, parentId: null },
  { id: 20, name: "Bar", type: "debit", macroId: 2, parentId: null },
  { id: 30, name: "Casa", type: "debit", macroId: 1, parentId: null },
];
const tx = (id: number, amount: number, categoryIds: number[], type: Tx["type"] = "debit"): Tx => ({
  id, accountId: 1, date: "2026-06-05", description: "", amount, signed: amount, type, categoryIds,
});
const txs = [tx(11, 1550, [30]), tx(12, 400, [10]), tx(13, 80, [20]), tx(14, 60, [10, 20]), tx(15, 6000, [], "credit")];
const cells = [...cellsOf(data, ["2026-06"], txs, today).values()].flat();
const market: Allocation = { id: 1, month: "2026-06", name: "Mercado", amount: 900, macroIds: [1], categoryIds: [] };

describe("plano do mês", () => {
  const plan = monthPlan({ cells, allocations: [market], free: { amount: 1000, spent: 80 }, txs, linked: new Set([11]), categories });

  it("disponível, encaixe e sobra", () => {
    expect(plan.income).toEqual({ expected: 6000, received: 6000 });
    expect(plan.bills.expected).toBe(1650);
    expect(plan.bills.paid).toBe(1550);
    expect(plan.bills.open.map((c) => c.bill.name)).toEqual(["Internet"]);
    expect(plan.available).toBe(4350);
    expect(plan.leftover).toBe(4350 - 900 - 1000);
  });

  it("conta paga não consome a fatia da mesma categoria", () => {
    // 400 + metade dos 60 divididos; o aluguel (macro 1) já saiu como conta.
    expect(plan.slices[0].spent).toBe(430);
    // Saiu 2.090: 1.550 de conta, 430 da fatia e 80 do uso livre.
    expect(plan.unplanned).toBe(30);
    expect(plan.actualNet).toBe(6000 - 2090);
  });

  it("curva prevista: contas no vencimento, o resto diluído", () => {
    const curve = plannedCurve({ cells, allocations: [market], freeAmount: 600, month: { unit: "month", year: 2026, index: 6 } })!;
    expect(curve[3]).toBe(200);
    expect(curve[4]).toBe(250 + 1500);
    expect(curve[29]).toBeCloseTo(1500 + 1600);
    expect(plannedCurve({ cells: [], allocations: [], freeAmount: 600, month: { unit: "month", year: 2026, index: 6 } })).toBeNull();
  });
});

describe("conta que não é fixa, desde 2027", () => {
  const month = "2027-01";
  const list = [bill({}), bill({ id: 2, name: "Cabelo", amount: 85, dueDay: 30, fixed: false }), bill({ id: 3, direction: "in", amount: 6000 })];
  const at = (m: string) => [...cellsOf({ bills: list, months: new Map() }, [m], [], today).values()].flat();
  const plan = (m: string, free: { amount: number; spent: number } | null) =>
    monthPlan({ cells: at(m), allocations: [], free, txs: [], linked: new Set(), categories });

  it("sai do uso livre, sem descontar duas vezes do disponível", () => {
    const p = plan(month, { amount: 1000, spent: 0 });
    expect(p.bills).toMatchObject({ expected: 1585, fromFree: 85 });
    expect(p.available).toBe(4500);
    expect(p.leftover).toBe(3500);
  });

  it("sem uso livre, ou antes de 2027, é uma conta como as outras", () => {
    expect(plan(month, null).available).toBe(4415);
    expect(plan("2026-12", { amount: 1000, spent: 0 }).available).toBe(4415);
  });

  it("curva prevista também não conta duas vezes", () => {
    const curve = plannedCurve({ cells: at(month), allocations: [], freeAmount: 1000, month: { unit: "month", year: 2027, index: 1 } })!;
    expect(curve[30]).toBeCloseTo(1500 + 1000);
  });
});

describe("caixa buffer", () => {
  const entry = (p: Partial<BufferEntry>): BufferEntry => ({ id: 1, date: today, month: null, amount: 0, note: "", ...p });
  it("saldo e meses por fechar", () => {
    const entries = [entry({ amount: 500, month: "2026-05" }), entry({ amount: -120 })];
    expect(bufferBalance(entries)).toBe(380);
    // Março e abril são anteriores ao plano.
    expect(monthsToClose({ data, allocations: [], entries: [], today })).toEqual(["2026-05"]);
    expect(monthsToClose({ data, allocations: [], entries, today })).toEqual([]);
  });
});
