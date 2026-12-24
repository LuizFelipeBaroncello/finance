"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { StackBar } from "../_charts/bars";
import { TABLES, deleteRow, saveRow, useSave, type RowValues } from "../_data/mutations";
import { keys, useAssets, useInstitutions, type Assets } from "../_data/queries";
import {
  HOLDINGS,
  draftProblem,
  toDraft,
  toRow,
  visibleFields,
  type Draft,
  type Holding,
  type HoldingField,
} from "../_lib/holdings";
import { percent } from "../_lib/money";
import { addDays, dayMonth, daysBetween } from "../_lib/periods";
import { wealthSummary } from "../_lib/wealth";
import {
  BigMoney,
  Button,
  Card,
  ConfirmButton,
  Field,
  Gate,
  IconButton,
  Money,
  MoneyInput,
  Row,
  Select,
  Skeleton,
  TextInput,
  Toggle,
  useFormat,
} from "../_ui/kit";
import { PageHeader } from "../_ui/page";
import { Sheet, useSheet } from "../_ui/sheet";

type Editing = { holding: Holding; row: RowValues | null };

export default function WealthScreen() {
  const assets = useAssets();
  const edit = useSheet<Editing>();
  return (
    <>
      <PageHeader title="Patrimônio" />
      <Gate on={[assets]} fallback={<Skeleton className="h-[40rem]" />}>
        {assets.data && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:items-start lg:gap-4">
            <div className="space-y-3 lg:sticky lg:top-5 lg:space-y-4">
              <NetWorth assets={assets.data} />
              <Maturities assets={assets.data} onOpen={edit.show} />
              <Link
                href="/next-home"
                className="flex min-h-14 items-center justify-between gap-3 rounded-[26px] bg-n-sky px-5 py-3 text-[15px] font-medium"
              >
                Planejar o próximo imóvel <ArrowRight className="size-5 shrink-0" />
              </Link>
            </div>
            <div className="space-y-3 lg:space-y-4">
              {HOLDINGS.map((h) => (
                <Group key={h.key} holding={h} rows={assets.data[h.key] as unknown as RowValues[]} onOpen={edit.show} />
              ))}
            </div>
          </div>
        )}
      </Gate>
      {edit.value && (
        <HoldingSheet
          key={edit.key}
          open={edit.open}
          onClose={edit.close}
          holding={edit.value.holding}
          row={edit.value.row}
        />
      )}
    </>
  );
}

