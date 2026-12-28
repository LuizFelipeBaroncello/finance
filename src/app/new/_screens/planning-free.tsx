"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, SlidersHorizontal, X } from "lucide-react";
import type { MonthTracking } from "@/app/(app)/horizon/types";
import { cn } from "@/lib/utils";
import { LineChart } from "../_charts/line-chart";
import { MonthGrid } from "../_charts/month-grid";
import { OUT_COLOR } from "../_charts/columns";
import {
  deleteRow,
  saveMonthAmount,
  savePlan,
  saveRow,
  useSave,
} from "../_data/mutations";
import { keys, useFreeSpending, useLookups } from "../_data/queries";
import { FIXED_SINCE } from "../_lib/bills";
import type { FreeSpending, FreeSpendingPlan, PlannedExpense, ProjectedDay, Reserved } from "../_lib/free-spending";
import type { Pace } from "../_lib/pace";
import {
  addDays,
  capitalize,
  dayMonth,
  dayTitle,
  fullDate,
  monthName,
  periodLabel,
  periodOf,
  periodRange,
  periodShort,
  shiftPeriod,
} from "../_lib/periods";
import { CategoryPicker } from "../_ui/category-picker";
import { CycleView, PacePill, cyclePace } from "../_ui/cycle";
import {
  Button,
  Card,
  Chip,
  Empty,
  Field,
  Gate,
  IconButton,
  Money,
  MoneyInput,
  Row,
  Segmented,
  Skeleton,
  Tag,
  TextInput,
  useFormat,
} from "../_ui/kit";
import { Sheet, useSheet } from "../_ui/sheet";

const monthTitle = (month: string) =>
  `${capitalize(monthName(Number(month.slice(5, 7))))} ${month.slice(0, 4)}`;

export function FreeSpendingView() {
  const free = useFreeSpending();
  const config = useSheet();
  return (
    <>
      <Gate on={[free]} fallback={<Skeleton className="h-[40rem]" />}>
        {!free.data || !free.plan?.plan ? (
          <Card className="mx-auto max-w-xl">
            <Empty
              title="Quanto dá para gastar hoje?"
              action={
                <Button tone="accent" onClick={() => config.show(true)}>
                  Criar plano
                </Button>
              }
            >
              Separe um valor por mês para gastos livres. O app acompanha o que você já usou e diz o
              ritmo de cada dia até o próximo aporte.
            </Empty>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
            <div className="contents lg:flex lg:flex-col lg:gap-4">
              <Today
                free={free.data}
                plan={free.plan.plan}
                pace={cyclePace(free.data, free.plan, free.today)}
                onConfig={() => config.show(true)}
              />
              <Balance free={free.data} today={free.today} />
              <Planned items={free.plan.planned} today={free.today} />
            </div>
            <div className="contents lg:flex lg:flex-col lg:gap-4">
              <DayByDay free={free.data} today={free.today} planned={free.data.reserved} />
              <Tracking rows={free.data.tracking} today={free.today} plan={free.plan.plan} />
            </div>
          </div>
        )}
      </Gate>
      {config.key > 0 && (
        <PlanSheet
          key={config.key}
          open={config.open}
          onClose={config.close}
          plan={free.plan?.plan ?? null}
          today={free.today}
          historicDaily={free.data?.historicDaily ?? null}
        />
      )}
    </>
  );
}

function Today({
  free,
  plan,
  pace,
  onConfig,
}: {
  free: FreeSpending;
  plan: FreeSpendingPlan;
  pace: Pace | null;
  onConfig: () => void;
}) {
  const fmt = useFormat();
  const { summary } = free;
  const daily = pace?.daily ?? plan.daily_estimate;
  const faster = free.historicDaily > daily;
  return (
    <Card
      title="Ciclo atual"
      action={
        <Button tone="soft" size="sm" onClick={onConfig}>
          <SlidersHorizontal className="size-4" /> Plano
        </Button>
      }
    >
      {pace && (
        <>
          <div className="-mt-1 mb-3 flex justify-center">
            <PacePill pace={pace} />
          </div>
          <CycleView free={free} pace={pace} />
        </>
      )}
      <dl className="mt-5 grid grid-cols-2 gap-2">
        <Stat label="Saldo de hoje" value={fmt.brl(summary.balanceToday)} />
        <Stat
          label="Sem negativar em 12 meses"
          value={fmt.brl(summary.canSpendToday)}
        />
        <Stat
          label="Sua média, 90 dias"
          value={`${fmt.brl(free.historicDaily)}/dia`}
          note={
            <span className={faster ? "font-medium text-n-warn" : "font-medium text-n-good"}>
              {faster ? "acima" : "dentro"} do ritmo
            </span>
          }
        />
        <Stat label="Ritmo do ciclo" value={`${fmt.brl(daily)}/dia`} note={`aporte dia ${plan.pay_day}`} />
      </dl>
    </Card>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-3xl bg-n-sunk p-4">
      <dt className="text-[13px] leading-snug text-n-ink-2">{label}</dt>
      <dd className="mt-0.5 truncate text-[16px] font-semibold tracking-[-0.02em]">{value}</dd>
      {note && <dd className="text-[13px] text-n-ink-2">{note}</dd>}
    </div>
  );
}

