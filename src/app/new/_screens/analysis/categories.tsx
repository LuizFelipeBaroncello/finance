"use client";

import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Meter } from "../../_charts/bars";
import { IN_COLOR, OUT_COLOR } from "../../_charts/columns";
import { ToggleLegend, useHiddenSeries, type LegendItem } from "../../_charts/legend";
import { LineChart } from "../../_charts/line-chart";
import { useLookups, useTransactions } from "../../_data/queries";
import { GRAIN_LABEL, axisTicks, buckets, grainsFor, sumByBucket, type Grain } from "../../_lib/buckets";
import { percent } from "../../_lib/money";
import {
  dayMonth,
  monthsUpTo,
  periodLabel,
  periodRange,
  periodShort,
  type Period,
} from "../../_lib/periods";
import { NO_CATEGORY, change, inRange, rollUpToMacro, sumByCategory } from "../../_lib/stats";
import type { Tx } from "../../_lib/types";
import { CategoryTile, MACRO_COLORS, macroColor } from "../../_ui/category";
import { BigMoney, Button, Card, Empty, Gate, Segmented, Skeleton, useFormat } from "../../_ui/kit";
import { PeriodNav, usePeriod } from "../../_ui/page";
import { Sheet, useSheet } from "../../_ui/sheet";
import { createStore } from "../../_ui/store";
import { StatementLink, openStatement } from "../../_ui/tx-filter";
import { TxRow, categoryColor, type Lookups } from "../../_ui/tx-row";
import { Delta, KindSwitch, categoriesOf, comparisonLabel, usePeriodPair, type FlowKind } from "./shared";

type Grouping = "category" | "macro";
type Selected = { grouping: Grouping; id: number; name: string; color: string };

const inGroup = (t: Tx, s: { grouping: Grouping; id: number }, lookups: Lookups) => {
  const ids = t.categoryIds.length ? t.categoryIds : [NO_CATEGORY];
  return ids.filter((id) =>
    s.grouping === "category" ? id === s.id : (lookups.macroOf(id) ?? NO_CATEGORY) === s.id,
  ).length / ids.length;
};

/** A lista abre curta para os gráficos não ficarem longe demais no celular. */
const SHORT = 8;

// Fora do componente para continuar igual ao voltar do extrato.
const viewStore = createStore<{ kind: FlowKind; grouping: Grouping }>({
  kind: "debit",
  grouping: "category",
});

export function CategoriesView() {
  const [period, setPeriod] = usePeriod();
  const { kind, grouping } = viewStore.use();
  const [all, setAll] = useState(false);
  const sheet = useSheet<Selected>();
  const { now, before, today } = usePeriodPair(period);
  const lookups = useLookups();
  const fmt = useFormat();

  const rows = useMemo(() => {
    const group = (txs: Tx[]) => {
      const byCategory = sumByCategory(txs, kind);
      return grouping === "macro" ? rollUpToMacro(byCategory, lookups.macroOf) : byCategory;
    };
    const past = group(before.txs);
    return [...group(now.txs)]
      .map(([id, value]) => ({
        id,
        value,
        delta: change(value, past.get(id) ?? 0),
        name:
          grouping === "macro"
            ? (lookups.macros.find((m) => m.id === id)?.name ?? "Sem macro")
            : (lookups.category.get(id)?.name ?? "Sem categoria"),
        color:
          grouping === "macro"
            ? macroColor(lookups.macroIndex.get(id))
            : categoryColor(lookups, id || undefined),
      }))
      .sort((a, b) => b.value - a.value);
  }, [now.txs, before.txs, kind, grouping, lookups]);

  const total = rows.reduce((s, r) => s + r.value, 0);
  const max = rows[0]?.value ?? 1;

  return (
    <div className="space-y-3 lg:space-y-4">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <PeriodNav period={period} onChange={setPeriod} className="sm:col-span-2 lg:col-span-1" />
        <KindSwitch value={kind} onChange={(v) => viewStore.set({ kind: v, grouping })} />
        <Segmented
          label="Agrupar por"
          value={grouping}
          onChange={(v) => viewStore.set({ kind, grouping: v })}
          options={[
            { value: "category", label: "Categoria" },
            { value: "macro", label: "Macro" },
          ]}
        />
      </div>
      <Gate on={[now, before, ...lookups.queries]} fallback={<Skeleton className="h-[32rem]" />}>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
          <Card>
            {rows.length === 0 ? (
              <Empty title={kind === "debit" ? "Nenhuma despesa no período" : "Nenhuma receita no período"} />
            ) : (
              <>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
                  <BigMoney value={total} className="text-[32px]" />
                  <p className="text-[13px] text-n-ink-2">variação sobre {comparisonLabel(period, today)}</p>
                </div>
                <ul>
                  {(all ? rows : rows.slice(0, SHORT)).map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => sheet.show({ grouping, id: r.id, name: r.name, color: r.color })}
                        className="-mx-2.5 flex w-[calc(100%+1.25rem)] items-center gap-3 rounded-2xl px-2.5 py-3 text-left transition hover:bg-n-sunk"
                      >
                        <CategoryTile name={r.id ? r.name : null} color={r.color} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-3">
                            <span className="min-w-0 flex-1 truncate text-[16px] font-medium">{r.name}</span>
                            <span className="text-[15px] font-medium">{fmt.brl(r.value)}</span>
                          </span>
                          <Meter ratio={r.value / max} color={r.color} label={r.name} className="my-1.5 h-2" />
                          <span className="flex justify-between text-[13px] text-n-ink-2">
                            <span>{percent(r.value / total)} do total</span>
                            <Delta value={r.delta} kind={kind} />
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {rows.length > SHORT && (
                  <Button tone="soft" size="lg" className="mt-2" onClick={() => setAll(!all)}>
                    {all ? "Ver menos" : `Ver todas as ${rows.length}`}
                  </Button>
                )}
              </>
            )}
          </Card>
          <div className="space-y-3 lg:space-y-4">
            <Trend
              // A chave reinicia as séries desligadas quando as linhas são outras.
              key={`${periodLabel(period)}-${kind}-${grouping}`}
              rows={rows}
              grouping={grouping}
              kind={kind}
              txs={now.txs}
              period={period}
              today={today}
              lookups={lookups}
            />
            <TopTen txs={now.txs} period={period} lookups={lookups} />
          </div>
        </div>
      </Gate>
      <Sheet
        open={sheet.open}
        onClose={sheet.close}
        title={sheet.value?.name ?? ""}
        description={periodLabel(period)}
      >
        {sheet.value && (
          <CategoryDetail selected={sheet.value} kind={kind} period={period} onClose={sheet.close} />
        )}
      </Sheet>
    </div>
  );
}

