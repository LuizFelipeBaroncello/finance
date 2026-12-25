"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { firstDateQuery, useLookups, useTransactions } from "../../_data/queries";
import {
  calendarCells,
  monthWithin,
  summarizeCells,
  type CalendarCell,
  type CalendarScale,
  type CalendarSummary,
} from "../../_lib/calendar";
import { percent } from "../../_lib/money";
import { dayMonth, dayTitle, periodRange, weekday, type Period } from "../../_lib/periods";
import type { Tx } from "../../_lib/types";
import { BigMoney, Card, Empty, Gate, Segmented, Skeleton, useFormat } from "../../_ui/kit";
import { PeriodNav, usePeriod } from "../../_ui/page";
import { Sheet, useSheet } from "../../_ui/sheet";
import { createStore } from "../../_ui/store";
import { TxRow, type Lookups } from "../../_ui/tx-row";

type Mode = "out" | "in" | "both";

const SCALES: { value: CalendarScale; label: string }[] = [
  { value: "day", label: "Dia" },
  { value: "month", label: "Mês" },
  { value: "quarter", label: "Trimestre" },
  { value: "year", label: "Ano" },
];
const MODES: { value: Mode; label: string }[] = [
  { value: "out", label: "Saídas" },
  { value: "in", label: "Entradas" },
  { value: "both", label: "Ambas" },
];
const UNIT: Record<CalendarScale, { one: string; many: string }> = {
  day: { one: "dia", many: "dias" },
  month: { one: "mês", many: "meses" },
  quarter: { one: "trimestre", many: "trimestres" },
  year: { one: "ano", many: "anos" },
};
const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

// Fora do componente para continuar igual ao voltar do extrato.
const viewStore = createStore<{ scale: CalendarScale; mode: Mode }>({ scale: "day", mode: "out" });

/**
 * Quanto entrou e saiu em cada dia, mês, trimestre ou ano. Tocar num quadrado
 * desce um nível, até as transações do dia.
 */
export function CalendarView() {
  const today = todayInAppTz();
  const [period, setPeriod] = usePeriod();
  const { scale, mode } = viewStore.use();
  const set = (p: Partial<ReturnType<typeof viewStore.get>>) =>
    viewStore.set((v) => ({ ...v, ...p }));
  const first = useQuery(firstDateQuery);
  const lookups = useLookups();
  const day = useSheet<CalendarCell>();

  const currentYear = Number(today.slice(0, 4));
  const years = {
    first: Math.min(Number(first.data?.slice(0, 4) ?? currentYear), currentYear),
    last: currentYear,
  };
  const month = monthWithin(period, today);
  const range =
    scale === "day"
      ? periodRange(month)
      : scale === "year"
        ? { from: `${years.first}-01-01`, to: `${years.last}-12-31` }
        : periodRange({ unit: "year", year: period.year, index: 1 });
  const tx = useTransactions(range);

  const cells = useMemo(
    () => calendarCells(tx.txs, scale, month, { first: years.first, last: years.last }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- month e years mudam de identidade, não de valor
    [tx.txs, scale, month.year, month.index, years.first, years.last],
  );
  const summary = useMemo(() => summarizeCells(cells, today), [cells, today]);

  function open(cell: CalendarCell) {
    if (scale === "day") return day.show(cell);
    if (scale === "month" && cell.period) {
      setPeriod(cell.period);
      return set({ scale: "day" });
    }
    if (scale === "year") setPeriod(inYear(period, Number(cell.key)));
    set({ scale: "month" });
  }

  return (
    <div className="space-y-3 lg:space-y-4">
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,20rem)_minmax(0,24rem)_minmax(0,18rem)]">
        {scale === "year" ? (
          <p className="grid h-12 place-items-center rounded-full bg-n-card text-[16px] font-semibold">
            {years.first === years.last ? years.first : `${years.first} a ${years.last}`}
          </p>
        ) : scale === "day" ? (
          <PeriodNav period={month} onChange={setPeriod} units={["month"]} />
        ) : (
          <PeriodNav
            period={{ unit: "year", year: period.year, index: 1 }}
            onChange={(p) => setPeriod(inYear(period, p.year))}
            units={["year"]}
          />
        )}
        <Segmented label="Cada quadrado é um" value={scale} onChange={(v) => set({ scale: v })} options={SCALES} />
        <Segmented label="Mostrar" value={mode} onChange={(v) => set({ mode: v })} options={MODES} />
      </div>
      <Gate on={[tx, first, ...lookups.queries]} fallback={<Skeleton className="h-[36rem]" />}>
        <Card className="px-2 sm:px-5">
          <Headline summary={summary} scale={scale} mode={mode} />
          <Grid cells={cells} scale={scale} mode={mode} summary={summary} today={today} onOpen={open} />
          <Stats summary={summary} scale={scale} mode={mode} />
          <p className="px-2 pt-4 sm:px-1 text-[13px] text-n-ink-2">
            {scale === "day"
              ? "Toque num dia para ver as transações."
              : scale === "month"
                ? "Toque num mês para abrir os dias."
                : `Toque num ${UNIT[scale].one} para abrir os meses.`}
          </p>
        </Card>
      </Gate>
      <DaySheet cell={day.value} open={day.open} onClose={day.close} summary={summary} txs={tx.txs} lookups={lookups} today={today} />
    </div>
  );
}

