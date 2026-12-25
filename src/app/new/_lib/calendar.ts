import { addDays, capitalize, daysBetween, monthName, periodOf, periodRange, type Period, type Range } from "./periods";
import type { Tx } from "./types";

/** Tamanho de cada quadrado do calendário. */
export type CalendarScale = "day" | "month" | "quarter" | "year";

export type CalendarCell = Range & {
  key: string;
  label: string;
  /** null nos dias: o detalhe deles é a lista de transações. */
  period: Period | null;
  in: number;
  out: number;
  count: number;
  /** Os meses de um trimestre. */
  parts: { label: string; in: number; out: number }[];
};

type Sums = { in: number; out: number; count: number };

const ZERO: Sums = { in: 0, out: 0, count: 0 };

/** Soma por prefixo da data: 10 caracteres = dia, 7 = mês, 4 = ano. */
function sumsBy(txs: Tx[], length: number) {
  const map = new Map<string, Sums>();
  for (const t of txs) {
    if (t.type === "transfer") continue;
    const key = t.date.slice(0, length);
    const s = map.get(key) ?? { ...ZERO };
    s.count += 1;
    if (t.type === "credit") s.in += t.amount;
    else s.out += t.amount;
    map.set(key, s);
  }
  return map;
}

const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

/**
 * Quadrados do calendário. `anchor` diz qual mês (dias) ou ano (meses e
 * trimestres) mostrar; a escala de anos cobre `years` inteiro.
 */
export function calendarCells(
  txs: Tx[],
  scale: CalendarScale,
  anchor: Period,
  years: { first: number; last: number },
): CalendarCell[] {
  if (scale === "day") {
    const { from, to } = periodRange(anchor);
    const sums = sumsBy(txs, 10);
    return Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => {
      const date = addDays(from, i);
      return {
        key: date,
        label: String(i + 1),
        period: null,
        from: date,
        to: date,
        parts: [],
        ...(sums.get(date) ?? ZERO),
      };
    });
  }

  const { year } = anchor;
  if (scale === "year") {
    const sums = sumsBy(txs, 4);
    return Array.from({ length: years.last - years.first + 1 }, (_, i) => {
      const period: Period = { unit: "year", year: years.first + i, index: 1 };
      return {
        key: String(period.year),
        label: String(period.year),
        period,
        ...periodRange(period),
        parts: [],
        ...(sums.get(String(period.year)) ?? ZERO),
      };
    });
  }

  const sums = sumsBy(txs, 7);
  const month = (m: number) => sums.get(monthKey(year, m)) ?? ZERO;
  if (scale === "month") {
    return Array.from({ length: 12 }, (_, i) => {
      const period: Period = { unit: "month", year, index: i + 1 };
      return {
        key: monthKey(year, i + 1),
        label: capitalize(monthName(i + 1)),
        period,
        ...periodRange(period),
        parts: [],
        ...month(i + 1),
      };
    });
  }
  return Array.from({ length: 4 }, (_, i) => {
    const period: Period = { unit: "quarter", year, index: i + 1 };
    const months = [1, 2, 3].map((n) => i * 3 + n);
    const total = months.map(month).reduce(
      (a, b) => ({ in: a.in + b.in, out: a.out + b.out, count: a.count + b.count }),
      ZERO,
    );
    return {
      key: `${year}-T${i + 1}`,
      label: `${i + 1}º tri`,
      period,
      ...periodRange(period),
      ...total,
      parts: months.map((m) => ({
        label: monthName(m).slice(0, 3),
        in: month(m).in,
        out: month(m).out,
      })),
    };
  });
}

export type CalendarSummary = {
  in: number;
  out: number;
  net: number;
  /** Quantos quadrados têm entrada, saída ou qualquer movimento. */
  withIn: number;
  withOut: number;
  withAny: number;
  /** Quadrados que já começaram: base das médias e dos "sem movimento". */
  started: number;
  topIn: CalendarCell | null;
  topOut: CalendarCell | null;
  maxNet: number;
};

export function summarizeCells(cells: CalendarCell[], today: string): CalendarSummary {
  const top = (pick: (c: CalendarCell) => number) =>
    cells.reduce<CalendarCell | null>(
      (best, c) => (pick(c) > (best ? pick(best) : 0) ? c : best),
      null,
    );
  const sum = (pick: (c: CalendarCell) => number) => cells.reduce((s, c) => s + pick(c), 0);
  const count = (test: (c: CalendarCell) => boolean) => cells.filter(test).length;
  const entradas = sum((c) => c.in);
  const saidas = sum((c) => c.out);
  return {
    in: entradas,
    out: saidas,
    net: entradas - saidas,
    withIn: count((c) => c.in > 0),
    withOut: count((c) => c.out > 0),
    withAny: count((c) => c.count > 0),
    // Lançamento com data futura também conta, senão a média passaria do total.
    started: count((c) => c.from <= today || c.count > 0),
    topIn: top((c) => c.in),
    topOut: top((c) => c.out),
    maxNet: Math.max(0, ...cells.map((c) => Math.abs(c.in - c.out))),
  };
}

/** O mês que a escala de dias abre quando o período escolhido é maior que um mês. */
export function monthWithin(period: Period, today: string): Period {
  if (period.unit === "month") return period;
  const { from, to } = periodRange(period);
  return periodOf(today >= from && today <= to ? today : to, "month");
}
