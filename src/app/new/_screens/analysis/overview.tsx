"use client";

import { useMemo, useState } from "react";
import { StackBar, type Part } from "../../_charts/bars";
import { FlowColumns, IN_COLOR, OUT_COLOR } from "../../_charts/columns";
import { ToggleLegend, useHiddenSeries, type LegendItem } from "../../_charts/legend";
import { LineChart } from "../../_charts/line-chart";
import { useLookups, useTransactions } from "../../_data/queries";
import { GRAIN_LABEL, axisTicks, buckets, grainsFor, sumByBucket, type Grain } from "../../_lib/buckets";
import { percent } from "../../_lib/money";
import {
  monthName,
  monthsUpTo,
  periodLabel,
  periodRange,
  type Period,
} from "../../_lib/periods";
import {
  NO_CATEGORY,
  change,
  inRange,
  rollUpToMacro,
  sumByCategory,
  totals,
} from "../../_lib/stats";
import type { Tx } from "../../_lib/types";
import { Dot, NEUTRAL, macroColor } from "../../_ui/category";
import { BigMoney, Card, Empty, Gate, Money, Segmented, Skeleton, useFormat } from "../../_ui/kit";
import { PeriodNav, usePeriod } from "../../_ui/page";
import { StatementLink, openStatement } from "../../_ui/tx-filter";
import type { Lookups } from "../../_ui/tx-row";
import { Delta, categoriesOf, comparisonLabel, usePeriodPair } from "./shared";

export function Overview() {
  const [period, setPeriod] = usePeriod();
  const { now, before, today } = usePeriodPair(period);
  const lookups = useLookups();

  return (
    <div className="space-y-3 lg:space-y-4">
      <PeriodNav period={period} onChange={setPeriod} className="lg:max-w-sm" />
      <Gate on={[now, before, ...lookups.queries]} fallback={<Skeleton className="h-[40rem]" />}>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
          <div className="contents lg:flex lg:flex-col lg:gap-4">
            <Result period={period} now={now.txs} before={before.txs} label={comparisonLabel(period, today)} />
            <WhereItWent period={period} txs={now.txs} lookups={lookups} />
            <ByAccount txs={now.txs} lookups={lookups} />
          </div>
          <div className="contents lg:flex lg:flex-col lg:gap-4">
            {/* A chave reinicia a fatia: "Dia" não existe para um ano. */}
            <Evolution key={`e-${periodLabel(period)}`} txs={now.txs} period={period} today={today} />
            <InAndOut key={`i-${periodLabel(period)}`} txs={now.txs} period={period} today={today} />
            <LastMonths period={period} onPick={setPeriod} />
          </div>
        </div>
      </Gate>
    </div>
  );
}

/* ── Ao longo do período ────────────────────────────────────────────────── */

/** Entradas e saídas do período em fatias, com a escolha de dia, semana ou mês. */
function useBuckets(txs: Tx[], period: Period, today: string) {
  const range = periodRange(period);
  const { options, initial } = grainsFor(range);
  const [grain, setGrain] = useState<Grain>(initial);
  const data = useMemo(() => {
    const list = buckets(periodRange(period), grain, today);
    return {
      list,
      in: sumByBucket(txs, list, (t) => (t.type === "credit" ? t.amount : 0)),
      out: sumByBucket(txs, list, (t) => (t.type === "debit" ? t.amount : 0)),
    };
  }, [txs, period, grain, today]);
  const picker = (
    <Segmented
      onCard
      label="Agrupar por"
      value={grain}
      onChange={setGrain}
      options={options.map((g) => ({ value: g, label: GRAIN_LABEL[g] }))}
      className="shrink-0"
    />
  );
  return { ...data, picker };
}

const LINES: LegendItem[] = [
  { key: "in", label: "Entrou", color: IN_COLOR },
  { key: "out", label: "Saiu", color: OUT_COLOR },
  { key: "net", label: "Saldo", color: "var(--n-m2)", dash: true },
  { key: "sum", label: "Saldo acumulado", color: "var(--n-m6)" },
];

