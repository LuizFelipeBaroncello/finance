"use client";

import { useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { LineMark, type Dash } from "../../_charts/legend";
import { LineChart } from "../../_charts/line-chart";
import { useLookups, useTransactionsIn } from "../../_data/queries";
import { averageOf, othersOf, samePoint, togglePeriod, type Saved } from "../../_lib/compare";
import { daysBetween, periodRange, periodShort, type Period } from "../../_lib/periods";
import { NO_CATEGORY, change, cumulative, sumByCategory } from "../../_lib/stats";
import type { Tx } from "../../_lib/types";
import { BigMoney, Button, Card, Empty, Gate, Skeleton, useFormat } from "../../_ui/kit";
import { PeriodNav, usePeriod } from "../../_ui/page";
import { useSheet } from "../../_ui/sheet";
import { createStore } from "../../_ui/store";
import { StatementLink } from "../../_ui/tx-filter";
import type { Lookups } from "../../_ui/tx-row";
import { ComparePicker } from "./compare-picker";
import { Delta, EyeToggle, KindSwitch, toggled, type FlowKind } from "./shared";

type Line = { color: string; dash?: Dash };

const BASE: Line = { color: "var(--n-m1)" };
const COLORS = [2, 3, 4, 5, 6].map((i) => `var(--n-m${i})`);
/** São 5 cores para até 12 períodos: na segunda volta tracejado, na terceira pontilhado. */
const lineOf = (slot: number): Line => ({
  color: COLORS[slot % COLORS.length],
  dash: slot < 5 ? undefined : slot < 10 ? true : "dot",
});

const SHORT = 12;

type View = { kind: FlowKind; choice: Saved; hidden: ReadonlySet<number> };

// Fora do componente para continuar igual ao voltar do extrato.
const viewStore = createStore<View>({ kind: "debit", choice: null, hidden: new Set() });

type Side = Line & { period: Period; name: string; txs: Tx[] };

export function CompareView() {
  const today = todayInAppTz();
  const [base, setBase] = usePeriod();
  const { kind, choice, hidden } = viewStore.use();
  const set = (p: Partial<View>) => viewStore.set((v) => ({ ...v, ...p }));
  const picker = useSheet();

  const others = othersOf(base, choice);
  const periods = [base, ...others.map((o) => o.period)];
  const tx = useTransactionsIn(periods.map(periodRange));
  const lookups = useLookups();

  const sides: Side[] = periods.map((period, i) => ({
    period,
    name: periodShort(period),
    txs: tx.lists[i],
    ...(i === 0 ? BASE : lineOf(others[i - 1].slot)),
  }));
  // Com muitas colunas, a tabela pede a largura toda.
  const wide = sides.length > 3;

  return (
    <div className="space-y-3 lg:space-y-4">
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
        <PeriodNav period={base} onChange={setBase} units={["month", "quarter", "semester", "year"]} />
        <Button tone="soft" className="h-12 bg-n-card" onClick={() => picker.show(true)}>
          <Plus className="size-4" /> Adicionar períodos
        </Button>
        <KindSwitch value={kind} onChange={(v) => set({ kind: v })} />
      </div>
      <ComparePicker
        key={picker.key}
        open={picker.open}
        onClose={picker.close}
        base={base}
        choice={choice}
        onChange={(c) => set({ choice: c })}
      />
      <Gate on={[tx, ...lookups.queries]} fallback={<Skeleton className="h-[32rem]" />}>
        <div className={cn("grid grid-cols-1 gap-3 lg:gap-4", !wide && "lg:grid-cols-2 lg:items-start")}>
          {/* Fica à vista enquanto se esconde categorias na lista ao lado. */}
          <div className={cn("min-w-0", !wide && "lg:sticky lg:top-4")}>
            <Accumulated
              sides={sides}
              kind={kind}
              hidden={hidden}
              today={today}
              wide={wide}
              onRemove={others.length > 1 ? (p) => set({ choice: togglePeriod(base, choice, p) }) : undefined}
            />
          </div>
          <Changes
            sides={sides}
            lists={tx.lists}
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
  wide,
  onRemove,
}: {
  sides: Side[];
  kind: FlowKind;
  hidden: ReadonlySet<number>;
  today: string;
  wide: boolean;
  /** Ausente quando só resta um período para comparar. */
  onRemove?: (p: Period) => void;
}) {
  const fmt = useFormat();
  const [focus, setFocus] = useState<string | null>(null);
  const lines = sides.map((s) => {
    const range = periodRange(s.period);
    return {
      ...s,
      values: cumulative(dailyVisible(s.txs, kind, hidden), range, today),
      open: today < range.to,
      days: daysBetween(range.from, range.to) + 1,
    };
  });
  const [base, ...others] = lines;
  // Um período que saiu da comparação não pode deixar os outros apagados.
  const focused = lines.some((l) => l.name === focus) ? focus : null;
  const days = Math.max(...lines.map((l) => l.days));
  const total = (l: (typeof lines)[number]) => l.values.at(-1) ?? 0;
  const max = Math.max(...lines.map(total), 1);
  const started = base.values.length > 0;
  const average = averageOf(base, others);
  const averageLabel =
    average?.count === 1
      ? others.find((o) => base.open || !o.open)?.name
      : average?.count === others.length
        ? `Média dos outros ${others.length}`
        : `Média dos ${average?.count} já encerrados`;

  return (
    <Card title="Acumulado">
      <div className={cn(wide && "lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-8")}>
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[14px] text-n-ink-2">
            <LineMark color={base.color} /> {base.name}
          </p>
          <BigMoney value={total(base)} className="text-[27px]" />
          {started && average && (
            <p className="mb-4 text-[14px] text-n-ink-2">
              {averageLabel}
              {base.open && ", no mesmo ponto"}: {fmt.brl(average.value)} (
              <Delta value={change(total(base), average.value)} kind={kind} />)
            </p>
          )}
          <LineChart
            summary={`Acumulado de ${sides.map((s) => s.name).join(", ")}`}
            legend={false}
            height={wide ? 280 : 190}
            labels={Array.from({ length: days }, (_, i) => `Dia ${i + 1}`)}
            ticks={[0, Math.floor(days / 3), Math.floor((2 * days) / 3), days - 1].map((at) => ({
              at,
              label: `dia ${at + 1}`,
            }))}
            series={[...lines].reverse().map((l) => ({
              name: l.name,
              color: l.color,
              dash: l.dash,
              values: l.values,
              strong: l === base,
              // Com muitas linhas, a bolinha do fim só fica na principal.
              muted: wide && l !== base,
              faded: focused !== null && l.name !== focused && l !== base,
            }))}
          />
        </div>
        <div className="mt-4 min-w-0 lg:mt-0">
          <ul className={cn(!wide && "lg:mt-4")}>
            {lines.map((l) => {
              const [mine, theirs] = samePoint(base, l);
              const partial = base.open && started ? theirs : total(l);
              return (
                <li key={l.name} className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-pressed={focused === l.name}
                    aria-label={`Destacar ${l.name}: ${fmt.brl(total(l))}`}
                    onClick={() => setFocus(focused === l.name || l === base ? null : l.name)}
                    className={cn(
                      "-mx-2 grid min-h-12 min-w-0 flex-1 grid-cols-[5.25rem_minmax(0,1fr)_5.75rem] items-center gap-3 rounded-2xl px-2 text-left lg:min-h-11 hover:bg-n-sunk",
                      focused === l.name && "bg-n-sunk",
                    )}
                  >
                    <span className={cn("flex items-center gap-2 whitespace-nowrap text-[14px]", l === base ? "font-semibold" : "font-medium")}>
                      <LineMark color={l.color} dash={l.dash} /> {l.name}
                    </span>
                    <span aria-hidden className="relative h-2.5">
                      {[total(l), partial].map((v, i) => (
                        <span
                          key={i}
                          className={cn("absolute inset-y-0 left-0 rounded-full", i === 0 && "opacity-35")}
                          style={{ width: `${(v / max) * 100}%`, background: l === base ? l.color : "var(--n-neutral)" }}
                        />
                      ))}
                    </span>
                    <span className="text-right text-[14px] leading-tight">
                      <span className="block whitespace-nowrap font-medium">{fmt.brl(total(l))}</span>
                      {l !== base && started && (
                        <Delta value={change(mine, theirs)} kind={kind} className="text-[13px]" />
                      )}
                    </span>
                  </button>
                  {onRemove &&
                    (l === base ? (
                      <span className="ml-1 w-9 shrink-0" />
                    ) : (
                      <button
                        type="button"
                        aria-label={`Tirar ${l.name}`}
                        title="Tirar"
                        onClick={() => onRemove(l.period)}
                        className="ml-1 grid size-9 shrink-0 place-items-center rounded-full text-n-ink-3 transition hover:bg-n-sunk hover:text-n-ink"
                      >
                        <X className="size-4" />
                      </button>
                    ))}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[13px] text-n-ink-2">
            {started && base.open
              ? `${base.name} está no dia ${base.values.length}: a parte forte da barra e a porcentagem comparam até esse dia.`
              : `A porcentagem é quanto ${base.name} ficou acima ou abaixo de cada um.`}
            {others.length > 1 && " Toque em um período para destacar a linha dele."}
            {hidden.size > 0 && " Sem as categorias escondidas."}
          </p>
        </div>
      </div>
    </Card>
  );
}

/** Linha da lista: no celular o nome ocupa a linha de cima, sozinho. */
const ROW =
  "grid gap-x-3 grid-cols-[repeat(var(--n),minmax(var(--col),1fr))] sm:grid-cols-[minmax(var(--name),1fr)_repeat(var(--n),6.25rem)]";
/** A margem do cartão entra no próprio nome: os valores rolam por baixo dela. */
const STICKY = "sticky left-5 z-[1] bg-n-card sm:left-0 sm:-ml-5 sm:pl-5";

function Changes({
  sides,
  lists,
  kind,
  hidden,
  onToggle,
  onShowAll,
  lookups,
}: {
  sides: Side[];
  /** As transações de `sides`, em uma referência que só muda com elas. */
  lists: Tx[][];
  kind: FlowKind;
  hidden: ReadonlySet<number>;
  onToggle: (id: number) => void;
  onShowAll: () => void;
  lookups: Lookups;
}) {
  const fmt = useFormat();
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    const sums = lists.map((txs) => sumByCategory(txs, kind));
    const ids = [...new Set(sums.flatMap((m) => [...m.keys()]))];
    const spread = (values: number[]) =>
      Math.max(...values.slice(1).map((v) => Math.abs(values[0] - v)));
    return ids
      .map((id) => ({ id, values: sums.map((m) => m.get(id) ?? 0) }))
      .sort((x, y) => spread(y.values) - spread(x.values));
  }, [kind, lists]);

  // Até 3 colunas cabem encolhendo; a partir daí a lista rola de lado, com o nome parado.
  const wide = sides.length > 3;
  const vars = {
    "--n": sides.length,
    "--col": wide ? "6.25rem" : "0px",
    "--name": wide ? "11rem" : "0px",
  } as React.CSSProperties;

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
          <div className="-mx-5 overflow-x-auto" style={vars}>
            <div
              className={cn(
                "px-5",
                wide && "min-w-[calc(var(--n)*7rem+1.75rem)] sm:min-w-[calc(var(--n)*7rem+13.5rem)]",
              )}
            >
              <div className={cn(ROW, "border-b pb-2 text-[13px] text-n-ink-2")}>
                <span className={cn(STICKY, "hidden sm:block")}>Categoria</span>
                {sides.map((s) => (
                  <span key={s.name} className="flex items-center gap-1.5 whitespace-nowrap sm:justify-end">
                    <LineMark color={s.color} dash={s.dash} /> {s.name}
                  </span>
                ))}
              </div>
              <ul className="divide-y">
                {(all ? rows : rows.slice(0, SHORT)).map((r) => {
                  const name = lookups.category.get(r.id)?.name ?? "Sem categoria";
                  const off = hidden.has(r.id);
                  return (
                    <li key={r.id} className={cn(ROW, "pb-2 pt-1 sm:py-2")}>
                      <div className={cn(STICKY, "col-span-full flex min-w-0 max-w-[calc(100vw-4.5rem)] items-center justify-self-start sm:col-span-1 sm:max-w-none sm:justify-self-stretch")}>
                        <span
                          title={name}
                          className={cn("line-clamp-2 min-w-0 text-[15px] font-medium leading-tight", off && "text-n-ink-3 line-through")}
                        >
                          {name}
                        </span>
                        <EyeToggle name={name} hidden={off} onToggle={() => onToggle(r.id)} />
                      </div>
                      {sides.map((s, i) => (
                        <div key={s.name} className={cn("min-w-0 text-[14px] sm:text-right", off && "opacity-40")}>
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
            </div>
          </div>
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

/** Quanto o principal ficou acima (+) ou abaixo (−) do outro período. */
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
