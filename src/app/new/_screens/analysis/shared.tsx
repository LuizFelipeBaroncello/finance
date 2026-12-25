"use client";

import { Eye, EyeOff } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useTransactions } from "../../_data/queries";
import { percent } from "../../_lib/money";
import {
  comparableRange,
  dayMonth,
  periodRange,
  periodShort,
  shiftPeriod,
  type Period,
} from "../../_lib/periods";
import { NO_CATEGORY } from "../../_lib/stats";
import type { Kind } from "../../_lib/types";
import { Segmented } from "../../_ui/kit";
import type { Lookups } from "../../_ui/tx-row";

export type FlowKind = "debit" | "credit";

export function KindSwitch({
  value,
  onChange,
  className,
}: {
  value: FlowKind;
  onChange: (kind: FlowKind) => void;
  className?: string;
}) {
  return (
    <Segmented
      label="Tipo"
      value={value}
      onChange={onChange}
      className={className}
      options={[
        { value: "debit", label: "Despesas" },
        { value: "credit", label: "Receitas" },
      ]}
    />
  );
}

/** Variação em texto; gastar mais é alerta, receber mais é bom. */
export function Delta({ value, kind, className }: { value: number | null; kind: Kind; className?: string }) {
  if (value === null) return <span className={cn("text-n-ink-2", className)}>novo</span>;
  if (Math.abs(value) < 0.005) return <span className={cn("text-n-ink-2", className)}>igual</span>;
  const good = kind === "credit" ? value > 0 : value < 0;
  return (
    <span className={cn("whitespace-nowrap font-medium", good ? "text-n-good" : "text-n-warn", className)}>
      {value > 0 ? "+" : "−"}
      {percent(Math.abs(value))}
    </span>
  );
}

/** Olhinho ao lado do nome: tira a linha das contas sem tirá-la da lista. */
export function EyeToggle({
  name,
  hidden,
  onToggle,
  className,
}: {
  name: string;
  hidden: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const Icon = hidden ? EyeOff : Eye;
  return (
    <button
      type="button"
      aria-pressed={!hidden}
      aria-label={hidden ? `Mostrar ${name}` : `Esconder ${name}`}
      title={hidden ? "Mostrar" : "Esconder"}
      onClick={onToggle}
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full text-n-ink-3 transition hover:bg-n-sunk hover:text-n-ink",
        className,
      )}
    >
      <Icon className="size-4" />
    </button>
  );
}

/** Categorias de uma macro, para filtrar o extrato; NO_CATEGORY reúne as sem macro. */
export function categoriesOf(lookups: Lookups, macroId: number): number[] {
  const ids = lookups.categories.filter((c) => (c.macroId ?? NO_CATEGORY) === macroId).map((c) => c.id);
  return macroId === NO_CATEGORY ? [...ids, NO_CATEGORY] : ids;
}

/** Nome do que está sendo comparado: "nov/26" ou "nov/26 até 24/11". */
export function comparisonLabel(period: Period, today: string) {
  const before = shiftPeriod(period, -1);
  const cut = comparableRange(period, before, today).to;
  return cut === periodRange(before).to
    ? periodShort(before)
    : `${periodShort(before)} até ${dayMonth(cut)}`;
}

export function usePeriodPair(period: Period) {
  const today = todayInAppTz();
  const now = useTransactions(periodRange(period));
  const before = useTransactions(comparableRange(period, shiftPeriod(period, -1), today));
  return { now, before, today };
}

/** Liga ou desliga um item de um conjunto guardado em store. */
export function toggled<T>(set: ReadonlySet<T>, item: T): ReadonlySet<T> {
  const next = new Set(set);
  if (!next.delete(item)) next.add(item);
  return next;
}