/** Troca só o ano, mantendo o mês ou trimestre escolhido nas outras telas. */
const inYear = (p: Period, year: number): Period => ({ ...p, year });

function Headline({ summary: s, scale, mode }: { summary: CalendarSummary; scale: CalendarScale; mode: Mode }) {
  const value = mode === "out" ? s.out : mode === "in" ? s.in : s.net;
  const count = mode === "out" ? s.withOut : mode === "in" ? s.withIn : s.withAny;
  const unit = count === 1 ? UNIT[scale].one : UNIT[scale].many;
  return (
    <div className="mb-4 flex flex-wrap items-baseline gap-x-3 px-2 sm:px-1">
      <BigMoney
        value={value}
        className={cn("text-[32px]", mode === "both" && (value < 0 ? "text-n-bad" : "text-n-good"))}
      />
      <p className="text-[14px] text-n-ink-2">
        {mode === "out"
          ? `saiu em ${count} ${unit}`
          : mode === "in"
            ? `entrou em ${count} ${unit}`
            : `de saldo, com movimento em ${count} ${unit}`}
      </p>
    </div>
  );
}

/* ── Quadrados ──────────────────────────────────────────────────────────── */

/** Raiz quadrada: um aluguel não pode apagar os dias comuns. */
function heat(value: number, max: number, color: string): React.CSSProperties | undefined {
  if (value <= 0 || max <= 0) return undefined;
  const depth = Math.round(12 + Math.sqrt(value / max) * 76);
  return {
    background: `color-mix(in srgb, ${color} ${depth}%, var(--color-n-card))`,
    color: depth > 72 ? "white" : undefined,
  };
}

const HEAT_IN = "var(--n-heat-in)";
const HEAT_OUT = "var(--n-heat-out)";

function cellStyle(c: CalendarCell, mode: Mode, s: CalendarSummary) {
  if (mode === "out") return heat(c.out, s.topOut?.out ?? 0, HEAT_OUT);
  if (mode === "in") return heat(c.in, s.topIn?.in ?? 0, HEAT_IN);
  const net = c.in - c.out;
  return heat(Math.abs(net), s.maxNet, net >= 0 ? HEAT_IN : HEAT_OUT);
}

const GRID: Record<CalendarScale, string> = {
  day: "grid-cols-7 gap-0.5 sm:gap-1.5",
  month: "gap-1.5 sm:grid-cols-3 sm:gap-2 xl:grid-cols-4",
  quarter: "grid-cols-2 gap-1.5 sm:gap-2 xl:grid-cols-4",
  year: "grid-cols-2 gap-1.5 sm:grid-cols-4 sm:gap-2",
};