function Evolution({ txs, period, today }: { txs: Tx[]; period: Period; today: string }) {
  const { list, picker, ...data } = useBuckets(txs, period, today);
  // O acumulado começa desligado: a escala dele achata as outras linhas.
  const [hidden, toggle] = useHiddenSeries(LINES.map((l) => l.key), ["sum"]);
  const net = data.in.map((v, i) => v - data.out[i]);
  const sum = net.reduce<number[]>((acc, v) => [...acc, (acc.at(-1) ?? 0) + v], []);
  const values: Record<string, number[]> = { in: data.in, out: data.out, net, sum };

  return (
    <Card title="Evolução no período" action={picker}>
      {list.length === 0 ? (
        <Empty title="Esse período ainda não começou" />
      ) : (
        <>
          <LineChart
            summary={`Entradas, saídas e saldo em ${periodLabel(period)}`}
            height={220}
            legend={false}
            labels={list.map((b) => b.title)}
            ticks={axisTicks(list)}
            series={LINES.filter((l) => !hidden.has(l.key)).map((l) => ({
              name: l.label,
              color: l.color,
              dash: l.dash,
              values: values[l.key],
            }))}
          />
          <ToggleLegend items={LINES} hidden={hidden} onToggle={toggle} className="mt-3" />
        </>
      )}
    </Card>
  );
}

const COLUMNS: LegendItem[] = [
  { key: "out", label: "Débito", color: OUT_COLOR },
  { key: "in", label: "Crédito", color: IN_COLOR },
];

function InAndOut({ txs, period, today }: { txs: Tx[]; period: Period; today: string }) {
  const { list, picker, ...data } = useBuckets(txs, period, today);
  const [hidden, toggle] = useHiddenSeries(COLUMNS.map((c) => c.key));
  return (
    <Card title="Débito e crédito" action={picker}>
      {list.length === 0 ? (
        <Empty title="Esse período ainda não começou" />
      ) : (
        <>
          <FlowColumns
            height={180}
            legend={false}
            hidden={hidden}
            data={list.map((b, i) => ({
              key: b.key,
              label: b.label,
              title: b.title,
              in: data.in[i],
              out: data.out[i],
            }))}
          />
          <ToggleLegend items={COLUMNS} hidden={hidden} onToggle={toggle} className="mt-3" />
        </>
      )}
    </Card>
  );
}

/* ── Totais ─────────────────────────────────────────────────────────────── */

function Result({
  period,
  now,
  before,
  label,
}: {
  period: Period;
  now: Tx[];
  before: Tx[];
  label: string;
}) {
  const a = totals(now);
  const b = totals(before);
  const saved = a.in > 0 ? a.net / a.in : null;
  return (
    <Card>
      <p className="text-[15px] text-n-ink-2">{a.net < 0 ? "Faltou" : "Sobrou"}</p>
      <BigMoney value={a.net} className="mt-1 block text-[38px] leading-none" />
      <p className="mt-2 min-h-5 text-[14px] text-n-ink-2">
        {saved !== null &&
          (saved >= 0
            ? `${percent(saved)} do que entrou`
            : `saiu ${percent(-saved)} a mais do que entrou`)}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-3xl bg-n-mint p-4">
          <p className="text-[14px]">Entrou</p>
          <StatementLink to={{ period, kind: "credit" }} className="block truncate text-[18px] font-semibold tracking-[-0.02em]">
            <Money value={a.in} />
          </StatementLink>
          <p className="mt-1 text-[13px]">
            <Delta value={change(a.in, b.in)} kind="credit" />
          </p>
        </div>
        <div className="rounded-3xl bg-n-lilac p-4">
          <p className="text-[14px]">Saiu</p>
          <StatementLink to={{ period, kind: "debit" }} className="block truncate text-[18px] font-semibold tracking-[-0.02em]">
            <Money value={a.out} />
          </StatementLink>
          <p className="mt-1 text-[13px]">
            <Delta value={change(a.out, b.out)} kind="debit" />
          </p>
        </div>
      </div>
      <p className="mt-3 text-[13px] text-n-ink-2">Variação em relação a {label}</p>
    </Card>
  );
}

