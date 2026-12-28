"use client";

import { CycleArc, CycleLegend } from "../_charts/cycle-arc";
import type { useFreeSpending } from "../_data/queries";
import { paceOf, type Pace, type PaceState } from "../_lib/pace";
import { dayMonth } from "../_lib/periods";
import { cn } from "@/lib/utils";
import { useFormat } from "./kit";

const PACE: Record<PaceState, { label: string; className: string }> = {
  bonus: { label: "Com bônus", className: "bg-n-mint text-n-good" },
  within: { label: "Dentro do ritmo", className: "bg-n-accent-soft text-n-accent-ink" },
  over: { label: "Acima do ritmo", className: "bg-n-peach text-n-warn" },
  empty: { label: "Esgotou", className: "bg-n-bad-soft text-n-bad" },
};

export function PacePill({ pace }: { pace: Pace }) {
  const { label, className } = PACE[pace.state];
  return (
    <span
      className={cn("inline-flex h-8 items-center rounded-full px-3.5 text-[14px] font-semibold", className)}
    >
      {label}
    </span>
  );
}

type Free = NonNullable<ReturnType<typeof useFreeSpending>["data"]>;
type Plan = NonNullable<ReturnType<typeof useFreeSpending>["plan"]>;

export function cyclePace(free: Free, plan: Plan, today: string): Pace | null {
  return (
    plan.plan &&
    paceOf({
      cycle: free.cycle,
      plan: plan.plan,
      planned: free.reserved,
      balanceToday: free.summary.balanceToday,
      today,
    })
  );
}

/** O ciclo atual: arco dia a dia e, embaixo, quanto o saldo está à frente do ritmo. */
export function CycleView({ free, pace }: { free: Free; pace: Pace }) {
  const fmt = useFormat();
  const { summary, cycle } = free;
  const slack = Math.abs(pace.slack);
  return (
    <>
      <CycleArc
        days={cycle}
        dailyEstimate={pace.daily}
        value={summary.canSpendThisCycle}
        caption={
          summary.nextPayday
            ? `${fmt.brl(summary.dailyUntilPayday)} por dia até ${dayMonth(summary.nextPayday)}`
            : "sem próximo aporte previsto"
        }
      />
      <p className="mt-4 text-center text-[14px] text-n-ink-2">
        {pace.state === "empty" ? (
          <>
            O dinheiro livre deste ciclo acabou
            {summary.nextPayday && `. Próximo aporte em ${dayMonth(summary.nextPayday)}`}
          </>
        ) : slack < 0.01 ? (
          <>Exatamente no ritmo de {fmt.brl(pace.daily)} por dia</>
        ) : (
          <>
            <strong className={cn("font-semibold", pace.slack > 0 ? "text-n-good" : "text-n-warn")}>
              {fmt.brl(slack)} {pace.slack > 0 ? "de folga" : "além do ritmo"}
            </strong>
            , contando {fmt.brl(pace.daily)} por dia
          </>
        )}
      </p>
      <div className="mt-3">
        <CycleLegend />
      </div>
    </>
  );
}
