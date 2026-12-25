"use client";

import { useCallback, useMemo } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { IN_COLOR } from "../../_charts/columns";
import { useLookups, useTransactions } from "../../_data/queries";
import { capitalize, monthName, type Period } from "../../_lib/periods";
import {
  average,
  columnSums,
  nextSort,
  reportRows,
  sortBy,
  sum,
  type ReportKind,
  type ReportRow,
  type Sort,
  type SortKey,
} from "../../_lib/report";
import { NO_CATEGORY } from "../../_lib/stats";
import { Dot, NEUTRAL, macroColor } from "../../_ui/category";
import { Button, Card, Empty, Gate, Segmented, Skeleton, Toggle, useFormat } from "../../_ui/kit";
import { PeriodNav, usePeriod } from "../../_ui/page";
import { createStore } from "../../_ui/store";
import { StatementLink } from "../../_ui/tx-filter";
import { EyeToggle, toggled } from "./shared";

type View = {
  sort: Sort;
  /** Base do percentual das despesas. */
  base: "debit" | "credit";
  byMacro: boolean;
  /** Linhas fora das contas, por ReportRow.key. */
  hidden: ReadonlySet<string>;
};

// Fora do componente para continuar igual ao voltar do extrato.
const viewStore = createStore<View>({
  sort: { key: "total", dir: "desc" },
  base: "debit",
  byMacro: true,
  hidden: new Set(),
});

type Group = {
  key: string;
  name: string;
  kind: ReportKind;
  color?: string;
  /** Soma das linhas visíveis. */
  values: number[];
  rows: ReportRow[];
};

const pct = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function ReportView() {
  const [period, setPeriod] = usePeriod();
  const today = todayInAppTz();
  const { year } = period;
  const all = useTransactions({ from: `${year}-01-01`, to: `${year}-12-31` });
  const lookups = useLookups();
  const view = viewStore.use();
  const set = (p: Partial<View>) => viewStore.set((v) => ({ ...v, ...p }));

  const currentYear = Number(today.slice(0, 4));
  const elapsed = year < currentYear ? 12 : year > currentYear ? 0 : Number(today.slice(5, 7));
  // Meses por vir só ocupariam espaço, a não ser que já tenham lançamento.
  const lastUsed = Number(all.txs[0]?.date.slice(5, 7) ?? 0);
  const months = Math.max(1, elapsed, lastUsed);

  const rows = useMemo(
    () => reportRows(all.txs, months, (id) => lookups.category.get(id)?.name ?? "Sem categoria"),
    [all.txs, months, lookups],
  );
  const hiddenHere = rows.filter((r) => view.hidden.has(r.key)).length;

  return (
    <div className="space-y-3 lg:space-y-4">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-4">
        <PeriodNav
          period={{ unit: "year", year, index: 1 }}
          // Mantém o mês escolhido nas outras telas, só muda o ano.
          onChange={(p) => setPeriod({ ...period, year: p.year })}
          units={["year"]}
          className="self-start"
        />
        <Card className="grid gap-x-10 gap-y-2 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Toggle
            label="Separar por macro"
            checked={view.byMacro}
            onChange={(byMacro) => set({ byMacro })}
          />
          <div className="flex min-h-12 items-center justify-between gap-3">
            <span className="text-[16px] font-medium">% sobre</span>
            <Segmented
              onCard
              label="Base do percentual das despesas"
              value={view.base}
              onChange={(base) => set({ base })}
              options={[
                { value: "debit", label: "Despesas" },
                { value: "credit", label: "Receitas" },
              ]}
              className="shrink-0"
            />
          </div>
        </Card>
      </div>
      <Gate on={[all, ...lookups.queries]} fallback={<Skeleton className="h-[32rem]" />}>
        {rows.length === 0 ? (
          <Card>
            <Empty title={`Nenhuma transação em ${year}`} />
          </Card>
        ) : (
          <Card className="overflow-hidden px-0 pb-2 pt-0">
            <ReportTable rows={rows} view={view} year={year} months={months} elapsed={elapsed} />
            <div className="flex flex-wrap items-center gap-3 px-5 pb-2 pt-3 text-[13px] text-n-ink-2">
              <p className="min-w-0 flex-1 basis-64">
                Toque num valor para ver as transações dele, e no nome da coluna para ordenar. A
                média conta só os meses já iniciados.
              </p>
              {hiddenHere > 0 && (
                <Button tone="soft" size="sm" onClick={() => set({ hidden: new Set() })}>
                  Mostrar {hiddenHere === 1 ? "a escondida" : `as ${hiddenHere} escondidas`}
                </Button>
              )}
            </div>
          </Card>
        )}
      </Gate>
    </div>
  );
}

/* ── Tabela ─────────────────────────────────────────────────────────────── */