const SPANS = { "3": 3, "6": 6, "12": 12 } as const;

function Balance({ free, today }: { free: FreeSpending; today: string }) {
  const [span, setSpan] = useState<keyof typeof SPANS>("3");
  const fmt = useFormat();
  const days = useMemo(() => {
    const last = periodRange(shiftPeriod(periodOf(today, "month"), SPANS[span] - 1)).to;
    const from = addDays(today, -30);
    return free.timeline.filter((d) => d.date >= from && d.date <= last);
  }, [free.timeline, today, span]);

  const ticks = days
    .map((d, at) => ({ at, date: d.date }))
    .filter((d) => d.date.endsWith("-01"))
    .filter((_, i, all) => i % Math.ceil(all.length / 4) === 0)
    .map((d) => ({ at: d.at, label: periodShort(periodOf(d.date, "month")) }));
  const lowest = free.summary.minBalance;

  return (
    <Card title="Projeção de saldo">
      <LineChart
        summary={`Saldo de uso livre projetado para ${span} meses`}
        labels={days.map((d) => fullDate(d.date))}
        ticks={ticks}
        series={[{ name: "Saldo", color: OUT_COLOR, values: days.map((d) => d.balance), area: true }]}
      />
      <p className="mt-3 text-[14px] text-n-ink-2">
        {free.summary.firstNegative ? (
          <span className="font-medium text-n-warn">
            Nesse ritmo o saldo fica negativo em {fullDate(free.summary.firstNegative)}.
          </span>
        ) : (
          lowest && `Menor saldo: ${fmt.brl(lowest.balance)} em ${fullDate(lowest.date)}.`
        )}
      </p>
      <Segmented
        onCard
        className="mt-4"
        label="Horizonte"
        value={span}
        onChange={setSpan}
        options={[
          { value: "3", label: "3 meses" },
          { value: "6", label: "6 meses" },
          { value: "12", label: "12 meses" },
        ]}
      />
    </Card>
  );
}

/* ── Dia a dia ──────────────────────────────────────────────────────────── */

const DAY_STYLE = {
  positive: { background: "var(--color-n-mint)", label: "folga" },
  warning: { background: "var(--color-n-peach)", label: "perto do limite" },
  negative: { background: "var(--n-overdrawn)", label: "negativo" },
} as const;

