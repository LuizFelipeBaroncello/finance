"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { ToggleLegend, useHiddenSeries } from "../_charts/legend";
import { LineChart } from "../_charts/line-chart";
import { WEALTH_KEYS, deleteSnapshot, saveSnapshot, useSave, type SnapshotDraft } from "../_data/mutations";
import { useGrowth, useSnapshotItems, useWealthHistory } from "../_data/queries";
import { percent } from "../_lib/money";
import { addDays, fullDate } from "../_lib/periods";
import { WEALTH_LABEL, type WealthClass } from "../_lib/wealth";
import {
  changesBetween,
  grossOf,
  netOf,
  pointTicks,
  pointsOf,
  snapshotAt,
  type GainSplit,
  type Growth,
  type Snapshot,
} from "../_lib/wealth-history";
import {
  BigMoney,
  Button,
  Card,
  ConfirmButton,
  Empty,
  Field,
  Gate,
  Money,
  MoneyInput,
  Row,
  Segmented,
  Skeleton,
  Tag,
  TextInput,
} from "../_ui/kit";
import { Sheet, useSheet } from "../_ui/sheet";

const CLASS_COLOR: Record<WealthClass, string> = {
  fixed: "var(--n-m1)",
  variable: "var(--n-m2)",
  funds: "var(--n-m6)",
  realEstate: "var(--n-m3)",
  vehicles: "var(--n-m4)",
};
const CLASSES = Object.keys(CLASS_COLOR) as WealthClass[];

const SPANS = [
  { value: "90", label: "3 meses", days: 91 },
  { value: "180", label: "6 meses", days: 182 },
  { value: "365", label: "1 ano", days: 365 },
  { value: "all", label: "Tudo", days: null },
] as const;
type Span = (typeof SPANS)[number]["value"];

export function WealthHistoryView() {
  const today = todayInAppTz();
  const history = useWealthHistory();
  const edit = useSheet<{ shot: Snapshot | null }>();
  const [span, setSpan] = useState<Span>("365");
  const shots = useMemo(() => history.data ?? [], [history.data]);
  const days = SPANS.find((s) => s.value === span)!.days;
  const first = shots[0]?.date ?? today;
  const wanted = days === null ? first : addDays(today, -days);
  const from = wanted > first ? wanted : first;

  return (
    <>
      <Gate on={[history]} fallback={<Skeleton className="h-[40rem]" />}>
        {shots.length === 0 ? (
          <Card className="mx-auto max-w-xl">
            <Empty
              title="Seu histórico começa aqui"
              action={
                <Button tone="accent" onClick={() => edit.show({ shot: null })}>
                  <Plus className="size-4" /> Registrar uma data passada
                </Button>
              }
            >
              Cada mudança no patrimônio passa a ficar guardada com a data. Se você tem números antigos anotados, dá
              para lançar também.
            </Empty>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start lg:gap-4">
            <div className="space-y-3 lg:space-y-4">
              <Evolution shots={shots} from={from} today={today} span={span} onSpan={setSpan} />
              <Changes shots={shots} from={from} />
            </div>
            <Records shots={shots} today={today} onEdit={(shot) => edit.show({ shot })} />
          </div>
        )}
      </Gate>
      {edit.value && (
        <RecordSheet
          key={edit.key}
          open={edit.open}
          onClose={edit.close}
          shot={edit.value.shot}
          shots={shots}
          today={today}
        />
      )}
    </>
  );
}

