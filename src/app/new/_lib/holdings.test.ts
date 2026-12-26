import { describe, expect, it } from "vitest";
import { HOLDINGS, draftProblem, rateText, toDraft, toRow } from "./holdings";

const of = (key: string) => HOLDINGS.find((h) => h.key === key)!;

describe("formulário de patrimônio", () => {
  it("vai e volta sem perder dados", () => {
    const { fields } = of("variable");
    const row = {
      ticker: "ABCD3", asset_type: "stock", name: "Exemplo", quantity: 10.5, avg_price: 3.123,
      total_invested: 32.79, current_value: 35.2, investment_date: "2026-01-05", institution_id: 4, is_sold: false,
      sell_date: null, sell_price: null, sell_total: null, notes: null,
    };
    expect(toRow(fields, toDraft(fields, row))).toEqual(row);
  });

  it("desmarcar a venda limpa os dados dela", () => {
    const { fields } = of("vehicles");
    const draft = { ...toDraft(fields, null), name: "Carro", is_sold: false, sell_price: 900, sell_date: "2026-01-01" };
    expect(toRow(fields, draft)).toMatchObject({ is_sold: false, sell_price: null, sell_date: null });
  });

  it("diz o que falta e aceita dívida zerada só com aviso", () => {
    const { fields } = of("fixed");
    const draft = toDraft(fields, null);
    expect(draftProblem(fields, draft)).toBe("Falta: nome");
    const ok = { ...draft, name: "CDB", invested_amount: 100, rate_value: "110", investment_date: "2026-01-01" };
    expect(draftProblem(fields, ok)).toBeNull();
    expect(draftProblem(fields, { ...ok, rate_value: "1a" })).toBe("Confira: taxa");
  });

  it("calcula o total investido", () => {
    const { derive, fields } = of("variable");
    const draft = { ...toDraft(fields, null), quantity: "3", avg_price: "10,335" };
    expect(derive!(draft, "avg_price").total_invested).toBe(31.01);
    expect(derive!({ ...draft, total_invested: 99 }, "name").total_invested).toBe(99);
  });

  it("escreve a taxa como se fala", () => {
    expect(rateText("pos_cdi", 110)).toBe("110% do CDI");
    expect(rateText("pre_ipca", 6.2)).toBe("IPCA + 6,2%");
    expect(rateText("pre", 12.5)).toBe("12,5% ao ano");
  });
});