function DayByDay({
  free,
  today,
  planned,
}: {
  free: FreeSpending;
  today: string;
  planned: Reserved[];
}) {
  const fmt = useFormat();
  const [month, setMonth] = useState(() => periodOf(today, "month"));
  const sheet = useSheet<ProjectedDay>();
  const add = useSheet<string>();
  const byDate = useMemo(() => new Map(free.timeline.map((d) => [d.date, d])), [free.timeline]);
  const range = periodRange(month);
  const first = free.timeline[0]?.date ?? today;
  const last = free.timeline.at(-1)?.date ?? today;
  const day = sheet.value;

  return (
    <Card
      title={periodLabel(month)}
      action={
        <div className="flex gap-1">
          <IconButton
            label="Mês anterior"
            className="bg-n-sunk hover:bg-n-line"
            disabled={range.from <= first}
            onClick={() => setMonth(shiftPeriod(month, -1))}
          >
            <ChevronLeft className="size-5" />
          </IconButton>
          <IconButton
            label="Próximo mês"
            className="bg-n-sunk hover:bg-n-line"
            disabled={range.to >= last}
            onClick={() => setMonth(shiftPeriod(month, 1))}
          >
            <ChevronRight className="size-5" />
          </IconButton>
        </div>
      }
    >
      <MonthGrid
        from={range.from}
        to={range.to}
        today={today}
        selected={sheet.open ? day?.date : null}
        onSelect={(date) => {
          const found = byDate.get(date);
          if (found) sheet.show(found);
        }}
        cell={(date) => {
          const d = byDate.get(date);
          if (!d) return null;
          return {
            background: DAY_STYLE[d.status].background,
            text: fmt.compact(d.balance),
            title: `${dayMonth(date)}: saldo ${fmt.brl(d.balance)}`,
          };
        }}
      />
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-n-ink-2">
        {Object.values(DAY_STYLE).map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded" style={{ background: s.background }} />
            {s.label}
          </span>
        ))}
        <span>Número: saldo no fim do dia</span>
      </div>

      <Sheet
        open={sheet.open}
        onClose={sheet.close}
        title={day ? dayTitle(day.date, today) : ""}
        footer={
          day &&
          day.date >= today && (
            <Button
              size="lg"
              onClick={() => {
                sheet.close();
                add.show(day.date);
              }}
            >
              <Plus className="size-5" /> Planejar gasto neste dia
            </Button>
          )
        }
      >
        {day && (
          <dl className="divide-y text-[16px]">
            {day.inflow > 0 && <Line label="Aporte" value={day.inflow} />}
            <Line label={day.kind === "future" ? "Gasto previsto" : "Gasto real"} value={day.outflow} />
            {planned
              .filter((p) => p.date === day.date)
              .map((p, i) => (
                <Line key={i} label={`Planejado: ${p.description}`} value={p.amount} />
              ))}
            <Line label="Saldo no fim do dia" value={day.balance} strong />
          </dl>
        )}
      </Sheet>
      {add.key > 0 && (
        <PlannedSheet key={add.key} open={add.open} onClose={add.close} date={add.value ?? today} />
      )}
    </Card>
  );
}

function Line({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4">
      <dt className={strong ? "font-semibold" : "truncate text-n-ink-2"}>{label}</dt>
      <dd className={cn("font-medium", strong && "font-semibold")}>
        <Money value={value} />
      </dd>
    </div>
  );
}

/* ── Gastos planejados ──────────────────────────────────────────────────── */