function WhereItWent({ period, txs, lookups }: { period: Period; txs: Tx[]; lookups: Lookups }) {
  const fmt = useFormat();
  const parts = useMemo<(Part & { categories: number[] })[]>(() => {
    const byMacro = rollUpToMacro(sumByCategory(txs, "debit"), lookups.macroOf);
    // Na ordem do cadastro: a cor e o lugar de cada macro não mudam entre meses.
    return [
      ...lookups.macros.map((m, i) => ({
        key: m.id,
        label: m.name,
        value: byMacro.get(m.id) ?? 0,
        color: macroColor(i),
        categories: categoriesOf(lookups, m.id),
      })),
      {
        key: "none",
        label: "Sem macro",
        value: byMacro.get(NO_CATEGORY) ?? 0,
        color: NEUTRAL,
        categories: categoriesOf(lookups, NO_CATEGORY),
      },
    ].filter((p) => p.value > 0);
  }, [txs, lookups]);
  const total = parts.reduce((s, p) => s + p.value, 0);

  return (
    <Card title="Para onde foi">
      {parts.length === 0 ? (
        <Empty title="Nenhum gasto no período" />
      ) : (
        <>
          <StackBar parts={parts} className="h-6" />
          <ul className="mt-3 divide-y">
            {parts.map((p) => (
              <li key={p.key} className="flex h-12 items-center gap-3 text-[15px]">
                <Dot color={p.color} className="size-3" />
                <span className="min-w-0 flex-1 truncate font-medium">{p.label}</span>
                <StatementLink to={{ period, kind: "debit", categories: p.categories }}>{fmt.brl(p.value)}</StatementLink>
                <span className="w-12 text-right text-n-ink-2">{percent(p.value / total)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function LastMonths({ period, onPick }: { period: Period; onPick: (p: Period) => void }) {
  const months = useMemo(() => monthsUpTo(period, 12), [period]);
  const range = { from: periodRange(months[0]).from, to: periodRange(months[11]).to };
  const all = useTransactions(range);
  const data = useMemo(
    () =>
      months.map((m) => {
        const t = totals(inRange(all.txs, periodRange(m)));
        return { key: `${m.year}-${m.index}`, label: monthName(m.index).slice(0, 3), in: t.in, out: t.out };
      }),
    [months, all.txs],
  );
  return (
    <Card title="Últimos 12 meses">
      <Gate on={[all]} fallback={<Skeleton className="h-52" />}>
        <FlowColumns
          data={data}
          selected={period.unit === "month" ? `${period.year}-${period.index}` : null}
          onSelect={(key) => {
            const month = months.find((m) => `${m.year}-${m.index}` === key);
            if (month) onPick(month);
          }}
        />
      </Gate>
    </Card>
  );
}

function ByAccount({ txs, lookups }: { txs: Tx[]; lookups: Lookups }) {
  const rows = useMemo(() => {
    const map = new Map<number, Tx[]>();
    for (const t of txs) map.set(t.accountId, [...(map.get(t.accountId) ?? []), t]);
    return [...map]
      .map(([id, list]) => ({ id, ...totals(list) }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.out - a.out);
  }, [txs]);
  if (rows.length === 0) return null;
  return (
    <Card title="Por conta">
      <ul className="-my-1 divide-y">
        {rows.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => openStatement({ accounts: [r.id] })}
              className="flex min-h-14 w-full items-center gap-3 text-left"
            >
              <span className="min-w-0 flex-1 truncate text-[15px] font-medium">
                {lookups.account.get(r.id)?.name ?? "Conta"}
              </span>
              <span className="text-right text-[14px] leading-snug">
                <Money value={r.out} className="block font-medium" />
                {r.in > 0 && (
                  <span className="text-n-good">
                    +<Money value={r.in} />
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
