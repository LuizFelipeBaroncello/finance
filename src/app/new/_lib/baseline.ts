import { median } from "@/lib/housing/history";
import { cumulative, inRange, sumByDate } from "./stats";
import { periodRange, shiftPeriod, type Period } from "./periods";
import type { Tx } from "./types";

export const BASELINE_MONTHS = 12;

/** Um gasto sozinho que pesa mais que isto do mês típico é candidato a atípico. */
const SINGLE_SHARE = 0.3;
/** Repetiu em tantos meses, com valor parecido: é rotina (aluguel), não exceção. */
const ROUTINE_MONTHS = 4;
/** Mês que, já sem os gastos atípicos, ainda foge tanto do típico sai da conta. */
const MONTH_HIGH = 2;
const MONTH_LOW = 0.35;

export type Baseline = {
  /** Gasto acumulado médio até cada dia, do 1º ao 31º. */
  curve: number[];
  /** Média do mês inteiro. */
  total: number;
  months: number;
  /** Gastos deixados de fora, do maior para o menor. */
  outliers: Tx[];
  /** Meses inteiros deixados de fora. */
  skipped: { month: Period; total: number }[];
};

/**
 * Como costuma ser um mês seu: média dos 12 meses anteriores a `month`, sem os
 * gastos fora da curva (um carro, uma entrada de imóvel) e sem os meses que
 * continuam destoando depois disso.
 */
export function baselineOf(txs: Tx[], month: Period): Baseline | null {
  const months = Array.from({ length: BASELINE_MONTHS }, (_, i) => shiftPeriod(month, i - BASELINE_MONTHS));
  const byMonth = months
    .map((m) => ({ month: m, txs: inRange(txs, periodRange(m)).filter((t) => t.type === "debit") }))
    .filter((m) => m.txs.length > 0);
  if (byMonth.length === 0) return null;

  const sum = (list: Tx[]) => list.reduce((s, t) => s + t.amount, 0);
  const typical = median(byMonth.map((m) => sum(m.txs)));
  const outliers = byMonth
    .flatMap((m) => m.txs)
    .filter((t) => t.amount > typical * SINGLE_SHARE && !isRoutine(t, byMonth))
    .sort((a, b) => b.amount - a.amount);
  const dropped = new Set(outliers.map((t) => t.id));

  const cleaned = byMonth.map((m) => {
    const kept = m.txs.filter((t) => !dropped.has(t.id));
    return { month: m.month, txs: kept, total: sum(kept) };
  });
  const center = median(cleaned.map((m) => m.total));
  const usual = cleaned.filter((m) => m.total <= center * MONTH_HIGH && m.total >= center * MONTH_LOW);
  const used = usual.length > 0 ? usual : cleaned;

  const curves = used.map((m) => cumulative(sumByDate(m.txs, "debit"), periodRange(m.month)));
  const curve = Array.from(
    { length: 31 },
    // Mês curto repete o último dia, senão a média cairia no fim da curva.
    (_, day) => curves.reduce((s, c) => s + c[Math.min(day, c.length - 1)], 0) / curves.length,
  );
  return {
    curve,
    total: curve[30],
    months: used.length,
    outliers,
    skipped: cleaned.filter((m) => !used.includes(m)).map(({ month: m, total }) => ({ month: m, total })),
  };
}

function isRoutine(tx: Tx, byMonth: { txs: Tx[] }[]) {
  const alike = byMonth.filter((m) =>
    m.txs.some(
      (t) =>
        t.categoryIds[0] === tx.categoryIds[0] && Math.abs(t.amount - tx.amount) <= tx.amount * 0.15,
    ),
  );
  return alike.length >= ROUTINE_MONTHS;
}