function Planned({ items, today }: { items: PlannedExpense[]; today: string }) {
  const add = useSheet();
  const { run, pending } = useSave();
  const next = items.filter((p) => p.date >= today);
  return (
    <Card
      title="Gastos planejados"
      action={
        <Button tone="soft" size="sm" onClick={() => add.show(true)}>
          <Plus className="size-4" /> Adicionar
        </Button>
      }
    >
      {next.length === 0 ? (
        <p className="pb-1 text-[15px] text-n-ink-2">
          Presentes, viagens, um show: anote antes e a projeção já desconta.
        </p>
      ) : (
        <ul className="-my-1 divide-y">
          {next.map((p) => (
            <li key={p.free_spending_planned_id} className="flex items-center gap-1">
              <Row title={p.description} detail={dayTitle(p.date, today)} value={<Money value={p.amount} />} />
              <IconButton
                label={`Remover ${p.description}`}
                className="-mr-2 text-n-ink-2"
                disabled={pending}
                onClick={() =>
                  void run(() => deleteRow("free_spending_planned", p.free_spending_planned_id), {
                    invalidate: [keys.plan],
                    done: "Gasto planejado removido",
                  })
                }
              >
                <X className="size-[18px]" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {add.key > 0 && <PlannedSheet key={add.key} open={add.open} onClose={add.close} date={today} />}
    </Card>
  );
}

function PlannedSheet({ open, onClose, date }: { open: boolean; onClose: () => void; date: string }) {
  const [draft, setDraft] = useState({ date, description: "", amount: 0 });
  const { run, pending } = useSave();
  const valid = draft.date && draft.description.trim() && draft.amount > 0;

  async function save() {
    const saved = await run(
      (qc) =>
        saveRow(qc, "free_spending_planned", null, {
          ...draft,
          description: draft.description.trim(),
        }),
      { invalidate: [keys.plan], done: "Gasto planejado" },
    );
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Planejar gasto"
      footer={
        <Button size="lg" tone="accent" disabled={!valid || pending} onClick={save}>
          Adicionar
        </Button>
      }
    >
      <div className="space-y-5">
        <Field label="Valor">
          {(id) => (
            <MoneyInput id={id} value={draft.amount} onValue={(amount) => setDraft({ ...draft, amount })} />
          )}
        </Field>
        <Field label="Descrição">
          {(id) => (
            <TextInput
              id={id}
              placeholder="Ex.: Presente de aniversário"
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          )}
        </Field>
        <Field label="Data">
          {(id) => (
            <TextInput
              id={id}
              type="date"
              value={draft.date}
              onChange={(e) => setDraft({ ...draft, date: e.target.value })}
            />
          )}
        </Field>
      </div>
    </Sheet>
  );
}

/* ── Mês a mês ──────────────────────────────────────────────────────────── */

function Tracking({
  rows,
  today,
  plan,
}: {
  rows: MonthTracking[];
  today: string;
  plan: FreeSpendingPlan;
}) {
  const [all, setAll] = useState(false);
  const edit = useSheet<MonthTracking>();
  const now = rows.findIndex((r) => r.month === today.slice(0, 7));
  const shown = all ? rows : rows.slice(Math.max(0, now - 2), Math.max(0, now) + 4);
  return (
    <Card title="Mês a mês">
      <ul className="-my-1 divide-y">
        {shown.map((r) => (
          <li key={r.month}>
            <Row
              title={
                <span className="flex items-center gap-2">
                  {monthTitle(r.month)}
                  {r.month === today.slice(0, 7) && <Tag tone="lilac">agora</Tag>}
                  {r.isOverride && <Tag>aporte alterado</Tag>}
                </span>
              }
              detail={
                r.elapsedDays > 0 ? (
                  <>
                    Gastou <Money value={r.realToDate} /> de <Money value={r.estimatedToDate} /> previstos
                  </>
                ) : (
                  <>
                    Previsto <Money value={r.forecastTotal} />
                  </>
                )
              }
              value={
                <>
                  <Money value={r.closingBalance} className={r.closingBalance < 0 ? "text-n-bad" : undefined} />
                  <span className="block text-[13px] font-normal text-n-ink-2">
                    aporte <Money value={r.aporte} />
                  </span>
                </>
              }
              onClick={() => edit.show(r)}
            />
          </li>
        ))}
      </ul>
      {shown.length < rows.length || all ? (
        <Button tone="soft" className="mt-3 w-full" onClick={() => setAll(!all)}>
          {all ? "Mostrar menos" : `Ver os ${rows.length} meses`}
        </Button>
      ) : null}
      {edit.value && (
        <MonthAmountSheet
          key={edit.key}
          open={edit.open}
          onClose={edit.close}
          row={edit.value}
          standard={plan.monthly_amount}
        />
      )}
    </Card>
  );
}

function MonthAmountSheet({
  open,
  onClose,
  row,
  standard,
}: {
  open: boolean;
  onClose: () => void;
  row: MonthTracking;
  standard: number;
}) {
  const [amount, setAmount] = useState(row.aporte);
  const fmt = useFormat();
  const { run, pending } = useSave();

  async function save(value: number | null) {
    const saved = await run((qc) => saveMonthAmount(qc, row.month, value), {
      invalidate: [keys.plan],
      done: "Aporte atualizado",
    });
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Aporte de ${monthTitle(row.month).toLowerCase()}`}
      footer={
        <div className="flex gap-2">
          {row.isOverride && (
            <Button tone="ghost" className="h-13" disabled={pending} onClick={() => save(null)}>
              Voltar ao padrão
            </Button>
          )}
          <Button size="lg" tone="accent" className="min-w-0 flex-1" disabled={pending} onClick={() => save(amount)}>
            Salvar
          </Button>
        </div>
      }
    >
      <Field label="Quanto entra neste mês" hint={`Padrão do plano: ${fmt.brl(standard)}`}>
        {(id) => <MoneyInput id={id} value={amount} onValue={setAmount} />}
      </Field>
    </Sheet>
  );
}

/* ── Plano ──────────────────────────────────────────────────────────────── */

const digits = (text: string, max: number) => Math.min(max, Number(text.replace(/\D/g, "").slice(0, 3)));

function PlanSheet({
  open,
  onClose,
  plan,
  today,
  historicDaily,
}: {
  open: boolean;
  onClose: () => void;
  plan: FreeSpendingPlan | null;
  today: string;
  historicDaily: number | null;
}) {
  const lookups = useLookups();
  const fmt = useFormat();
  const picker = useSheet();
  const { run, pending } = useSave();
  const [draft, setDraft] = useState<FreeSpendingPlan>(
    () =>
      plan ?? {
        start_date: `${today.slice(0, 7)}-01`,
        monthly_amount: 0,
        pay_day: 5,
        daily_estimate: 0,
        warning_pct: 20,
        macro_category_ids: [],
        category_ids: [],
      },
  );
  const patch = (p: Partial<FreeSpendingPlan>) => setDraft((d) => ({ ...d, ...p }));
  const toggle = (list: number[], id: number) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  // As macros só valem para os meses antes da regra das contas fixas.
  const byCategory = draft.start_date < FIXED_SINCE;
  const problem =
    draft.monthly_amount <= 0
      ? "Informe o aporte"
      : draft.pay_day < 1
        ? "Informe o dia do aporte"
        : !draft.start_date
          ? "Informe o início"
          : byCategory && draft.macro_category_ids.length + draft.category_ids.length === 0
            ? "Escolha as categorias"
            : null;

  async function save() {
    const saved = await run((qc) => savePlan(qc, draft), {
      invalidate: [keys.plan],
      done: "Plano salvo",
    });
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Plano de uso livre"
      footer={
        <Button size="lg" tone="accent" disabled={!!problem || pending} onClick={save}>
          {problem ?? "Salvar plano"}
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
          <Field label="Aporte por mês">
            {(id) => (
              <MoneyInput
                id={id}
                value={draft.monthly_amount}
                onValue={(monthly_amount) => patch({ monthly_amount })}
              />
            )}
          </Field>
          <Field label="No dia">
            {(id) => (
              <TextInput
                id={id}
                inputMode="numeric"
                value={draft.pay_day || ""}
                onChange={(e) => patch({ pay_day: digits(e.target.value, 31) })}
              />
            )}
          </Field>
        </div>
        <Field label="Gasto planejado por dia">
          {(id) => (
            <MoneyInput
              id={id}
              value={draft.daily_estimate}
              onValue={(daily_estimate) => patch({ daily_estimate })}
            />
          )}
        </Field>
        <div className="-mt-2 flex flex-wrap gap-2">
          {draft.monthly_amount > 0 && (
            <Chip onClick={() => patch({ daily_estimate: Math.floor((draft.monthly_amount / 30) * 100) / 100 })}>
              Dividir aporte: {fmt.brl(Math.floor((draft.monthly_amount / 30) * 100) / 100)}
            </Chip>
          )}
          {!!historicDaily && historicDaily > 0 && (
            <Chip onClick={() => patch({ daily_estimate: Math.round(historicDaily * 100) / 100 })}>
              Minha média: {fmt.brl(historicDaily)}
            </Chip>
          )}
        </div>
        <div className="space-y-1.5">
          <p className="text-[14px] font-medium text-n-ink-2">O que conta como uso livre</p>
          <p className="text-[14px] text-n-ink-2">
            A partir de {fullDate(FIXED_SINCE)}, toda despesa que não for de uma conta do planejamento marcada como
            custo fixo.{byCategory && " Até lá, só estas macros e categorias:"}
          </p>
          {byCategory && (
            <div className="flex flex-wrap gap-2">
              {lookups.macros.map((m) => (
                <Chip
                  key={m.id}
                  active={draft.macro_category_ids.includes(m.id)}
                  onClick={() => patch({ macro_category_ids: toggle(draft.macro_category_ids, m.id) })}
                >
                  {m.name}
                </Chip>
              ))}
              {draft.category_ids.map((id) => (
                <Chip key={`c${id}`} active onClick={() => patch({ category_ids: toggle(draft.category_ids, id) })}>
                  {lookups.category.get(id)?.name ?? `#${id}`} <X className="size-3.5" />
                </Chip>
              ))}
              <Chip onClick={() => picker.show(true)}>
                <Plus className="size-4" /> Categoria
              </Chip>
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Começa em">
            {(id) => (
              <TextInput
                id={id}
                type="date"
                value={draft.start_date}
                onChange={(e) => patch({ start_date: e.target.value })}
              />
            )}
          </Field>
          <Field label="Avisar abaixo de">
            {(id) => (
              <div className="relative">
                <TextInput
                  id={id}
                  inputMode="numeric"
                  className="pr-10"
                  value={draft.warning_pct || ""}
                  placeholder="0"
                  onChange={(e) => patch({ warning_pct: digits(e.target.value, 100) })}
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-n-ink-2">%</span>
              </div>
            )}
          </Field>
        </div>
        <p className="-mt-3 text-[13px] text-n-ink-2">
          O aviso é uma fração do aporte: abaixo dela o dia aparece como “perto do limite”.
        </p>
      </div>
      <CategoryPicker
        key={picker.key}
        open={picker.open}
        onClose={picker.close}
        selected={[]}
        onChange={([id]) => patch({ category_ids: [...new Set([...draft.category_ids, id])] })}
      />
    </Sheet>
  );
}

