import { describe, expect, it } from "vitest";
import { autoMatches, candidatesFor, cellKey, cellsOf, dueDateOf, dueNow, linkedIds, sortRows, withoutBills, yearGrid, type Bill, type BillData, type BillMonth } from "./bills";
import type { Tx } from "./types";

const today = "2026-06-10";
const bill = (p: Partial<Bill>): Bill => ({
  id: 1, direction: "out", name: "Luz", amount: 200, dueDay: 10, payment: "debit", months: [], start: "2026-01", end: null, categoryId: null, matchText: "", notify: true, fixed: true, house: false, ...p,
});
const own = (p: Partial<BillMonth>): BillMonth => ({ billId: 1, month: "2026-06", amount: null, skipped: false, paid: false, txId: null, ...p });
const data = (bills: Bill[], months: BillMonth[] = []): BillData => ({
  bills, months: new Map(months.map((m) => [cellKey(m.billId, m.month), m])),
});
const tx = (p: Partial<Tx>): Tx => ({
  id: 1, accountId: 1, date: "2026-06-09", description: "PIX ENEL", amount: 200, signed: 200, type: "debit", categoryIds: [], ...p,
});
const statuses = (d: BillData, year = 2026, txs: Tx[] = []) =>
  cellsOf(d, yearGrid(d, year, txs, today).months, txs, today).get(1)!.map((c) => c.status);

describe("grade do ano", () => {
  it("passado sem pagamento, hoje e futuro", () => {
    const s = statuses(data([bill({})]));
    expect(s.slice(4, 7)).toEqual(["late", "today", "due"]);
  });

  it("meses certos, quitada e pulada", () => {
    expect(statuses(data([bill({ months: [2, 3, 4] })])).slice(0, 5)).toEqual(["none", "late", "late", "late", "none"]);
    expect(statuses(data([bill({ end: "2026-07" })])).slice(6, 9)).toEqual(["due", "settled", "settled"]);
    expect(statuses(data([bill({ start: "2026-03" })])).slice(1, 3)).toEqual(["none", "late"]);
    expect(statuses(data([bill({})], [own({ skipped: true })]))[5]).toBe("skipped");
  });

  it("valor próprio cria a conta num mês em que ela não aconteceria", () => {
    const grid = yearGrid(data([bill({ months: [1] })], [own({ month: "2026-08", amount: 80 })]), 2026, [], today);
    expect(grid.out[0].cells[7]).toMatchObject({ status: "due", value: 80 });
  });

  it("paga com o valor real; previsto continua guardado", () => {
    const d = data([bill({})], [own({ txId: 7 })]);
    const cell = yearGrid(d, 2026, [tx({ id: 7, amount: 231.5 })], today).out[0].cells[5];
    expect(cell).toMatchObject({ status: "paid", value: 231.5, expected: 200 });
  });

  it("soma por forma de pagamento e saldo", () => {
    const grid = yearGrid(
      data([
        bill({}),
        bill({ id: 2, name: "Streaming", amount: 30, payment: "card" }),
        bill({ id: 3, name: "Salário", direction: "in", amount: 5000 }),
        bill({ id: 4, name: "Antiga", end: "2025-12", start: "2025-01" }),
      ]),
      2026, [], today,
    );
    expect(grid.totals[0]).toEqual({ in: 5000, card: 30, debit: 200, out: 230, net: 4770 });
    expect(grid.year.out).toBe(230 * 12);
    expect(grid.out.map((r) => r.bill.id)).toEqual([1, 2]);
  });

  it("mais meses primeiro; empate mantém a ordem e pular um mês não move a linha", () => {
    const grid = yearGrid(
      data(
        [
          bill({ id: 1, name: "Taxa de lixo", months: [3] }),
          bill({ id: 2, name: "Condomínio" }),
          bill({ id: 3, name: "IPVA", months: [2, 3, 4] }),
          bill({ id: 4, name: "Curso", end: "2026-08" }),
          bill({ id: 5, name: "Internet" }),
          bill({ id: 6, name: "Bônus", direction: "in", months: [12] }),
          bill({ id: 7, name: "Salário", direction: "in" }),
        ],
        [own({ billId: 2, skipped: true })],
      ),
      2026, [], today,
    );
    expect(grid.out.map((r) => r.bill.id)).toEqual([2, 5, 4, 3, 1]);
    expect(grid.in.map((r) => r.bill.id)).toEqual([7, 6]);
    expect(grid.totals[2].out).toBe(1000);
  });

  it("sem uma conta, as somas são as de quem nunca a teve", () => {
    const light = bill({});
    const music = bill({ id: 2, name: "Spotify", amount: 32, payment: "card" });
    const salary = bill({ id: 3, name: "Salário", direction: "in", amount: 5000 });
    const full = yearGrid(data([light, music, salary]), 2026, [], today);
    expect(withoutBills(full, new Set([2]))).toEqual(yearGrid(data([light, salary]), 2026, [], today));
    expect(withoutBills(full, new Set([3])).year).toMatchObject({ in: 0, out: 232 * 12, net: -232 * 12 });
    expect(withoutBills(full, new Set())).toEqual(full);
    expect(full.out).toHaveLength(2);
  });

  it("ordena pelo ano ou por um mês; quem não acontece no mês fica no fim", () => {
    const { out } = yearGrid(
      data(
        [
          bill({ id: 1, name: "Luz", amount: 100 }),
          bill({ id: 2, name: "Condomínio", amount: 700 }),
          bill({ id: 3, name: "IPVA", amount: 610, months: [2, 3, 4] }),
          bill({ id: 4, name: "Internet", amount: 100 }),
        ],
        [own({ billId: 2, skipped: true })],
      ),
      2026, [], today,
    );
    const ids = (sort: Parameters<typeof sortRows>[1]) => sortRows(out, sort).map((r) => r.bill.id);
    expect(ids(null)).toEqual([1, 2, 4, 3]);
    expect(ids({ by: "year", dir: "desc" })).toEqual([2, 3, 1, 4]);
    expect(ids({ by: "year", dir: "asc" })).toEqual([1, 4, 3, 2]);
    expect(ids({ by: 1, dir: "desc" })).toEqual([2, 3, 1, 4]);
    expect(ids({ by: 5, dir: "desc" })).toEqual([1, 4, 2, 3]);
    expect(ids({ by: 5, dir: "asc" })).toEqual([1, 4, 2, 3]);
    expect(out.map((r) => r.bill.id)).toEqual([1, 2, 4, 3]);
  });

  it("dia 31 cai no fim do mês curto", () => {
    expect(dueDateOf({ dueDay: 31 }, "2026-02")).toBe("2026-02-28");
  });
});

