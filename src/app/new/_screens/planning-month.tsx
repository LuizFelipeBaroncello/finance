"use client";

import { useMemo, useState } from "react";
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, Copy, PiggyBank, Plus, X } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Meter, StackBar } from "../_charts/bars";
import {
  copyAllocations,
  deleteRow,
  saveAllocation,
  saveBufferEntry,
  useSave,
} from "../_data/mutations";
import {
  keys,
  useAllocations,
  useBillCells,
  useBuffer,
  useFreeSpending,
  useLookups,
} from "../_data/queries";
import { happens, type Cell } from "../_lib/bills";
import {
  bufferBalance,
  monthPlan,
  monthsToClose,
  type Allocation,
  type BufferEntry,
  type FreeSlice,
  type MonthPlan,
  type Slice,
} from "../_lib/month-plan";
import { monthName, periodOf, periodRange, shiftPeriod, fullDate, type Period } from "../_lib/periods";
import { inRange } from "../_lib/stats";
import { CellRow, monthKey, monthOf, useBillSheets } from "../_ui/bill-sheets";
import { CategoryPicker } from "../_ui/category-picker";
import {
  BigMoney,
  Button,
  Card,
  Chip,
  ConfirmButton,
  Empty,
  Field,
  Gate,
  IconButton,
  Money,
  MoneyInput,
  Row,
  Segmented,
  Skeleton,
  TextInput,
  useFormat,
} from "../_ui/kit";
import { MatchBanner } from "../_ui/match-banner";
import { PeriodNav } from "../_ui/page";
import { NavLink } from "../_ui/router";
import { Sheet, useSheet } from "../_ui/sheet";

/** Uso livre do mês, com o aporte daquele mês e o que já saiu. */
function useFreeSlice(month: string): FreeSlice | null {
  const free = useFreeSpending();
  const row = free.data?.tracking.find((t) => t.month === month);
  return row ? { amount: row.aporte, spent: row.realToDate } : null;
}

