import { describe, expect, it } from "vitest";
import type { FreeSpendingPlan, ProjectedDay } from "./free-spending";
import { paceOf } from "./pace";
import { addDays } from "./periods";

const plan: FreeSpendingPlan = {
  start_date: "2026-11-01",
  monthly_amount: 3000,
  pay_day: 1,
  daily_estimate: 0,
  warning_pct: 20,
  macro_category_ids: [],
  category_ids: [],
};
const cycle: ProjectedDay[] = Array.from({ length: 30 }, (_, i) => ({
  date: addDays("2026-11-01", i),
  day: i + 1,
  kind: "past",
  inflow: i === 0 ? 3000 : 0,
  outflow: 0,
  balance: 0,
  status: "positive",
}));
const at = (day: number, balanceToday: number, planned: { date: string; amount: number }[] = []) =>
  paceOf({
    cycle,
    plan,
    planned: planned.map((p, i) => ({ ...p, free_spending_planned_id: i, description: "" })),
    balanceToday,
    today: `2026-11-${String(day).padStart(2, "0")}`,
  });

describe("ritmo do ciclo", () => {
  it("dentro, acima, esgotado e com bônus", () => {
    // Dia 15 de 30, R$ 100 por dia: o esperado é sobrar R$ 1.500.
    expect(at(15, 1500)).toMatchObject({ state: "within", slack: 0, daily: 100 });
    expect(at(15, 1400)).toMatchObject({ state: "over", slack: -100 });
    expect(at(15, 0).state).toBe("empty");
    expect(at(15, -50).state).toBe("empty");
    expect(at(15, 2499).state).toBe("within");
    expect(at(15, 2500)).toMatchObject({ state: "bonus", slack: 1000 });
  });

  it("reserva o que está planejado para depois", () => {
    const party = [{ date: "2026-11-20", amount: 600 }];
    // Ritmo cai para R$ 80 por dia e os R$ 600 ficam guardados até o dia 20.
    expect(at(15, 1800, party)).toMatchObject({ state: "within", slack: 0, daily: 80 });
    expect(at(20, 800, party)).toMatchObject({ state: "within", slack: 0 });
  });

  it("usa o gasto diário do plano quando a pessoa definiu um", () => {
    const own = paceOf({ cycle, plan: { ...plan, daily_estimate: 70 }, planned: [], balanceToday: 1500, today: "2026-11-15" });
    // Faltam 15 dias a R$ 70: precisa de R$ 1.050.
    expect(own).toMatchObject({ daily: 70, slack: 450, state: "within" });
  });
});