describe("vínculo com o extrato", () => {
  const june = (b: Bill) => cellsOf(data([b]), ["2026-06"], [], today).get(b.id)![0];

  it("texto configurado é seguro; só categoria parecida vira sugestão", () => {
    const cell = june(bill({ matchText: "Enel", categoryId: 16 }));
    expect(autoMatches([cell], [tx({})], new Set(), today)).toHaveLength(1);
    const weak = june(bill({ categoryId: 16 }));
    const other = tx({ description: "PAGTO 123", categoryIds: [16], amount: 260 });
    expect(autoMatches([weak], [other], new Set(), today)).toHaveLength(0);
    expect(candidatesFor(weak, [other], new Set(), today)).toHaveLength(1);
  });

  it("nome da conta na descrição com valor parecido também vale", () => {
    const cell = june(bill({ name: "Condomínio", amount: 640 }));
    expect(autoMatches([cell], [tx({ description: "BOLETO CONDOMINIO SOL", amount: 645 })], new Set(), today)).toHaveLength(1);
  });

  it("ignora sentido trocado, já vinculada, futura e fora de época", () => {
    const cell = june(bill({ matchText: "enel" }));
    const found = (t: Partial<Tx>, linked: number[] = []) => candidatesFor(cell, [tx(t)], new Set(linked), today).length;
    expect(found({ type: "credit" })).toBe(0);
    expect(found({}, [1])).toBe(0);
    expect(found({ date: "2026-06-11" })).toBe(0);
    expect(found({ date: "2026-05-20" })).toBe(0);
    // Pagou adiantado, ainda no mês anterior.
    expect(candidatesFor(june(bill({ matchText: "enel", dueDay: 2 })), [tx({ date: "2026-05-29" })], new Set(), today)).toHaveLength(1);
  });

  it("cada transação paga uma conta só", () => {
    const a = june(bill({ matchText: "academia" }));
    const b = june(bill({ id: 2, matchText: "academia", amount: 90 }));
    const pairs = autoMatches([a, b], [tx({ description: "ACADEMIA", amount: 90 })], new Set(), today);
    expect(pairs.map((p) => p.cell.bill.id)).toEqual([2]);
  });

  it("transferência só entra quando a descrição confirma", () => {
    const move = tx({ type: "transfer", signed: -200, description: "Transferência" });
    expect(candidatesFor(june(bill({})), [move], new Set(), today)).toHaveLength(0);
    expect(candidatesFor(june(bill({ matchText: "transferencia" })), [move], new Set(), today)).toHaveLength(1);
  });
});

describe("avisos", () => {
  it("não avisa a silenciada nem a de mais de dez dias", () => {
    expect(dueNow(data([bill({ notify: false })]), [], today)).toEqual([]);
    expect(dueNow(data([bill({ dueDay: 31 })]), [], today).map((c) => c.dueDate)).toEqual(["2026-05-31"]);
    expect(dueNow(data([bill({ dueDay: 30 })]), [], today)).toEqual([]);
  });

  it("hoje e atrasadas recentes, sem as pagas", () => {
    const d = data(
      [bill({}), bill({ id: 2, dueDay: 5 }), bill({ id: 3, dueDay: 25 }), bill({ id: 4, dueDay: 10 })],
      [own({ billId: 4, paid: true })],
    );
    expect(dueNow(d, [], today).map((c) => c.bill.id)).toEqual([1, 2]);
    expect(linkedIds(data([], [own({ txId: 9 })]))).toEqual(new Set([9]));
  });
});
