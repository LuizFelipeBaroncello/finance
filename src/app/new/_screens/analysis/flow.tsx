"use client";

import { useMemo, useState } from "react";
import { ListChecks } from "lucide-react";
import { cn } from "@/lib/utils";
import { IN_COLOR } from "../../_charts/columns";
import { SankeyChart } from "../../_charts/sankey";
import { TreemapChart } from "../../_charts/treemap";
import { useLookups, useTransactions } from "../../_data/queries";
import { buildFlow, withoutHidden, type Flow, type FlowSort } from "../../_lib/flow";
import { percent } from "../../_lib/money";
import { periodRange } from "../../_lib/periods";
import { Dot, NEUTRAL, macroColor } from "../../_ui/category";
import { Button, Card, Chip, Empty, Gate, Money, Segmented, Skeleton, Toggle, useFormat } from "../../_ui/kit";
import { PeriodNav, usePeriod } from "../../_ui/page";
import { Sheet } from "../../_ui/sheet";
import { createStore } from "../../_ui/store";
import { toggled } from "./shared";

type View = {
  chart: "flow" | "map";
  macros: boolean;
  sort: FlowSort;
  transfers: boolean;
  /** Categorias desligadas, por FlowEntry.key. */
  hidden: ReadonlySet<string>;
};

// Fora do componente para continuar igual ao voltar do extrato.
const viewStore = createStore<View>({
  chart: "flow",
  macros: true,
  sort: "default",
  transfers: false,
  hidden: new Set(),
});

/** De onde veio o dinheiro e para onde ele foi, em fluxo ou em mapa. */
export function FlowView() {
  const [period, setPeriod] = usePeriod();
  const tx = useTransactions(periodRange(period));
  const lookups = useLookups();
  const view = viewStore.use();
  const set = (p: Partial<View>) => viewStore.set((v) => ({ ...v, ...p }));
  const [choosing, setChoosing] = useState(false);

  const full = useMemo(
    () =>
      buildFlow(
        tx.txs,
        {
          macros: lookups.macros,
          macroOf: lookups.macroOf,
          nameOf: (id) => lookups.category.get(id)?.name ?? "Sem categoria",
          macroColor,
          incomeColor: IN_COLOR,
          neutral: NEUTRAL,
        },
        view.transfers,
      ),
    [tx.txs, lookups, view.transfers],
  );
  const flow = useMemo(() => withoutHidden(full, view.hidden), [full, view.hidden]);
  const hasTransfers = tx.txs.some((t) => t.type === "transfer");
  const keys = [...full.income, ...full.groups.flatMap((g) => g.entries)].map((e) => e.key);
  const hiddenHere = keys.filter((k) => view.hidden.has(k)).length;
  const empty = flow.in + flow.out === 0;

  return (
    <div className="space-y-3 lg:space-y-4">
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-[20rem_16rem]">
        <PeriodNav period={period} onChange={setPeriod} />
        <Segmented
          label="Desenho"
          value={view.chart}
          onChange={(chart) => set({ chart })}
          options={[
            { value: "flow", label: "Fluxo" },
            { value: "map", label: "Mapa" },
          ]}
        />
      </div>
      <Gate on={[tx, ...lookups.queries]} fallback={<Skeleton className="h-[36rem]" />}>
        <Summary flow={flow} />
        <Card>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Chip active={view.macros} onClick={() => set({ macros: !view.macros })}>
              Agrupar por macro
            </Chip>
            {view.chart === "flow" && !view.macros && (
              <Segmented<FlowSort>
                onCard
                label="Ordem das categorias"
                value={view.sort}
                onChange={(sort) => set({ sort })}
                options={[
                  { value: "default", label: "Por macro" },
                  { value: "desc", label: "Maior" },
                  { value: "asc", label: "Menor" },
                ]}
              />
            )}
            {hasTransfers && (
              <Chip active={view.transfers} onClick={() => set({ transfers: !view.transfers })}>
                Transferências
              </Chip>
            )}
            <Chip onClick={() => setChoosing(true)} active={hiddenHere > 0}>
              <ListChecks className="size-4" />
              {hiddenHere > 0 ? `${keys.length - hiddenHere} de ${keys.length} categorias` : "Categorias"}
            </Chip>
          </div>
          {empty ? (
            <Empty
              title={hiddenHere > 0 ? "Todas as categorias estão desligadas" : "Nenhuma transação no período"}
              action={
                hiddenHere > 0 && (
                  <Button tone="soft" onClick={() => set({ hidden: new Set() })}>
                    Mostrar todas
                  </Button>
                )
              }
            />
          ) : view.chart === "flow" ? (
            <SankeyChart flow={flow} macros={view.macros} sort={view.sort} period={period} />
          ) : (
            <TreemapChart flow={flow} macros={view.macros} period={period} />
          )}
        </Card>
      </Gate>
      <ChooseSheet
        open={choosing}
        onClose={() => setChoosing(false)}
        flow={full}
        hidden={view.hidden}
        onChange={(hidden) => set({ hidden })}
      />
    </div>
  );
}

