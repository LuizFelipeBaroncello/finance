"use client";

import { useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { LineChart } from "../../_charts/line-chart";
import { useLookups, useTransactions } from "../../_data/queries";
import {
  daysBetween,
  periodRange,
  periodShort,
  shiftPeriod,
  type Period,
} from "../../_lib/periods";
import { NO_CATEGORY, change, cumulative, sumByCategory } from "../../_lib/stats";
import type { Tx } from "../../_lib/types";
import { Dot } from "../../_ui/category";
import { BigMoney, Button, Card, Empty, Gate, IconButton, Skeleton, useFormat } from "../../_ui/kit";
import { PeriodNav, usePeriod } from "../../_ui/page";
import { createStore } from "../../_ui/store";
import { StatementLink } from "../../_ui/tx-filter";
import type { Lookups } from "../../_ui/tx-row";
import { Delta, EyeToggle, KindSwitch, toggled, type FlowKind } from "./shared";

/** A cor é do lado (A, B, C), não do período escolhido nele. */
const COLORS = ["var(--n-m1)", "var(--n-m2)", "var(--n-m3)"];
const NAMES = ["A", "B", "C"];
const SHORT = 12;
/** Colunas da lista: no celular o nome fica em uma linha só dele. */
const GRID: Record<number, string> = {
  2: "grid-cols-2 sm:grid-cols-[minmax(0,1fr)_repeat(2,6.75rem)]",
  3: "grid-cols-3 sm:grid-cols-[minmax(0,1fr)_repeat(3,6.25rem)]",
};

type View = {
  kind: FlowKind;
  /** null segue o período anterior ao de A. */
  b: Period | null;
  /** false = só dois períodos; null = ligado, sem escolha. */
  c: Period | null | false;
  hidden: ReadonlySet<number>;
};

// Fora do componente para continuar igual ao voltar do extrato.
const viewStore = createStore<View>({ kind: "debit", b: null, c: false, hidden: new Set() });

type Side = { period: Period; name: string; color: string; txs: Tx[] };

export function CompareView() {
  const today = todayInAppTz();
  const [a, setA] = usePeriod();
  const view = viewStore.use();
  const { kind, hidden } = view;
  const set = (p: Partial<View>) => viewStore.set((v) => ({ ...v, ...p }));

  // B e C acompanham o tamanho de A: comparar um mês com um ano não diz nada.
  const same = (p: Period | null | false, fallback: Period) =>
    p && p.unit === a.unit ? p : fallback;
  const b = same(view.b, shiftPeriod(a, -1));
  const c = view.c === false ? null : same(view.c, shiftPeriod(b, -1));

  const ta = useTransactions(periodRange(a));
  const tb = useTransactions(periodRange(b));
  // Sem C repete B, que já está em memória: hook não pode ser condicional.
  const tc = useTransactions(periodRange(c ?? b));
  const lookups = useLookups();

  const sides: Side[] = [
    { period: a, txs: ta.txs },
    { period: b, txs: tb.txs },
    ...(c ? [{ period: c, txs: tc.txs }] : []),
  ].map((s, i) => ({ ...s, name: periodShort(s.period), color: COLORS[i] }));

  return (
    <div className="space-y-3 lg:space-y-4">
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
        <SideNav index={0}>
          <PeriodNav period={a} onChange={setA} units={["month", "quarter", "semester", "year"]} />
        </SideNav>
        <SideNav index={1}>
          <PeriodNav period={b} onChange={(p) => set({ b: p })} units={[a.unit]} />
        </SideNav>
        {c ? (
          <SideNav index={2}>
            <PeriodNav period={c} onChange={(p) => set({ c: p })} units={[a.unit]} />
            <IconButton label="Tirar o período C" onClick={() => set({ c: false })}>
              <X className="size-5" />
            </IconButton>
          </SideNav>
        ) : (
          <Button tone="soft" className="h-12 bg-n-card" onClick={() => set({ c: null })}>
            <Plus className="size-4" /> Comparar mais um período
          </Button>
        )}
        <KindSwitch value={kind} onChange={(v) => set({ kind: v })} />
      </div>
      <Gate on={[ta, tb, tc, ...lookups.queries]} fallback={<Skeleton className="h-[32rem]" />}>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
          {/* Fica à vista enquanto se esconde categorias na lista ao lado. */}
          <div className="lg:sticky lg:top-4">
            <Accumulated sides={sides} kind={kind} hidden={hidden} today={today} />
          </div>
          <Changes
            sides={sides}
            kind={kind}
            hidden={hidden}
            onToggle={(id) => set({ hidden: toggled(hidden, id) })}
            onShowAll={() => set({ hidden: new Set() })}
            lookups={lookups}
          />
        </div>
      </Gate>
    </div>
  );
}

function SideNav({ index, children }: { index: number; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex w-9 shrink-0 items-center justify-center gap-1.5 text-[15px] font-semibold">
        <Dot color={COLORS[index]} /> {NAMES[index]}
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-1 [&>:first-child]:min-w-0 [&>:first-child]:flex-1">
        {children}
      </div>
    </div>
  );
}

/** Soma por dia sem as categorias escondidas; o rateio entre categorias se mantém. */
function dailyVisible(txs: Tx[], kind: FlowKind, hidden: ReadonlySet<number>) {
  const map = new Map<string, number>();
  for (const t of txs) {
    if (t.type !== kind) continue;
    const ids = t.categoryIds.length ? t.categoryIds : [NO_CATEGORY];
    const share = ids.filter((id) => !hidden.has(id)).length / ids.length;
    if (share > 0) map.set(t.date, (map.get(t.date) ?? 0) + t.amount * share);
  }
  return map;
}

function Accumulated({
  sides,
  kind,
  hidden,
  today,
}: {
  sides: Side[];
  kind: FlowKind;
  hidden: ReadonlySet<number>;
  today: string;
}) {
  const fmt = useFormat();
  const lines = sides.map((s) => ({
    ...s,
    values: cumulative(dailyVisible(s.txs, kind, hidden), periodRange(s.period), today),
  }));
  const [first, ...others] = lines;
  const days =
    Math.max(...sides.map((s) => daysBetween(periodRange(s.period).from, periodRange(s.period).to))) + 1;
  const range = periodRange(first.period);
  const running = today >= range.from && today < range.to;
  const total = first.values.at(-1) ?? 0;

  return (
    <Card title="Acumulado">
      <div className={cn("mb-4 grid gap-x-4 gap-y-3", lines.length > 2 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2")}>
        {lines.map((s) => (
          <div key={s.color} className="min-w-0">
            <p className="flex items-center gap-1.5 text-[14px] text-n-ink-2">
              <Dot color={s.color} /> {s.name}
            </p>
            <BigMoney value={s.values.at(-1) ?? 0} className="text-[23px]" />
          </div>
        ))}
      </div>
      <LineChart
        summary={`Acumulado de ${sides.map((s) => s.name).join(", ")}`}
        legend={false}
        labels={Array.from({ length: days }, (_, i) => `Dia ${i + 1}`)}
        ticks={[0, Math.floor(days / 3), Math.floor((2 * days) / 3), days - 1].map((at) => ({
          at,
          label: `dia ${at + 1}`,
        }))}
        series={[...lines].reverse().map((s) => ({ name: s.name, color: s.color, values: s.values }))}
      />
      <div className="mt-3 space-y-1 text-[14px] text-n-ink-2">
        {others.map((s) => {
          // Com A em curso, compara com o mesmo ponto do outro período.
          const partial = running && first.values.length <= s.values.length;
          const base = partial ? (s.values[first.values.length - 1] ?? 0) : (s.values.at(-1) ?? 0);
          return (
            <p key={s.color}>
              {partial
                ? `No mesmo ponto, ${s.name} estava em ${fmt.brl(base)}`
                : `Diferença para ${s.name}: ${fmt.brl(Math.abs(total - base))}`}{" "}
              (<Delta value={change(total, base)} kind={kind} />)
            </p>
          );
        })}
      </div>
      {hidden.size > 0 && (
        <p className="mt-2 text-[13px] text-n-ink-2">Sem as categorias escondidas.</p>
      )}
    </Card>
  );
}

function Changes({
  sides,
  kind,
  hidden,
  onToggle,
  onShowAll,
  lookups,
}: {
  sides: Side[];
  kind: FlowKind;
  hidden: ReadonlySet<number>;
  onToggle: (id: number) => void;
  onShowAll: () => void;
  lookups: Lookups;
}) {
  const fmt = useFormat();
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    const sums = sides.map((s) => sumByCategory(s.txs, kind));
    const ids = [...new Set(sums.flatMap((m) => [...m.keys()]))];
    const spread = (values: number[]) =>
      Math.max(...values.slice(1).map((v) => Math.abs(values[0] - v)));
    return ids
      .map((id) => ({ id, values: sums.map((m) => m.get(id) ?? 0) }))
      .sort((x, y) => spread(y.values) - spread(x.values));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `sides` é novo a cada desenho; o que importa são as listas
  }, [kind, sides[0].txs, sides[1].txs, sides[2]?.txs]);

  const hiddenHere = rows.filter((r) => hidden.has(r.id)).length;

  return (
    <Card
      title="O que mais mudou"
      action={
        hiddenHere > 0 && (
          <Button tone="soft" size="sm" onClick={onShowAll}>
            Mostrar {hiddenHere === 1 ? "a escondida" : `as ${hiddenHere} escondidas`}
          </Button>
        )
      }
    >
      {rows.length === 0 ? (
        <Empty title="Nada nesses períodos" />
      ) : (
        <>
          <div className={cn("grid gap-x-3 border-b pb-2 text-[13px] text-n-ink-2", GRID[sides.length])}>
            <span className="hidden sm:block">Categoria</span>
            {sides.map((s) => (
              <span key={s.color} className="flex items-center gap-1.5 sm:justify-end">
                <Dot color={s.color} className="size-2.5" /> {s.name}
              </span>
            ))}
          </div>
          <ul className="divide-y">
            {(all ? rows : rows.slice(0, SHORT)).map((r) => {
              const name = lookups.category.get(r.id)?.name ?? "Sem categoria";
              const off = hidden.has(r.id);
              return (
                <li key={r.id} className={cn("grid gap-x-3 pb-2 pt-1 sm:py-2", GRID[sides.length])}>
                  <div className="col-span-full flex min-w-0 items-center sm:col-span-1">
                    <span
                      title={name}
                      className={cn("line-clamp-2 min-w-0 text-[15px] font-medium leading-tight", off && "text-n-ink-3 line-through")}
                    >
                      {name}
                    </span>
                    <EyeToggle name={name} hidden={off} onToggle={() => onToggle(r.id)} />
                  </div>
                  {sides.map((s, i) => (
                    <div key={s.color} className={cn("min-w-0 text-[14px] sm:text-right", off && "opacity-40")}>
                      <StatementLink
                        to={{ period: s.period, kind, categories: [r.id] }}
                        aria-label={`${name} em ${s.name}: ${fmt.brl(r.values[i])}`}
                        className="block truncate font-medium"
                      >
                        {fmt.brl(r.values[i])}
                      </StatementLink>
                      {i > 0 && <Difference value={r.values[0] - r.values[i]} kind={kind} />}
                    </div>
                  ))}
                </li>
              );
            })}
          </ul>
          {rows.length > SHORT && (
            <Button tone="soft" size="lg" className="mt-3" onClick={() => setAll(!all)}>
              {all ? "Ver menos" : `Ver todas as ${rows.length}`}
            </Button>
          )}
          <p className="mt-3 text-[13px] text-n-ink-2">
            Embaixo de cada valor, quanto {sides[0].name} ficou acima ou abaixo dele.
          </p>
        </>
      )}
    </Card>
  );
}

/** Quanto A ficou acima (+) ou abaixo (−) do outro período. */
function Difference({ value, kind }: { value: number; kind: FlowKind }) {
  const fmt = useFormat();
  if (Math.abs(value) < 0.005) return <p className="text-[13px] text-n-ink-2">igual</p>;
  const good = value > 0 === (kind === "credit");
  return (
    <p className={cn("truncate text-[13px] font-medium", good ? "text-n-good" : "text-n-warn")}>
      {value > 0 && "+"}
      {fmt.brl(value)}
    </p>
  );
}