/* ── Gráficos ───────────────────────────────────────────────────────────── */

/** As cinco maiores ao longo do período. */
function Trend({
  rows,
  grouping,
  kind,
  txs,
  period,
  today,
  lookups,
}: {
  rows: { id: number; name: string; color: string }[];
  grouping: Grouping;
  kind: FlowKind;
  txs: Tx[];
  period: Period;
  today: string;
  lookups: Lookups;
}) {
  const { options, initial } = grainsFor(periodRange(period));
  const [grain, setGrain] = useState<Grain>(initial);
  const top = rows.slice(0, 5);
  const [hidden, toggle] = useHiddenSeries(top.map((r) => String(r.id)));

  const list = buckets(periodRange(period), grain, today);
  const lines = top.map((r, i) => ({
    key: String(r.id),
    label: r.name,
    // Categorias da mesma macro teriam a mesma cor; aqui cada linha tem a sua.
    color: grouping === "macro" ? r.color : MACRO_COLORS[i],
    values: sumByBucket(txs, list, (t) =>
      t.type === kind ? t.amount * inGroup(t, { grouping, id: r.id }, lookups) : 0,
    ),
  }));

  return (
    <Card
      title={grouping === "macro" ? "Evolução por macro" : "Evolução por categoria"}
      action={
        <Segmented
          onCard
          label="Agrupar por"
          value={grain}
          onChange={setGrain}
          options={options.map((g) => ({ value: g, label: GRAIN_LABEL[g] }))}
          className="shrink-0"
        />
      }
    >
      {lines.length === 0 || list.length === 0 ? (
        <Empty title="Nada para mostrar no período" />
      ) : (
        <>
          <LineChart
            summary={`Evolução de ${top.map((r) => r.name).join(", ")} em ${periodLabel(period)}`}
            height={220}
            legend={false}
            labels={list.map((b) => b.title)}
            ticks={axisTicks(list)}
            series={lines
              .filter((l) => !hidden.has(l.key))
              .map((l) => ({ name: l.label, color: l.color, values: l.values }))}
          />
          <ToggleLegend items={lines} hidden={hidden} onToggle={toggle} className="mt-3" />
          {rows.length > 5 && <p className="mt-3 text-[13px] text-n-ink-2">As 5 maiores do período.</p>}
        </>
      )}
    </Card>
  );
}

const SIDES: LegendItem[] = [
  { key: "out", label: "Débito", color: OUT_COLOR },
  { key: "in", label: "Crédito", color: IN_COLOR },
];

