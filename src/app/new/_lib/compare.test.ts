import { describe, expect, it } from "vitest";
import { MAX_OTHERS, averageOf, othersOf, presets, samePoint, togglePeriod, type Choice, type Saved } from "./compare";
import { periodShort, type Period } from "./periods";

const dec: Period = { unit: "month", year: 2026, index: 12 };
const month = (year: number, index: number): Period => ({ unit: "month", year, index });
const last = (count: number, unit: Period["unit"] = "month"): Choice => ({ follow: "previous", count, unit });
const names = (base: Period, choice: Saved) => othersOf(base, choice).map((o) => periodShort(o.period));

describe("períodos comparados", () => {
  it("os seguidos andam com o principal", () => {
    expect(names(dec, null)).toEqual(["nov/26"]);
    expect(names(month(2026, 2), last(3))).toEqual(["jan/26", "dez/25", "nov/25"]);
    expect(names(dec, { follow: "year", count: 2, unit: "month" })).toEqual(["dez/25", "dez/24"]);
    expect(names({ unit: "quarter", year: 2026, index: 1 }, { follow: "year", count: 1, unit: "quarter" })).toEqual(["T1/25"]);
  });

  it("põe e tira sem trocar a cor dos que ficam", () => {
    let choice = togglePeriod(dec, last(3), month(2026, 10));
    expect(othersOf(dec, choice).map((o) => o.slot)).toEqual([0, 2]);
    choice = togglePeriod(dec, choice, month(2025, 12));
    expect(names(dec, choice)).toEqual(["nov/26", "set/26", "dez/25"]);
    expect(othersOf(dec, choice).map((o) => o.slot)).toEqual([0, 2, 1]);
  });

  it("o último não sai, o principal não entra e há um limite", () => {
    expect(togglePeriod(dec, null, month(2026, 11))).toBeNull();
    expect(togglePeriod(dec, null, dec)).toBeNull();
    const full = last(MAX_OTHERS);
    expect(togglePeriod(dec, full, month(2020, 1))).toBe(full);
  });

  it("escolhidos de outro tamanho, ou iguais ao principal, ficam de fora", () => {
    const choice: Choice = { picked: [{ period: month(2026, 11), slot: 0 }, { period: month(2026, 8), slot: 1 }] };
    expect(names(month(2026, 11), choice)).toEqual(["ago/26"]);
    expect(names({ unit: "year", year: 2026, index: 1 }, choice)).toEqual(["2025"]);
    expect(names(dec, choice)).toEqual(["nov/26", "ago/26"]);
    // "12 anteriores" em meses não pode virar 12 anos.
    expect(names({ unit: "year", year: 2026, index: 1 }, last(12))).toEqual(["2025"]);
  });

  it("atalhos só até onde há histórico", () => {
    const labels = (first: string | null) => presets(dec, first).map((p) => p.label);
    expect(labels("2022-01-05")).toEqual([
      "Mês anterior", "3 anteriores", "6 anteriores", "12 anteriores", "Mesmo mês nos últimos 4 anos",
    ]);
    expect(labels("2026-08-20")).toEqual(["Mês anterior", "3 anteriores"]);
    expect(labels("2025-12-31").at(-1)).toBe("Mesmo mês de 2025");
    expect(labels(null)).toEqual(["Mês anterior"]);
    expect(presets({ unit: "year", year: 2026, index: 1 }, "2024-05-01").map((p) => p.label)).toEqual([
      "Ano anterior", "2 anteriores",
    ]);
  });
});

describe("mesmo ponto", () => {
  const closed = { values: [10, 20, 30, 40], open: false };
  it("fechados comparam o total; em curso, o mesmo dia", () => {
    expect(samePoint({ values: [5, 6, 7], open: false }, closed)).toEqual([7, 40]);
    expect(samePoint({ values: [5, 6], open: true }, closed)).toEqual([6, 20]);
    expect(samePoint(closed, { values: [1], open: true })).toEqual([10, 1]);
    // Dia 30 de um mês contra fevereiro inteiro.
    expect(samePoint({ values: [1, 2, 3, 4, 5], open: true }, closed)).toEqual([5, 40]);
    expect(samePoint({ values: [], open: true }, closed)).toEqual([0, 0]);
  });
  it("média ignora quem está em curso quando o principal já fechou", () => {
    const running = { values: [2], open: true };
    expect(averageOf({ values: [5, 6], open: true }, [closed, { values: [0, 10, 90], open: false }])).toEqual({ value: 15, count: 2 });
    expect(averageOf(closed, [closed, running])).toEqual({ value: 40, count: 1 });
    expect(averageOf(closed, [running])).toBeNull();
  });
});