function Grid({
  cells,
  scale,
  mode,
  summary,
  today,
  onOpen,
}: {
  cells: CalendarCell[];
  scale: CalendarScale;
  mode: Mode;
  summary: CalendarSummary;
  today: string;
  onOpen: (cell: CalendarCell) => void;
}) {
  const fmt = useFormat();
  if (scale === "year" && summary.withAny === 0) return <Empty title="Nenhuma transação ainda" />;
  return (
    <div
      className={cn(
        "grid",
        GRID[scale],
        // Entrada e saída juntas não cabem em três colunas no celular.
        scale === "month" && (mode === "both" ? "grid-cols-2" : "grid-cols-3"),
      )}
    >
      {scale === "day" && (
        <>
          {WEEKDAYS.map((d) => (
            <span key={d} aria-hidden className="pb-1 text-center text-[12px] text-n-ink-2">
              {d}
            </span>
          ))}
          {Array.from({ length: weekday(cells[0].from) }, (_, i) => (
            <span key={`blank-${i}`} />
          ))}
        </>
      )}
      {cells.map((c) => {
        const current = c.from <= today && today <= c.to;
        const name = scale === "day" ? dayMonth(c.from) : c.label;
        return (
          <button
            key={c.key}
            type="button"
            disabled={c.count === 0}
            onClick={() => onOpen(c)}
            aria-label={`${name}: entrou ${fmt.brl(c.in)}, saiu ${fmt.brl(c.out)}`}
            title={c.count > 0 ? `${name}\nEntrou ${fmt.brl(c.in)}\nSaiu ${fmt.brl(c.out)}` : undefined}
            style={cellStyle(c, mode, summary)}
            className={cn(
              "flex min-w-0 flex-col rounded-xl bg-n-sunk text-left transition enabled:hover:brightness-105 enabled:active:scale-[0.97]",
              scale === "day" && mode === "both" && "lg:min-h-26",
              scale === "day" ? "min-h-19 justify-between p-[3px] pt-1 sm:min-h-22 sm:p-2" : "min-h-24 justify-between rounded-2xl p-2.5 sm:min-h-28 sm:p-3.5",
              current && "ring-2 ring-n-accent",
            )}
          >
            <span
              className={cn(
                scale === "day" ? "text-[12px] leading-none sm:text-[13px]" : "text-[14px]",
                c.count > 0 ? "font-semibold" : "text-n-ink-3",
              )}
            >
              {c.label}
            </span>
            <CellValues cell={c} scale={scale} mode={mode} summary={summary} />
          </button>
        );
      })}
    </div>
  );
}