function Evolution({
  shots,
  from,
  today,
  span,
  onSpan,
}: {
  shots: Snapshot[];
  from: string;
  today: string;
  span: Span;
  onSpan: (s: Span) => void;
}) {
  const [view, setView] = useState<"net" | "class">("net");
  const points = useMemo(() => pointsOf(shots, from, today), [shots, from, today]);
  const last = shots[shots.length - 1];
  const { growth, split } = useGrowth(shots, from);
  const classes = CLASSES.filter((c) => points.some((p) => p.snapshot[c] > 0));
  const items =
    view === "net"
      ? [
          { key: "net", label: "Líquido", color: "var(--n-m1)", values: points.map((p) => netOf(p.snapshot)), area: true },
          ...(points.some((p) => p.snapshot.debts > 0)
            ? [
                { key: "gross", label: "Bens e investimentos", color: "var(--n-m3)", values: points.map((p) => grossOf(p.snapshot)) },
                { key: "debts", label: "Dívidas", color: "var(--n-neutral)", values: points.map((p) => p.snapshot.debts) },
              ]
            : []),
        ]
      : classes.map((c) => ({
          key: c,
          label: WEALTH_LABEL[c],
          color: CLASS_COLOR[c],
          values: points.map((p) => p.snapshot[c]),
        }));
  const [hidden, toggle] = useHiddenSeries(items.map((i) => i.key));
  const shown = items.filter((i) => !hidden.has(i.key));
  return (
    <Card title="Evolução do patrimônio">
      <BigMoney value={netOf(last)} className="block text-[36px] leading-tight" />
      {growth ? <GrowthText growth={growth} split={split} /> : <p className="text-[15px] text-n-ink-2">Sem mudanças neste período</p>}
      <div className="mb-4 mt-4 flex flex-wrap gap-2">
        <Segmented onCard label="Período" value={span} onChange={onSpan} options={[...SPANS]} />
        <Segmented
          onCard
          label="Ver por"
          value={view}
          onChange={setView}
          options={[
            { value: "net", label: "Total" },
            { value: "class", label: "Por tipo" },
          ]}
        />
      </div>
      {points.length > 1 ? (
        <LineChart
          fit
          height={240}
          legend={false}
          summary={`Patrimônio de ${fullDate(points[0].date)} até hoje`}
          labels={points.map((p) => fullDate(p.date))}
          ticks={pointTicks(points)}
          series={(shown.length ? shown : items).map((i) => ({
            name: i.label,
            color: i.color,
            values: i.values,
            area: "area" in i ? i.area : false,
          }))}
        />
      ) : (
        <p className="rounded-2xl bg-n-sunk px-4 py-6 text-center text-[15px] text-n-ink-2">
          O gráfico aparece a partir do segundo dia de histórico.
        </p>
      )}
      {points.length > 1 && items.length > 1 && (
        <ToggleLegend className="mt-3" items={items} hidden={hidden} onToggle={toggle} />
      )}
    </Card>
  );
}

function GrowthText({ growth, split }: { growth: Growth; split: GainSplit | null }) {
  const up = growth.net >= 0;
  return (
    <div className="text-[15px] text-n-ink-2">
      <p>
        <strong className={up ? "font-semibold text-n-good" : "font-semibold text-n-warn"}>
          {up ? "Cresceu" : "Caiu"} <Money value={Math.abs(growth.net)} />
          {growth.ratio !== null && ` (${percent(Math.abs(growth.ratio))})`}
        </strong>{" "}
        desde {fullDate(growth.since)}
      </p>
      {split && (Math.abs(split.gain) >= 0.01 || Math.abs(split.added) >= 0.01) && (
        <p>
          Nos investimentos: <Money value={split.gain} className="font-medium text-n-ink" /> de rendimento e{" "}
          <Money value={split.added} className="font-medium text-n-ink" /> em aportes menos resgates
        </p>
      )}
    </div>
  );
}

const KIND_LABEL: Record<string, string> = {
  fixed: "Renda fixa",
  variable: "Renda variável",
  investment: "Investimento importado",
  realEstate: "Imóvel",
  vehicles: "Veículo",
  liabilities: "Dívida",
};
const TOP_CHANGES = 8;

