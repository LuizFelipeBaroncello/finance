import { describe, expect, it } from "vitest";
import {
  comparableRange,
  dayTitle,
  monthsUpTo,
  periodLabel,
  periodOf,
  periodRange,
  periodShort,
  shiftPeriod,
} from "./periods";

describe("períodos", () => {
  it("anda entre anos nos dois sentidos", () => {
    expect(shiftPeriod({ unit: "month", year: 2026, index: 1 }, -1)).toEqual({ unit: "month", year: 2025, index: 12 });
    expect(shiftPeriod({ unit: "quarter", year: 2026, index: 4 }, 1)).toEqual({ unit: "quarter", year: 2027, index: 1 });
    expect(shiftPeriod({ unit: "semester", year: 2026, index: 1 }, -3)).toEqual({ unit: "semester", year: 2024, index: 2 });
    expect(shiftPeriod({ unit: "year", year: 2026, index: 1 }, -2)).toEqual({ unit: "year", year: 2024, index: 1 });
  });

  it("fecha o intervalo no último dia do mês, inclusive em ano bissexto", () => {
    expect(periodRange({ unit: "month", year: 2028, index: 2 })).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(periodRange({ unit: "quarter", year: 2026, index: 4 })).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(periodRange({ unit: "semester", year: 2026, index: 1 })).toEqual({ from: "2026-01-01", to: "2026-06-30" });
  });

  it("acha o período de uma data", () => {
    expect(periodOf("2026-12-31", "quarter").index).toBe(4);
    expect(periodOf("2026-07-01", "semester").index).toBe(2);
    expect(periodOf("2026-06-30", "semester").index).toBe(1);
  });

  it("escreve os rótulos", () => {
    const dez = { unit: "month", year: 2026, index: 12 } as const;
    expect(periodLabel(dez)).toBe("Dezembro 2026");
    expect(periodShort(dez)).toBe("dez/26");
    expect(dayTitle("2026-12-24", "2026-12-24")).toBe("Hoje");
    expect(dayTitle("2026-12-22", "2026-12-24")).toBe("Terça-feira, 22 de dezembro");
    expect(dayTitle("2025-12-31", "2026-12-24")).toBe("Quarta-feira, 31 de dezembro de 2025");
  });

  it("lista meses terminando no fim do período", () => {
    const months = monthsUpTo({ unit: "quarter", year: 2026, index: 1 }, 12);
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ unit: "month", year: 2025, index: 4 });
    expect(months[11]).toEqual({ unit: "month", year: 2026, index: 3 });
  });
});

describe("comparableRange", () => {
  const mar = { unit: "month", year: 2026, index: 3 } as const;
  const fev = { unit: "month", year: 2026, index: 2 } as const;

  it("corta o anterior no mesmo dia quando o atual está em curso", () => {
    expect(comparableRange(mar, fev, "2026-03-10")).toEqual({ from: "2026-02-01", to: "2026-02-10" });
  });
  it("não passa do fim de um mês mais curto", () => {
    expect(comparableRange(mar, fev, "2026-03-30")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });
  it("usa o período inteiro quando o atual já fechou", () => {
    expect(comparableRange(mar, fev, "2026-06-01")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });
});
