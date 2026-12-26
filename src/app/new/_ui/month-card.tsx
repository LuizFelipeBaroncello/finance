"use client";

import { useMemo } from "react";
import { ArrowRight } from "lucide-react";
import { OUT_COLOR } from "../_charts/columns";
import { ToggleLegend, useHiddenSeries, type LegendItem } from "../_charts/legend";
import { LineChart, type LineSeries } from "../_charts/line-chart";
import { useAllocations, useBillCells, useFreeSpending, useLookups, useTransactions } from "../_data/queries";
import { BASELINE_MONTHS, baselineOf, type Baseline } from "../_lib/baseline";
import { percent } from "../_lib/money";
import { plannedCurve } from "../_lib/month-plan";
import { capitalize, daysBetween, fullDate, monthName, periodLabel, periodOf, periodRange, shiftPeriod } from "../_lib/periods";
import { change, cumulative, inRange, sumByDate, totals } from "../_lib/stats";
import type { Tx } from "../_lib/types";
import { monthKey } from "./bill-sheets";
import { Dot, NEUTRAL } from "./category";
import { BigMoney, Card, Money, useFormat } from "./kit";
import { NavLink } from "./router";
import { Sheet, useSheet } from "./sheet";
import { TxRow } from "./tx-row";

const COLOR = { now: OUT_COLOR, before: NEUTRAL, average: "var(--n-m3)", planned: "var(--n-m4)" };
const KEYS = ["now", "before", "average", "planned"];

/** Gastos do mês contra o mês anterior, a média de 12 meses e o planejado. */
export function MonthCard({ txs, today, className }: { txs: Tx[]; today: string; className?: string }) {
  const fmt = useFormat();
  const month = periodOf(today, "month");
  const before = shiftPeriod(month, -1);
  const year = useTransactions({
    from: periodRange(shiftPeriod(month, -BASELINE_MONTHS)).from,
    to: periodRange(before).to,
  });
  const baseline = useMemo(
    () => (year.isPending || year.error ? null : baselineOf(year.txs, periodOf(today, "month"))),
    [year.txs, year.isPending, year.error, today],
  );
  const planned = usePlannedCurve(today);
  const [hidden, toggle] = useHiddenSeries(KEYS);
  const outliers = useSheet<Baseline>();

  const view = useMemo(() => {
    const m = periodOf(today, "month");
    const current = periodRange(m);
    const previous = periodRange(shiftPeriod(m, -1));
    const now = inRange(txs, current);
    return {
      totals: totals(now),
      now: cumulative(sumByDate(now, "debit"), current, today),
      before: cumulative(sumByDate(inRange(txs, previous), "debit"), previous),
      days: daysBetween(current.from, current.to) + 1,
    };
  }, [txs, today]);

  const name = capitalize(monthName(month.index));
  const day = view.now.length - 1;
  const spent = view.now[day] ?? 0;
  const at = (values: number[]) => values[Math.min(day, values.length - 1)] ?? 0;
  const lines: (LegendItem & { series: LineSeries })[] = [
    line("before", capitalize(monthName(before.index)), view.before.slice(0, view.days), { muted: true }),
    ...(baseline
      ? [line("average", `Média ${baseline.months} ${baseline.months === 1 ? "mês" : "meses"}`, baseline.curve.slice(0, view.days), { muted: true })]
      : []),
    ...(planned.curve ? [line("planned", "Planejado", planned.curve, { muted: true, dash: true })] : []),
    line("now", name, view.now, { area: true }),
  ];

  return (
    <Card
      className={className}
      title={`Gastos de ${monthName(month.index)}`}
      action={
        <NavLink
          href="/new/analises"
          className="-my-2 -mr-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-[14px] font-medium text-n-ink-2 hover:text-n-ink"
        >
          Análises <ArrowRight className="size-4" />
        </NavLink>
      }
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <BigMoney value={view.totals.out} className="text-[34px] leading-none" />
        <dl className="flex gap-6 text-[14px]">
          <div>
            <dt className="text-n-ink-2">Entrou</dt>
            <dd className="text-[16px] font-semibold text-n-good">{fmt.brl(view.totals.in)}</dd>
          </div>
          <div>
            <dt className="text-n-ink-2">Sobrou</dt>
            <dd className="text-[16px] font-semibold">{fmt.brl(view.totals.net)}</dd>
          </div>
        </dl>
      </div>
      <p className="mb-1.5 text-[13px] text-n-ink-2">Até o dia {day + 1}, comparado com</p>
      <ul className="mb-4 grid gap-2 sm:grid-cols-3">
        <Versus color={COLOR.before} label={monthName(before.index)} spent={spent} reference={at(view.before)} />
        {baseline && (
          <Versus
            color={COLOR.average}
            label={`média de ${baseline.months} ${baseline.months === 1 ? "mês" : "meses"}`}
            spent={spent}
            reference={at(baseline.curve)}
          />
        )}
        {planned.curve ? (
          <Versus color={COLOR.planned} label="planejado" spent={spent} reference={at(planned.curve)} />
        ) : (
          planned.isReady && (
            <li className="rounded-2xl bg-n-sunk px-3.5 py-2.5 text-[13px] leading-snug">
              <NavLink href="/new/planejar" className="font-medium text-n-accent-ink">
                Planeje o mês
              </NavLink>{" "}
              <span className="text-n-ink-2">para comparar com o previsto</span>
            </li>
          )
        )}
      </ul>
      <LineChart
        legend={false}
        summary={`Gasto acumulado em ${name}, dia a dia, comparado com ${lines
          .filter((l) => l.key !== "now")
          .map((l) => l.label.toLowerCase())
          .join(", ")}`}
        labels={Array.from({ length: view.days }, (_, i) => `Até o dia ${i + 1}`)}
        ticks={[0, 9, 19, view.days - 1].map((i) => ({ at: i, label: `dia ${i + 1}` }))}
        series={lines.filter((l) => !hidden.has(l.key)).map((l) => l.series)}
      />
      <ToggleLegend
        className="mt-3"
        items={[lines[lines.length - 1], ...lines.slice(0, -1)]}
        hidden={hidden}
        onToggle={toggle}
      />
      {baseline && baseline.outliers.length + baseline.skipped.length > 0 && (
        <button
          type="button"
          onClick={() => outliers.show(baseline)}
          className="mt-2 inline-flex min-h-9 items-center gap-1 text-left text-[13px] font-medium text-n-ink-2 hover:text-n-ink"
        >
          {outlierText(baseline)} <ArrowRight className="size-3.5 shrink-0" />
        </button>
      )}
      {outliers.value && (
        <OutlierSheet key={outliers.key} open={outliers.open} onClose={outliers.close} baseline={outliers.value} />
      )}
    </Card>
  );
}

