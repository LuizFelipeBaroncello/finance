import { describe, expect, it } from "vitest";
import type { Assets } from "../_data/queries";
import { importedDetail, positionsOf, twinOf, yieldOf } from "./investments";
import { wealthSummary } from "./wealth";
import { changesBetween, growthSince, itemHistory, netOf, pointTicks, pointsOf, sampleDates, snapshotAt, splitItems, splitTotals, type Snapshot } from "./wealth-history";

const fixed = (p: object) => ({
  fixed_income_id: 1, name: "CDB", rate_type: "pos_cdi", rate_value: 110, invested_amount: 1000, current_value: null, maturity_date: "2028-01-10", is_redeemed: false, ...p,
});
const variable = (p: object) => ({
  variable_income_id: 1, ticker: "ABCD3", name: "Exemplo", quantity: 10, avg_price: 20, total_invested: 200, current_value: 250, is_sold: false, ...p,
});
const imported = (p: object) => ({
  investment_id: 1, name: "Tesouro", asset_class: "fixed", subtype: "TREASURY", balance: 1100, invested: 1000, rate: null, rate_type: null, fixed_annual_rate: null, quantity: 1, code: null, issuer: null, due_date: null, last_month_rate: 0.9, is_closed: false, is_hidden: false, replaces_fixed_income_id: null, replaces_variable_income_id: null, ...p,
});
const assets = (p: Partial<Record<keyof Assets, object[]>>) =>
  ({ fixed: [], variable: [], realEstate: [], vehicles: [], liabilities: [], investments: [], ...p }) as unknown as Assets;

describe("investimentos", () => {
  it("descreve a taxa do importado", () => {
    const text = (p: object) => importedDetail(imported(p) as unknown as Assets["investments"][number]);
    expect(text({ rate: 110, rate_type: "CDI" })).toBe("Tesouro Direto · 110% do CDI");
    expect(text({ rate: 100, rate_type: "IPCA", fixed_annual_rate: 6.2 })).toBe("Tesouro Direto · IPCA + 6,2% ao ano");
    expect(text({ fixed_annual_rate: 12 })).toBe("Tesouro Direto · 12% ao ano");
    expect(text({})).toBe("Tesouro Direto");
  });

  it("valor de hoje quando existe, senão o investido, e só então há ganho", () => {
    const list = positionsOf(assets({ fixed: [fixed({}), fixed({ fixed_income_id: 2, current_value: 1200 })], variable: [variable({})] }));
    expect(list.map((p) => [p.key, p.value, p.gain])).toEqual([["fixed:2", 1200, 200], ["fixed:1", 1000, null], ["variable:1", 250, 50]]);
    expect(yieldOf(list)).toEqual({ value: 2450, invested: 1200, gain: 250, unknown: 1 });
  });

  it("importado substitui o manual; escondido ou encerrado devolve a vez", () => {
    const with_ = (p: object) => positionsOf(assets({ fixed: [fixed({})], investments: [imported({ replaces_fixed_income_id: 1, ...p })] })).map((p) => p.key);
    expect(with_({})).toEqual(["investment:1"]);
    expect(with_({ is_hidden: true })).toEqual(["fixed:1"]);
    expect(with_({ is_closed: true })).toEqual(["fixed:1"]);
  });

  it("sugere o cadastro manual que é a mesma aplicação", () => {
    const a = assets({ fixed: [fixed({}), fixed({ fixed_income_id: 2, invested_amount: 5000 })], variable: [variable({})] });
    const twin = (p: object) => twinOf(imported(p) as unknown as Assets["investments"][number], a);
    expect(twin({ due_date: "2028-01-10" })).toEqual({ kind: "fixed", id: 1, name: "CDB" });
    expect(twin({ due_date: "2030-01-10" })).toBeNull();
    expect(twin({ asset_class: "variable", code: "abcd3" })).toMatchObject({ kind: "variable", id: 1 });
  });

  it("patrimônio soma todas as classes e desconta dívidas em aberto", () => {
    const s = wealthSummary(
      assets({
        fixed: [fixed({}), fixed({ fixed_income_id: 9, is_redeemed: true })],
        investments: [imported({ asset_class: "funds", balance: 500 })],
        realEstate: [{ purchase_price: 100, current_estimated_value: 300, is_sold: false }],
        vehicles: [{ purchase_price: 50, current_estimated_value: null, is_sold: false }],
        liabilities: [{ outstanding_balance: 200, is_paid_off: false }, { outstanding_balance: 999, is_paid_off: true }],
      }),
    );
    expect(s).toMatchObject({ total: 1850, debts: 200, net: 1650 });
    expect(s.parts.map((p) => p.key)).toEqual(["fixed", "funds", "realEstate", "vehicles"]);
  });
});