function useMonthPlan(month: string) {
  const months = useMemo(() => [month], [month]);
  const { bills, txs, today, view } = useBillCells(months);
  const allocations = useAllocations();
  const lookups = useLookups();
  const free = useFreeSlice(month);
  const plan = useMemo(() => {
    if (!view || !allocations.data) return null;
    return monthPlan({
      cells: view.cells,
      allocations: allocations.data.filter((a) => a.month === month),
      free,
      txs: inRange(txs.txs, periodRange(monthOf(month))),
      linked: view.linked,
      categories: lookups.categories,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `free` é recriado a cada desenho
  }, [view, allocations.data, month, free?.amount, free?.spent, txs.txs, lookups.categories]);
  return { plan, view, today, txs, allocations, queries: [bills, txs, allocations] };
}

export function MonthPlanView() {
  const [period, setPeriod] = useState<Period>(() => periodOf(todayInAppTz(), "month"));
  const month = monthKey(period);
  const { plan, view, today, txs, allocations, queries } = useMonthPlan(month);
  const buffer = useBuffer();
  const sheets = useBillSheets(today);
  const close = useSheet<string>();
  const pendingClose =
    view && allocations.data && buffer.data
      ? monthsToClose({ data: view.data, allocations: allocations.data, entries: buffer.data, today })
      : [];

  return (
    <>
      <PeriodNav period={period} onChange={setPeriod} units={["month"]} className="mb-3 sm:w-72 lg:mb-4" />
      <Gate on={[...queries, buffer]} fallback={<Skeleton className="h-[36rem]" />}>
        {plan && view && buffer.data && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
            <div className="contents lg:flex lg:flex-col lg:gap-4">
              {pendingClose.length > 0 && (
                <CloseBanner months={pendingClose} onClose={(m) => close.show(m)} />
              )}
              <Available plan={plan} month={month} onIncome={() => sheets.newBill(month, "in")} />
              <Slices
                plan={plan}
                month={month}
                previous={(allocations.data ?? []).filter((a) => a.month === monthKey(shiftPeriod(period, -1)))}
              />
              <BufferCard entries={buffer.data} today={today} />
            </div>
            <div className="contents lg:flex lg:flex-col lg:gap-4">
              <MatchBanner cells={view.cells} txs={txs.txs} linked={view.linked} today={today} />
              <BillsCard
                cells={view.cells}
                plan={plan}
                onOpen={sheets.openCell}
                onNew={() => sheets.newBill(month)}
              />
            </div>
          </div>
        )}
      </Gate>
      {sheets.node}
      {close.value && (
        <CloseSheet key={close.key} open={close.open} onClose={close.close} month={close.value} today={today} />
      )}
    </>
  );
}

/* ── Disponível ─────────────────────────────────────────────────────────── */

const PART = { bills: "var(--n-m1)", slices: "var(--n-m4)", left: "var(--n-m3)" };

function Available({ plan, month, onIncome }: { plan: MonthPlan; month: string; onIncome: () => void }) {
  const name = monthName(Number(month.slice(5)));
  if (plan.income.expected === 0) {
    return (
      <Card>
        <Empty
          title={`Quanto entra em ${name}?`}
          action={
            <Button tone="accent" onClick={onIncome}>
              <Plus className="size-4" /> Entrada prevista
            </Button>
          }
        >
          Cadastre o salário e outras entradas. O que sobra depois das contas é o que dá para encaixar no
          mês.
        </Empty>
      </Card>
    );
  }
  const over = plan.leftover < 0;
  const bills = plan.bills.expected - plan.bills.fromFree;
  const parts = [
    { key: "bills", label: "Contas", value: bills, color: PART.bills },
    { key: "slices", label: "Encaixado", value: plan.allocated, color: PART.slices },
    { key: "left", label: "Caixa buffer", value: Math.max(0, plan.leftover), color: PART.left },
  ];
  return (
    <Card title={`Disponível em ${name}`}>
      <BigMoney
        value={plan.available}
        className={cn("block text-[38px] leading-tight", plan.available < 0 && "text-n-bad")}
      />
      <p className="mt-1 text-[14px] text-n-ink-2">
        <Money value={plan.income.expected} /> de entradas menos <Money value={bills} /> de contas
        {plan.bills.fromFree > 0 && (
          <>
            . Outros <Money value={plan.bills.fromFree} /> não são custo fixo e saem do uso livre
          </>
        )}
      </p>
      <StackBar parts={parts} className="mt-5" />
      <dl className="mt-3 grid grid-cols-3 gap-3">
        {parts.map((p) => (
          <div key={p.key} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-[13px] text-n-ink-2">
              <span className="size-2 shrink-0 rounded-full" style={{ background: p.color }} />
              <span className="truncate">{p.label}</span>
            </dt>
            <dd className="truncate text-[15px] font-semibold">
              <Money value={p.value} />
            </dd>
          </div>
        ))}
      </dl>
      <p className={cn("mt-4 rounded-2xl px-4 py-3 text-[15px]", over ? "bg-n-peach" : "bg-n-mint")}>
        {over ? (
          <>
            O plano passa <Money value={-plan.leftover} className="font-semibold" /> do disponível.
          </>
        ) : (
          <>
            Sobram <Money value={plan.leftover} className="font-semibold" /> para o caixa buffer.
          </>
        )}
      </p>
    </Card>
  );
}

/* ── Encaixe ────────────────────────────────────────────────────────────── */

function Slices({ plan, month, previous }: { plan: MonthPlan; month: string; previous: Allocation[] }) {
  const sheet = useSheet<{ slice: Slice | null }>();
  const { run, pending } = useSave();
  const have = new Set(plan.slices.map((s) => s.name));
  const missing = previous.filter((p) => !have.has(p.name));
  return (
    <Card
      title="Onde encaixar"
      action={
        <Button tone="soft" size="sm" onClick={() => sheet.show({ slice: null })}>
          <Plus className="size-4" /> Fatia
        </Button>
      }
    >
      <ul className="space-y-4">
        {plan.free && (
          <li>
            <NavLink href="/new/planejar/livre" className="block">
              <SliceBar name="Uso livre" note="plano próprio" amount={plan.free.amount} spent={plan.free.spent} />
            </NavLink>
          </li>
        )}
        {plan.slices.map((s) => (
          <li key={s.id}>
            <button type="button" className="block w-full text-left" onClick={() => sheet.show({ slice: s })}>
              <SliceBar name={s.name} amount={s.amount} spent={s.spent} />
            </button>
          </li>
        ))}
      </ul>
      {plan.slices.length === 0 && !plan.free && (
        <p className="text-[15px] text-n-ink-2">
          Separe o disponível em fatias, como mercado, viagem ou presentes. Cada uma acompanha os gastos das
          categorias que você escolher.
        </p>
      )}
      {missing.length > 0 && (
        <Button
          tone="soft"
          className="mt-4 w-full"
          disabled={pending}
          onClick={() =>
            void run((qc) => copyAllocations(qc, missing, month), {
              invalidate: [keys.allocations],
              done: "Fatias copiadas",
            })
          }
        >
          <Copy className="size-4" /> Repetir {missing.length === 1 ? `“${missing[0].name}”` : `${missing.length} fatias`} de{" "}
          {monthName(Number(missing[0].month.slice(5)))}
        </Button>
      )}
      {plan.unplanned >= 1 && (
        <p className="mt-4 text-[14px] text-n-ink-2">
          <Money value={plan.unplanned} className="font-semibold text-n-ink" /> saíram neste mês sem estar em
          conta nem em fatia.
        </p>
      )}
      {sheet.value && (
        <SliceSheet
          key={sheet.key}
          open={sheet.open}
          onClose={sheet.close}
          slice={sheet.value.slice}
          month={month}
          left={plan.leftover}
        />
      )}
    </Card>
  );
}

function SliceBar({ name, note, amount, spent }: { name: string; note?: string; amount: number; spent: number }) {
  const over = spent > amount;
  return (
    <>
      <span className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[15px] font-medium">
          {name}
          {note && <span className="font-normal text-n-ink-2"> · {note}</span>}
        </span>
        <span className="shrink-0 text-[14px] text-n-ink-2">
          <Money value={spent} className={over ? "font-semibold text-n-warn" : "font-semibold text-n-ink"} /> de{" "}
          <Money value={amount} />
        </span>
      </span>
      <Meter
        ratio={amount > 0 ? spent / amount : 0}
        color={over ? "var(--n-m2)" : undefined}
        label={`${name}: gasto sobre o planejado`}
      />
    </>
  );
}

function SliceSheet({
  open,
  onClose,
  slice,
  month,
  left,
}: {
  open: boolean;
  onClose: () => void;
  slice: Slice | null;
  month: string;
  left: number;
}) {
  const lookups = useLookups();
  const fmt = useFormat();
  const picker = useSheet();
  const { run, pending } = useSave();
  const [draft, setDraft] = useState({
    name: slice?.name ?? "",
    amount: slice?.amount ?? 0,
    macroIds: slice?.macroIds ?? [],
    categoryIds: slice?.categoryIds ?? [],
  });
  const patch = (p: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...p }));
  const toggle = (list: number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const room = left + (slice?.amount ?? 0);
  const problem = !draft.name.trim() ? "Dê um nome" : draft.amount <= 0 ? "Informe o valor" : null;

  async function save() {
    const saved = await run((qc) => saveAllocation(qc, slice?.id ?? null, { ...draft, month }), {
      invalidate: [keys.allocations],
      done: "Fatia salva",
    });
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={slice ? slice.name : "Nova fatia"}
      description={`Em ${monthName(Number(month.slice(5)))}`}
      footer={
        <div className="flex gap-2">
          {slice && (
            <ConfirmButton
              className="h-13"
              disabled={pending}
              onConfirm={async () => {
                const removed = await run(() => deleteRow("month_allocation", slice.id), {
                  invalidate: [keys.allocations],
                  done: "Fatia excluída",
                });
                if (removed) onClose();
              }}
            >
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
        <Field label="Nome">
          {(id) => (
            <TextInput
              id={id}
              placeholder="Ex.: Mercado"
              value={draft.name}
              onChange={(e) => patch({ name: e.target.value })}
            />
          )}
        </Field>
        <Field label="Quanto separar" hint={room > 0 ? `Ainda cabem ${fmt.brl(room)} no mês` : "O disponível do mês já foi todo usado"}>
          {(id) => <MoneyInput id={id} value={draft.amount} onValue={(amount) => patch({ amount })} />}
        </Field>
        <div className="space-y-1.5">
          <p className="text-[14px] font-medium text-n-ink-2">Gastos que contam nesta fatia</p>
          <div className="flex flex-wrap gap-2">
            {lookups.macros.map((m) => (
              <Chip
                key={m.id}
                active={draft.macroIds.includes(m.id)}
                onClick={() => patch({ macroIds: toggle(draft.macroIds, m.id) })}
              >
                {m.name}
              </Chip>
            ))}
            {draft.categoryIds.map((id) => (
              <Chip key={`c${id}`} active onClick={() => patch({ categoryIds: toggle(draft.categoryIds, id) })}>
                {lookups.category.get(id)?.name ?? `#${id}`} <X className="size-3.5" />
              </Chip>
            ))}
            <Chip onClick={() => picker.show(true)}>
              <Plus className="size-4" /> Categoria
            </Chip>
          </div>
          <p className="text-[13px] text-n-ink-2">Pagamentos já vinculados a uma conta não contam de novo aqui.</p>
        </div>
      </div>
      <CategoryPicker
        key={picker.key}
        open={picker.open}
        onClose={picker.close}
        kind="debit"
        selected={[]}
        onChange={([id]) => {
          const name = lookups.category.get(id)?.name;
          patch({ categoryIds: [...new Set([...draft.categoryIds, id])], ...(!draft.name && name ? { name } : {}) });
        }}
      />
    </Sheet>
  );
}

/* ── Contas do mês ──────────────────────────────────────────────────────── */

function BillsCard({
  cells,
  plan,
  onOpen,
  onNew,
}: {
  cells: Cell[];
  plan: MonthPlan;
  onOpen: (c: Cell) => void;
  onNew: () => void;
}) {
  const list = cells
    .filter((c) => happens(c) || c.status === "skipped")
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
  const out = list.filter((c) => c.bill.direction === "out");
  const incoming = list.filter((c) => c.bill.direction === "in");
  const left = plan.bills.open.reduce((s, c) => s + c.value, 0);
  return (
    <Card
      title="Contas do mês"
      action={
        <Button tone="soft" size="sm" onClick={onNew}>
          <Plus className="size-4" /> Conta
        </Button>
      }
    >
      {list.length === 0 ? (
        <Empty
          title="Nenhuma conta prevista"
          action={
            <NavLink href="/new/planejar/ano" className="font-semibold text-n-accent-ink">
              Montar o ano
            </NavLink>
          }
        >
          Cadastre as contas uma vez no Ano e elas aparecem em cada mês.
        </Empty>
      ) : (
        <>
          {out.length > 0 && (
            <div className="mb-3">
              <Meter
                ratio={plan.bills.expected > 0 ? plan.bills.paid / plan.bills.expected : 0}
                color="var(--n-in)"
                label="Contas pagas"
              />
              <p className="mt-2 text-[14px] text-n-ink-2">
                {left > 0 ? (
                  <>
                    <Money value={plan.bills.paid} /> pagos, faltam{" "}
                    <Money value={left} className="font-semibold text-n-ink" />
                  </>
                ) : (
                  "Todas pagas"
                )}
              </p>
            </div>
          )}
          <ul className="divide-y">
            {out.map((c) => (
              <li key={c.bill.id}>
                <CellRow cell={c} onClick={() => onOpen(c)} />
              </li>
            ))}
          </ul>
          {incoming.length > 0 && (
            <>
              <h3 className="mb-1 mt-5 text-[14px] font-semibold text-n-ink-2">Entradas</h3>
              <ul className="divide-y">
                {incoming.map((c) => (
                  <li key={c.bill.id}>
                    <CellRow cell={c} onClick={() => onOpen(c)} />
                  </li>
                ))}
              </ul>
            </>
          )}
          <NavLink
            href="/new/planejar/ano"
            className="mt-3 flex h-11 items-center justify-center gap-1.5 rounded-full bg-n-sunk text-[14px] font-medium hover:bg-n-line"
          >
            Ver o ano inteiro <ArrowRight className="size-4" />
          </NavLink>
        </>
      )}
    </Card>
  );
}

/* ── Caixa buffer ───────────────────────────────────────────────────────── */

function CloseBanner({ months, onClose }: { months: string[]; onClose: (month: string) => void }) {
  const name = monthName(Number(months[0].slice(5)));
  return (
    <button
      type="button"
      onClick={() => onClose(months[0])}
      className="flex w-full items-center gap-3 rounded-[26px] bg-n-sky p-4 text-left transition active:scale-[0.99]"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-n-card/70">
        <PiggyBank className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold">Fechar {name}</span>
        <span className="block text-[14px] text-n-ink-2">Mande a sobra para o caixa buffer</span>
      </span>
      <ArrowRight className="size-5 shrink-0" />
    </button>
  );
}

function CloseSheet({
  open,
  onClose,
  month,
  today,
}: {
  open: boolean;
  onClose: () => void;
  month: string;
  today: string;
}) {
  const { plan, queries } = useMonthPlan(month);
  return (
    <Gate on={queries} fallback={null}>
      {plan && <CloseForm open={open} onClose={onClose} month={month} today={today} plan={plan} />}
    </Gate>
  );
}

function CloseForm({
  open,
  onClose,
  month,
  today,
  plan,
}: {
  open: boolean;
  onClose: () => void;
  month: string;
  today: string;
  plan: MonthPlan;
}) {
  const fmt = useFormat();
  const { run, pending } = useSave();
  const [amount, setAmount] = useState(Math.abs(plan.actualNet));
  const [sign, setSign] = useState<"in" | "out">(plan.actualNet < 0 ? "out" : "in");
  const name = monthName(Number(month.slice(5)));
  const use = (value: number) => {
    setAmount(Math.abs(value));
    setSign(value < 0 ? "out" : "in");
  };

  async function save() {
    const saved = await run(
      (qc) => saveBufferEntry(qc, { date: today, month, amount: sign === "in" ? amount : -amount, note: "" }),
      { invalidate: [keys.buffer], done: `${name.charAt(0).toUpperCase()}${name.slice(1)} fechado` },
    );
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Fechar ${name}`}
      footer={
        <Button size="lg" tone="accent" disabled={pending} onClick={save}>
          {amount === 0
            ? "Fechar sem sobra"
            : sign === "in"
              ? `Guardar ${fmt.brl(amount)}`
              : `Tirar ${fmt.brl(amount)} do caixa`}
        </Button>
      }
    >
      <div className="space-y-5">
        <p className="text-[15px] text-n-ink-2">
          Pelo extrato, entrou menos saiu em {name} deu{" "}
          <Money value={plan.actualNet} className="font-semibold text-n-ink" />. Pelo plano, sobrariam{" "}
          <Money value={plan.leftover} className="font-semibold text-n-ink" />.
        </p>
        <div className="flex flex-wrap gap-2">
          <Chip onClick={() => use(plan.actualNet)}>Usar o extrato</Chip>
          <Chip onClick={() => use(plan.leftover)}>Usar o plano</Chip>
        </div>
        <Segmented
          onCard
          label="Movimento"
          value={sign}
          onChange={setSign}
          options={[
            { value: "in", label: "Sobrou, guardar" },
            { value: "out", label: "Faltou, retirar" },
          ]}
        />
        <Field label="Valor">{(id) => <MoneyInput id={id} value={amount} onValue={setAmount} />}</Field>
      </div>
    </Sheet>
  );
}

const SHOWN = 4;

function BufferCard({ entries, today }: { entries: BufferEntry[]; today: string }) {
  const move = useSheet<"in" | "out">();
  const [all, setAll] = useState(false);
  const { run, pending } = useSave();
  const shown = all ? entries : entries.slice(0, SHOWN);
  return (
    <Card title="Caixa buffer">
      <BigMoney value={bufferBalance(entries)} className="block text-[32px] leading-tight" />
      <p className="mt-1 text-[14px] text-n-ink-2">
        {entries.length === 0
          ? "O que sobra de cada mês fica guardado aqui para cobrir um mês apertado."
          : "Guardado dos meses que sobraram"}
      </p>
      <div className="mt-4 flex gap-2">
        <Button tone="soft" className="flex-1" onClick={() => move.show("in")}>
          <ArrowDownToLine className="size-4" /> Guardar
        </Button>
        <Button tone="soft" className="flex-1" onClick={() => move.show("out")}>
          <ArrowUpFromLine className="size-4" /> Retirar
        </Button>
      </div>
      {entries.length > 0 && (
        <ul className="mt-3 divide-y">
          {shown.map((e) => (
            <li key={e.id} className="flex items-center gap-1">
              <Row
                className="min-w-0 flex-1"
                title={e.note || (e.month ? `Fechamento de ${monthName(Number(e.month.slice(5)))}` : e.amount < 0 ? "Retirada" : "Depósito")}
                detail={fullDate(e.date)}
                value={
                  <span className={e.amount < 0 ? undefined : "text-n-good"}>
                    {e.amount >= 0 && "+"}
                    <Money value={e.amount} />
                  </span>
                }
              />
              <IconButton
                label="Desfazer movimento"
                className="-mr-2 text-n-ink-2"
                disabled={pending}
                onClick={() =>
                  void run(() => deleteRow("buffer_entry", e.id), {
                    invalidate: [keys.buffer],
                    done: "Movimento desfeito",
                  })
                }
              >
                <X className="size-[18px]" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {entries.length > SHOWN && (
        <Button tone="ghost" size="sm" className="mt-2 w-full" onClick={() => setAll(!all)}>
          {all ? "Mostrar menos" : `Ver os ${entries.length} movimentos`}
        </Button>
      )}
      {move.value && (
        <MoveSheet key={move.key} open={move.open} onClose={move.close} kind={move.value} today={today} />
      )}
    </Card>
  );
}

function MoveSheet({
  open,
  onClose,
  kind,
  today,
}: {
  open: boolean;
  onClose: () => void;
  kind: "in" | "out";
  today: string;
}) {
  const [draft, setDraft] = useState({ amount: 0, note: "", date: today });
  const { run, pending } = useSave();
  const out = kind === "out";
  async function save() {
    const saved = await run(
      (qc) => saveBufferEntry(qc, { ...draft, month: null, amount: out ? -draft.amount : draft.amount }),
      { invalidate: [keys.buffer], done: out ? "Retirada registrada" : "Guardado no caixa buffer" },
    );
    if (saved) onClose();
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={out ? "Retirar do caixa buffer" : "Guardar no caixa buffer"}
      footer={
        <Button size="lg" tone="accent" disabled={draft.amount <= 0 || !draft.date || pending} onClick={save}>
          {out ? "Retirar" : "Guardar"}
        </Button>
      }
    >
      <div className="space-y-5">
        <Field label="Valor">
          {(id) => <MoneyInput id={id} value={draft.amount} onValue={(amount) => setDraft({ ...draft, amount })} />}
        </Field>
        <Field label="Para quê (opcional)">
          {(id) => (
            <TextInput
              id={id}
              value={draft.note}
              placeholder={out ? "Ex.: Conserto do carro" : "Ex.: Saldo inicial"}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            />
          )}
        </Field>
        <Field label="Data">
          {(id) => (
            <TextInput id={id} type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
          )}
        </Field>
      </div>
    </Sheet>
  );
}
