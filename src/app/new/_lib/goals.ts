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
  /** null = meta sem valor, só com descrição. */
  amount: number | null;
  description: string;
  /** Períodos já marcados à mão; os que faltam estão em aberto. */
  results: { year: number; index: number; achieved: boolean }[];
};

export type GoalProgress = PeriodGoal & {
  done: number;
  /** null quando não há como medir pelas transações (sem valor ou sem categoria). */
  ratio: number | null;
};

const hasScope = (g: PeriodGoal) => g.macroId !== null || g.categoryId !== null;

/**
 * Metas que valem em `period`. A meta de um período específico substitui a que
 * se repete, para o mesmo alvo e o mesmo tipo; as sem categoria convivem todas.
 */
export function goalsFor(goals: PeriodGoal[], period: Period): PeriodGoal[] {
  const chosen = new Map<string, PeriodGoal>();
  for (const g of goals) {
    if (g.unit !== period.unit) continue;
    const specific = g.year !== null;
    if (specific && g.year !== period.year) continue;
    if (g.unit !== "year" && g.index !== null && g.index !== period.index) continue;
    const key = hasScope(g) ? `${g.macroId ?? ""}:${g.categoryId ?? ""}:${g.kind}` : `#${g.id}`;
    if (specific || !chosen.has(key)) chosen.set(key, g);
  }
  return [...chosen.values()];
}

/** Quanto já foi realizado de cada meta, com as transações do período. */
export function goalProgress(goals: PeriodGoal[], txs: Tx[], categories: Category[]): GoalProgress[] {
  const debit = sumByCategory(txs, "debit");
  const credit = sumByCategory(txs, "credit");
  return goals.map((g) => {
    if (!hasScope(g)) return { ...g, done: 0, ratio: null };
    const done = categories
      .filter((c) => (g.categoryId !== null ? c.id === g.categoryId : c.macroId === g.macroId))
      .reduce(
        (sum, c) =>
          // Macro soma só saídas; categoria de receita soma o que entrou nela.
          sum + ((g.categoryId !== null && c.type === "credit" ? credit : debit).get(c.id) ?? 0),
        0,
      );
    const ratio = g.amount === null ? null : g.amount > 0 ? done / g.amount : done > 0 ? 1 : 0;
    return { ...g, done, ratio };
  });
}

/** Resultado marcado para o período; null = em aberto. */
export function resultIn(goal: PeriodGoal, period: Period): boolean | null {
  return (
    goal.results.find((r) => r.year === period.year && r.index === period.index)?.achieved ?? null
  );
}

/** Fração do período que já passou; null fora dele. */
export function elapsedShare(period: Period, today: string): number | null {
  const { from, to } = periodRange(period);
  if (today < from || today > to) return null;
  return (daysBetween(from, today) + 1) / (daysBetween(from, to) + 1);
}
