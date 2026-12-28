import { describe, expect, it } from "vitest";
import { cellKey, cellsOf, monthsOfYear, type Bill, type BillMonth } from "./bills";
import { monthlyAverage, monthlyIncome, myShare, splitCells } from "./house-split";

const bill = (p: Partial<Bill>): Bill => ({
  id: 1, direction: "out", name: "Condomínio", amount: 700, dueDay: 10, payment: "debit", months: [], start: "2027-01", end: null, categoryId: null, matchText: "", notify: true, fixed: true, house: true, ...p,
});
const own = (p: Partial<BillMonth>): BillMonth => ({ billId: 1, month: "2027-01", amount: null, skipped: false, paid: false, txId: null, ...p });
const cells = (bills: Bill[], months = ["2027-01"], own: BillMonth[] = []) =>
  [...cellsOf({ bills, months: new Map(own.map((m) => [cellKey(m.billId, m.month), m])) }, months, [], "2027-01-05").values()].flat();

describe("divisão das contas da casa", () => {
  it("segue os salários: 15 mil e 5 mil dá 75% e 25%", () => {
    const share = myShare({ mySalary: 15000, partnerSalary: 5000 });
    expect(share).toBe(0.75);
    expect(splitCells(cells([bill({}), bill({ id: 2, amount: 300 })]), share).sum).toEqual({ total: 1000, mine: 750, partner: 250 });
  });

  it("só entram contas da casa que acontecem no mês", () => {
    const list = [bill({}), bill({ id: 2, house: false }), bill({ id: 3, months: [3] }), bill({ id: 4, direction: "in" }), bill({ id: 5 })];
    const { rows } = splitCells(cells(list, ["2027-01"], [own({ billId: 5, skipped: true })]), 0.5);
    expect(rows.map((r) => r.cell.bill.id)).toEqual([1]);
  });

  it("usa o valor próprio do mês", () => {
    expect(splitCells(cells([bill({})], ["2027-01"], [own({ amount: 900 })]), 0.5).sum.total).toBe(900);
  });

  it("não perde nem cria centavo", () => {
    const list = [0.01, 33.33, 735.58, 408.05, 19.9].map((amount, i) => bill({ id: i + 1, amount }));
    const { rows, sum } = splitCells(cells(list), 12000 / 17000);
    for (const r of rows) expect(r.mine + r.partner).toBeCloseTo(r.cell.value, 10);
    expect(rows.reduce((s, r) => s + r.mine, 0)).toBeCloseTo(sum.mine, 10);
    expect(sum.mine + sum.partner).toBeCloseTo(sum.total, 10);
    expect(sum.total).toBe(1196.87);
  });
});

describe("média do ano", () => {
  it("espalha a conta que só cai em um mês", () => {
    const list = [bill({ amount: 1000 }), bill({ id: 2, amount: 1200, months: [1] })];
    expect(monthlyAverage(cells(list, monthsOfYear(2027)), 0.75)).toEqual({ total: 1100, mine: 825, partner: 275 });
  });

  it("não conta os meses antes de as contas começarem", () => {
    const list = [bill({ amount: 1000, start: "2027-11" }), bill({ id: 2, amount: 500, months: [12] })];
    expect(monthlyAverage(cells(list, monthsOfYear(2027)), 0.5)?.total).toBe(1250);
  });

  it("some quando todo mês é igual ou não há conta", () => {
    expect(monthlyAverage(cells([bill({})], monthsOfYear(2027)), 0.5)).toBeNull();
    expect(monthlyAverage([], 0.5)).toBeNull();
  });
});

it("sugere o próprio salário pelas entradas de todo mês", () => {
  const list = [bill({ direction: "in", amount: 6000 }), bill({ direction: "in", amount: 6000 }), bill({ direction: "in", amount: 12000, months: [12] }), bill({}), bill({ direction: "in", amount: 900, end: "2027-01" })];
  expect(monthlyIncome(list, "2027-02")).toBe(12000);
  // Em dezembro, antes de as entradas começarem, vale janeiro.
  expect(monthlyIncome(list, "2026-12")).toBe(12900);
  expect(monthlyIncome([], "2027-02")).toBe(0);
});
