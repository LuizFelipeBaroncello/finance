import { addDays, capitalize, dayMonth, daysBetween, monthName, periodOf, periodRange, weekday, type Range } from "./periods";
import type { Tx } from "./types";

/** Em que fatias um período é desenhado. */
export type Grain = "day" | "week" | "month";

export type Bucket = Range & {
  key: string;
  /** Rótulo do eixo. */
  label: string;
  /** Nome por extenso, para o balão. */
  title: string;
};

export const GRAIN_LABEL: Record<Grain, string> = { day: "Dia", week: "Semana", month: "Mês" };

/** Fatias que fazem sentido para o tamanho do intervalo, e a que abre primeiro. */
export function grainsFor(range: Range): { options: Grain[]; initial: Grain } {
  const days = daysBetween(range.from, range.to) + 1;
  if (days <= 31) return { options: ["day", "week"], initial: "day" };
  if (days <= 93) return { options: ["day", "week", "month"], initial: "week" };
  return { options: ["week", "month"], initial: "month" };
}

/** Último dia da fatia que começa em `from`. Semanas vão de domingo a sábado. */
function endOf(from: string, grain: Grain) {
  if (grain === "day") return from;
  if (grain === "week") return addDays(from, 6 - weekday(from));
  return periodRange(periodOf(from, "month")).to;
}

/**
 * Fatias do intervalo, recortadas nas pontas. `until` corta o que ainda não
 * aconteceu, para o gráfico não terminar numa fila de zeros.
 */
export function buckets(range: Range, grain: Grain, until?: string): Bucket[] {
  const end = until && until < range.to ? until : range.to;
  const out: Bucket[] = [];
  for (let from = range.from; from <= end; ) {
    const natural = endOf(from, grain);
    const to = natural < range.to ? natural : range.to;
    const month = Number(from.slice(5, 7));
    out.push({
      key: from,
      from,
      to,
      label: grain === "month" ? monthName(month).slice(0, 3) : dayMonth(from),
      title:
        grain === "month"
          ? `${capitalize(monthName(month))} ${from.slice(0, 4)}`
          : from === to
            ? dayMonth(from)
            : `${dayMonth(from)} a ${dayMonth(to)}`,
    });
    from = addDays(to, 1);
  }
  return out;
}

/** Soma `value` de cada transação na fatia em que ela cai. */
export function sumByBucket(txs: Tx[], list: Bucket[], value: (t: Tx) => number): number[] {
  const sums = list.map(() => 0);
  for (const t of txs) {
    // Busca binária: as fatias são contíguas e estão em ordem.
    let low = 0;
    let high = list.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (t.date < list[mid].from) high = mid - 1;
      else if (t.date > list[mid].to) low = mid + 1;
      else {
        sums[mid] += value(t);
        break;
      }
    }
  }
  return sums;
}

/** Posições que recebem rótulo no eixo: as pontas e algumas no meio. */
export function axisTicks(list: { label: string }[], count = 5): { at: number; label: string }[] {
  const n = Math.min(count, list.length);
  const at = Array.from({ length: n }, (_, i) =>
    n === 1 ? 0 : Math.round((i * (list.length - 1)) / (n - 1)),
  );
  return at.map((i) => ({ at: i, label: list[i].label }));
}

