import { describe, expect, it } from "vitest";
import { brl, brlWhole, centsFromInput, compact, niceMax, niceSpan, parseDecimal, percent } from "./money";
import { NO_CATEGORY, change, cumulative, groupByDay, rollUpToMacro, sumByCategory, sumByDate, totals } from "./stats";
import type { Kind, Tx } from "./types";

let id = 0;
const tx = (date: string, amount: number, type: Kind, categoryIds: number[] = []): Tx => ({
  id: ++id,
  accountId: 1,
  date,
  description: "x",
  amount,
  signed: amount,
  type,
  categoryIds,
});

describe("somas", () => {
  const txs = [
    tx("2026-03-01", 100, "debit", [1]),
    tx("2026-03-01", 30, "debit", [1, 2]),
    tx("2026-03-03", 20, "debit"),
    tx("2026-03-02", 500, "credit", [9]),
    tx("2026-03-02", 1000, "transfer"),
  ];

  it("transferência não entra nem sai", () => {
    expect(totals(txs)).toEqual({ in: 500, out: 150, net: 350, count: 4 });
  });

  it("divide entre as categorias e o total continua batendo", () => {
    const map = sumByCategory(txs, "debit");
    expect(map.get(1)).toBe(115);
    expect(map.get(2)).toBe(15);
    expect(map.get(NO_CATEGORY)).toBe(20);
    expect([...map.values()].reduce((a, b) => a + b, 0)).toBe(totals(txs).out);
  });

  it("reagrupa em macros, com o que sobra em sem macro", () => {
    const macro = rollUpToMacro(sumByCategory(txs, "debit"), (c) => (c === 1 ? 7 : null));
    expect(macro.get(7)).toBe(115);
    expect(macro.get(NO_CATEGORY)).toBe(35);
  });

  it("acumula até hoje, não até o fim do mês", () => {
    const line = cumulative(sumByDate(txs, "debit"), { from: "2026-03-01", to: "2026-03-31" }, "2026-03-04");
    expect(line).toEqual([130, 130, 150, 150]);
  });

  it("agrupa por dia, do mais novo para o mais antigo", () => {
    expect(groupByDay(txs).map((d) => [d.date, d.net])).toEqual([
      ["2026-03-03", -20],
      ["2026-03-02", 500],
      ["2026-03-01", -130],
    ]);
  });

  it("não inventa variação sem base", () => {
    expect(change(50, 0)).toBeNull();
    expect(change(50, 100)).toBe(-0.5);
  });
});

describe("dinheiro", () => {
  it("lê centavos digitados", () => {
    expect(centsFromInput("1")).toBe(0.01);
    expect(centsFromInput("R$ 1.234,56")).toBe(1234.56);
    expect(centsFromInput("")).toBe(0);
  });
  it("lê decimais em português e com ponto", () => {
    expect(parseDecimal("1.234,56")).toBe(1234.56);
    expect(parseDecimal("12.5")).toBe(12.5);
    expect(parseDecimal("abc")).toBeNull();
    expect(parseDecimal(" ")).toBeNull();
  });
  it("escreve valores", () => {
    expect(brl(-1234.5)).toBe("−R$ 1.234,50");
    expect(compact(12_400)).toBe("R$ 12,4\u00a0mil");
    expect(compact(850.4)).toBe("R$ 850");
    expect(compact(-850)).toBe("−R$ 850");
    expect(compact(999_600)).toBe("R$ 1\u00a0mi");
    expect(brlWhole(12_400.6)).toBe("R$ 12.401");
    expect(brlWhole(-736)).toBe("−R$ 736");
    expect(brlWhole(-0.3)).toBe("R$ 0");
    expect(percent(0.0735)).toBe("7,4%");
    expect(percent(0.426)).toBe("43%");
  });
  it("arredonda o teto do eixo para cima", () => {
    for (const v of [0.7, 9, 101, 1499, 5001, 98_000]) expect(niceMax(v)).toBeGreaterThanOrEqual(v);
    expect(niceMax(0)).toBe(1);
  });

  it("eixo que não parte do zero envolve os valores", () => {
    for (const [low, high] of [[300_000, 340_000], [100, 100], [980, 1020], [51, 100], [299_999, 300_001]]) {
      const [a, b, c] = niceSpan(low, high)!;
      expect(a).toBeLessThanOrEqual(low);
      expect(c).toBeGreaterThanOrEqual(high);
      expect(b - a).toBeCloseTo(c - b);
    }
    expect(niceSpan(100, 900)).toBeNull();
    expect(niceSpan(0, 900)).toBeNull();
  });
});
