import { describe, expect, it } from "vitest";
import { cellKey, type Bill, type BillData, type BillMonth } from "./bills";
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
  computeFreeSpending({ plan, monthOverrides: {}, planned: [], bills: { bills: [], months: new Map() }, txs, categories, today: "2026-12-24" });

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

describe("uso livre desde 2027: só conta fixa fica de fora", () => {
  const bill = (p: Partial<Bill>): Bill => ({
    id: 1, direction: "out", name: "Condomínio", amount: 700, dueDay: 10, payment: "debit", months: [], start: "2027-01", end: null, categoryId: null, matchText: "", notify: true, fixed: true, house: false, ...p,
  });
  const own = (p: Partial<BillMonth>): BillMonth => ({ billId: 1, month: "2027-01", amount: null, skipped: false, paid: false, txId: null, ...p });
  const jan = (list: Bill[], txs: Tx[], months: BillMonth[] = []) => {
    const bills: BillData = { bills: list, months: new Map(months.map((m) => [cellKey(m.billId, m.month), m])) };
    return computeFreeSpending({ plan, monthOverrides: {}, planned: [], bills, txs, categories, today: "2027-01-20" });
  };
  const paid = (p: Partial<Tx>) => tx({ date: "2027-01-10", ...p });

  it("desconta toda despesa, com qualquer categoria ou sem nenhuma", () => {
    const free = jan([], [paid({}), paid({ id: 2, categoryIds: [20] }), paid({ id: 3, categoryIds: [] }), paid({ id: 4, categoryIds: [10, 20] })]);
    expect(free.realByDate).toEqual({ "2027-01-10": 400 });
  });

  it("dezembro segue as macros do plano", () => {
    const free = jan([], [paid({ date: "2026-12-31", categoryIds: [20] }), paid({ id: 2, date: "2026-12-31" }), paid({ id: 3, date: "2027-01-01", categoryIds: [20] })]);
    expect(free.realByDate).toEqual({ "2026-12-31": 100, "2027-01-01": 100 });
  });

  it("salário e transferência não mexem no saldo", () => {
    expect(jan([], [paid({ type: "credit" }), paid({ id: 2, type: "transfer", signed: -100 })]).realByDate).toEqual({});
  });

  it("conta vinculada: a fixa fica de fora e a outra desconta", () => {
    const linked = [own({ txId: 7 }), own({ billId: 2, txId: 8 })];
    const free = jan([bill({}), bill({ id: 2, name: "Cabelo", fixed: false })], [paid({ id: 7, amount: 900 }), paid({ id: 8, amount: 85 })], linked);
    expect(free.realByDate).toEqual({ "2027-01-10": 85 });
  });

  it("conta fixa sem vínculo já é reconhecida, em aberto ou marcada como paga", () => {
    const txs = [paid({ id: 7, amount: 705, description: "CONDOMINIO EDIFICIO" })];
    expect(jan([bill({})], txs).realByDate).toEqual({});
    expect(jan([bill({})], txs, [own({ paid: true })]).realByDate).toEqual({});
  });

  it("transação de conta não fixa não passa por fixa de nome parecido", () => {
    const list = [bill({ matchText: "condominio" }), bill({ id: 2, name: "Condomínio salão", amount: 90, matchText: "condominio salao", fixed: false })];
    const free = jan(list, [paid({ id: 7, amount: 700, description: "CONDOMINIO" }), paid({ id: 8, amount: 90, description: "CONDOMINIO SALAO" })]);
    expect(free.realByDate).toEqual({ "2027-01-10": 90 });
  });

  it("conta de dezembro paga em janeiro continua fixa", () => {
    const free = jan([bill({ start: "2026-12", dueDay: 30 })], [paid({ id: 7, date: "2027-01-02" })], [own({ month: "2026-12", txId: 7 })]);
    expect(free.realByDate).toEqual({});
  });

  it("conta não fixa por vencer fica reservada na projeção; paga, não reserva de novo", () => {
    const cut = bill({ id: 2, name: "Cabelo", amount: 85, dueDay: 30, fixed: false });
    const on30 = (free: ReturnType<typeof jan>) => free.timeline.find((d) => d.date === "2027-01-30")!.outflow;
    expect(on30(jan([bill({}), cut], []))).toBe(100 + 85);
    expect(on30(jan([cut], [paid({ id: 8, amount: 85 })], [own({ billId: 2, txId: 8 })]))).toBe(100);
    expect(on30(jan([cut], [], [own({ billId: 2, paid: true })]))).toBe(100);
  });
});
