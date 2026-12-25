"use client";

import { useMemo, useState } from "react";
import { Check, ChevronRight, Plus, X } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Meter } from "../_charts/bars";
import { IN_COLOR } from "../_charts/columns";
import { deleteRow, saveGoalResult, savePeriodGoal, useSave } from "../_data/mutations";
import { keys, useLookups, usePeriodGoals, useTransactions } from "../_data/queries";
import {
  elapsedShare,
  goalProgress,
  goalsFor,
  resultIn,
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
  TextArea,
  Toggle,
  useFormat,
} from "../_ui/kit";
import { PeriodNav } from "../_ui/page";
import { Sheet, useSheet } from "../_ui/sheet";
import type { Lookups } from "../_ui/tx-row";

type Unit = PeriodGoal["unit"];

const UNITS: { value: Unit; label: string; every: string }[] = [
  { value: "quarter", label: "Trimestre", every: "todo trimestre" },
  { value: "semester", label: "Semestre", every: "todo semestre" },
  { value: "year", label: "Ano", every: "todo ano" },
];

/** Metas por trimestre, semestre ou ano, com ou sem valor. */
export function PeriodGoalsView() {
  const today = todayInAppTz();
  const [period, setPeriod] = useState<Period>(() => periodOf(today, "quarter"));
  const goals = usePeriodGoals();
  const lookups = useLookups();
  const tx = useTransactions(periodRange(period));
  const edit = useSheet<{ goal: GoalProgress | null }>();

  const rows = useMemo(
    () => goalProgress(goalsFor(goals.data ?? [], period), tx.txs, lookups.categories),
    [goals.data, period, tx.txs, lookups.categories],
  );
  const elapsed = elapsedShare(period, today);
  const byRatio = (a: GoalProgress, b: GoalProgress) => (b.ratio ?? 0) - (a.ratio ?? 0);
  const measured = rows.filter((r) => r.ratio !== null);
  const groups = [
    { title: "Tetos de gasto", list: measured.filter((r) => r.kind === "cap").sort(byRatio) },
    { title: "Alvos a alcançar", list: measured.filter((r) => r.kind === "target").sort(byRatio) },
    { title: "Outras metas", list: rows.filter((r) => r.ratio === null) },
  ].filter((g) => g.list.length > 0);
  const results = rows.map((g) => resultIn(g, period));
  const count = (value: boolean | null) => results.filter((r) => r === value).length;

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
                Um teto para viagens no ano, um alvo de investimento, ou só algo que você quer
                fazer no período.
              </Empty>
            </Card>
          ) : (
            <>
              <Card className="grid grid-cols-3 gap-2 p-4">
                <Count label="Atingidas" value={count(true)} className="text-n-good" />
                <Count label="Não atingidas" value={count(false)} className="text-n-warn" />
                <Count label="Em aberto" value={count(null)} />
              </Card>
              {groups.map((g) => (
                <Card key={g.title} title={g.title} className="pb-3">
                  <ul className="-mt-3 divide-y">
                    {g.list.map((goal) => (
                      <GoalItem
                        key={goal.id}
                        goal={goal}
                        period={period}
                        elapsed={elapsed}
                        lookups={lookups}
                        onEdit={() => edit.show({ goal })}
                      />
                    ))}
                  </ul>
                </Card>
              ))}
              <Button size="lg" onClick={() => edit.show({ goal: null })}>
                <Plus className="size-5" /> Nova meta
              </Button>
              {elapsed !== null && measured.length > 0 && (
                <p className="px-2 text-[13px] text-n-ink-2">
                  O traço na barra marca quanto do período já passou ({percent(elapsed)}).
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

function Count({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className="min-w-0 text-center">
      <p className={cn("text-[22px] font-semibold leading-tight", value > 0 && className)}>{value}</p>
      <p className="truncate text-[13px] text-n-ink-2">{label}</p>
    </div>
  );
}

function GoalItem({
  goal: g,
  period,
  elapsed,
  lookups,
  onEdit,
}: {
  goal: GoalProgress;
  period: Period;
  elapsed: number | null;
  lookups: Lookups;
  onEdit: () => void;
}) {
  const { run, pending } = useSave();
  const result = resultIn(g, period);
  const scope =
    g.categoryId !== null
      ? (lookups.category.get(g.categoryId)?.name ?? "Categoria removida")
      : g.macroId !== null
        ? (lookups.macros.find((m) => m.id === g.macroId)?.name ?? "Macro removida")
        : null;

  function mark(achieved: boolean) {
    // Tocar de novo no que já está marcado volta a "em aberto".
    void run((qc) => saveGoalResult(qc, g.id, period, result === achieved ? null : achieved), {
      invalidate: [keys.periodGoals],
    });
  }

  return (
    <li className="py-3">
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Editar meta: ${scope ?? g.description}`}
        className="-mx-2.5 block w-[calc(100%+1.25rem)] rounded-2xl px-2.5 py-1 text-left transition hover:bg-n-sunk"
      >
        <span className="flex items-start gap-2 text-[16px]">
          <span className="min-w-0 flex-1 font-medium">
            {scope ?? <span className="whitespace-pre-line break-words">{g.description}</span>}
          </span>
          {g.year !== null && <Tag>só este período</Tag>}
          {g.ratio !== null && <span className="font-semibold">{percent(g.ratio)}</span>}
        </span>
        {scope && g.description && (
          <span className="mt-0.5 block whitespace-pre-line break-words text-[14px] text-n-ink-2">
            {g.description}
          </span>
        )}
        <Progress goal={g} name={scope ?? g.description} elapsed={elapsed} />
      </button>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Resultado no período">
        <Chip
          aria-pressed={result === true}
          disabled={pending}
          onClick={() => mark(true)}
          className={cn("h-9 px-3.5", result === true && "bg-n-mint text-n-good hover:bg-n-mint")}
        >
          <Check className="size-4" strokeWidth={2.4} /> Atingida
        </Chip>
        <Chip
          aria-pressed={result === false}
          disabled={pending}
          onClick={() => mark(false)}
          className={cn("h-9 px-3.5", result === false && "bg-n-peach text-n-warn hover:bg-n-peach")}
        >
          <X className="size-4" strokeWidth={2.4} /> Não atingida
        </Chip>
      </div>
    </li>
  );
}

/** Barra e valores, quando a meta tem o que medir. */
function Progress({ goal: g, name, elapsed }: { goal: GoalProgress; name: string; elapsed: number | null }) {
  const fmt = useFormat();
  if (g.amount === null) return null;
  if (g.ratio === null) {
    return <span className="mt-0.5 block text-[14px] text-n-ink-2">{fmt.brl(g.amount)}</span>;
  }
  const cap = g.kind === "cap";
  const over = cap && g.ratio > 1;
  const reached = !cap && g.ratio >= 1;
  const ahead = cap && !over && elapsed !== null && g.ratio > elapsed;
  return (
    <>
      <Meter
        ratio={g.ratio}
        mark={elapsed ?? undefined}
        color={over ? "var(--color-n-orange)" : reached ? IN_COLOR : "var(--color-n-accent)"}
        label={`${name}: ${percent(g.ratio)}`}
        className="mt-2.5"
      />
      <span className="mt-2 flex justify-between gap-3 text-[13px] text-n-ink-2">
        <span className="truncate">
          {fmt.brl(g.done)} de {fmt.brl(g.amount)}
        </span>
        <span
          className={cn(
            "shrink-0",
            (over || ahead) && "font-medium text-n-warn",
            reached && "font-medium text-n-good",
          )}
        >
          {over
            ? `passou ${fmt.brl(g.done - g.amount)}`
            : reached
              ? "valor alcançado"
              : ahead
                ? "acima do ritmo"
                : cap
                  ? `cabem ${fmt.brl(g.amount - g.done)}`
                  : `faltam ${fmt.brl(g.amount - g.done)}`}
        </span>
      </span>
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
    valued: goal ? goal.amount !== null : true,
    description: goal?.description ?? "",
    repeat: goal ? goal.year === null : true,
  });
  const patch = (p: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...p }));
  const every = UNITS.find((u) => u.value === period.unit)!.every;

  const scoped = draft.valued && (draft.macroId !== null || draft.categoryId !== null);

  async function save() {
    // Mudar "só este período" numa meta que se repete cria uma exceção e deixa a
    // original valendo para os demais. Sem categoria não há como uma substituir
    // a outra (apareceriam as duas), então a própria meta passa a ser do período.
    const exception = goal !== null && goal.year === null && !draft.repeat && scoped;
    const saved = await run(
      (qc) =>
        savePeriodGoal(qc, exception ? null : (goal?.id ?? null), {
          macroId: scoped ? draft.macroId : null,
          categoryId: scoped ? draft.categoryId : null,
          unit: period.unit as Unit,
          year: draft.repeat ? null : period.year,
          index: draft.repeat || period.unit === "year" ? null : period.index,
          kind: draft.kind,
          amount: draft.valued ? draft.amount : null,
          description: draft.description,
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
    draft.valued && draft.amount <= 0
      ? "Informe o valor"
      : !scoped && !draft.description.trim()
        ? draft.valued
          ? "Descreva ou escolha a categoria"
          : "Descreva a meta"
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
        <Field label="Descrição">
          {(id) => (
            <TextArea
              id={id}
              value={draft.description}
              maxLength={500}
              onChange={(e) => patch({ description: e.target.value })}
              placeholder="O que você quer alcançar?"
            />
          )}
        </Field>
        <Toggle
          checked={draft.valued}
          onChange={(valued) => patch({ valued })}
          label="Tem um valor"
          hint={draft.valued ? undefined : "Você marca se foi atingida ou não"}
        />
        {draft.valued && (
          <>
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
              <p className="text-[14px] font-medium text-n-ink-2">Acompanhar pelas transações de</p>
              <div className="flex flex-wrap gap-2">
                <Chip active={!scoped} onClick={() => patch({ macroId: null, categoryId: null })}>
                  Nada
                </Chip>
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
          </>
        )}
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
