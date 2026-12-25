"use client";

import { useMemo } from "react";
import { ArrowRight, Inbox } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { Meter, Ring, StackBar } from "../_charts/bars";
import { WeekBars, OUT_COLOR } from "../_charts/columns";
import { CycleArc, CycleLegend } from "../_charts/cycle-arc";
import { LineChart } from "../_charts/line-chart";
import {
  useAssets,
  useFreeSpending,
  useGoals,
  useLookups,
  useProfile,
  useProvisionalCount,
  useTransactions,
} from "../_data/queries";
import { percent } from "../_lib/money";
import {
  addDays,
  capitalize,
  dayMonth,
  daysBetween,
  monthName,
  periodOf,
  periodRange,
  shiftPeriod,
  weekday,
} from "../_lib/periods";
import {
  change,
  cumulative,
  inRange,
  rollUpToMacro,
  sumByCategory,
  sumByDate,
  totals,
} from "../_lib/stats";
import type { Tx } from "../_lib/types";
import { wealthSummary } from "../_lib/wealth";
import { NEUTRAL, macroColor } from "../_ui/category";
import { BigMoney, Button, Card, Empty, Gate, Money, Skeleton, useFormat } from "../_ui/kit";
import { AvatarLink, HideToggle } from "../_ui/page";
import { NavLink, go } from "../_ui/router";
import { TxRow } from "../_ui/tx-row";
import { openTx } from "../_ui/tx-sheet";

const WEEK = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function greeting() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "2-digit", timeZone: "America/Sao_Paulo" }).format(
      new Date(),
    ),
  );
  return hour < 5 ? "Boa noite" : hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}

export function HomeScreen() {
  const today = todayInAppTz();
  const month = periodOf(today, "month");
  const current = periodRange(month);
  const previous = periodRange(shiftPeriod(month, -1));
  const profile = useProfile();
  const lookups = useLookups();
  const recent = useTransactions({ from: previous.from, to: current.to });
  const firstName = profile.data?.name.split(" ")[0];

  return (
    <>
      <header className="mb-4 flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[27px] font-normal leading-tight tracking-[-0.03em]">
            {/* A saudação depende da hora: o HTML estático não tem como acertar. */}
            <span>{greeting()}</span>
            {firstName && (
              <>
                , <strong className="font-semibold">{firstName}</strong>
              </>
            )}
          </h1>
          <p className="text-[14px] text-n-ink-2">
            {Number(today.slice(8))} de {monthName(month.index)}
          </p>
        </div>
        <HideToggle className="lg:hidden" />
        <AvatarLink className="lg:hidden" />
      </header>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-4">
        {/* No celular a ordem é a da leitura; no desktop viram duas colunas. */}
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <div className="contents lg:grid lg:grid-cols-2 lg:gap-4">
            <FreeCard />
            <div className="order-2 flex flex-col gap-3 lg:order-none lg:gap-4">
              <ReviewBanner />
              <WeekCard txs={recent.txs} pending={recent.isPending} today={today} />
            </div>
          </div>
          <Gate on={[recent]} fallback={<Skeleton className="order-3 h-80 lg:order-none" />}>
            <MonthCard txs={recent.txs} today={today} />
          </Gate>
          <Card
            className="order-6 lg:order-none"
            title="Últimas transações"
            action={<More href="/new/extrato">Extrato</More>}
          >
            <Gate on={[recent, ...lookups.queries]} fallback={<Skeleton className="h-72" />}>
              {recent.txs.length === 0 ? (
                <Empty
                  title="Nada lançado ainda"
                  action={<Button onClick={() => go("/new/importar")}>Importar extrato</Button>}
                >
                  Importe do banco ou lance a primeira transação no botão +.
                </Empty>
              ) : (
                recent.txs
                  .slice(0, 6)
                  .map((t) => (
                    <TxRow
                      key={t.id}
                      tx={t}
                      lookups={lookups}
                      showDate={t.date === today ? "Hoje" : dayMonth(t.date)}
                    />
                  ))
              )}
            </Gate>
          </Card>
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <WealthCard />
          <GoalsCard txs={recent.txs} pending={recent.isPending} />
          <TopCategories txs={recent.txs} pending={recent.isPending} />
        </div>
      </div>
    </>
  );
}

function More({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <NavLink
      href={href}
      className="-my-2 -mr-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-[14px] font-medium text-n-ink-2 hover:text-n-ink"
    >
      {children} <ArrowRight className="size-4" />
    </NavLink>
  );
}

/* ── Uso livre ──────────────────────────────────────────────────────────── */

