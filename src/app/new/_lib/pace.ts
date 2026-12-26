import type { FreeSpendingPlan, PlannedExpense, ProjectedDay } from "./free-spending";

export type PaceState = "bonus" | "within" | "over" | "empty";

export type Pace = {
  state: PaceState;
  /** Quanto o saldo está acima (positivo) ou abaixo do que o ritmo previa para hoje. */
  slack: number;
  /** O ritmo: a estimativa da pessoa ou, sem ela, o que faz o aporte durar o ciclo inteiro. */
  daily: number;
};

/** Folga a partir da qual o ciclo é considerado com bônus. */
export const PACE_BONUS = 1000;

/**
 * Compara o saldo de hoje com o que ainda será gasto, no ritmo, até o próximo
 * aporte. O que sobrou de ciclos anteriores entra como folga; o que
 * está planejado para um dia certo fica reservado até lá.
 */
export function paceOf(input: {
  cycle: ProjectedDay[];
  plan: FreeSpendingPlan;
  planned: PlannedExpense[];
  balanceToday: number;
  today: string;
}): Pace {
  const { cycle, plan, planned, balanceToday, today } = input;
  const days = Math.max(1, cycle.length);
  const inflow = cycle.reduce((s, d) => s + d.inflow, 0) || plan.monthly_amount;
  const inCycle = planned.filter(
    (p) => cycle.length > 0 && p.date >= cycle[0].date && p.date <= cycle[cycle.length - 1].date,
  );
  const sum = (list: PlannedExpense[]) => list.reduce((s, p) => s + p.amount, 0);
  const daily = plan.daily_estimate > 0 ? plan.daily_estimate : Math.max(0, inflow - sum(inCycle)) / days;
  const left = cycle.filter((d) => d.date > today).length;
  const slack = balanceToday - daily * left - sum(inCycle.filter((p) => p.date > today));

  // Meio centavo de tolerância: a divisão por dias deixa resíduo.
  const state: PaceState =
    balanceToday < 0.005
      ? "empty"
      : slack >= PACE_BONUS
        ? "bonus"
        : slack >= -0.005
          ? "within"
          : "over";
  return { state, slack, daily };
}