function Summary({ flow }: { flow: Flow }) {
  const items = [
    { label: "Receitas", value: <Money value={flow.in} />, tone: "text-n-good" },
    { label: "Despesas", value: <Money value={flow.out} /> },
    {
      label: flow.left < 0 ? "Déficit" : "Sobra",
      value: <Money value={Math.abs(flow.left)} />,
      tone: flow.left < 0 ? "text-n-bad" : undefined,
    },
    { label: "Taxa de poupança", value: flow.in > 0 ? percent(flow.left / flow.in) : "–" },
  ];
  return (
    <Card className="mb-3 grid grid-cols-2 gap-x-4 gap-y-3 lg:mb-4 lg:grid-cols-4">
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <p className="text-[13px] text-n-ink-2">{i.label}</p>
          <p className={cn("truncate text-[18px] font-semibold tracking-[-0.02em]", i.tone)}>{i.value}</p>
        </div>
      ))}
    </Card>
  );
}

/** Quais categorias entram na conta, por grupo. */
function ChooseSheet({
  open,
  onClose,
  flow,
  hidden,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  flow: Flow;
  hidden: ReadonlySet<string>;
  onChange: (hidden: ReadonlySet<string>) => void;
}) {
  const fmt = useFormat();
  const groups = [
    { key: "income", name: "Receitas", entries: flow.income },
    ...flow.groups,
  ].filter((g) => g.entries.length > 0);
  const every = groups.flatMap((g) => g.entries.map((e) => e.key));

  const setAll = (keys: string[], on: boolean) => {
    const next = new Set(hidden);
    for (const k of keys) {
      if (on) next.delete(k);
      else next.add(k);
    }
    onChange(next);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Categorias"
      footer={
        <div className="flex gap-2">
          <Button tone="soft" className="h-13 flex-1" onClick={() => setAll(every, true)}>
            Marcar todas
          </Button>
          <Button tone="soft" className="h-13 flex-1" onClick={() => setAll(every, false)}>
            Desmarcar todas
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {groups.map((g) => {
          const keys = g.entries.map((e) => e.key);
          const on = keys.some((k) => !hidden.has(k));
          return (
            <section key={g.key}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="truncate text-[15px] font-semibold">{g.name}</h3>
                {keys.length > 1 && (
                  <Button tone="ghost" size="sm" className="-mr-3" onClick={() => setAll(keys, !on)}>
                    {on ? "Desmarcar" : "Marcar"}
                  </Button>
                )}
              </div>
              {g.entries.map((e) => (
                <div key={e.key} className="flex items-center gap-3">
                  <Dot color={e.color} />
                  <div className="min-w-0 flex-1">
                    <Toggle
                      label={e.name}
                      hint={fmt.brl(e.value)}
                      checked={!hidden.has(e.key)}
                      onChange={() => onChange(toggled(hidden, e.key))}
                    />
                  </div>
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </Sheet>
  );
}