function TopTen({ txs, period, lookups }: { txs: Tx[]; period: Period; lookups: Lookups }) {
  const fmt = useFormat();
  const [hidden, toggle] = useHiddenSeries(SIDES.map((s) => s.key));
  const rows = useMemo(() => {
    const out = hidden.has("out") ? new Map<number, number>() : sumByCategory(txs, "debit");
    const into = hidden.has("in") ? new Map<number, number>() : sumByCategory(txs, "credit");
    return [...new Set([...out.keys(), ...into.keys()])]
      .map((id) => ({ id, out: out.get(id) ?? 0, in: into.get(id) ?? 0 }))
      .sort((a, b) => b.out + b.in - (a.out + a.in))
      .slice(0, 10);
  }, [txs, hidden]);
  const max = Math.max(1, ...rows.flatMap((r) => [r.out, r.in]));

  const bar = (id: number, name: string, value: number, kind: FlowKind, color: string) =>
    value > 0 && (
      <span className="flex items-center gap-3">
        <span className="h-2.5 min-w-0 flex-1">
          <span
            className="block h-full min-w-1 rounded-r-[4px]"
            style={{ width: `${(value / max) * 100}%`, background: color }}
          />
        </span>
        <StatementLink
          to={{ period, kind, categories: [id] }}
          title={`${name}: ver no extrato`}
          className="w-28 shrink-0 text-right text-[14px] font-medium"
        >
          {fmt.brl(value)}
        </StatementLink>
      </span>
    );

  return (
    <Card title="Top 10 categorias">
      {rows.length === 0 ? (
        <Empty title="Nenhuma transação no período" />
      ) : (
        <ol className="space-y-3">
          {rows.map((r, i) => {
            const name = lookups.category.get(r.id)?.name ?? "Sem categoria";
            return (
              <li key={r.id}>
                <p className="mb-0.5 truncate text-[14px]">
                  <span className="mr-1.5 inline-block w-5 text-n-ink-2">{i + 1}</span>
                  {name}
                </p>
                {bar(r.id, name, r.out, "debit", OUT_COLOR)}
                {bar(r.id, name, r.in, "credit", IN_COLOR)}
              </li>
            );
          })}
        </ol>
      )}
      <ToggleLegend items={SIDES} hidden={hidden} onToggle={toggle} className="mt-4" />
    </Card>
  );
}

/* ── Detalhe ────────────────────────────────────────────────────────────── */

function CategoryDetail({
  selected,
  kind,
  period,
  onClose,
}: {
  selected: Selected;
  kind: FlowKind;
  period: Period;
  onClose: () => void;
}) {
  const lookups = useLookups();
  const fmt = useFormat();
  const months = useMemo(() => monthsUpTo(period, 12), [period]);
  const all = useTransactions({ from: periodRange(months[0]).from, to: periodRange(months[11]).to });
  const range = periodRange(period);

  const { trend, list } = useMemo(() => {
    const mine = all.txs.filter((t) => t.type === kind && inGroup(t, selected, lookups) > 0);
    const sum = (txs: Tx[]) => txs.reduce((s, t) => s + t.amount * inGroup(t, selected, lookups), 0);
    return {
      trend: months.map((m) => sum(inRange(mine, periodRange(m)))),
      list: inRange(mine, range).sort((a, b) => b.amount - a.amount),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- range deriva de period
  }, [all.txs, kind, selected, lookups, months, period]);

  const average = trend.reduce((s, v) => s + v, 0) / trend.length;
  const categories =
    selected.grouping === "category" ? [selected.id] : categoriesOf(lookups, selected.id);

  return (
    <Gate on={[all]}>
      <LineChart
        summary={`${selected.name} nos últimos 12 meses`}
        height={170}
        labels={months.map(periodLabel)}
        ticks={[0, 4, 8, 11].map((at) => ({ at, label: periodShort(months[at]) }))}
        series={[{ name: selected.name, color: OUT_COLOR, values: trend, area: true }]}
        threshold={{ value: average, label: `média ${fmt.brl(average)} por mês` }}
      />
      <div className="mt-4 flex items-center justify-between">
        <p className="text-[15px] font-semibold">
          {list.length} {list.length === 1 ? "transação" : "transações"}
        </p>
        <Button
          tone="soft"
          size="sm"
          onClick={() => {
            onClose();
            openStatement({ period, kind, categories });
          }}
        >
          Ver no extrato <ArrowRight className="size-4" />
        </Button>
      </div>
      {list.slice(0, 15).map((t) => (
        <TxRow key={t.id} tx={t} lookups={lookups} showDate={dayMonth(t.date)} />
      ))}
      {list.length > 15 && (
        <p className="py-3 text-center text-[14px] text-n-ink-2">
          As 15 maiores. As outras {list.length - 15} estão no extrato.
        </p>
      )}
    </Gate>
  );
}