function CellValues({
  cell: c,
  scale,
  mode,
  summary: s,
}: {
  cell: CalendarCell;
  scale: CalendarScale;
  mode: Mode;
  summary: CalendarSummary;
}) {
  const fmt = useFormat();
  const small = scale === "day";
  // Num dia, no celular, só cabe o valor abreviado; o exato está no toque.
  const money = (v: number) =>
    small ? (
      <>
        <span className="lg:hidden">{fmt.compact(v)}</span>
        <span className="hidden lg:inline">{fmt.brl(v)}</span>
      </>
    ) : (
      fmt.brl(v)
    );
  const size = small ? "text-[10px] leading-[11px] tracking-[-0.03em] lg:tracking-normal lg:text-[13px] lg:leading-tight" : "text-[13px] leading-tight sm:text-[15px]";
  const share = small ? "text-[9.5px] leading-[11px] lg:text-[12px]" : "text-[12px]";

  const line = (kind: "in" | "out") => {
    const value = c[kind];
    if (value <= 0) return null;
    const Arrow = kind === "in" ? ArrowUp : ArrowDown;
    return (
      <span className="block">
        <span className={cn("block font-semibold", size)}>
          {mode === "both" && (
            <Arrow
              aria-label={kind === "in" ? "Entrou" : "Saiu"}
              className={cn("inline align-[-0.1em]", small ? "size-2 lg:mr-0.5 lg:size-3.5" : "mr-0.5 size-3.5")}
              strokeWidth={3}
            />
          )}
          {money(value)}
        </span>
        <span className={cn(share, mode === "both" && small && "hidden lg:block")}>
          {percent(value / s[kind])}
        </span>
      </span>
    );
  };

  const shown = mode === "both" ? c.count > 0 : c[mode] > 0;
  if (!shown) return <span className={cn("text-n-ink-3", size)}>–</span>;
  return (
    <span className="block min-w-0 space-y-0.5">
      {mode !== "out" && line("in")}
      {mode !== "in" && line("out")}
      {c.parts.length > 0 && mode !== "both" && (
        <span className="mt-2 block space-y-0.5 text-[12px]">
          {c.parts.map((p) => (
            <span key={p.label} className="flex justify-between gap-2">
              <span>{p.label}</span>
              <span className="truncate">{p[mode] > 0 ? fmt.brl(p[mode]) : "–"}</span>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

/* ── Rodapé e detalhe ───────────────────────────────────────────────────── */

function Stats({ summary: s, scale, mode }: { summary: CalendarSummary; scale: CalendarScale; mode: Mode }) {
  const fmt = useFormat();
  const { one, many } = UNIT[scale];
  const base = Math.max(1, s.started);
  const name = (c: CalendarCell) => (scale === "day" ? dayMonth(c.from) : c.label);
  const top = (label: string, cell: CalendarCell | null, kind: "in" | "out") => ({
    label,
    value: cell ? fmt.brl(cell[kind]) : "–",
    note: cell ? name(cell) : undefined,
  });

  const items: { label: string; value: string; note?: string }[] =
    mode === "both"
      ? [
          { label: `Saldo médio por ${one}`, value: fmt.brl(s.net / base) },
          top("Maior entrada", s.topIn, "in"),
          top("Maior saída", s.topOut, "out"),
          { label: `${many} sem movimento`, value: String(s.started - s.withAny) },
          { label: "Total de entradas", value: fmt.brl(s.in) },
          { label: "Total de saídas", value: fmt.brl(s.out) },
        ]
      : [
          { label: `Média por ${one}`, value: fmt.brl(s[mode] / base) },
          top(`Maior ${one}`, mode === "in" ? s.topIn : s.topOut, mode),
          mode === "in"
            ? { label: `${many} sem entrada`, value: String(s.started - s.withIn) }
            : { label: `${many} sem saída`, value: String(s.started - s.withOut) },
        ];

  return (
    <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t px-2 pt-4 sm:px-1 sm:grid-cols-3 lg:flex lg:flex-wrap lg:gap-x-12">
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-[13px] text-n-ink-2 first-letter:uppercase">{i.label}</dt>
          <dd className="text-[16px] font-semibold">
            <span className="whitespace-nowrap">{i.value}</span>
            {i.note && <span className="ml-1.5 whitespace-nowrap text-[13px] font-normal text-n-ink-2">{i.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function DaySheet({
  cell,
  open,
  onClose,
  summary,
  txs,
  lookups,
  today,
}: {
  cell: CalendarCell | null;
  open: boolean;
  onClose: () => void;
  summary: CalendarSummary;
  txs: Tx[];
  lookups: Lookups;
  today: string;
}) {
  const fmt = useFormat();
  const list = cell
    ? txs
        .filter((t) => t.date === cell.key && t.type !== "transfer")
        .sort((a, b) => b.amount - a.amount)
    : [];
  const totalLine = (kind: "in" | "out", label: string, tone: string) =>
    cell && cell[kind] > 0 ? (
      <span className="block">
        <span className={cn("font-medium", tone)}>
          {label} {fmt.brl(cell[kind])}
        </span>{" "}
        ({percent(cell[kind] / Math.max(summary[kind], cell[kind]))} do mês)
      </span>
    ) : null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={cell ? dayTitle(cell.key, today) : ""}
      description={
        <>
          {totalLine("in", "Entrou", "text-n-good")}
          {totalLine("out", "Saiu", "text-n-ink")}
        </>
      }
    >
      {list.map((t) => (
        <TxRow key={t.id} tx={t} lookups={lookups} />
      ))}
    </Sheet>
  );
}
