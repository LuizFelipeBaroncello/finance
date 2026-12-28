"use client";

import { useMemo, useState } from "react";
import { Check, Link2, Pencil, Unlink } from "lucide-react";
import { normalizeText } from "@/lib/transactions/rules";
import { cn } from "@/lib/utils";
import { deleteRow, saveBill, saveBillMonth, useSave, type BillDraft } from "../_data/mutations";
import { keys, useBillCells, useLookups } from "../_data/queries";
import {
  FIXED_SINCE,
  candidatesFor,
  comesFromFree,
  isOpen,
  matchScore,
  type Bill,
  type BillMonth,
  type Cell,
  type CellStatus,
  type Direction,
} from "../_lib/bills";
import { capitalize, dayMonth, monthName, periodLabel, periodOf, periodShort, shiftPeriod, type Period } from "../_lib/periods";
import type { Tx } from "../_lib/types";
import {
  BigMoney,
  Button,
  Chip,
  ConfirmButton,
  Field,
  Money,
  MoneyInput,
  Row,
  Segmented,
  Select,
  Tag,
  TextInput,
  Toggle,
} from "./kit";
import { Sheet, useSheet } from "./sheet";

export const monthOf = (month: string): Period => periodOf(`${month}-01`, "month");
export const monthKey = (p: Period) => `${p.year}-${String(p.index).padStart(2, "0")}`;

/* ── Situação ───────────────────────────────────────────────────────────── */

export function statusText(c: Cell): string {
  const incoming = c.bill.direction === "in";
  switch (c.status) {
    case "paid":
      return c.tx ? `${incoming ? "caiu" : "paga"} em ${dayMonth(c.tx.date)}` : incoming ? "recebida" : "paga";
    case "today":
      return incoming ? "cai hoje" : "vence hoje";
    case "late":
      return incoming ? `não caiu em ${dayMonth(c.dueDate)}` : `venceu em ${dayMonth(c.dueDate)}`;
    case "due":
      return `${incoming ? "cai" : "vence"} em ${dayMonth(c.dueDate)}`;
    case "skipped":
      return "pulada neste mês";
    case "settled":
      return "quitada";
    default:
      return "não acontece neste mês";
  }
}

const STATUS_TAG: Partial<Record<CellStatus, { tone: "mint" | "peach" | "sky"; label: string }>> = {
  paid: { tone: "mint", label: "Paga" },
  today: { tone: "sky", label: "Hoje" },
  late: { tone: "peach", label: "Sem pagamento" },
};

export function StatusTag({ cell }: { cell: Cell }) {
  const tag = STATUS_TAG[cell.status];
  if (!tag) return null;
  const label = cell.bill.direction === "in" && cell.status !== "today" ? (cell.status === "paid" ? "Recebida" : "Não caiu") : tag.label;
  return <Tag tone={tag.tone}>{label}</Tag>;
}

/* ── Um mês de uma conta ────────────────────────────────────────────────── */

const LIMIT = 30;

export function CellSheet({
  open,
  onClose,
  billId,
  month,
  onEditBill,
}: {
  open: boolean;
  onClose: () => void;
  billId: number;
  month: string;
  onEditBill: (bill: Bill) => void;
}) {
  const months = useMemo(() => [month], [month]);
  const { txs, today, view } = useBillCells(months);
  const cell = view?.cells.find((c) => c.bill.id === billId);
  if (!cell || !view) return null;
  return (
    <CellBody
      open={open}
      onClose={onClose}
      cell={cell}
      txs={txs.txs}
      linked={view.linked}
      today={today}
      onEditBill={onEditBill}
    />
  );
}

