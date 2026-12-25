import { describe, expect, it } from "vitest";
import { axisTicks, buckets, grainsFor, sumByBucket } from "./buckets";
import { calendarCells, monthWithin, summarizeCells } from "./calendar";
import { TRANSFER_OUT, buildFlow, layoutSankey, squarify, withoutHidden, type FlowLookup } from "./flow";
import { parsePeriod, periodParam, type Period } from "./periods";
import { average, columnSums, nextSort, reportRows, sortBy, sum } from "./report";
import { NO_CATEGORY, totals } from "./stats";
import type { Kind, Tx } from "./types";

let id = 0;
const tx = (date: string, amount: number, type: Kind, categoryIds: number[] = []): Tx => ({
  id: ++id,
  accountId: 1,
  date,
  description: "x",
  amount: Math.abs(amount),
  signed: amount,
  type,
  categoryIds,
});

const txs = [
  tx("2026-01-05", 5000, "credit", [9]),
  tx("2026-01-10", 1500, "debit", [1]),
  tx("2026-01-10", 300, "debit", [1, 2]),
  tx("2026-02-28", 200, "debit"),
  tx("2026-03-31", 1000, "debit", [2]),
  tx("2026-03-15", -700, "transfer"),
  tx("2025-12-31", 80, "debit", [2]),
];
const year2026 = txs.filter((t) => t.date.startsWith("2026"));

describe("periodParam", () => {
  it("vai e volta para todos os tamanhos", () => {
    const list: Period[] = [
      { unit: "month", year: 2026, index: 3 },
      { unit: "month", year: 2026, index: 12 },
      { unit: "quarter", year: 2026, index: 4 },
      { unit: "semester", year: 2025, index: 2 },
      { unit: "year", year: 2024, index: 1 },
    ];
    for (const p of list) expect(parsePeriod(periodParam(p))).toEqual(p);
  });
  it("recusa o que não é período", () => {
    for (const bad of [null, "", "2026-13", "2026-T5", "26", "2026-1", "x2026"]) {
      expect(parsePeriod(bad)).toBeNull();
    }
  });
});

describe("buckets", () => {
  const march = { from: "2026-03-01", to: "2026-03-31" };
  it("cobre o intervalo sem buraco nem sobreposição", () => {
    for (const grain of ["day", "week", "month"] as const) {
      const range = { from: "2026-01-01", to: "2026-12-31" };
      const list = buckets(range, grain);
      expect(list[0].from).toBe(range.from);
      expect(list.at(-1)!.to).toBe(range.to);
      const next = (d: string) => new Date(Date.parse(d) + 86_400_000).toISOString().slice(0, 10);
      list.slice(1).forEach((b, i) => expect(b.from).toBe(next(list[i].to)));
    }
  });
  it("recorta a semana no começo do mês e para em hoje", () => {
    // 1º de março de 2026 é domingo; abril começa numa quarta.
    expect(buckets(march, "week")[0]).toMatchObject({ from: "2026-03-01", to: "2026-03-07" });
    expect(buckets({ from: "2026-04-01", to: "2026-04-30" }, "week")[0].to).toBe("2026-04-04");
    expect(buckets(march, "day", "2026-03-10")).toHaveLength(10);
    expect(buckets(march, "day", "2026-02-10")).toHaveLength(0);
  });
  it("soma cada transação na sua fatia", () => {
    const list = buckets({ from: "2026-01-01", to: "2026-03-31" }, "month");
    expect(sumByBucket(txs, list, (t) => (t.type === "debit" ? t.amount : 0))).toEqual([1800, 200, 1000]);
  });
  it("escolhe a fatia pelo tamanho", () => {
    expect(grainsFor(march).initial).toBe("day");
    expect(grainsFor({ from: "2026-01-01", to: "2026-03-31" }).initial).toBe("week");
    expect(grainsFor({ from: "2026-01-01", to: "2026-12-31" }).options).not.toContain("day");
  });
  it("rotula as pontas do eixo", () => {
    expect(axisTicks(buckets(march, "day"), 3).map((t) => t.at)).toEqual([0, 15, 30]);
    expect(axisTicks([{ label: "a" }])).toEqual([{ at: 0, label: "a" }]);
    expect(axisTicks([])).toEqual([]);
  });
});

describe("calendário", () => {
  const anchor: Period = { unit: "month", year: 2026, index: 1 };
  const years = { first: 2025, last: 2026 };
  it("todas as escalas batem com o total do período", () => {
    const t = totals(year2026);
    for (const scale of ["month", "quarter"] as const) {
      const s = summarizeCells(calendarCells(txs, scale, anchor, years), "2026-12-31");
      expect([s.in, s.out, s.net]).toEqual([t.in, t.out, t.net]);
    }
    const all = summarizeCells(calendarCells(txs, "year", anchor, years), "2026-12-31");
    expect(all.out).toBe(totals(txs).out);
    expect(all.topOut?.key).toBe("2026");
  });
  it("transferência não conta como movimento", () => {
    const cells = calendarCells(txs, "month", anchor, years);
    expect(cells[2]).toMatchObject({ in: 0, out: 1000, count: 1 });
  });
  it("o trimestre traz os três meses", () => {
    const [q1] = calendarCells(txs, "quarter", anchor, years);
    expect(q1.parts.map((p) => p.out)).toEqual([1800, 200, 1000]);
  });
  it("média conta só o que já começou", () => {
    const cells = calendarCells(txs, "day", anchor, years);
    expect(cells).toHaveLength(31);
    const s = summarizeCells(cells, "2026-01-12");
    expect(s).toMatchObject({ started: 12, withOut: 1, withIn: 1, withAny: 2 });
  });
  it("abre os dias no mês atual, ou no último do período já fechado", () => {
    const q1: Period = { unit: "quarter", year: 2026, index: 1 };
    expect(monthWithin(q1, "2026-02-10").index).toBe(2);
    expect(monthWithin(q1, "2026-10-10").index).toBe(3);
  });
});

