"use client";

import { useMemo } from "react";
import { ArrowRight, Inbox } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { Meter, Ring, StackBar } from "../_charts/bars";
import { WeekBars } from "../_charts/columns";
import {
  useAssets,
  useBillCells,
  useFreeSpending,
  useGoals,
  useLookups,
  useProfile,
  useProvisionalCount,
  useTransactions,
} from "../_data/queries";
import { dueNow } from "../_lib/bills";
import { percent } from "../_lib/money";
import {
  addDays,
  dayMonth,
  monthName,
  periodOf,
  periodRange,
  shiftPeriod,
  weekday,
} from "../_lib/periods";
import { inRange, rollUpToMacro, sumByCategory, sumByDate } from "../_lib/stats";
import type { Tx } from "../_lib/types";
import { wealthSummary } from "../_lib/wealth";
import { CellRow, useBillSheets } from "../_ui/bill-sheets";
import { macroColor } from "../_ui/category";
import { CycleView, PacePill, cyclePace } from "../_ui/cycle";
import { BigMoney, Button, Card, Empty, Gate, Money, Skeleton, useFormat } from "../_ui/kit";
import { MonthCard } from "../_ui/month-card";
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
              <BillsCard today={today} />
              <ReviewBanner />
              <WeekCard txs={recent.txs} pending={recent.isPending} today={today} />
            </div>
          </div>
          <Gate on={[recent]} fallback={<Skeleton className="order-3 h-80 lg:order-none" />}>
            <MonthCard className="order-3 lg:order-none" txs={recent.txs} today={today} />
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
  if (free.isPending) return <Skeleton className="order-1 h-[380px] lg:order-none" />;
  if (!free.data || !free.plan?.plan) {
    return (
      <Card className="order-1 flex flex-col justify-center lg:order-none">
        <Empty
          title="Quanto dá para gastar hoje?"
          action={<Button onClick={() => go("/new/planejar/livre")}>Configurar uso livre</Button>}
        >
          Diga quanto entra por mês para gastos livres e o app calcula o ritmo de cada dia.
        </Empty>
      </Card>
    );
  }
  const { summary } = free.data;
  const pace = cyclePace(free.data, free.plan, free.today);
  return (
    <Card
      className="order-1 lg:order-none"
      title="Ciclo atual"
      action={pace && <PacePill pace={pace} />}
    >
      {pace && <CycleView free={free.data} pace={pace} />}
      <NavLink
        href="/new/planejar/livre"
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

/* ── Contas do dia ──────────────────────────────────────────────────────── */

function BillsCard({ today }: { today: string }) {
  const months = useMemo(() => [today.slice(0, 7)], [today]);
  const { txs, view } = useBillCells(months);
  const sheets = useBillSheets(today);
  const due = useMemo(() => (view ? dueNow(view.data, txs.txs, today) : []), [view, txs.txs, today]);
  // As folhas ficam montadas: pagar a última conta não pode fechá-las no susto.
  if (due.length === 0) return sheets.node;
  const now = due.filter((c) => c.status === "today").length;
  return (
    <Card
      title={
        now === due.length ? (now === 1 ? "Vence hoje" : "Vencem hoje") : now > 0 ? "Contas de hoje e atrasadas" : "Sem pagamento ainda"
      }
      action={<More href="/new/planejar">Mês</More>}
    >
      <ul className="-my-2 divide-y">
        {due.slice(0, 4).map((c) => (
          <li key={`${c.bill.id}:${c.month}`}>
            <CellRow cell={c} onClick={() => sheets.openCell(c)} />
          </li>
        ))}
      </ul>
      {due.length > 4 && <p className="mt-3 text-[14px] text-n-ink-2">e mais {due.length - 4}</p>}
      {sheets.node}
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