const shot = (date: string, p: Partial<Snapshot> = {}): Snapshot => ({
  date, fixed: 0, variable: 0, funds: 0, realEstate: 0, vehicles: 0, debts: 0, invested: 0, source: "auto", notes: "", ...p,
});

describe("histórico do patrimônio", () => {
  const history = [shot("2026-01-10", { fixed: 1000, invested: 1000 }), shot("2026-02-20", { fixed: 1600, invested: 1500, debts: 100 })];

  it("dia sem foto usa a última; antes da primeira não há nada", () => {
    expect(snapshotAt(history, "2026-02-19")!.date).toBe("2026-01-10");
    expect(snapshotAt(history, "2026-01-09")).toBeNull();
  });

  it("espaça por dia, semana ou mês conforme o tamanho e termina no último dia", () => {
    const days = pointsOf(history, "2020-01-01", "2026-03-01");
    expect(days).toHaveLength(51);
    expect(days[0].date).toBe("2026-01-10");
    expect(netOf(days[50].snapshot)).toBe(1500);
    const weeks = pointsOf(history, "2020-01-01", "2026-08-10");
    expect(weeks[0].date).toBe("2026-01-10");
    expect(weeks[weeks.length - 1].date).toBe("2026-08-10");
    expect(weeks.length).toBeLessThan(35);
    const months = pointsOf(history, "2020-01-01", "2027-06-15");
    expect(months.map((p) => p.date).slice(0, 2)).toEqual(["2026-01-31", "2026-02-28"]);
    expect(months[months.length - 1].date).toBe("2027-06-15");
    expect(pointTicks(months).map((t) => t.at)).toEqual([0, 6, 11, 17]);
    expect(pointTicks(pointsOf(history, "2026-02-20", "2026-02-20"))).toHaveLength(1);
  });

  it("separa ganho de aporte", () => {
    const growth = growthSince(history, "2026-01-31")!;
    expect(growth).toMatchObject({ since: "2026-01-31", net: 500, ratio: 0.5 });
    expect(splitTotals(growth.start, growth.last)).toEqual({ gain: 100, added: 500 });
    expect(growthSince(history, "2025-12-31")).toBeNull();
    expect(growthSince(history, "2026-02-25")).toBeNull();
  });

  it("o que rendeu antes de o item chegar aqui não é rendimento do período", () => {
    const item = (kind: string, id: number, value: number, cost: number) => ({ kind, id, name: "", value, cost });
    const before = [item("fixed", 1, 1000, 1000), item("fixed", 2, 500, 400), item("vehicles", 1, 80, 80)];
    // O 1 rendeu 30 e recebeu 200; o 2 foi resgatado; o importado já chegou com 900 de ganho.
    const after = [item("fixed", 1, 1230, 1200), item("investment", 7, 5900, 5000), item("vehicles", 1, 70, 80)];
    expect(splitItems(before, after)).toEqual({ gain: 30, added: 200 + 5900 - 500 });
  });

  it("aponta o que mudou; pagar dívida conta a favor", () => {
    const item = (kind: string, id: number, value: number) => ({ kind, id, name: `${kind}${id}`, value, cost: value });
    const before = [item("fixed", 1, 100), item("liabilities", 1, 500), item("vehicles", 1, 80)];
    const after = [item("fixed", 1, 130), item("liabilities", 1, 300), item("vehicles", 1, 80), item("fixed", 2, 50)];
    expect(changesBetween(before, after).map((c) => [c.key, c.diff])).toEqual([["liabilities:1", 200], ["fixed:2", 50], ["fixed:1", 30]]);
    const shots = [{ date: "2026-01-01", items: before }, { date: "2026-01-15", items: [item("fixed", 1, 100)] }, { date: "2026-02-01", items: after }];
    expect(itemHistory(shots, "fixed", 1).map((p) => [p.date, p.value])).toEqual([["2026-01-01", 100], ["2026-02-01", 130]]);
  });

  it("amostra o histórico sem perder as pontas", () => {
    const long = Array.from({ length: 100 }, (_, i) => shot(String(i)));
    expect(sampleDates(long, 4)).toEqual(["0", "33", "66", "99"]);
    expect(sampleDates(long.slice(0, 3), 4)).toEqual(["0", "1", "2"]);
  });
});