function CellBody({
  open,
  onClose,
  cell,
  txs,
  linked,
  today,
  onEditBill,
}: {
  open: boolean;
  onClose: () => void;
  cell: Cell;
  txs: Tx[];
  linked: Set<number>;
  today: string;
  onEditBill: (bill: Bill) => void;
}) {
  const { bill, month } = cell;
  const { run, pending } = useSave();
  const [amount, setAmount] = useState(cell.expected || bill.amount);
  const [search, setSearch] = useState<string | null>(null);
  const [remember, setRemember] = useState(!bill.matchText);
  const incoming = bill.direction === "in";
  const label = `${capitalize(monthName(Number(month.slice(5))))} de ${month.slice(0, 4)}`;

  const own: BillMonth = cell.own ?? {
    billId: bill.id,
    month,
    amount: null,
    skipped: false,
    paid: false,
    txId: null,
  };
  const save = (patch: Partial<BillMonth>, done: string, invalidate = [keys.bills]) =>
    run((qc) => saveBillMonth(qc, { ...own, ...patch }), { invalidate, done });

  async function link(tx: Tx) {
    const saved = await run(
      async (qc) => {
        await saveBillMonth(qc, { ...own, skipped: false, paid: false, txId: tx.id });
        if (remember && !bill.matchText) {
          await saveBill(qc, bill.id, { ...bill, matchText: tx.description });
        }
      },
      { invalidate: [keys.bills], done: incoming ? "Entrada vinculada" : "Pagamento vinculado" },
    );
    if (saved) onClose();
  }

  const likely = useMemo(
    () => (isOpen(cell) ? candidatesFor(cell, txs, linked, today).slice(0, 4) : []),
    [cell, txs, linked, today],
  );
  const found = useMemo(() => {
    if (search === null) return [];
    const text = normalizeText(search);
    return txs
      .filter(
        (t) =>
          t.date <= today &&
          !linked.has(t.id) &&
          (t.type === "transfer" ? (t.signed > 0) === incoming : (t.type === "credit") === incoming) &&
          (!text || normalizeText(t.description).includes(text)),
      )
      .sort((a, b) => matchScore(cell, b) - matchScore(cell, a))
      .slice(0, LIMIT);
  }, [search, txs, linked, today, incoming, cell]);

  const changed = amount !== (cell.expected || bill.amount) || (cell.status === "none" && amount > 0);
  const txRow = (t: Tx) => (
    <Row
      key={t.id}
      icon={
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-n-sunk text-n-ink-2">
          <Link2 className="size-[18px]" />
        </span>
      }
      title={t.description}
      detail={dayMonth(t.date)}
      value={<Money value={t.amount} />}
      onClick={() => !pending && void link(t)}
    />
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={bill.name}
      description={`${label} · ${statusText(cell)}`}
      footer={
        changed ? (
          <Button
            size="lg"
            tone="accent"
            disabled={pending}
            onClick={async () => {
              const back = amount === bill.amount && cell.status !== "none";
              if (await save({ amount: back ? null : amount, skipped: false }, "Valor do mês salvo")) onClose();
            }}
          >
            Salvar valor de {monthName(Number(month.slice(5)))}
          </Button>
        ) : isOpen(cell) ? (
          <Button
            size="lg"
            disabled={pending}
            onClick={async () => {
              if (await save({ paid: true, skipped: false }, incoming ? "Marcada como recebida" : "Marcada como paga")) onClose();
            }}
          >
            <Check className="size-5" /> {incoming ? "Já recebi" : "Já paguei"}
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-5">
        {cell.status === "paid" && (
          <div className="rounded-3xl bg-n-mint p-4">
            <p className="text-[14px] text-n-ink-2">{incoming ? "Recebido" : "Pago"}</p>
            <BigMoney value={cell.value} className="text-[30px] leading-tight" />
            <p className="truncate text-[14px] text-n-ink-2">
              {cell.tx
                ? `${cell.tx.description} · ${dayMonth(cell.tx.date)}`
                : own.txId !== null
                  ? "Transação fora do período carregado"
                  : "Marcada à mão, sem transação"}
            </p>
            {cell.tx && Math.abs(cell.tx.amount - cell.expected) >= 0.01 && (
              <p className="mt-1 text-[14px]">
                <Money value={Math.abs(cell.tx.amount - cell.expected)} />{" "}
                {cell.tx.amount > cell.expected ? "acima" : "abaixo"} do previsto
              </p>
            )}
            <Button
              tone="soft"
              size="sm"
              className="mt-3 bg-n-card"
              disabled={pending}
              onClick={() => void save({ paid: false, txId: null }, "Vínculo desfeito")}
            >
              <Unlink className="size-4" /> {own.txId !== null ? "Desvincular" : "Desmarcar"}
            </Button>
          </div>
        )}

        {isOpen(cell) && search === null && (
          <section>
            <h3 className="text-[15px] font-semibold">
              {likely.length > 0 ? "Parece ser este lançamento" : "Vincular ao extrato"}
            </h3>
            {likely.length === 0 && (
              <p className="mt-1 text-[14px] text-n-ink-2">
                Nenhum lançamento parecido por enquanto. Quando ele chegar, aparece aqui.
              </p>
            )}
            <div className="mt-1">{likely.map((m) => txRow(m.tx))}</div>
            <Button tone="soft" size="sm" className="mt-2" onClick={() => setSearch("")}>
              Procurar no extrato
            </Button>
          </section>
        )}
        {isOpen(cell) && search !== null && (
          <section className="space-y-2">
            <TextInput
              autoFocus
              aria-label="Procurar no extrato"
              placeholder="Descrição do lançamento"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div>{found.map(txRow)}</div>
            {found.length === 0 && <p className="text-[14px] text-n-ink-2">Nada com esse texto perto deste mês.</p>}
          </section>
        )}
        {isOpen(cell) && !bill.matchText && (likely.length > 0 || search !== null) && (
          <Toggle
            label="Reconhecer as próximas"
            hint="Guarda a descrição escolhida para sugerir o vínculo nos outros meses"
            checked={remember}
            onChange={setRemember}
          />
        )}

        <Field
          label={`Valor previsto em ${monthName(Number(month.slice(5)))}`}
          hint={
            cell.own?.amount != null ? (
              <>
                O padrão desta conta é <Money value={bill.amount} />
              </>
            ) : (
              "Muda só este mês"
            )
          }
        >
          {(id) => <MoneyInput id={id} value={amount} onValue={setAmount} />}
        </Field>
        {cell.status !== "paid" && cell.status !== "none" && cell.status !== "settled" && (
          <Toggle
            label="Pular este mês"
            hint="A conta não entra nas somas deste mês"
            checked={cell.status === "skipped"}
            onChange={(skipped) => void save({ skipped }, skipped ? "Mês pulado" : "Conta de volta no mês")}
          />
        )}
        <Button tone="soft" className="w-full" onClick={() => onEditBill(bill)}>
          <Pencil className="size-4" /> Editar a conta em todos os meses
        </Button>
      </div>
    </Sheet>
  );
}

/* ── Cadastro da conta ──────────────────────────────────────────────────── */

const BACK = 24;
const AHEAD = 72;

function MonthSelect({
  value,
  onChange,
  today,
  placeholder,
  ...props
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  today: string;
  placeholder?: string;
  id?: string;
}) {
  const options = useMemo(() => {
    const now = periodOf(today, "month");
    const list = Array.from({ length: BACK + AHEAD + 1 }, (_, i) => shiftPeriod(now, i - BACK)).map((p) => ({
      value: monthKey(p),
      label: periodShort(p),
    }));
    // Um mês fora da janela continua selecionável, senão sumiria ao salvar.
    return value && !list.some((o) => o.value === value)
      ? [{ value, label: periodShort(monthOf(value)) }, ...list]
      : list;
  }, [today, value]);
  return (
    <Select
      {...props}
      value={value ?? ""}
      placeholder={placeholder}
      options={options}
      onChange={(e) => onChange(e.target.value || null)}
    />
  );
}

const SHORT_MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function BillSheet({
  open,
  onClose,
  bill,
  direction = "out",
  month,
  today,
}: {
  open: boolean;
  onClose: () => void;
  bill: Bill | null;
  direction?: Direction;
  /** Mês em que uma conta nova começa. */
  month: string;
  today: string;
}) {
  const lookups = useLookups();
  const { run, pending } = useSave();
  const [draft, setDraft] = useState<BillDraft>(
    () =>
      bill ?? {
        direction,
        name: "",
        amount: 0,
        dueDay: 10,
        payment: "debit",
        months: [],
        start: month,
        end: null,
        categoryId: null,
        matchText: "",
        notify: true,
        fixed: true,
        house: false,
      },
  );
  const [day, setDay] = useState(String(draft.dueDay));
  const [some, setSome] = useState(draft.months.length > 0);
  const patch = (p: Partial<BillDraft>) => setDraft((d) => ({ ...d, ...p }));
  const incoming = draft.direction === "in";
  const dueDay = Number(day);

  const problem = !draft.name.trim()
    ? "Dê um nome"
    : draft.amount <= 0
      ? "Informe o valor"
      : !(dueDay >= 1 && dueDay <= 31)
        ? "Confira o dia"
        : some && draft.months.length === 0
          ? "Escolha os meses"
          : draft.end && draft.end < draft.start
            ? "O fim vem antes do começo"
            : null;

  async function save() {
    const saved = await run(
      (qc) => saveBill(qc, bill?.id ?? null, { ...draft, dueDay, months: some ? draft.months : [] }),
      { invalidate: [keys.bills], done: incoming ? "Entrada salva" : "Conta salva" },
    );
    if (saved) onClose();
  }

  async function remove() {
    if (!bill) return;
    const removed = await run(() => deleteRow("planned_bill", bill.id), {
      invalidate: [keys.bills],
      done: "Excluída do planejamento",
    });
    if (removed) onClose();
  }

  const categories = lookups.categories.filter((c) => c.type === (incoming ? "credit" : "debit"));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={bill ? bill.name : incoming ? "Nova entrada prevista" : "Nova conta prevista"}
      footer={
        <div className="flex gap-2">
          {bill && (
            <ConfirmButton className="h-13" confirm="Excluir de todos os meses?" disabled={pending} onConfirm={remove}>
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
        <Segmented<Direction>
          onCard
          label="Tipo"
          value={draft.direction}
          onChange={(value) => patch({ direction: value, categoryId: null })}
          options={[
            { value: "out", label: "Conta a pagar" },
            { value: "in", label: "Entrada" },
          ]}
        />
        <Field label="Nome">
          {(id) => (
            <TextInput
              id={id}
              value={draft.name}
              placeholder={incoming ? "Ex.: Salário" : "Ex.: Luz"}
              onChange={(e) => patch({ name: e.target.value })}
            />
          )}
        </Field>
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <Field label="Valor esperado">
            {(id) => <MoneyInput id={id} value={draft.amount} onValue={(amount) => patch({ amount })} />}
          </Field>
          <Field label={incoming ? "Cai no dia" : "Vence dia"}>
            {(id) => (
              <TextInput
                id={id}
                inputMode="numeric"
                value={day}
                onChange={(e) => setDay(e.target.value.replace(/\D/g, "").slice(0, 2))}
              />
            )}
          </Field>
        </div>
        {!incoming && (
          <Segmented
            onCard
            label="Forma de pagamento"
            value={draft.payment}
            onChange={(payment) => patch({ payment })}
            options={[
              { value: "debit", label: "Débito, Pix, boleto" },
              { value: "card", label: "Cartão" },
            ]}
          />
        )}
        {!incoming && (
          <Toggle
            label="Contar como custo fixo"
            hint={
              draft.fixed
                ? "O pagamento não desconta do uso livre"
                : `O pagamento desconta do uso livre, a partir de ${periodLabel(monthOf(FIXED_SINCE.slice(0, 7))).toLowerCase()}`
            }
            checked={draft.fixed}
            onChange={(fixed) => patch({ fixed })}
          />
        )}
        {!incoming && (
          <Toggle
            label="Conta da casa"
            hint="Entra na divisão pelos salários, na aba Dividir"
            checked={draft.house}
            onChange={(house) => patch({ house })}
          />
        )}
        <div className="space-y-3">
          <Segmented
            onCard
            label="Repetição"
            value={some ? "some" : "all"}
            onChange={(v) => setSome(v === "some")}
            options={[
              { value: "all", label: "Todo mês" },
              { value: "some", label: "Só em alguns meses" },
            ]}
          />
          {some && (
            <div className="grid grid-cols-4 gap-2">
              {SHORT_MONTHS.map((name, i) => {
                const active = draft.months.includes(i + 1);
                return (
                  <Chip
                    key={name}
                    active={active}
                    className="justify-center px-0"
                    onClick={() =>
                      patch({
                        months: active
                          ? draft.months.filter((m) => m !== i + 1)
                          : [...draft.months, i + 1].sort((a, b) => a - b),
                      })
                    }
                  >
                    {name}
                  </Chip>
                );
              })}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Começa em">
            {(id) => <MonthSelect id={id} today={today} value={draft.start} onChange={(v) => v && patch({ start: v })} />}
          </Field>
          <Field label="Último mês">
            {(id) => (
              <MonthSelect
                id={id}
                today={today}
                value={draft.end}
                placeholder="Sem fim"
                onChange={(end) => patch({ end })}
              />
            )}
          </Field>
        </div>
        <Field label="Categoria" hint="Ajuda a achar o lançamento no extrato">
          {(id) => (
            <Select
              id={id}
              value={draft.categoryId === null ? "" : String(draft.categoryId)}
              placeholder="Nenhuma"
              onChange={(e) => patch({ categoryId: e.target.value ? Number(e.target.value) : null })}
              options={categories.map((c) => ({ value: String(c.id), label: c.name }))}
            />
          )}
        </Field>
        <Field label="Como aparece no extrato" hint="Um trecho da descrição já basta. Em branco, usa o nome.">
          {(id) => (
            <TextInput
              id={id}
              value={draft.matchText}
              placeholder={incoming ? "Ex.: empresa exemplo" : "Ex.: companhia de energia"}
              onChange={(e) => patch({ matchText: e.target.value })}
            />
          )}
        </Field>
        <Toggle
          label={incoming ? "Avisar no dia" : "Avisar no dia do vencimento"}
          hint="No sino e no Início, dentro do app"
          checked={draft.notify}
          onChange={(notify) => patch({ notify })}
        />
      </div>
    </Sheet>
  );
}

/** Uma conta em lista, com a situação do mês. */
export function CellRow({ cell, onClick }: { cell: Cell; onClick: () => void }) {
  const paid = cell.status === "paid";
  return (
    <Row
      icon={
        <span
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-2xl text-[15px] font-semibold",
            paid ? "bg-n-mint text-n-good" : cell.status === "late" ? "bg-n-peach text-n-warn" : "bg-n-sunk text-n-ink-2",
          )}
        >
          {paid ? <Check className="size-5" /> : Number(cell.dueDate.slice(8))}
        </span>
      }
      title={cell.bill.name}
      detail={
        <>
          <span className={cell.status === "late" || cell.status === "today" ? "font-medium text-n-warn" : undefined}>
            {capitalize(statusText(cell))}
          </span>
          {cell.bill.direction === "out" && cell.bill.payment === "card" && " · cartão"}
          {comesFromFree(cell) && " · sai do uso livre"}
        </>
      }
      value={<Money value={cell.value} className={cell.status === "skipped" ? "text-n-ink-3" : undefined} />}
      onClick={onClick}
    />
  );
}

/** Folhas de conta prontas para uso: quem lista contas só chama e desenha `node`. */
export function useBillSheets(today: string) {
  const cell = useSheet<{ billId: number; month: string }>();
  const form = useSheet<{ bill: Bill | null; direction: Direction; month: string }>();
  return {
    openCell: (c: Cell) => cell.show({ billId: c.bill.id, month: c.month }),
    openBill: (bill: Bill) => form.show({ bill, direction: bill.direction, month: bill.start }),
    newBill: (month: string, direction: Direction = "out") => form.show({ bill: null, direction, month }),
    node: (
      <>
        {cell.value && (
          <CellSheet
            key={`cell${cell.key}`}
            open={cell.open}
            onClose={cell.close}
            billId={cell.value.billId}
            month={cell.value.month}
            onEditBill={(bill) => {
              cell.close();
              form.show({ bill, direction: bill.direction, month: bill.start });
            }}
          />
        )}
        {form.value && (
          <BillSheet
            key={`form${form.key}`}
            open={form.open}
            onClose={form.close}
            bill={form.value.bill}
            direction={form.value.direction}
            month={form.value.month}
            today={today}
          />
        )}
      </>
    ),
  };
}