function FreeCard() {
  const free = useFreeSpending();
  const fmt = useFormat();
  if (free.isPending) return <Skeleton className="order-1 h-[318px] lg:order-none" />;
  if (!free.data || !free.plan?.plan) {
    return (
      <Card className="order-1 flex flex-col justify-center lg:order-none">
        <Empty
          title="Quanto dá para gastar hoje?"
          action={<Button onClick={() => go("/new/planejar")}>Configurar uso livre</Button>}
        >
          Diga quanto entra por mês para gastos livres e o app calcula o ritmo de cada dia.
        </Empty>
      </Card>
    );
  }
  const { summary, cycle } = free.data;
  return (
    <Card className="order-1 pt-6 lg:order-none">
      <CycleArc
        days={cycle}
        dailyEstimate={free.plan.plan.daily_estimate}
        value={summary.canSpendThisCycle}
        caption={
          summary.nextPayday
            ? `${fmt.brl(summary.dailyUntilPayday)} por dia até ${dayMonth(summary.nextPayday)}`
            : "sem próximo aporte previsto"
        }
      />
      <div className="mt-4">
        <CycleLegend />
      </div>
      <NavLink
        href="/new/planejar"
        className="mt-4 flex h-11 items-center justify-center gap-1.5 rounded-full bg-n-sunk text-[14px] font-medium hover:bg-n-line"
      >
        {!summary.firstNegative
          ? "Ver projeção de saldo"
          : summary.firstNegative === free.today
            ? "Saldo negativo, ver projeção"
            : `Fica negativo em ${dayMonth(summary.firstNegative)}, ver projeção`}
        <ArrowRight className="size-4" />
      </NavLink>
    </Card>
  );
}

function ReviewBanner() {
  const { data } = useProvisionalCount();
  if (!data) return null;
  return (
    <NavLink
      href="/new/revisar"
      className="flex items-center gap-3 rounded-[26px] bg-n-lilac p-4 transition active:scale-[0.99]"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-n-card/70">
        <Inbox className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold">
          {data} {data === 1 ? "transação" : "transações"} para revisar
        </span>
        <span className="block text-[14px] text-n-ink-2">Só contam depois do seu ok</span>
      </span>
      <ArrowRight className="size-5 shrink-0" />
    </NavLink>
  );
}

function WeekCard({ txs, pending, today }: { txs: Tx[]; pending: boolean; today: string }) {
  const days = useMemo(() => {
    const byDate = sumByDate(txs, "debit");
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(today, i - 6);
      return {
        key: date,
        label: WEEK[weekday(date)],
        value: byDate.get(date) ?? 0,
        highlight: date === today,
      };
    });
  }, [txs, today]);
  if (pending) return <Skeleton className="h-60 lg:flex-1" />;
  const total = days.reduce((s, d) => s + d.value, 0);
  return (
    <Card
      className="lg:flex-1"
      title="Últimos 7 dias"
      action={<Money value={total} className="text-[16px] font-semibold" />}
    >
      <WeekBars data={days} />
    </Card>
  );
}

/* ── Mês ────────────────────────────────────────────────────────────────── */

