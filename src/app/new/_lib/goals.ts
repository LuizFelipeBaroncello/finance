import { daysBetween, periodRange, type Period, type PeriodUnit } from "./periods";
import { sumByCategory } from "./stats";
import type { Category, Tx } from "./types";

export type PeriodGoal = {
  id: number;
  macroId: number | null;
  categoryId: number | null;
  unit: Exclude<PeriodUnit, "month">;
  /** null = vale para todos os períodos dessa unidade. */
  year: number | null;
  index: number | null;
  /** cap = teto de gasto; target = valor a alcançar. */
  kind: "cap" | "target";
  amount: number;
};

export type GoalProgress = PeriodGoal & { done: number; ratio: number };

/**
 * Metas que valem em `period`. A meta de um período específico substitui a que
 * se repete, para o mesmo alvo e o mesmo tipo.
 */
export function goalsFor(goals: PeriodGoal[], period: Period): PeriodGoal[] {
  const chosen = new Map<string, PeriodGoal>();
  for (const g of goals) {
    if (g.unit !== period.unit) continue;
    const specific = g.year !== null;
    if (specific && (g.year !== period.year || (g.unit !== "year" && g.index !== period.index))) {
      continue;
    }
    const key = `${g.macroId ?? ""}:${g.categoryId ?? ""}:${g.kind}`;
    if (specific || !chosen.has(key)) chosen.set(key, g);
  }
  return [...chosen.values()];
}

/** Quanto já foi realizado de cada meta, com as transações do período. */
export function goalProgress(goals: PeriodGoal[], txs: Tx[], categories: Category[]): GoalProgress[] {
  const debit = sumByCategory(txs, "debit");
  const credit = sumByCategory(txs, "credit");
  return goals.map((g) => {
    const done = categories
      .filter((c) => (g.categoryId !== null ? c.id === g.categoryId : c.macroId === g.macroId))
      .reduce(
        (sum, c) =>
          // Macro soma só saídas; categoria de receita soma o que entrou nela.
          sum + ((g.categoryId !== null && c.type === "credit" ? credit : debit).get(c.id) ?? 0),
        0,
      );
    return { ...g, done, ratio: g.amount > 0 ? done / g.amount : done > 0 ? 1 : 0 };
  });
}

/** Fração do período que já passou; null fora dele. */
export function elapsedShare(period: Period, today: string): number | null {
  const { from, to } = periodRange(period);
  if (today < from || today > to) return null;
  return (daysBetween(from, today) + 1) / (daysBetween(from, to) + 1);
}