const CELL = "whitespace-nowrap px-2 py-1.5 sm:px-3 text-right align-top tabular-nums";
/** Nome e total ficam presos nas bordas: só os meses rolam. */
const NAME = "sticky left-0 z-[2] bg-n-card pl-4 pr-1.5 text-left align-top sm:pr-2 lg:pl-5";
const TOTAL = "sticky right-0 z-[2] bg-n-card pr-4 lg:pr-5";
/** Sombra contínua na borda presa; com box-shadow ela falharia entre as linhas. */
const EDGE = "after:pointer-events-none after:absolute after:inset-y-0 after:w-2 after:to-transparent";
const EDGE_LEFT = `${EDGE} after:left-full after:bg-linear-to-r after:from-black/8`;
const EDGE_RIGHT = `${EDGE} after:right-full after:bg-linear-to-l after:from-black/8`;

function ReportTable({
  rows,
  view,
  year,
  months,
  elapsed,
}: {
  rows: ReportRow[];
  view: View;
  year: number;
  months: number;
  elapsed: number;
}) {
  const lookups = useLookups();
  const fmt = useFormat();
  const { sort, hidden } = view;

  const { income, expenses, macros } = useMemo(() => {
    const group = (key: string, name: string, kind: ReportKind, list: ReportRow[], color?: string): Group => ({
      key,
      name,
      kind,
      color,
      values: columnSums(list.filter((r) => !hidden.has(r.key)), months),
      rows: sortBy(list, sort, elapsed),
    });
    const debit = rows.filter((r) => r.kind === "debit");
    return {
      income: group("credit", "Receitas", "credit", rows.filter((r) => r.kind === "credit"), IN_COLOR),
      expenses: group("debit", "Despesas", "debit", debit),
      macros: sortBy(
        [...lookups.macros, { id: NO_CATEGORY, name: "Sem macro" }]
          .map((m) => {
            const mine = debit.filter((r) => (lookups.macroOf(r.id) ?? NO_CATEGORY) === m.id);
            const index = lookups.macroIndex.get(m.id);
            return group(`macro:${m.id}`, m.name, "debit", mine, index === undefined ? NEUTRAL : macroColor(index));
          })
          .filter((g) => g.rows.length > 0),
        sort,
        elapsed,
      ),
    };
  }, [rows, hidden, sort, months, elapsed, lookups]);

  // Abre com o mês mais recente à vista. Em tela estreita não cabem ele e a
  // média entre as colunas presas, e o mês tem preferência.
  const showLatest = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const heads = node.querySelectorAll<HTMLElement>("thead th");
    const [name, total] = [heads[0], heads[heads.length - 1]];
    const [month, mean] = [heads[heads.length - 3], heads[heads.length - 2]];
    const room = node.clientWidth - name.offsetWidth - total.offsetWidth;
    const skip = room < month.offsetWidth + mean.offsetWidth ? mean.offsetWidth : 0;
    node.scrollLeft = node.scrollWidth - node.clientWidth - skip;
  }, []);

  /** Percentual sobre a coluna; receita sempre sobre receita. */
  const share = (value: number, kind: ReportKind, column: (values: number[]) => number) => {
    const base = column(kind === "credit" || view.base === "credit" ? income.values : expenses.values);
    return base > 0 && value > 0 ? pct.format(value / base) : null;
  };

  const monthOf = (m: number): Period => ({ unit: "month", year, index: m + 1 });
  const wholeYear: Period = { unit: "year", year, index: 1 };

  /** As células de valor de uma linha: meses, média e total. */
  const cells = (
    values: number[],
    kind: ReportKind,
    categories: number[] | undefined,
    { className, off = false }: { className?: string; off?: boolean } = {},
  ) => {
    const cell = (value: number, period: Period, column: (v: number[]) => number) => {
      const percent = off ? null : share(value, kind, column);
      return value === 0 ? (
        <span className="text-n-ink-3">–</span>
      ) : (
        <>
          <StatementLink to={{ period, kind, categories }}>{fmt.brl(value)}</StatementLink>
          {percent && <span className="block text-[11.5px] font-normal text-n-ink-2 sm:text-[12px]">{percent}</span>}
        </>
      );
    };
    const mean = average(values, elapsed);
    return (
      <>
        {values.map((v, m) => (
          <td key={m} className={cn(CELL, className)}>
            {cell(v, monthOf(m), (list) => list[m])}
          </td>
        ))}
        <td className={cn(CELL, "text-n-ink-2", className)}>
          <span>{mean > 0 ? fmt.brl(mean) : "–"}</span>
        </td>
        <td className={cn(CELL, TOTAL, EDGE_RIGHT, "font-semibold", className)}>
          {cell(sum(values), wholeYear, sum)}
        </td>
      </>
    );
  };

  const header = (g: Group, level: "top" | "macro") => {
    // Só com tudo à mostra o link do grupo dispensa a lista de categorias.
    const visible = g.rows.filter((r) => !hidden.has(r.key));
    const everything = level === "top" && visible.length === g.rows.length;
    const line = cn("border-t font-semibold", level === "top" && "bg-n-sunk");
    return (
      <tr key={g.key}>
        <th scope="rowgroup" className={cn(NAME, EDGE_LEFT, line, "py-2")}>
          <span className="flex w-[6.875rem] items-center gap-1.5 sm:w-44 sm:gap-2 lg:w-56">
            {g.color && <Dot color={g.color} />}
            <span className="line-clamp-2 leading-tight" title={g.name}>
              {g.name}
            </span>
          </span>
        </th>
        {cells(g.values, g.kind, everything ? undefined : visible.map((r) => r.id), { className: line })}
      </tr>
    );
  };

  const line = (r: ReportRow) => {
    const off = hidden.has(r.key);
    return (
      <tr key={r.key} className={cn(off && "[&>td>*]:opacity-35")}>
        <th scope="row" className={cn(NAME, EDGE_LEFT, "font-normal")}>
          <span className="flex w-[6.875rem] items-start sm:w-44 lg:w-56">
            {/* O respiro fica por fora: dentro, a terceira linha apareceria nele. */}
            <span className="min-w-0 flex-1 py-2">
              <span
                className={cn("line-clamp-2 break-words leading-tight", off && "text-n-ink-3 line-through")}
                title={r.name}
              >
                {r.name}
              </span>
            </span>
            <EyeToggle
              name={r.name}
              hidden={off}
              onToggle={() => viewStore.set((v) => ({ ...v, hidden: toggled(v.hidden, r.key) }))}
              className="-mr-1.5 h-9 w-7 sm:w-9"
            />
          </span>
        </th>
        {cells(r.values, r.kind, [r.id], { off })}
      </tr>
    );
  };

  const net = income.values.map((v, m) => v - (expenses.values[m] ?? 0));
  const outside = [...income.rows, ...expenses.rows].filter((r) => hidden.has(r.key)).map((r) => r.id);
  const netCell = (value: number, period: Period) => (
    <StatementLink
      to={{ period, categories: outside, mode: "exclude" }}
      className={value < 0 ? "text-n-bad" : "text-n-good"}
    >
      {fmt.brl(value)}
    </StatementLink>
  );

  return (
    <div ref={showLatest} className="overflow-x-auto overscroll-x-contain [scrollbar-width:thin]">
      <table className="w-full border-separate border-spacing-0 text-[13px] sm:text-[14px]">
        <thead>
          <tr className="text-[12.5px] sm:text-[13px]">
            <SortHead label="Categoria" name="name" sort={sort} className={cn(NAME, EDGE_LEFT)} />
            {Array.from({ length: months }, (_, m) => (
              <SortHead
                key={m}
                label={monthName(m + 1).slice(0, 3)}
                title={capitalize(monthName(m + 1))}
                name={m}
                sort={sort}
              />
            ))}
            <SortHead label="Média" name="average" sort={sort} />
            <SortHead label="Total" name="total" sort={sort} className={cn(TOTAL, EDGE_RIGHT)} />
          </tr>
        </thead>
        {income.rows.length > 0 && (
          <tbody>
            {header(income, "top")}
            {income.rows.map(line)}
          </tbody>
        )}
        {expenses.rows.length > 0 && (
          <tbody>
            {header(expenses, "top")}
            {!view.byMacro && expenses.rows.map(line)}
          </tbody>
        )}
        {view.byMacro &&
          macros.map((g) => (
            <tbody key={g.key}>
              {header(g, "macro")}
              {g.rows.map(line)}
            </tbody>
          ))}
        <tbody className="font-semibold">
          <tr>
            <th scope="row" className={cn(NAME, EDGE_LEFT, "border-t bg-n-sunk py-3")}>
              Sobrou
            </th>
            {net.map((v, m) => (
              <td key={m} className={cn(CELL, "border-t bg-n-sunk py-3")}>
                {netCell(v, monthOf(m))}
              </td>
            ))}
            <td className={cn(CELL, "border-t bg-n-sunk py-3 text-n-ink-2")}>{fmt.brl(average(net, elapsed))}</td>
            <td className={cn(CELL, TOTAL, EDGE_RIGHT, "border-t bg-n-sunk py-3")}>{netCell(sum(net), wholeYear)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Título de coluna que ordena; tocar de novo inverte. */
function SortHead({
  label,
  title,
  name,
  sort,
  className,
}: {
  label: string;
  title?: string;
  name: SortKey;
  sort: Sort;
  className?: string;
}) {
  const active = sort.key === name;
  const Arrow = sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
      className={cn("px-2 py-0 font-medium sm:px-3", className)}
    >
      <button
        type="button"
        title={`Ordenar por ${title ?? label}`}
        onClick={() => viewStore.set((v) => ({ ...v, sort: nextSort(v.sort, name) }))}
        className={cn(
          "flex h-12 w-full items-center gap-1 transition hover:text-n-ink",
          name === "name" ? "justify-start" : "justify-end",
          active ? "font-semibold text-n-ink" : "text-n-ink-2",
        )}
      >
        {label}
        {active && <Arrow className="size-3.5" strokeWidth={2.5} />}
      </button>
    </th>
  );
}