function MonthCard({ txs, today }: { txs: Tx[]; today: string }) {
  const fmt = useFormat();
  const month = periodOf(today, "month");
  const before = shiftPeriod(month, -1);
  const view = useMemo(() => {
    const current = periodRange(month);
    const previous = periodRange(before);
    const now = inRange(txs, current);
    const past = inRange(txs, previous);
    const nowLine = cumulative(sumByDate(now, "debit"), current, today);
    const pastLine = cumulative(sumByDate(past, "debit"), previous);
    const samePoint = pastLine[Math.min(nowLine.length, pastLine.length) - 1] ?? 0;
    return {
      totals: totals(now),
      nowLine,
      pastLine,
      delta: change(nowLine[nowLine.length - 1] ?? 0, samePoint),
      days: Math.max(
        daysBetween(current.from, current.to),
        daysBetween(previous.from, previous.to),
      ) + 1,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- month/before derivam de today
  }, [txs, today]);

  const name = capitalize(monthName(month.index));
  const beforeName = capitalize(monthName(before.index));
  return (
    <Card
      className="order-3 lg:order-none"
      title={`Gastos de ${monthName(month.index)}`}
      action={<More href="/new/analises">Análises</More>}
    >
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <BigMoney value={view.totals.out} className="text-[34px] leading-none" />
          {view.delta !== null && (
            <p className="mt-2 text-[14px] text-n-ink-2">
              <strong className={view.delta > 0 ? "font-semibold text-n-warn" : "font-semibold text-n-good"}>
                {percent(Math.abs(view.delta))} {view.delta > 0 ? "a mais" : "a menos"}
              </strong>{" "}
              que {monthName(before.index)} até este dia
            </p>
          )}
        </div>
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
      <LineChart
        summary={`Gasto acumulado em ${name} comparado com ${beforeName}`}
        labels={Array.from({ length: view.days }, (_, i) => `Até o dia ${i + 1}`)}
        ticks={[0, 9, 19, view.days - 1].map((at) => ({ at, label: `dia ${at + 1}` }))}
        series={[
          { name: beforeName, color: NEUTRAL, values: view.pastLine, muted: true },
          { name, color: OUT_COLOR, values: view.nowLine, area: true },
        ]}
      />
    </Card>
  );
}

/* ── Metas, categorias e patrimônio ─────────────────────────────────────── */

function useMonthByCategory(txs: Tx[]) {
  return useMemo(() => {
    const range = periodRange(periodOf(todayInAppTz(), "month"));
    return sumByCategory(inRange(txs, range), "debit");
  }, [txs]);
}

function GoalsCard({ txs, pending }: { txs: Tx[]; pending: boolean }) {
  const goals = useGoals();
  const lookups = useLookups();
  const byCategory = useMonthByCategory(txs);
  if (pending || goals.isPending) return <Skeleton className="order-5 h-56 lg:order-none" />;

  const byMacro = rollUpToMacro(byCategory, lookups.macroOf);
  const total = [...byCategory.values()].reduce((s, v) => s + v, 0);
  const rows = lookups.macros
    .map((m, i) => {
      const share = total > 0 ? (byMacro.get(m.id) ?? 0) / total : 0;
      const target = (goals.data?.get(m.id) ?? 0) / 100;
      return { ...m, color: macroColor(i), share, target };
    })
    .filter((m) => m.target > 0)
    .sort((a, b) => b.target - a.target)
    .slice(0, 3);

  return (
    <Card
      className="order-5 lg:order-none"
      title="Metas do mês"
      action={<More href="/new/planejar/metas">Todas</More>}
    >
      {rows.length === 0 ? (
        <Empty
          title="Sem metas definidas"
          action={
            <Button tone="soft" onClick={() => go("/new/planejar/metas")}>
              Definir metas
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {rows.map((m) => (
            <div key={m.id} className="flex min-w-0 flex-col items-center gap-2 text-center">
              <Ring
                ratio={m.share / m.target}
                color={m.color}
                label={`${m.name}: ${percent(m.share)} dos gastos, meta ${percent(m.target)}`}
              >
                {percent(m.share)}
              </Ring>
              <div className="w-full">
                <p className="truncate text-[14px] font-medium">{m.name}</p>
                <p className={m.share > m.target ? "text-[13px] font-medium text-n-warn" : "text-[13px] text-n-ink-2"}>
                  meta {percent(m.target)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function TopCategories({ txs, pending }: { txs: Tx[]; pending: boolean }) {
  const lookups = useLookups();
  const fmt = useFormat();
  const byCategory = useMonthByCategory(txs);
  if (pending) return <Skeleton className="order-4 h-72 lg:order-none" />;
  const rows = [...byCategory].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const max = rows[0]?.[1] ?? 1;
  return (
    <Card
      className="order-4 lg:order-none"
      title="Onde mais gastei"
      action={<More href="/new/analises/categorias">Todas</More>}
    >
      {rows.length === 0 ? (
        <Empty title="Nenhum gasto neste mês" action={<Button tone="soft" onClick={() => openTx()}>Lançar gasto</Button>} />
      ) : (
        <ul className="space-y-3.5">
          {rows.map(([id, value]) => {
            const name = lookups.category.get(id)?.name ?? "Sem categoria";
            return (
              <li key={id}>
                <div className="mb-1.5 flex justify-between gap-3 text-[15px]">
                  <span className="truncate font-medium">{name}</span>
                  <span className="shrink-0">{fmt.brl(value)}</span>
                </div>
                <Meter ratio={value / max} label={name} className="h-2" />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function WealthCard() {
  const assets = useAssets();
  if (assets.isPending) return <Skeleton className="order-5 h-44 lg:order-none" />;
  if (!assets.data) return null;
  const { net, parts, debts } = wealthSummary(assets.data);
  return (
    <NavLink
      href="/new/patrimonio"
      className="order-5 block rounded-[26px] bg-n-night p-5 text-white transition active:scale-[0.99] lg:order-none"
    >
      <span className="flex items-center justify-between text-[15px] text-white/70">
        Patrimônio líquido <ArrowRight className="size-5" />
      </span>
      <BigMoney value={net} className="mt-1 block text-[32px]" />
      <StackBar parts={parts} className="mt-4 h-3" />
      <span className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-white/75">
        {parts.map((p) => (
          <span key={p.key} className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: p.color }} />
            {p.label}
          </span>
        ))}
        {debts > 0 && (
          <span>
            Dívidas <Money value={debts} />
          </span>
        )}
      </span>
    </NavLink>
  );
}