function NetWorth({ assets }: { assets: Assets }) {
  const { total, debts, net, parts } = wealthSummary(assets);
  const rent = assets.realEstate
    .filter((r) => !r.is_sold && r.is_rental)
    .reduce((s, r) => s + Number(r.monthly_rental_income ?? 0), 0);
  return (
    <section className="rounded-[26px] bg-n-night p-5 text-white">
      <p className="text-[15px] text-white/70">Patrimônio líquido</p>
      <BigMoney value={net} className="mt-1 block text-[38px] leading-tight" />
      <StackBar parts={parts} className="mt-5 h-4" />
      <ul className="mt-3">
        {parts.map((p) => (
          <li key={p.key} className="flex h-10 items-center gap-2.5 text-[15px]">
            <span className="size-2.5 rounded-full" style={{ background: p.color }} />
            <span className="min-w-0 flex-1 truncate">{p.label}</span>
            <Money value={p.value} />
            <span className="w-11 text-right text-white/65">{percent(p.value / total)}</span>
          </li>
        ))}
      </ul>
      {(debts > 0 || rent > 0) && (
        <dl className="mt-3 space-y-1.5 border-t !border-white/15 pt-3 text-[15px]">
          {debts > 0 && (
            <div className="flex justify-between">
              <dt className="text-white/70">Dívidas</dt>
              <dd>
                −<Money value={debts} />
              </dd>
            </div>
          )}
          {rent > 0 && (
            <div className="flex justify-between">
              <dt className="text-white/70">Aluguéis por mês</dt>
              <dd>
                <Money value={rent} />
              </dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}

const WINDOW = 90;

function Maturities({ assets, onOpen }: { assets: Assets; onOpen: (e: Editing) => void }) {
  const today = todayInAppTz();
  const limit = addDays(today, WINDOW);
  const rows = assets.fixed
    .filter((f) => !f.is_redeemed && f.maturity_date && f.maturity_date.slice(0, 10) <= limit)
    .sort((a, b) => (a.maturity_date! < b.maturity_date! ? -1 : 1));
  if (rows.length === 0) return null;
  return (
    <Card title="Vencem em breve">
      <div className="-my-2">
        {rows.map((f) => {
          const days = daysBetween(today, f.maturity_date!.slice(0, 10));
          return (
            <Row
              key={f.fixed_income_id}
              title={f.name}
              detail={
                days < 0
                  ? `Venceu em ${dayMonth(f.maturity_date!)}, falta marcar o resgate`
                  : days === 0
                    ? "Vence hoje"
                    : `Em ${days} ${days === 1 ? "dia" : "dias"}, ${dayMonth(f.maturity_date!)}`
              }
              value={<Money value={Number(f.invested_amount)} />}
              onClick={() => onOpen({ holding: HOLDINGS[0], row: f as unknown as RowValues })}
            />
          );
        })}
      </div>
    </Card>
  );
}

function Group({
  holding,
  rows,
  onOpen,
}: {
  holding: Holding;
  rows: RowValues[];
  onOpen: (e: Editing) => void;
}) {
  const [showClosed, setShowClosed] = useState(false);
  const { open, closed, total } = useMemo(() => {
    const active = rows.filter((r) => !r[holding.closedBy]);
    return {
      open: active,
      closed: rows.filter((r) => r[holding.closedBy]),
      total: active.reduce((s, r) => s + holding.value(r), 0),
    };
  }, [rows, holding]);
  const id = TABLES[holding.table];
  const line = (r: RowValues) => (
    <Row
      key={String(r[id])}
      title={holding.key === "variable" ? `${r.ticker} · ${r.name}` : String(r.name)}
      detail={<HoldingDetail text={holding.detail(r)} />}
      value={<Money value={holding.value(r)} />}
      onClick={() => onOpen({ holding, row: r })}
      className={r[holding.closedBy] ? "opacity-60" : undefined}
    />
  );
  return (
    <Card className={open.length === 0 && closed.length === 0 ? "py-3.5" : undefined}>
      <div className="flex items-center gap-3">
        <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold">{holding.title}</h2>
        {open.length > 0 && <Money value={total} className="text-[16px] font-semibold" />}
        <IconButton
          label={holding.singular}
          className="-mr-1.5 bg-n-sunk hover:bg-n-line"
          onClick={() => onOpen({ holding, row: null })}
        >
          <Plus className="size-5" />
        </IconButton>
      </div>
      {open.length > 0 && <div className="mt-2">{open.map(line)}</div>}
      {closed.length > 0 && (
        <>
          <Button tone="ghost" size="sm" className="-ml-3 mt-1 h-11" onClick={() => setShowClosed(!showClosed)}>
            {showClosed ? "Esconder" : "Ver"} {closed.length} {holding.closedLabel}
          </Button>
          {showClosed && closed.map(line)}
        </>
      )}
    </Card>
  );
}

/** O detalhe traz valores em reais; respeita o "esconder valores". */
function HoldingDetail({ text }: { text: string }) {
  const { hidden } = useFormat();
  return hidden ? text.replace(/R\$ [\d.,]+/g, "R$ ••••") : text;
}

function HoldingSheet({
  open,
  onClose,
  holding,
  row,
}: {
  open: boolean;
  onClose: () => void;
  holding: Holding;
  row: RowValues | null;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(holding.fields, row));
  const { run, pending } = useSave();
  const problem = draftProblem(holding.fields, draft);
  const id = row ? Number(row[TABLES[holding.table]]) : null;

  const set = (name: string, value: Draft[string]) =>
    setDraft((d) => {
      const next = { ...d, [name]: value };
      return holding.derive ? holding.derive(next, name) : next;
    });

  async function save() {
    const values = toRow(holding.fields, draft);
    if (typeof values.ticker === "string") values.ticker = values.ticker.toUpperCase();
    const saved = await run((qc) => saveRow(qc, holding.table, id, values), {
      invalidate: [keys.assets],
      done: row ? "Alterações salvas" : "Adicionado ao patrimônio",
    });
    if (saved) onClose();
  }

  async function remove() {
    if (id === null) return;
    const removed = await run(() => deleteRow(holding.table, id), {
      invalidate: [keys.assets],
      done: "Excluído",
    });
    if (removed) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={row ? String(row.name) : holding.singular}
      footer={
        <div className="flex gap-2">
          {row && (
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
      <div className="grid grid-cols-2 gap-x-3 gap-y-5">
        {visibleFields(holding.fields, draft).map((f) => (
          <HoldingInput key={f.name} field={f} value={draft[f.name]} onChange={(v) => set(f.name, v)} />
        ))}
      </div>
    </Sheet>
  );
}

function HoldingInput({
  field: f,
  value,
  onChange,
}: {
  field: HoldingField;
  value: Draft[string];
  onChange: (value: Draft[string]) => void;
}) {
  const institutions = useInstitutions();
  if (f.kind === "toggle") {
    return (
      <div className="col-span-2">
        <Toggle label={f.label} checked={value === true} onChange={onChange} />
      </div>
    );
  }
  return (
    <Field label={f.label} hint={f.hint} className={f.half ? "col-span-1" : "col-span-2"}>
      {(id) => {
        if (f.kind === "money") {
          return <MoneyInput id={id} value={Number(value)} onValue={onChange} />;
        }
        if (f.kind === "select" || f.kind === "institution") {
          return (
            <Select
              id={id}
              value={String(value)}
              placeholder={f.kind === "institution" ? "Nenhuma" : undefined}
              onChange={(e) => onChange(e.target.value)}
              options={
                f.options ??
                (institutions.data ?? []).map((i) => ({ value: String(i.institution_id), label: i.name }))
              }
            />
          );
        }
        return (
          <div className="relative">
            <TextInput
              id={id}
              type={f.kind === "date" ? "date" : "text"}
              inputMode={f.kind === "decimal" ? "decimal" : f.kind === "integer" ? "numeric" : undefined}
              className={f.suffix ? "pr-10" : undefined}
              value={String(value)}
              onChange={(e) =>
                onChange(f.kind === "integer" ? e.target.value.replace(/\D/g, "").slice(0, 4) : e.target.value)
              }
            />
            {f.suffix && (
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-n-ink-2">
                {f.suffix}
              </span>
            )}
          </div>
        );
      }}
    </Field>
  );
}