describe("relatório", () => {
  const rows = reportRows(year2026, 3, (c) => ({ 1: "Mercado", 2: "Bar", 9: "Salário" })[c] ?? "Sem categoria");
  it("os meses somam o mesmo que o período", () => {
    const debit = rows.filter((r) => r.kind === "debit");
    expect(columnSums(debit, 3)).toEqual([1800, 200, 1000]);
    expect(sum(debit.flatMap((r) => r.values))).toBe(totals(year2026).out);
    expect(debit.find((r) => r.id === NO_CATEGORY)?.values).toEqual([0, 200, 0]);
  });
  it("ordena por nome, mês, média e total, nos dois sentidos", () => {
    const debit = rows.filter((r) => r.kind === "debit");
    const names = (key: Parameters<typeof nextSort>[1], dir: "asc" | "desc") =>
      sortBy(debit, { key, dir }, 3).map((r) => r.name);
    expect(names("name", "asc")).toEqual(["Bar", "Mercado", "Sem categoria"]);
    expect(names("total", "desc")).toEqual(["Mercado", "Bar", "Sem categoria"]);
    expect(names(2, "desc")).toEqual(["Bar", "Mercado", "Sem categoria"]);
    expect(names("average", "asc")).toEqual(["Sem categoria", "Bar", "Mercado"]);
  });
  it("tocar de novo inverte; coluna nova começa do maior", () => {
    expect(nextSort({ key: "total", dir: "desc" }, "total").dir).toBe("asc");
    expect(nextSort({ key: "total", dir: "asc" }, 4)).toEqual({ key: 4, dir: "desc" });
    expect(nextSort({ key: "total", dir: "desc" }, "name").dir).toBe("asc");
  });
  it("média ignora os meses que não começaram", () => {
    expect(average([100, 200, 0, 0], 2)).toBe(150);
    expect(average([1], 0)).toBe(0);
  });
});

describe("fluxo", () => {
  const look: FlowLookup = {
    macros: [
      { id: 7, name: "Essencial" },
      { id: 8, name: "Lazer" },
    ],
    macroOf: (c) => ({ 1: 7, 2: 8 })[c] ?? null,
    nameOf: (c) => `c${c}`,
    macroColor: (i) => `m${i}`,
    incomeColor: "in",
    neutral: "n",
  };
  it("bate com os totais e separa quem não tem macro", () => {
    const flow = buildFlow(year2026, look, false);
    const t = totals(year2026);
    expect([flow.in, flow.out, flow.left]).toEqual([t.in, t.out, t.net]);
    expect(flow.groups.map((g) => [g.name, g.value])).toEqual([
      ["Essencial", 1650],
      ["Lazer", 1150],
      ["Sem macro", 200],
    ]);
  });
  it("transferência só entra quando pedida", () => {
    const flow = buildFlow(year2026, look, true);
    expect(flow.out).toBe(3700);
    expect(flow.groups.at(-1)?.entries[0].key).toBe(TRANSFER_OUT);
  });
  it("desligar uma categoria recalcula a sobra", () => {
    const flow = withoutHidden(buildFlow(year2026, look, false), new Set(["out:2"]));
    expect(flow.groups.map((g) => g.name)).toEqual(["Essencial", "Sem macro"]);
    expect(flow.left).toBe(5000 - 1850);
  });
  it("faixas entram e saem do total na medida exata", () => {
    for (const macros of [true, false]) {
      for (const list of [year2026, year2026.filter((t) => t.type === "debit")]) {
        const { nodes, links, height } = layoutSankey(buildFlow(list, look, false), {
          macros,
          sort: "desc",
          deficitColor: "x",
        });
        const hub = nodes.find((n) => n.key === "hub")!;
        const side = (pick: (l: (typeof links)[number]) => boolean) =>
          links.filter(pick).reduce((s, l) => s + l.height, 0);
        expect(side((l) => l.to === "hub")).toBeCloseTo(hub.height);
        expect(side((l) => l.from === "hub")).toBeCloseTo(hub.height);
        for (const n of nodes) {
          expect(n.y).toBeGreaterThanOrEqual(0);
          expect(n.y + n.height).toBeLessThanOrEqual(height + 0.01);
        }
      }
    }
    expect(layoutSankey(buildFlow([], look, false), { macros: true, sort: "default", deficitColor: "x" }).nodes).toEqual([]);
  });
  it("o mapa preenche o retângulo sem sair dele", () => {
    const rect = { x: 0, y: 0, w: 300, h: 200 };
    const tiles = squarify([5, 90, 30, 0, 12, 1].map((value) => ({ value })), rect);
    expect(tiles).toHaveLength(5);
    expect(tiles.reduce((s, t) => s + t.w * t.h, 0)).toBeCloseTo(60_000);
    for (const t of tiles) {
      expect(t.x + t.w).toBeLessThanOrEqual(300.01);
      expect(t.y + t.h).toBeLessThanOrEqual(200.01);
    }
  });
});
