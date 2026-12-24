import {
  averageDailySpend,
  buildProjection,
  type Projection,
} from "@/app/(app)/horizon/lib/projection";
import type { FreeSpendingPlan, PlannedExpense, ProjectedDay } from "@/app/(app)/horizon/types";
import type { Category, Tx } from "./types";

export type { FreeSpendingPlan, PlannedExpense, ProjectedDay, Projection };

export const HISTORY_DAYS = 90;

/**
 * Gasto líquido de uso livre: saídas consomem saldo, entradas (estornos)
 * devolvem. Com várias categorias, conta só a fração das que são de uso livre.
 * Mesma regra da tela /horizon.
 */
export function freeSpendOf(tx: Tx, isFree: (categoryId: number) => boolean) {
  if (tx.categoryIds.length === 0) return 0;
  const matched = tx.categoryIds.filter(isFree).length;
  if (matched === 0) return 0;
  const isOutflow = tx.type === "transfer" ? tx.signed < 0 : tx.type === "debit";
  const value = tx.amount * (matched / tx.categoryIds.length);
  return isOutflow ? value : -value;
}

export function freeCategoryTest(plan: FreeSpendingPlan, categories: Category[]) {
  const macros = new Set(plan.macro_category_ids);
  const direct = new Set(plan.category_ids);
  const free = new Set(
    categories
      .filter((c) => direct.has(c.id) || (c.macroId != null && macros.has(c.macroId)))
      .map((c) => c.id),
  );
  return (id: number) => free.has(id);
}

export type FreeSpending = Projection & {
  realByDate: Record<string, number>;
  historicDaily: number;
  /** Dias do ciclo atual: do último aporte até a véspera do próximo. */
  cycle: ProjectedDay[];
  timeline: ProjectedDay[];
};

export function computeFreeSpending(input: {
  plan: FreeSpendingPlan;
  monthOverrides: Record<string, number>;
  planned: PlannedExpense[];
  txs: Tx[];
  categories: Category[];
  today: string;
}): FreeSpending {
  const { plan, monthOverrides, planned, txs, categories, today } = input;
  const isFree = freeCategoryTest(plan, categories);
  const realByDate: Record<string, number> = {};
  for (const t of txs) {
    if (t.date > today) continue;
    const spend = freeSpendOf(t, isFree);
    if (spend !== 0) realByDate[t.date] = (realByDate[t.date] ?? 0) + spend;
  }

  const projection = buildProjection({ plan, monthOverrides, planned, realByDate, today });
  const timeline = projection.months.flatMap((m) => m.days).filter((d) => d !== null);
  return {
    ...projection,
    realByDate,
    historicDaily: averageDailySpend(realByDate, today, HISTORY_DAYS),
    cycle: cycleDays(timeline, today, projection.summary.nextPayday),
    timeline,
  };
}

export function cycleDays(timeline: ProjectedDay[], today: string, nextPayday: string | null) {
  let start = 0;
  timeline.forEach((d, i) => {
    if (d.date <= today && d.inflow > 0) start = i;
  });
  const end = nextPayday ? timeline.findIndex((d) => d.date === nextPayday) : timeline.length;
  return timeline.slice(start, Math.min(end, start + 31));
}
