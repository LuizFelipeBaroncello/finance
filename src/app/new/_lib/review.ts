import type { ClassifiedRow, ProvisionalRow } from "@/lib/transactions/types";
import { addDays } from "./periods";

/** O Pluggy pode trazer a mesma transação com um dia de diferença (fuso). */
const DUP_DAY_TOLERANCE = 1;

type Comparable = { accountId: number; date: string; description: string; amount: number };

const keyOf = (accountId: number, date: string, description: string, amount: number) =>
  `${accountId}|${date.slice(0, 10)}|${description.trim()}|${Math.abs(amount).toFixed(2)}`;

/** Marca como duplicada (e descartada) a linha que já existe entre as confirmadas. */
export function flagDuplicates<T extends ProvisionalRow>(rows: T[], confirmed: Comparable[]): T[] {
  const known = new Set<string>();
  for (const c of confirmed) {
    for (let d = -DUP_DAY_TOLERANCE; d <= DUP_DAY_TOLERANCE; d++) {
      known.add(keyOf(c.accountId, addDays(c.date, d), c.description, c.amount));
    }
  }
  return rows.map((r) =>
    known.has(keyOf(r.accountId, r.date, r.description, r.amount))
      ? { ...r, duplicate: true, ignored: true }
      : r,
  );
}

export function duplicateWindow(rows: { date: string }[]) {
  const dates = rows.map((r) => r.date).sort();
  return {
    from: addDays(dates[0], -DUP_DAY_TOLERANCE),
    to: addDays(dates[dates.length - 1], DUP_DAY_TOLERANCE),
  };
}

export type RowState = "ready" | "pending" | "discard";

/** "pending" = ainda precisa de categoria (ou de um ok para ficar sem). */
export function rowState(row: ClassifiedRow & { noCategoryOk?: boolean }): RowState {
  if (row.ignored) return "discard";
  if (row.suggestedType === "transfer") return "ready";
  return row.suggestedCategoryId != null || row.noCategoryOk ? "ready" : "pending";
}
