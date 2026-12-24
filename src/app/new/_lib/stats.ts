import { addDays, daysBetween, type Range } from "./periods";
import type { Kind, Tx } from "./types";

/** Chave das transações sem categoria nos agrupamentos. */
export const NO_CATEGORY = 0;

export type Totals = { in: number; out: number; net: number; count: number };

export function inRange(txs: Tx[], { from, to }: Range) {
  return txs.filter((t) => t.date >= from && t.date <= to);
}

/** Transferências entre contas não contam como entrada nem saída. */
export function totals(txs: Tx[]): Totals {
  let entradas = 0;
  let saidas = 0;
  let count = 0;
  for (const t of txs) {
    if (t.type === "transfer") continue;
    count += 1;
    if (t.type === "credit") entradas += t.amount;
    else saidas += t.amount;
  }
  return { in: entradas, out: saidas, net: entradas - saidas, count };
}

export function sumByDate(txs: Tx[], kind: Kind) {
  const map = new Map<string, number>();
  for (const t of txs) {
    if (t.type === kind) map.set(t.date, (map.get(t.date) ?? 0) + t.amount);
  }
  return map;
}

/** Acumulado dia a dia do período; `until` corta os dias que ainda não chegaram. */
export function cumulative(byDate: Map<string, number>, range: Range, until?: string): number[] {
  const last = until && until < range.to ? until : range.to;
  const out: number[] = [];
  let sum = 0;
  for (let i = 0, n = daysBetween(range.from, last); i <= n; i++) {
    sum += byDate.get(addDays(range.from, i)) ?? 0;
    out.push(sum);
  }
  return out;
}

/**
 * Soma por categoria. Uma transação com N categorias divide o valor entre elas,
 * para o total das categorias bater com o total do período.
 */
export function sumByCategory(txs: Tx[], kind: Kind) {
  const map = new Map<number, number>();
  for (const t of txs) {
    if (t.type !== kind) continue;
    const ids = t.categoryIds.length ? t.categoryIds : [NO_CATEGORY];
    for (const id of ids) map.set(id, (map.get(id) ?? 0) + t.amount / ids.length);
  }
  return map;
}

/** Reagrupa somas por categoria nas macros; sem macro cai em NO_CATEGORY. */
export function rollUpToMacro(
  byCategory: Map<number, number>,
  macroOf: (categoryId: number) => number | null,
) {
  const map = new Map<number, number>();
  for (const [id, value] of byCategory) {
    const macro = macroOf(id) ?? NO_CATEGORY;
    map.set(macro, (map.get(macro) ?? 0) + value);
  }
  return map;
}

export function groupByDay(txs: Tx[]): { date: string; items: Tx[]; net: number }[] {
  const map = new Map<string, Tx[]>();
  for (const t of txs) {
    const list = map.get(t.date);
    if (list) list.push(t);
    else map.set(t.date, [t]);
  }
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([date, items]) => ({ date, items, net: totals(items).net }));
}

/** Variação relativa; null quando não há base de comparação. */
export function change(current: number, previous: number): number | null {
  return previous > 0 ? (current - previous) / previous : null;
}
