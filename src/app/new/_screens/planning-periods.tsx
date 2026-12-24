"use client";

import { useMemo, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { Meter } from "../_charts/bars";
import { deleteRow, savePeriodGoal, useSave } from "../_data/mutations";
import { keys, useLookups, usePeriodGoals, useTransactions } from "../_data/queries";
import {
  elapsedShare,
  goalProgress,
  goalsFor,
  type GoalProgress,
  type PeriodGoal,
} from "../_lib/goals";
import { percent } from "../_lib/money";
import { periodLabel, periodOf, periodRange, samePeriod, type Period } from "../_lib/periods";
import { CategoryPicker } from "../_ui/category-picker";
import {
  Button,
  Card,
  Chip,
  ConfirmButton,
  Empty,
  Field,
  Gate,
  MoneyInput,
  Segmented,
  Skeleton,
  Tag,
  Toggle,
  useFormat,
} from "../_ui/kit";
import { PeriodNav } from "../_ui/page";
import { Sheet, useSheet } from "../_ui/sheet";

type Unit = PeriodGoal["unit"];

const UNITS: { value: Unit; label: string; every: string }[] = [
  { value: "quarter", label: "Trimestre", every: "todo trimestre" },
  { value: "semester", label: "Semestre", every: "todo semestre" },
  { value: "year", label: "Ano", every: "todo ano" },
];

/** Metas em reais por trimestre, semestre ou ano. */
export function PeriodGoalsView() {
  const today = todayInAppTz();
  const [period, setPeriod] = useState<Period>(() => periodOf(today, "quarter"));
  const goals = usePeriodGoals();
  const lookups = useLookups();
  const tx = useTransactions(periodRange(period));
  const edit = useSheet<{ goal: GoalProgress | null }>();
  const fmt = useFormat();

  const nameOf = (g: PeriodGoal) =>
    g.categoryId !== null
      ? (lookups.category.get(g.categoryId)?.name ?? "Categoria removida")
      : (lookups.macros.find((m) => m.id === g.macroId)?.name ?? "Macro removida");

  const rows = useMemo(
    () => goalProgress(goalsFor(goals.data ?? [], period), tx.txs, lookups.categories),
    [goals.data, period, tx.txs, lookups.categories],
  );
  const elapsed = elapsedShare(period, today);
  const caps = rows.filter((r) => r.kind === "cap").sort((a, b) => b.ratio - a.ratio);
  const targets = rows.filter((r) => r.kind === "target").sort((a, b) => b.ratio - a.ratio);

  const item = (g: GoalProgress) => {
    const cap = g.kind === "cap";
    const over = cap && g.ratio > 1;
    const reached = !cap && g.ratio >= 1;
    const ahead = cap && !over && elapsed !== null && g.ratio > elapsed;
    return (
      <li key={g.id}>
        <button
          type="button"
          onClick={() => edit.show({ goal: g })}
          className="-mx-2.5 block w-[calc(100%+1.25rem)] rounded-2xl px-2.5 py-3 text-left transition hover:bg-n-sunk"
        >
          <span className="mb-2 flex items-center gap-2 text-[16px]">
            <span className="min-w-0 truncate font-medium">{nameOf(g)}</span>
            {g.year !== null && <Tag>só este período</Tag>}
            <span className="ml-auto font-semibold">{percent(g.ratio)}</span>
          </span>
          <Meter
            ratio={g.ratio}
            mark={elapsed ?? undefined}
            color={over ? "var(--color-n-orange)" : reached ? "#12a05c" : "var(--color-n-accent)"}
            label={`${nameOf(g)}: ${percent(g.ratio)}`}
          />
          <span className="mt-2 flex justify-between gap-3 text-[13px] text-n-ink-2">
            <span className="truncate">
              {fmt.brl(g.done)} de {fmt.brl(g.amount)}
            </span>
            <span className={over || ahead ? "shrink-0 font-medium text-n-warn" : reached ? "shrink-0 font-medium text-n-good" : "shrink-0"}>
              {over
                ? `passou ${fmt.brl(g.done - g.amount)}`
                : reached
                  ? "alcançada"
                  : ahead
                    ? "acima do ritmo"
                    : cap
                      ? `cabem ${fmt.brl(g.amount - g.done)}`
                      : `faltam ${fmt.brl(g.amount - g.done)}`}
            </span>
          </span>
        </button>
      </li>
    );
  };

  return (
    <>
      <div className="space-y-3 lg:max-w-3xl lg:space-y-4">
        <Segmented
          label="Tamanho do período"
          value={period.unit as Unit}
          onChange={(unit) => setPeriod(periodOf(today, unit))}
          options={UNITS}
        />
        <PeriodNav period={period} onChange={setPeriod} units={[period.unit]} />
        <Gate on={[goals, tx, ...lookups.queries]} fallback={<Skeleton className="h-72" />}>
          {rows.length === 0 ? (
            <Card>
              <Empty
                title={`Sem metas para ${periodLabel(period)}`}
                action={
                  <Button tone="accent" onClick={() => edit.show({ goal: null })}>
                    <Plus className="size-4" /> Nova meta
                  </Button>
                }
              >
                Um teto para viagens no ano, um alvo de investimento no trimestre.
              </Empty>
            </Card>
          ) : (
            <>
              {caps.length > 0 && (
                <Card title="Tetos de gasto" className="pb-3">
                  <ul>{caps.map(item)}</ul>
                </Card>
              )}
              {targets.length > 0 && (
                <Card title="Alvos a alcançar" className="pb-3">
                  <ul>{targets.map(item)}</ul>
                </Card>
              )}
              <Button size="lg" onClick={() => edit.show({ goal: null })}>
                <Plus className="size-5" /> Nova meta
              </Button>
              {elapsed !== null && (
                <p className="px-2 text-[13px] text-n-ink-2">
                  O traço preto marca quanto do período já passou ({percent(elapsed)}).
                </p>
              )}
            </>
          )}
        </Gate>
      </div>
      {edit.value && (
        <GoalSheet
          key={edit.key}
          open={edit.open}
          onClose={edit.close}
          goal={edit.value.goal}
          period={period}
          today={today}
        />
      )}
    </>
  );
}

function GoalSheet({
  open,
  onClose,
  goal,
  period,
  today,
}: {
  open: boolean;
  onClose: () => void;
  goal: GoalProgress | null;
  period: Period;
  today: string;
}) {
  const lookups = useLookups();
  const picker = useSheet();
  const { run, pending } = useSave();
  const [draft, setDraft] = useState({
    macroId: goal?.macroId ?? null,
    categoryId: goal?.categoryId ?? null,
    kind: goal?.kind ?? ("cap" as PeriodGoal["kind"]),
    amount: goal?.amount ?? 0,
    repeat: goal ? goal.year === null : true,
  });
  const patch = (p: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...p }));
  const every = UNITS.find((u) => u.value === period.unit)!.every;

  async function save() {
    // Mudar "só este período" numa meta que se repete cria uma exceção e
    // deixa a original valendo para os demais.
    const exception = goal !== null && goal.year === null && !draft.repeat;
    const saved = await run(
      (qc) =>
        savePeriodGoal(qc, exception ? null : (goal?.id ?? null), {
          macroId: draft.macroId,
          categoryId: draft.categoryId,
          unit: period.unit as Unit,
          year: draft.repeat ? null : period.year,
          index: draft.repeat || period.unit === "year" ? null : period.index,
          kind: draft.kind,
          amount: draft.amount,
        }),
      { invalidate: [keys.periodGoals], done: "Meta salva" },
    );
    if (saved) onClose();
  }

  async function remove() {
    if (!goal) return;
    const removed = await run(() => deleteRow("period_goal", goal.id), {
      invalidate: [keys.periodGoals],
      done: "Meta excluída",
    });
    if (removed) onClose();
  }

  const problem =
    draft.macroId === null && draft.categoryId === null
      ? "Escolha o que acompanhar"
      : draft.amount <= 0
        ? "Informe o valor"
        : null;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={goal ? "Editar meta" : "Nova meta"}
      footer={
        <div className="flex gap-2">
          {goal && (
            <ConfirmButton className="h-13" confirm="Excluir mesmo?" disabled={pending} onConfirm={remove}>
              Excluir
            </ConfirmButton>
          )}
          <Button size="lg" tone="accent" className="min-w-0 flex-1" disabled={!!problem || pending} onClick={save}>
            {problem ?? "Salvar"}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <Segmented
          onCard
          label="Tipo de meta"
          value={draft.kind}
          onChange={(kind) => patch({ kind })}
          options={[
            { value: "cap", label: "Teto de gasto" },
            { value: "target", label: "Alvo a alcançar" },
          ]}
        />
        <Field label="Valor">
          {(id) => <MoneyInput id={id} value={draft.amount} onValue={(amount) => patch({ amount })} />}
        </Field>
        <div className="space-y-1.5">
          <p className="text-[14px] font-medium text-n-ink-2">De quê</p>
          <div className="flex flex-wrap gap-2">
            {lookups.macros.map((m) => (
              <Chip
                key={m.id}
                active={draft.macroId === m.id}
                onClick={() => patch({ macroId: m.id, categoryId: null })}
              >
                {m.name}
              </Chip>
            ))}
            <Chip active={draft.categoryId !== null} onClick={() => picker.show(true)}>
              {draft.categoryId !== null
                ? (lookups.category.get(draft.categoryId)?.name ?? "Categoria")
                : "Uma categoria"}
              <ChevronRight className="size-4" />
            </Chip>
          </div>
        </div>
        <Toggle
          checked={draft.repeat}
          onChange={(repeat) => patch({ repeat })}
          label={`Vale para ${every}`}
          hint={
            draft.repeat
              ? undefined
              : `Só ${periodLabel(period)}${samePeriod(period, periodOf(today, period.unit)) ? ", o período atual" : ""}`
          }
        />
      </div>
      <CategoryPicker
        key={picker.key}
        open={picker.open}
        onClose={picker.close}
        selected={draft.categoryId === null ? [] : [draft.categoryId]}
        onChange={([id]) => patch({ categoryId: id, macroId: null })}
      />
    </Sheet>
  );
}
