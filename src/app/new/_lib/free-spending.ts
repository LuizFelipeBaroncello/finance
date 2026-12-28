import {
  averageDailySpend,
  buildProjection,
  type Projection,
} from "@/app/(app)/horizon/lib/projection";
import type { FreeSpendingPlan, PlannedExpense, ProjectedDay } from "@/app/(app)/horizon/types";
import { FIXED_SINCE, cellsOf, comesFromFree, fixedTxIds, happens, isOpen, type BillData, type Cell } from "./bills";
import { addDays, monthsBetween } from "./periods";
import type { Category, Tx } from "./types";

export type { FreeSpendingPlan, PlannedExpense, ProjectedDay, Projection };

export const HISTORY_DAYS = 90;

/** Gasto com data e valor certos: anotado no plano ou conta que não é fixa. */
export type Reserved = Pick<PlannedExpense, "date" | "description" | "amount">;

/**
 * Regra até FIXED_SINCE, a mesma da tela /horizon. Gasto líquido de uso livre:
 * saídas consomem saldo, entradas (estornos) devolvem. Com várias categorias,
 * conta só a fração das que são de uso livre.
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

/** Onde e quando a conta que não é fixa pesa no uso livre. */
function reservedFor(c: Cell, today: string): Reserved {
  const paidBy = c.dueDate < today ? c.dueDate : today;
  return {
    date: isOpen(c) ? c.dueDate : (c.tx?.date ?? paidBy),
    description: c.bill.name,
    amount: c.expected,
  };
}

export type FreeSpending = Projection & {
  realByDate: Record<string, number>;
  /** Gastos planejados e contas que não são fixas. */
  reserved: Reserved[];
  historicDaily: number;
  /** Dias do ciclo atual: do último aporte até a véspera do próximo. */
  cycle: ProjectedDay[];
  timeline: ProjectedDay[];
};

export function computeFreeSpending(input: {
  plan: FreeSpendingPlan;
  monthOverrides: Record<string, number>;
  planned: PlannedExpense[];
  bills: BillData;
  txs: Tx[];
  categories: Category[];
  today: string;
}): FreeSpending {
  const { plan, monthOverrides, planned, bills, txs, categories, today } = input;
  const cells = billCells(bills, plan.start_date, txs, today);
  const fixed = fixedTxIds(bills, cells, txs, today);
  const isFree = freeCategoryTest(plan, categories);
  const realByDate: Record<string, number> = {};
  for (const t of txs) {
    if (t.date > today) continue;
    const spend =
      t.date < FIXED_SINCE ? freeSpendOf(t, isFree) : t.type === "debit" && !fixed.has(t.id) ? t.amount : 0;
    if (spend !== 0) realByDate[t.date] = (realByDate[t.date] ?? 0) + spend;
  }

  const reserved: Reserved[] = [
    ...planned,
    ...cells.filter((c) => comesFromFree(c) && happens(c)).map((c) => reservedFor(c, today)),
  ];
  const projection = buildProjection({
    plan,
    monthOverrides,
    planned: reserved,
    realByDate,
    today,
    monthsAhead: MONTHS_AHEAD,
  });
  const timeline = projection.months.flatMap((m) => m.days).filter((d) => d !== null);
  return {
    ...projection,
    realByDate,
    reserved,
    historicDaily: averageDailySpend(realByDate, today, HISTORY_DAYS),
    cycle: cycleDays(timeline, today, projection.summary.nextPayday),
    timeline,
  };
}

const MONTHS_AHEAD = 12;

/** As contas de todo o período em que a regra nova vale: do histórico ao fim da projeção. */
function billCells(bills: BillData, start: string, txs: Tx[], today: string): Cell[] {
  const history = addDays(today, -HISTORY_DAYS);
  const oldest = start < history ? start : history;
  const since = oldest > FIXED_SINCE ? oldest : FIXED_SINCE;
  const until = addDays(start > today ? start : today, 31 * MONTHS_AHEAD);
  // Um mês de margem: a conta de dezembro pode ser paga em janeiro.
  const months = monthsBetween(addDays(since, -31), until);
  return [...cellsOf(bills, months, txs, today).values()].flat();
}

export function cycleDays(timeline: ProjectedDay[], today: string, nextPayday: string | null) {
  let start = 0;
  timeline.forEach((d, i) => {
    if (d.date <= today && d.inflow > 0) start = i;
  });
  const end = nextPayday ? timeline.findIndex((d) => d.date === nextPayday) : timeline.length;
  return timeline.slice(start, Math.min(end, start + 31));
}
