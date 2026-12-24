"use client";

import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Meter, StackBar, type Part } from "../_charts/bars";
import { FlowColumns, OUT_COLOR } from "../_charts/columns";
import { LineChart } from "../_charts/line-chart";
import { MonthGrid } from "../_charts/month-grid";
import { useLookups, useTransactions } from "../_data/queries";
import { percent } from "../_lib/money";
import {
  comparableRange,
  dayMonth,
  dayTitle,
  daysBetween,
  monthName,
  monthsUpTo,
  periodLabel,
  periodRange,
  periodShort,
  shiftPeriod,
  type Period,
} from "../_lib/periods";
import {
  NO_CATEGORY,
  change,
  cumulative,
  inRange,
  rollUpToMacro,
  sumByCategory,
  sumByDate,
  totals,
} from "../_lib/stats";
import type { Kind, Tx } from "../_lib/types";
import { CategoryTile, Dot, NEUTRAL, macroColor } from "../_ui/category";
import {
  BigMoney,
  Button,
  Card,
  Empty,
  Gate,
  Money,
  Segmented,
  Skeleton,
  useFormat,
} from "../_ui/kit";
import { PageHeader, PeriodNav, SubTabs, usePeriod } from "../_ui/page";
import { useRoute } from "../_ui/router";
import { Sheet, useSheet } from "../_ui/sheet";
import { openStatement } from "../_ui/tx-filter";
import { TxRow, categoryColor, type Lookups } from "../_ui/tx-row";

const TABS = [
  { href: "/new/analises", label: "Resumo" },
  { href: "/new/analises/categorias", label: "Categorias" },
  { href: "/new/analises/comparar", label: "Comparar" },
  { href: "/new/analises/relatorio", label: "Relatório" },
];

export default function AnalysisScreen() {
  const { sub } = useRoute();
  const current = TABS.find((t) => t.href.endsWith(`/${sub}`) && sub) ?? TABS[0];
  return (
    <>
      <PageHeader title="Análises" />
      <SubTabs label="Análises" current={current.href} items={TABS} />
      {sub === "categorias" ? (
        <Categories />
      ) : sub === "comparar" ? (
        <Compare />
      ) : sub === "relatorio" ? (
        <Report />
      ) : (
        <Overview />
      )}
    </>
  );
}

/** Variação em texto; gastar mais é alerta, receber mais é bom. */
function Delta({ value, kind, className }: { value: number | null; kind: Kind; className?: string }) {
  if (value === null) return <span className={cn("text-n-ink-2", className)}>novo</span>;
  if (Math.abs(value) < 0.005) return <span className={cn("text-n-ink-2", className)}>igual</span>;
  const good = kind === "credit" ? value > 0 : value < 0;
  return (
    <span className={cn("whitespace-nowrap font-medium", good ? "text-n-good" : "text-n-warn", className)}>
      {value > 0 ? "+" : "−"}
      {percent(Math.abs(value))}
    </span>
  );
}

/** Nome do que está sendo comparado: "nov/26" ou "nov/26 até 24/11". */
function comparisonLabel(period: Period, today: string) {
  const before = shiftPeriod(period, -1);
  const cut = comparableRange(period, before, today).to;
  return cut === periodRange(before).to
    ? periodShort(before)
    : `${periodShort(before)} até ${dayMonth(cut)}`;
}

function usePeriodPair(period: Period) {
  const today = todayInAppTz();
  const now = useTransactions(periodRange(period));
  const before = useTransactions(comparableRange(period, shiftPeriod(period, -1), today));
  return { now, before, today };
}

/* ── Resumo ─────────────────────────────────────────────────────────────── */

function Overview() {
  const [period, setPeriod] = usePeriod();
  const { now, before, today } = usePeriodPair(period);
  const lookups = useLookups();

  return (
    <div className="space-y-3 lg:space-y-4">
      <PeriodNav period={period} onChange={setPeriod} className="lg:max-w-sm" />
      <Gate on={[now, before, ...lookups.queries]} fallback={<Skeleton className="h-[40rem]" />}>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
          <div className="contents lg:flex lg:flex-col lg:gap-4">
            <Result now={now.txs} before={before.txs} label={comparisonLabel(period, today)} />
            <WhereItWent txs={now.txs} lookups={lookups} />
          </div>
          <div className="contents lg:flex lg:flex-col lg:gap-4">
            <Flow period={period} onPick={setPeriod} />
            {period.unit === "month" && (
              <Heat key={periodLabel(period)} txs={now.txs} period={period} today={today} lookups={lookups} />
            )}
            <ByAccount txs={now.txs} lookups={lookups} />
          </div>
        </div>
      </Gate>
    </div>
  );
}

