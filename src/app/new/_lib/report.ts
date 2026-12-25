import { sumByCategory } from "./stats";
import type { Tx } from "./types";

export type ReportKind = "credit" | "debit";

export type ReportRow = {
  /** "debit:12"; a categoria 0 é "Sem categoria" e existe nos dois lados. */
  key: string;
  id: number;
  kind: ReportKind;
  name: string;
  /** Um valor por mês, de janeiro em diante. */
  values: number[];
};

/** Coluna que ordena: o nome, um mês (0 = janeiro), a média ou o total. */
export type SortKey = "name" | "average" | "total" | number;
export type Sort = { key: SortKey; dir: "asc" | "desc" };

export const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);

export const average = (values: number[], elapsed: number) =>
  elapsed > 0 ? sum(values.slice(0, elapsed)) / elapsed : 0;

/** Soma as linhas mês a mês. */
export function columnSums(rows: { values: number[] }[], months: number): number[] {
  return Array.from({ length: months }, (_, m) => sum(rows.map((r) => r.values[m])));
}

export function reportRows(
  txs: Tx[],
  months: number,
  nameOf: (categoryId: number) => string,
): ReportRow[] {
  const byMonth = Array.from({ length: months }, () => [] as Tx[]);
  for (const t of txs) byMonth[Number(t.date.slice(5, 7)) - 1]?.push(t);
  return (["credit", "debit"] as const).flatMap((kind) => {
    const sums = byMonth.map((list) => sumByCategory(list, kind));
    const ids = [...new Set(sums.flatMap((m) => [...m.keys()]))];
    return ids
      .map((id) => ({
        key: `${kind}:${id}`,
        id,
        kind,
        name: nameOf(id),
        values: sums.map((m) => m.get(id) ?? 0),
      }))
      .filter((r) => r.values.some((v) => v > 0));
  });
}

function sortValue(values: number[], key: SortKey, elapsed: number) {
  if (key === "average") return average(values, elapsed);
  return typeof key === "number" ? (values[key] ?? 0) : sum(values);
}

/** Ordena linhas ou grupos; empate cai na ordem alfabética. */
export function sortBy<T extends { name: string; values: number[] }>(
  list: T[],
  { key, dir }: Sort,
  elapsed: number,
): T[] {
  const sign = dir === "asc" ? 1 : -1;
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, "pt-BR");
  return [...list].sort((a, b) =>
    key === "name"
      ? sign * byName(a, b)
      : sign * (sortValue(a.values, key, elapsed) - sortValue(b.values, key, elapsed)) ||
        byName(a, b),
  );
}

/** Um toque ordena; tocar de novo na mesma coluna inverte. */
export function nextSort(current: Sort, key: SortKey): Sort {
  if (current.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: key === "name" ? "asc" : "desc" };
}