function Changes({ shots, from }: { shots: Snapshot[]; from: string }) {
  const start = snapshotAt(shots, from);
  const last = shots[shots.length - 1];
  const dates = start && start !== last ? [start.date, last.date] : [];
  const items = useSnapshotItems(dates);
  if (dates.length === 0 || !items.data) return null;
  const [before, after] = items.data;
  // Registro digitado guarda só os totais: não dá para comparar item a item.
  if (!before?.items.length || !after?.items.length) return null;
  const changes = changesBetween(before.items, after.items);
  if (changes.length === 0) return null;
  return (
    <Card title="O que mais mudou">
      <ul className="-my-2 divide-y">
        {changes.slice(0, TOP_CHANGES).map((c) => (
          <li key={c.key}>
            <Row
              title={c.name}
              detail={
                <>
                  {KIND_LABEL[c.kind]} ·{" "}
                  {c.before === 0 ? (
                    "novo"
                  ) : c.after === 0 ? (
                    "saiu"
                  ) : (
                    <span className="whitespace-normal">
                      <Money value={c.before} /> → <Money value={c.after} />
                    </span>
                  )}
                </>
              }
              value={
                <span className={c.diff > 0 ? "text-n-good" : "text-n-warn"}>
                  {c.diff > 0 && "+"}
                  <Money value={c.diff} />
                </span>
              }
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}

const PAGE = 12;

function Records({
  shots,
  today,
  onEdit,
}: {
  shots: Snapshot[];
  today: string;
  onEdit: (shot: Snapshot | null) => void;
}) {
  const [count, setCount] = useState(PAGE);
  // Só os dias em que o patrimônio mudou de verdade.
  const rows = useMemo(
    () =>
      shots
        .map((s, i) => ({ shot: s, diff: i === 0 ? null : netOf(s) - netOf(shots[i - 1]) }))
        .filter((r, i) => i === 0 || r.shot.source === "manual" || Math.abs(r.diff ?? 0) >= 0.01)
        .reverse(),
    [shots],
  );
  return (
    <Card
      title="Registros"
      action={
        <Button tone="soft" size="sm" onClick={() => onEdit(null)}>
          <Plus className="size-4" /> Data passada
        </Button>
      }
    >
      <ul className="-my-2 divide-y">
        {rows.slice(0, count).map(({ shot, diff }) => (
          <li key={shot.date}>
            <Row
              title={
                <span className="flex items-center gap-2">
                  {shot.date === today ? "Hoje" : fullDate(shot.date)}
                  {shot.source === "manual" && <Tag>digitado</Tag>}
                </span>
              }
              detail={
                shot.notes ||
                (diff === null ? (
                  "Primeiro registro"
                ) : (
                  <>
                    {diff > 0 && "+"}
                    <Money value={diff} />
                  </>
                ))
              }
              value={<Money value={netOf(shot)} />}
              onClick={shot.date === today ? undefined : () => onEdit(shot)}
            />
          </li>
        ))}
      </ul>
      {rows.length > count && (
        <Button tone="soft" className="mt-3 w-full" onClick={() => setCount(count + 24)}>
          Ver mais antigos
        </Button>
      )}
    </Card>
  );
}

const FIELDS: { key: Exclude<keyof SnapshotDraft, "date" | "notes">; label: string; hint?: string }[] = [
  { key: "fixed", label: "Renda fixa" },
  { key: "variable", label: "Renda variável" },
  { key: "funds", label: "Fundos e previdência" },
  { key: "invested", label: "Aplicado nesses três", hint: "Quanto você tinha colocado, sem o rendimento" },
  { key: "realEstate", label: "Imóveis" },
  { key: "vehicles", label: "Veículos" },
  { key: "debts", label: "Dívidas" },
];

function RecordSheet({
  open,
  onClose,
  shot,
  shots,
  today,
}: {
  open: boolean;
  onClose: () => void;
  shot: Snapshot | null;
  shots: Snapshot[];
  today: string;
}) {
  const { run, pending } = useSave();
  const isAuto = shot?.source === "auto";
  const [draft, setDraft] = useState<SnapshotDraft>(
    () =>
      shot ?? {
        date: "",
        fixed: 0,
        variable: 0,
        funds: 0,
        realEstate: 0,
        vehicles: 0,
        debts: 0,
        invested: 0,
        notes: "",
      },
  );
  const taken = !shot && shots.some((s) => s.date === draft.date);
  const total = draft.fixed + draft.variable + draft.funds + draft.realEstate + draft.vehicles;
  const problem = !draft.date
    ? "Escolha a data"
    : draft.date >= today
      ? "Use uma data passada"
      : taken
        ? "Já há registro nessa data"
        : total + draft.debts === 0
          ? "Informe os valores"
          : null;

  async function save() {
    // Sem o aplicado, considera que não houve rendimento até ali.
    const invested = draft.invested || draft.fixed + draft.variable + draft.funds;
    const saved = await run((qc) => saveSnapshot(qc, { ...draft, invested }), {
      invalidate: WEALTH_KEYS,
      done: "Registro salvo",
    });
    if (saved) onClose();
  }

  async function remove() {
    if (!shot) return;
    const removed = await run(() => deleteSnapshot(shot.date), {
      invalidate: WEALTH_KEYS,
      done: "Registro excluído",
    });
    if (removed) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={shot ? fullDate(shot.date) : "Registrar data passada"}
      description={isAuto ? "Guardado automaticamente" : undefined}
      footer={
        <div className="flex gap-2">
          {shot && (
            <ConfirmButton
              className={isAuto ? "h-13 flex-1" : "h-13"}
              confirm="Excluir este registro?"
              disabled={pending}
              onConfirm={remove}
            >
              Excluir
            </ConfirmButton>
          )}
          {!isAuto && (
            <Button size="lg" tone="accent" className="min-w-0 flex-1" disabled={!!problem || pending} onClick={save}>
              {problem ?? "Salvar"}
            </Button>
          )}
        </div>
      }
    >
      {isAuto && shot ? (
        <dl className="divide-y text-[16px]">
          {[...CLASSES.map((c) => ({ label: WEALTH_LABEL[c], value: shot[c] })), { label: "Dívidas", value: -shot.debts }]
            .filter((r) => r.value !== 0)
            .map((r) => (
              <div key={r.label} className="flex min-h-12 items-center justify-between">
                <dt className="text-n-ink-2">{r.label}</dt>
                <dd className="font-medium">
                  <Money value={r.value} />
                </dd>
              </div>
            ))}
          <div className="flex min-h-12 items-center justify-between font-semibold">
            <dt>Líquido</dt>
            <dd>
              <Money value={netOf(shot)} />
            </dd>
          </div>
        </dl>
      ) : (
        <div className="grid grid-cols-2 gap-x-3 gap-y-5">
          <p className="col-span-2 -mb-1 text-[15px] text-n-ink-2">
            Preencha tudo o que você tinha nessa data. Campo em branco entra como zero.
          </p>
          <Field label="Data" className="col-span-2">
            {(id) => (
              <TextInput
                id={id}
                type="date"
                max={addDays(today, -1)}
                disabled={!!shot}
                value={draft.date}
                onChange={(e) => setDraft({ ...draft, date: e.target.value })}
              />
            )}
          </Field>
          {FIELDS.map((f) => (
            <Field key={f.key} label={f.label} hint={f.hint}>
              {(id) => <MoneyInput id={id} value={draft[f.key]} onValue={(v) => setDraft({ ...draft, [f.key]: v })} />}
            </Field>
          ))}
          <Field label="Observação" className="col-span-2">
            {(id) => (
              <TextInput
                id={id}
                value={draft.notes}
                placeholder="Ex.: Antes de comprar o apartamento"
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              />
            )}
          </Field>
        </div>
      )}
    </Sheet>
  );
}
