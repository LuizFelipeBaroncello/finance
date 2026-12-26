"use client";

import { useMemo, useState } from "react";
import { LineChart } from "../_charts/line-chart";
import { TABLES, WEALTH_KEYS, deleteRow, saveRow, useSave, type RowValues } from "../_data/mutations";
import { useInstitutions, useSnapshotItems, useWealthHistory } from "../_data/queries";
import {
  draftProblem,
  toDraft,
  toRow,
  visibleFields,
  type Draft,
  type Holding,
  type HoldingField,
} from "../_lib/holdings";
import { fullDate } from "../_lib/periods";
import { itemHistory, sampleDates } from "../_lib/wealth-history";
import { Button, ConfirmButton, Field, MoneyInput, Select, TextInput, Toggle, useFormat } from "./kit";
import { Sheet } from "./sheet";

const MAX_SHOTS = 60;

/** Como o valor de um item andou, com o que foi aplicado nele. */
export function ValueHistory({ kind, id, className }: { kind: string; id: number; className?: string }) {
  const history = useWealthHistory();
  const dates = useMemo(() => sampleDates(history.data ?? [], MAX_SHOTS), [history.data]);
  const shots = useSnapshotItems(dates);
  const points = useMemo(() => itemHistory(shots.data ?? [], kind, id), [shots.data, kind, id]);
  if (points.length < 2) return null;
  const last = points.length - 1;
  const debt = kind === "liabilities";
  const showCost = !debt && points.some((p) => p.cost !== p.value);
  return (
    <div className={className}>
      <LineChart
            fit
        height={150}
        summary="Valor deste item ao longo do tempo"
        labels={points.map((p) => fullDate(p.date))}
        ticks={[
          { at: 0, label: fullDate(points[0].date) },
          { at: last, label: fullDate(points[last].date) },
        ]}
        series={[
          ...(showCost
            ? [{ name: "Investido", color: "var(--n-neutral)", values: points.map((p) => p.cost), muted: true }]
            : []),
          { name: debt ? "Falta pagar" : "Valor", color: "var(--n-m1)", values: points.map((p) => p.value), area: true },
        ]}
      />
    </div>
  );
}

/** O detalhe traz valores em reais; respeita o "esconder valores". */
export function HoldingDetail({ text }: { text: string }) {
  const { hidden } = useFormat();
  return hidden ? text.replace(/R\$ [\d.,]+/g, "R$ ••••") : text;
}

export function HoldingSheet({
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
      invalidate: WEALTH_KEYS,
      done: row ? "Alterações salvas" : "Adicionado ao patrimônio",
    });
    if (saved) onClose();
  }

  async function remove() {
    if (id === null) return;
    const removed = await run(() => deleteRow(holding.table, id), {
      invalidate: WEALTH_KEYS,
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
      {id !== null && <ValueHistory kind={holding.key} id={id} className="mb-5" />}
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
