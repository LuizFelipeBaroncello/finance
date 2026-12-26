import { describe, expect, it } from "vitest";
import { findMaxPrice } from "@/lib/housing/engine";
import { DEFAULT_SETTINGS, buildScenario, toFlows } from "@/lib/housing/settings";
import type { Assets } from "../_data/queries";
import { levers, limitText, positionChanged, positionFromWealth, toHistoryTxs } from "./next-home";
import type { Category, Tx } from "./types";

const fixed = (id: number, name: string, invested: number, current: number | null = null) => ({
  fixed_income_id: id, name, rate_type: "pre", rate_value: 10, invested_amount: invested, current_value: current, maturity_date: null, is_redeemed: false,
});
const ASSETS = {
  fixed: [fixed(1, "CDB", 1000, 1200), fixed(2, "FGTS", 300)],
  variable: [{ variable_income_id: 1, ticker: "ABCD3", name: "Exemplo", quantity: 1, avg_price: 500, total_invested: 500, current_value: null, is_sold: false }],
  realEstate: [{ real_estate_id: 7, purchase_price: 100, current_estimated_value: 900, is_sold: false }],
  vehicles: [{ purchase_price: 60, current_estimated_value: null, is_sold: false }],
  liabilities: [
    { outstanding_balance: 200, is_paid_off: false, real_estate_id: 7 },
    { outstanding_balance: 50, is_paid_off: false, real_estate_id: null },
  ],
  investments: [],
} as unknown as Assets;

describe("próximo imóvel a partir do patrimônio", () => {
  it("separa FGTS e fundo casa do investido, e só desconta a dívida do imóvel", () => {
    expect(positionFromWealth(ASSETS, 400)).toEqual({
      invested: 1300, houseFund: 400, liquidReserve: 1200, currentHomeValue: 900, currentHomeDebt: 200, carValue: 60, fgtsBalance: 300,
    });
    expect(positionFromWealth(ASSETS, 99_999)).toMatchObject({ invested: 0, houseFund: 1700, liquidReserve: 0 });
    expect(positionFromWealth(ASSETS, 400, 250).liquidReserve).toBe(250);
    expect(positionFromWealth(ASSETS, 400, 5000).liquidReserve).toBe(1300);
  });

  it("avisa quando o patrimônio mudou de verdade; mexer entre fundo e investido não conta", () => {
    const now = positionFromWealth(ASSETS, 400);
    expect(positionChanged(positionFromWealth(ASSETS, 0), now)).toBe(false);
    expect(positionChanged({ ...now, currentHomeValue: 950 }, now)).toBe(false);
    expect(positionChanged({ ...now, currentHomeValue: 2000 }, now)).toBe(true);
  });

  it("reconhece o salário pelo nome da categoria", () => {
    const categories = [{ id: 9, name: "Salário", type: "credit", macroId: null, parentId: null }] as Category[];
    const tx = (id: number, categoryIds: number[]): Tx => ({ id, accountId: 1, date: "2026-01-05", description: "", amount: 10, signed: 10, type: "credit", categoryIds });
    expect(toHistoryTxs([tx(1, [9]), tx(2, [3]), tx(3, [])], categories).map((t) => t.category_id)).toEqual([47, 3, null]);
  });

  it("diz o que limita em uma frase", () => {
    expect(limitText(["r4_reserve"])).toBe("a reserva de emergência");
    expect(limitText(["r1_budget", "r3_term", "bank_ltv"])).toBe("o custo da casa por mês, o prazo para quitar e a entrada mínima do banco");
  });

  it("alavancas trazem só o que ajuda, da maior para a menor", () => {
    const input = {
      settings: { ...DEFAULT_SETTINGS, investedTargetPct: 0.1, reserveMonths: 3 },
      position: { invested: 200_000, houseFund: 80_000, liquidReserve: 200_000, currentHomeValue: 400_000, currentHomeDebt: 0, carValue: 50_000, fgtsBalance: 20_000 },
      salary: 12_000, spending: 4000, year: 2026, month: 12,
    };
    const base = findMaxPrice(buildScenario(input.settings, input.position, toFlows(input.settings, input.salary, input.spending), 2026, 12)).maxPrice;
    const list = levers(input, base);
    expect(base).toBeGreaterThan(400_000);
    expect(list.map((l) => l.key)).toContain("saved");
    expect(list.every((l, i) => l.gain >= 1000 && (i === 0 || l.gain <= list[i - 1].gain))).toBe(true);
  });
});