function Result({ now, before, label }: { now: Tx[]; before: Tx[]; label: string }) {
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
          <Money value={a.in} className="block truncate text-[18px] font-semibold tracking-[-0.02em]" />
          <p className="mt-1 text-[13px]">
            <Delta value={change(a.in, b.in)} kind="credit" />
          </p>
        </div>
        <div className="rounded-3xl bg-n-lilac p-4">
          <p className="text-[14px]">Saiu</p>
          <Money value={a.out} className="block truncate text-[18px] font-semibold tracking-[-0.02em]" />
          <p className="mt-1 text-[13px]">
            <Delta value={change(a.out, b.out)} kind="debit" />
          </p>
        </div>
      </div>
      <p className="mt-3 text-[13px] text-n-ink-2">Variação em relação a {label}</p>
    </Card>
  );
}

function WhereItWent({ txs, lookups }: { txs: Tx[]; lookups: Lookups }) {
  const fmt = useFormat();
  const parts = useMemo<Part[]>(() => {
    const byMacro = rollUpToMacro(sumByCategory(txs, "debit"), lookups.macroOf);
    // Na ordem do cadastro: a cor e o lugar de cada macro não mudam entre meses.
    return [
      ...lookups.macros.map((m, i) => ({
        key: m.id,
        label: m.name,
        value: byMacro.get(m.id) ?? 0,
        color: macroColor(i),
      })),
      { key: "none", label: "Sem macro", value: byMacro.get(NO_CATEGORY) ?? 0, color: NEUTRAL },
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
                <span>{fmt.brl(p.value)}</span>
                <span className="w-12 text-right text-n-ink-2">{percent(p.value / total)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function Flow({ period, onPick }: { period: Period; onPick: (p: Period) => void }) {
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

function Heat({
  txs,
  period,
  today,
  lookups,
}: {
  txs: Tx[];
  period: Period;
  today: string;
  lookups: Lookups;
}) {
  const fmt = useFormat();
  const sheet = useSheet<string>();
  const day = sheet.value;
  const range = periodRange(period);
  const byDate = useMemo(() => sumByDate(txs, "debit"), [txs]);
  const max = Math.max(...byDate.values(), 1);
  const list = day ? txs.filter((t) => t.date === day) : [];

  return (
    <Card title="Gasto por dia">
      <MonthGrid
        from={range.from}
        to={range.to}
        today={today}
        selected={sheet.open ? day : null}
        onSelect={sheet.show}
        cell={(date) => {
          const value = byDate.get(date) ?? 0;
          if (value === 0) return null;
          // Raiz quadrada: um aluguel não pode apagar os dias comuns.
          const depth = Math.round(12 + Math.sqrt(value / max) * 88);
          return {
            background: `color-mix(in srgb, ${OUT_COLOR} ${depth}%, white)`,
            color: depth > 52 ? "white" : undefined,
            text: fmt.compact(value),
            title: `${dayMonth(date)}: ${fmt.brl(value)}`,
          };
        }}
      />
      <Sheet
        open={sheet.open}
        onClose={sheet.close}
        title={day ? dayTitle(day, today) : ""}
        description={day ? `${fmt.brl(byDate.get(day) ?? 0)} em gastos` : undefined}
      >
        {list.map((t) => (
          <TxRow key={t.id} tx={t} lookups={lookups} />
        ))}
      </Sheet>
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

/* ── Categorias ─────────────────────────────────────────────────────────── */

type Grouping = "category" | "macro";
type Selected = { grouping: Grouping; id: number; name: string; color: string };

const inGroup = (t: Tx, s: { grouping: Grouping; id: number }, lookups: Lookups) => {
  const ids = t.categoryIds.length ? t.categoryIds : [NO_CATEGORY];
  return ids.filter((id) =>
    s.grouping === "category" ? id === s.id : (lookups.macroOf(id) ?? NO_CATEGORY) === s.id,
  ).length / ids.length;
};

function Categories() {
  const [period, setPeriod] = usePeriod();
  const [kind, setKind] = useState<"debit" | "credit">("debit");
  const [grouping, setGrouping] = useState<Grouping>("category");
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
    <div className="space-y-3 lg:max-w-3xl lg:space-y-4">
      <PeriodNav period={period} onChange={setPeriod} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Segmented
          label="Tipo"
          value={kind}
          onChange={setKind}
          options={[
            { value: "debit", label: "Despesas" },
            { value: "credit", label: "Receitas" },
          ]}
        />
        <Segmented
          label="Agrupar por"
          value={grouping}
          onChange={setGrouping}
          options={[
            { value: "category", label: "Categoria" },
            { value: "macro", label: "Macro" },
          ]}
        />
      </div>
      <Gate on={[now, before, ...lookups.queries]} fallback={<Skeleton className="h-[32rem]" />}>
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
                {rows.map((r) => (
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
            </>
          )}
        </Card>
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

function CategoryDetail({
  selected,
  kind,
  period,
  onClose,
}: {
  selected: Selected;
  kind: Kind;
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
    selected.grouping === "category"
      ? [selected.id]
      : lookups.categories.filter((c) => (c.macroId ?? NO_CATEGORY) === selected.id).map((c) => c.id);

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
            openStatement({ kind, categories });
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

/* ── Comparar ───────────────────────────────────────────────────────────── */

const A_COLOR = OUT_COLOR;
const B_COLOR = "#f47230";

function Compare() {
  const today = todayInAppTz();
  const [a, setA] = usePeriod();
  const [chosen, setChosen] = useState<Period | null>(null);
  const [kind, setKind] = useState<"debit" | "credit">("debit");
  // B acompanha o tamanho de A: comparar um mês com um ano não diz nada.
  const b = chosen && chosen.unit === a.unit ? chosen : shiftPeriod(a, -1);
  const ra = periodRange(a);
  const rb = periodRange(b);
  const ta = useTransactions(ra);
  const tb = useTransactions(rb);
  const lookups = useLookups();
  const fmt = useFormat();

  const view = useMemo(() => {
    const lineA = cumulative(sumByDate(ta.txs, kind), periodRange(a), today);
    const lineB = cumulative(sumByDate(tb.txs, kind), periodRange(b), today);
    const catA = sumByCategory(ta.txs, kind);
    const catB = sumByCategory(tb.txs, kind);
    const rows = [...new Set([...catA.keys(), ...catB.keys()])]
      .map((id) => ({ id, a: catA.get(id) ?? 0, b: catB.get(id) ?? 0 }))
      .sort((x, y) => Math.abs(y.a - y.b) - Math.abs(x.a - x.b));
    return { lineA, lineB, rows };
  }, [ta.txs, tb.txs, kind, a, b, today]);

  const days = Math.max(daysBetween(ra.from, ra.to), daysBetween(rb.from, rb.to)) + 1;
  const totalA = view.lineA.at(-1) ?? 0;
  const totalB = view.lineB.at(-1) ?? 0;
  const nameA = periodShort(a);
  const nameB = periodShort(b);
  const samePoint =
    today >= ra.from && today < ra.to && view.lineA.length <= view.lineB.length
      ? (view.lineB[view.lineA.length - 1] ?? 0)
      : null;

  return (
    <div className="space-y-3 lg:space-y-4">
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
        <Side color={A_COLOR} name="A">
          <PeriodNav period={a} onChange={setA} units={["month", "quarter", "semester", "year"]} />
        </Side>
        <Side color={B_COLOR} name="B">
          <PeriodNav period={b} onChange={setChosen} units={[a.unit]} />
        </Side>
        <Segmented
          label="Tipo"
          value={kind}
          onChange={setKind}
          className="lg:self-end"
          options={[
            { value: "debit", label: "Despesas" },
            { value: "credit", label: "Receitas" },
          ]}
        />
      </div>
      <Gate on={[ta, tb, ...lookups.queries]} fallback={<Skeleton className="h-[32rem]" />}>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
          <Card title="Acumulado">
            <div className="mb-4 grid grid-cols-2 gap-4">
              {[
                { name: nameA, value: totalA, color: A_COLOR },
                { name: nameB, value: totalB, color: B_COLOR },
              ].map((s) => (
                <div key={s.color} className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[14px] text-n-ink-2">
                    <Dot color={s.color} /> {s.name}
                  </p>
                  <BigMoney value={s.value} className="text-[25px]" />
                </div>
              ))}
            </div>
            <LineChart
              summary={`Acumulado de ${nameA} e ${nameB}`}
              legend={false}
              labels={Array.from({ length: days }, (_, i) => `Dia ${i + 1}`)}
              ticks={[0, Math.floor(days / 3), Math.floor((2 * days) / 3), days - 1].map((at) => ({
                at,
                label: `dia ${at + 1}`,
              }))}
              series={[
                { name: nameB, color: B_COLOR, values: view.lineB },
                { name: nameA, color: A_COLOR, values: view.lineA },
              ]}
            />
            <p className="mt-3 text-[14px] text-n-ink-2">
              {samePoint !== null ? (
                <>
                  No mesmo ponto, {nameB} estava em {fmt.brl(samePoint)}{" "}
                  (<Delta value={change(totalA, samePoint)} kind={kind} />)
                </>
              ) : (
                <>
                  Diferença de {fmt.brl(Math.abs(totalA - totalB))}{" "}
                  (<Delta value={change(totalA, totalB)} kind={kind} />)
                </>
              )}
            </p>
          </Card>
          <Card title="O que mais mudou">
            {view.rows.length === 0 ? (
              <Empty title="Nada nos dois períodos" />
            ) : (
              <ul className="-my-1 divide-y">
                {view.rows.slice(0, 12).map((r) => (
                  <li key={r.id} className="flex min-h-15 items-center gap-3 py-1.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">
                        {lookups.category.get(r.id)?.name ?? "Sem categoria"}
                      </span>
                      <span className="block truncate text-[13px] text-n-ink-2">
                        {fmt.brl(r.b)} → {fmt.brl(r.a)}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "whitespace-nowrap text-[15px] font-medium",
                        r.a === r.b
                          ? "text-n-ink-2"
                          : r.a > r.b === (kind === "credit")
                            ? "text-n-good"
                            : "text-n-warn",
                      )}
                    >
                      {r.a >= r.b && "+"}
                      <Money value={r.a - r.b} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </Gate>
    </div>
  );
}

function Side({ color, name, children }: { color: string; name: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex w-9 shrink-0 items-center justify-center gap-1.5 text-[15px] font-semibold">
        <Dot color={color} /> {name}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/* ── Relatório ──────────────────────────────────────────────────────────── */

function Report() {
  const [period, setPeriod] = usePeriod();
  const today = todayInAppTz();
  const { year } = period;
  const all = useTransactions({ from: `${year}-01-01`, to: `${year}-12-31` });
  const lookups = useLookups();
  const fmt = useFormat();

  const currentYear = Number(today.slice(0, 4));
  const elapsed = year < currentYear ? 12 : year > currentYear ? 0 : Number(today.slice(5, 7));

  const view = useMemo(() => {
    const byMonth = Array.from({ length: 12 }, () => [] as Tx[]);
    for (const t of all.txs) byMonth[Number(t.date.slice(5, 7)) - 1].push(t);
    const sums = {
      credit: byMonth.map((txs) => sumByCategory(txs, "credit")),
      debit: byMonth.map((txs) => sumByCategory(txs, "debit")),
    };
    const rowsOf = (kind: "credit" | "debit", ids: number[]) =>
      ids
        .map((id) => ({
          id,
          kind,
          name: lookups.category.get(id)?.name ?? "Sem categoria",
          values: sums[kind].map((m) => m.get(id) ?? 0),
        }))
        .filter((r) => r.values.some((v) => v > 0))
        .sort((x, y) => sum(y.values) - sum(x.values));
    const known = (kind: "credit" | "debit") => [...new Set(sums[kind].flatMap((m) => [...m.keys()]))];
    const debitIds = known("debit");
    return {
      totals: byMonth.map(totals),
      groups: [
        { name: "Receitas", color: "#12a05c", rows: rowsOf("credit", known("credit")) },
        ...lookups.macros.map((m, i) => ({
          name: m.name,
          color: macroColor(i),
          rows: rowsOf("debit", debitIds.filter((id) => lookups.macroOf(id) === m.id)),
        })),
        {
          name: "Sem macro",
          color: NEUTRAL,
          rows: rowsOf("debit", debitIds.filter((id) => lookups.macroOf(id) === null)),
        },
      ].filter((g) => g.rows.length > 0),
    };
  }, [all.txs, lookups]);

  const cell = "whitespace-nowrap px-3 text-right tabular-nums";
  const sticky = "sticky left-0 z-[1] bg-n-card pl-5 pr-3 text-left";
  const line = (values: number[]) => (
    <>
      {values.map((v, i) => (
        <td key={i} className={cn(cell, v === 0 && "text-n-ink-3")}>
          {v === 0 ? "–" : fmt.compact(v)}
        </td>
      ))}
      <td className={cn(cell, "font-semibold")}>{fmt.compact(sum(values))}</td>
      <td className={cn(cell, "pr-5 text-n-ink-2")}>
        {elapsed > 0 ? fmt.compact(sum(values.slice(0, elapsed)) / elapsed) : "–"}
      </td>
    </>
  );

  return (
    <div className="space-y-3 lg:space-y-4">
      <PeriodNav
        period={{ unit: "year", year, index: 1 }}
        // Mantém o mês escolhido nas outras telas, só muda o ano.
        onChange={(p) => setPeriod(period.unit === "year" ? p : { ...period, year: p.year })}
        units={["year"]}
        className="lg:max-w-sm"
      />
      <Gate on={[all, ...lookups.queries]} fallback={<Skeleton className="h-[32rem]" />}>
        {view.groups.length === 0 ? (
          <Card>
            <Empty title={`Nenhuma transação em ${year}`} />
          </Card>
        ) : (
          <Card className="overflow-hidden px-0 pb-2 pt-3">
            <div className="n-scroll-x">
              <table className="w-full border-separate border-spacing-0 text-[14px]">
                <thead>
                  <tr className="h-10 text-[13px] text-n-ink-2">
                    <th scope="col" className={cn(sticky, "font-medium")}>
                      Categoria
                    </th>
                    {Array.from({ length: 12 }, (_, i) => (
                      <th
                        key={i}
                        scope="col"
                        className={cn(
                          cell,
                          "font-medium",
                          i + 1 === elapsed && year === currentYear && "font-semibold text-n-ink",
                        )}
                      >
                        {monthName(i + 1).slice(0, 3)}
                      </th>
                    ))}
                    <th scope="col" className={cn(cell, "font-medium")}>
                      Total
                    </th>
                    <th scope="col" className={cn(cell, "pr-5 font-medium")}>
                      Média
                    </th>
                  </tr>
                </thead>
                {view.groups.map((g) => (
                  <tbody key={g.name}>
                    <tr className="h-11 font-semibold">
                      <th scope="rowgroup" className={cn(sticky, "border-t font-semibold")}>
                        <span className="flex max-w-36 items-center gap-2 lg:max-w-60">
                          <Dot color={g.color} />
                          <span className="truncate">{g.name}</span>
                        </span>
                      </th>
                      {[...Array(12).keys()].map((m) => {
                        const v = sum(g.rows.map((r) => r.values[m]));
                        return (
                          <td key={m} className={cn(cell, "border-t", v === 0 && "text-n-ink-3")}>
                            {v === 0 ? "–" : fmt.compact(v)}
                          </td>
                        );
                      })}
                      <td className={cn(cell, "border-t")}>
                        {fmt.compact(sum(g.rows.flatMap((r) => r.values)))}
                      </td>
                      <td className={cn(cell, "border-t pr-5 text-n-ink-2")}>
                        {elapsed > 0
                          ? fmt.compact(sum(g.rows.flatMap((r) => r.values.slice(0, elapsed))) / elapsed)
                          : "–"}
                      </td>
                    </tr>
                    {g.rows.map((r) => (
                      <tr key={r.id} className="h-10">
                        <th scope="row" className={cn(sticky, "font-normal")}>
                          <button
                            type="button"
                            onClick={() => {
                              setPeriod({ unit: "year", year, index: 1 });
                              openStatement({ kind: r.kind, categories: [r.id] });
                            }}
                            className="block h-10 max-w-36 truncate pl-[18px] text-left text-n-ink-2 hover:text-n-ink lg:max-w-60"
                          >
                            {r.name}
                          </button>
                        </th>
                        {line(r.values)}
                      </tr>
                    ))}
                  </tbody>
                ))}
                <tbody>
                  <tr className="h-12 font-semibold">
                    <th scope="row" className={cn(sticky, "border-t font-semibold")}>
                      Sobrou
                    </th>
                    {view.totals.map((t, i) => (
                      <td key={i} className={cn(cell, "border-t", t.count === 0 && "text-n-ink-3")}>
                        {t.count === 0 ? "–" : fmt.compact(t.net)}
                      </td>
                    ))}
                    <td className={cn(cell, "border-t")}>{fmt.compact(sum(view.totals.map((t) => t.net)))}</td>
                    <td className={cn(cell, "border-t pr-5")}>
                      {elapsed > 0
                        ? fmt.compact(sum(view.totals.slice(0, elapsed).map((t) => t.net)) / elapsed)
                        : "–"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="px-5 pb-2 pt-3 text-[13px] text-n-ink-2">
              Média dos meses já iniciados. Toque numa categoria para ver as transações.
            </p>
          </Card>
        )}
      </Gate>
    </div>
  );
}

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);