function line(
  key: keyof typeof COLOR,
  label: string,
  values: number[],
  style: Pick<LineSeries, "area" | "muted" | "dash">,
) {
  const color = COLOR[key];
  return { key, label, color, dash: style.dash, series: { name: label, color, values, ...style } };
}

function Versus({
  color,
  label,
  spent,
  reference,
}: {
  color: string;
  label: string;
  spent: number;
  reference: number;
}) {
  const delta = change(spent, reference);
  const diff = spent - reference;
  const more = diff > 0;
  return (
    <li className="flex min-w-0 items-center justify-between gap-3 rounded-2xl bg-n-sunk px-3.5 py-2.5 sm:block">
      <p className="flex min-w-0 items-center gap-1.5 text-[13px] text-n-ink-2">
        <Dot color={color} className="size-2" />
        <span className="truncate">{label}</span>
      </p>
      <p className="shrink-0 text-right text-[14px] sm:text-left">
        {delta === null || Math.abs(diff) < 0.01 ? (
          <span className="font-semibold">{delta === null ? "sem gastos até aqui" : "igual"}</span>
        ) : (
          <>
            <strong className={more ? "font-semibold text-n-warn" : "font-semibold text-n-good"}>
              {percent(Math.abs(delta))} {more ? "a mais" : "a menos"}
            </strong>
            <span className="block text-[13px] text-n-ink-2">
              <Money value={Math.abs(diff)} />
            </span>
          </>
        )}
      </p>
    </li>
  );
}

function usePlannedCurve(today: string) {
  const month = periodOf(today, "month");
  const key = monthKey(month);
  const months = useMemo(() => [key], [key]);
  const { view } = useBillCells(months);
  const allocations = useAllocations();
  const free = useFreeSpending();
  const freeAmount = free.data?.tracking.find((t) => t.month === key)?.aporte ?? 0;
  const curve = useMemo(
    () =>
      view && allocations.data
        ? plannedCurve({
            cells: view.cells,
            allocations: allocations.data.filter((a) => a.month === key),
            freeAmount,
            month: periodOf(`${key}-01`, "month"),
          })
        : null,
    [view, allocations.data, freeAmount, key],
  );
  return { curve, isReady: !!view && !!allocations.data };
}

function outlierText({ outliers, skipped }: Baseline) {
  const parts = [
    outliers.length > 0 && `${outliers.length} ${outliers.length === 1 ? "gasto atípico" : "gastos atípicos"}`,
    skipped.length > 0 && `${skipped.length} ${skipped.length === 1 ? "mês atípico" : "meses atípicos"}`,
  ].filter(Boolean);
  return `Fora da média: ${parts.join(" e ")}`;
}

function OutlierSheet({ open, onClose, baseline }: { open: boolean; onClose: () => void; baseline: Baseline }) {
  const lookups = useLookups();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Fora da média"
      description={`A média usa ${baseline.months} dos últimos ${BASELINE_MONTHS} meses`}
    >
      {baseline.outliers.length > 0 && (
        <>
          <p className="text-[15px] text-n-ink-2">
            Gastos únicos que pesam mais de 30% de um mês típico e não se repetem. O resto do mês deles continua na
            conta.
          </p>
          <div className="mt-2">
            {baseline.outliers.map((t) => (
              <TxRow key={t.id} tx={t} lookups={lookups} showDate={fullDate(t.date)} />
            ))}
          </div>
        </>
      )}
      {baseline.skipped.length > 0 && (
        <>
          <p className="mt-4 text-[15px] text-n-ink-2">Meses inteiros muito diferentes dos outros:</p>
          <ul className="mt-1 divide-y">
            {baseline.skipped.map((s) => (
              <li key={periodLabel(s.month)} className="flex min-h-12 items-center justify-between text-[16px]">
                <span>{periodLabel(s.month)}</span>
                <Money value={s.total} className="font-medium" />
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
