"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ClipboardPaste, Eye, EyeOff, Plus } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useBillCells } from "../_data/queries";
import {
  isOpen,
  monthsOfYear,
  sortRows,
  withoutBills,
  yearGrid,
  type Bill,
  type Cell,
  type GridRow,
  type GridSort,
  type YearGrid,
} from "../_lib/bills";
import { capitalize, monthName, periodOf, type Period } from "../_lib/periods";
import { useBillSheets, statusText } from "../_ui/bill-sheets";
import { Dot } from "../_ui/category";
import { BigMoney, Button, Card, Empty, Gate, IconButton, Money, Skeleton, useFormat } from "../_ui/kit";
import { MatchBanner } from "../_ui/match-banner";
import { PeriodNav } from "../_ui/page";
import { PasteBillsSheet } from "../_ui/paste-bills";
import { useSheet } from "../_ui/sheet";

const DEBIT = "var(--n-m6)";
const CARD = "var(--n-m4)";

export function YearView() {
  const [year, setYear] = useState<Period>(() => periodOf(todayInAppTz(), "year"));
  const months = useMemo(() => monthsOfYear(year.year), [year.year]);
  const { bills, txs, today, view } = useBillCells(months);
  const sheets = useBillSheets(today);
  const paste = useSheet();
  const grid = useMemo(
    () => view && yearGrid(view.data, year.year, txs.txs, today),
    [view, year.year, txs.txs, today],
  );
  // Só um "e se": vive na tela e se desfaz ao sair dela, sem mexer nas contas.
  const [off, setOff] = useState<ReadonlySet<number>>(() => new Set());
  const [sort, setSort] = useState<GridSort | null>(null);
  const sums = useMemo(() => grid && withoutBills(grid, off), [grid, off]);
  const toggleOff = (id: number) =>
    setOff((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const month = today.slice(0, 4) === String(year.year) ? today.slice(0, 7) : `${year.year}-01`;
  const isEmpty = view && view.data.bills.length === 0;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2 lg:mb-4">
        <PeriodNav period={year} onChange={setYear} units={["year"]} className="w-full sm:w-64" />
        {!isEmpty && (
          <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
            <Button tone="soft" className="flex-1 bg-n-card sm:flex-none" onClick={() => paste.show(true)}>
              <ClipboardPaste className="size-4" /> Colar do Sheets
            </Button>
            <Button className="flex-1 sm:flex-none" onClick={() => sheets.newBill(month)}>
              <Plus className="size-4" /> Conta
            </Button>
          </div>
        )}
      </div>
      <Gate on={[bills, txs]} fallback={<Skeleton className="h-[36rem]" />}>
        {isEmpty ? (
          <Card className="mx-auto max-w-xl">
            <Empty
              title="Todas as contas do ano em um lugar"
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button tone="accent" onClick={() => paste.show(true)}>
                    <ClipboardPaste className="size-4" /> Colar do Sheets
                  </Button>
                  <Button tone="soft" onClick={() => sheets.newBill(month)}>
                    <Plus className="size-4" /> Adicionar conta
                  </Button>
                </div>
              }
            >
              Copie sua planilha de projeção e cole aqui, ou adicione as contas e entradas uma a uma. O app
              avisa no dia e marca como paga quando o lançamento chega.
            </Empty>
          </Card>
        ) : (
          view &&
          grid &&
          sums && (
            <div className="space-y-3 lg:space-y-4">
              <MatchBanner cells={view.cells} txs={txs.txs} linked={view.linked} today={today} />
              <Summary grid={sums} full={grid} month={month} />
              <GridCard
                key={year.year}
                grid={grid}
                sums={sums}
                off={off}
                onToggleOff={toggleOff}
                onShowAll={() => setOff(new Set())}
                sort={sort}
                onSort={setSort}
                today={today}
                onCell={sheets.openCell}
                onBill={sheets.openBill}
                onNewIncome={() => sheets.newBill(month, "in")}
              />
            </div>
          )
        )}
      </Gate>
      {sheets.node}
      {paste.key > 0 && (
        <PasteBillsSheet
          key={paste.key}
          open={paste.open}
          onClose={paste.close}
          year={year.year}
          existing={view?.data.bills ?? []}
        />
      )}
    </>
  );
}

/** `full` é a grade com todas as linhas, para dizer quanto as ocultas mudam. */
function Summary({ grid, full, month }: { grid: YearGrid; full: YearGrid; month: string }) {
  const at = grid.months.indexOf(month);
  const open = grid.out.flatMap((r) => r.cells.filter((c) => c.month === month && isOpen(c)));
  const name = monthName(at + 1);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      <Tile
        label={`Contas de ${name}`}
        value={grid.totals[at].out}
        note={<Change now={grid.totals[at].out} before={full.totals[at].out} />}
      />
      <Tile
        label={`Falta pagar em ${name}`}
        value={open.reduce((s, c) => s + c.value, 0)}
        note={open.length === 0 ? "tudo em dia" : `${open.length} ${open.length === 1 ? "conta" : "contas"}`}
      />
      <Tile
        label="Contas no ano"
        value={grid.year.out}
        note={<Change now={grid.year.out} before={full.year.out} />}
      />
      <Tile
        label="Sobra das entradas no ano"
        value={grid.year.net}
        note={<Change now={grid.year.net} before={full.year.net} />}
      />
    </div>
  );
}

function Change({ now, before }: { now: number; before: number }) {
  // Centavos: a soma sem uma linha pode diferir da outra só no arredondamento.
  const cents = Math.round((now - before) * 100);
  if (cents === 0) return null;
  return (
    <>
      <Money value={Math.abs(cents) / 100} /> a {cents < 0 ? "menos" : "mais"}
    </>
  );
}

function Tile({ label, value, note }: { label: string; value: number; note?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-[26px] bg-n-card p-4 lg:p-5">
      <p className="text-[13px] leading-snug text-n-ink-2 lg:text-[14px]">{label}</p>
      <BigMoney value={value} className="mt-1 block truncate text-[21px] lg:text-[26px]" />
      {note && <p className="text-[13px] text-n-ink-2">{note}</p>}
    </div>
  );
}

/* ── Grade ──────────────────────────────────────────────────────────────── */

// A margem fica na própria coluna: no contêiner, os meses rolados apareceriam atrás dela.
const FIRST =
  "sticky left-0 z-10 w-[10.25rem] min-w-[10.25rem] bg-n-card pl-5 text-left lg:w-[16rem] lg:min-w-[16rem]";

function GridCard({
  grid,
  sums,
  off,
  onToggleOff,
  onShowAll,
  sort,
  onSort,
  today,
  onCell,
  onBill,
  onNewIncome,
}: {
  grid: YearGrid;
  /** A mesma grade sem as linhas ocultas, de onde saem os totais. */
  sums: YearGrid;
  off: ReadonlySet<number>;
  onToggleOff: (id: number) => void;
  onShowAll: () => void;
  sort: GridSort | null;
  onSort: (sort: GridSort | null) => void;
  today: string;
  onCell: (c: Cell) => void;
  onBill: (b: Bill) => void;
  onNewIncome: () => void;
}) {
  const { whole } = useFormat();
  const offHere = [...grid.out, ...grid.in].filter((r) => off.has(r.bill.id)).length;
  const now = grid.months.indexOf(today.slice(0, 7));
  const scroller = useRef<HTMLDivElement>(null);

  // Abre no mês corrente, com o anterior à vista.
  useEffect(() => {
    const box = scroller.current;
    const head = box?.querySelector<HTMLElement>(`[data-month="${Math.max(0, now - 1)}"]`);
    const first = box?.querySelector<HTMLElement>("[data-first]");
    if (box && head && first) box.scrollLeft = head.offsetLeft - first.offsetWidth;
  }, [now]);

  // Do maior para o menor, depois o contrário, depois a ordem de sempre.
  const cycle = (by: GridSort["by"]) =>
    onSort(sort?.by !== by ? { by, dir: "desc" } : sort.dir === "desc" ? { by, dir: "asc" } : null);
  const SortIcon = !sort ? ArrowUpDown : sort.dir === "desc" ? ArrowDown : ArrowUp;
  const sortable = (by: GridSort["by"], label: React.ReactNode) => (
    <button
      type="button"
      title="Ordenar por esta coluna"
      onClick={() => cycle(by)}
      className={cn("relative h-10 whitespace-nowrap hover:text-n-ink", sort?.by === by && "font-semibold text-n-ink")}
    >
      {/* Fora do fluxo, para a coluna não mudar de largura. */}
      {sort?.by === by && <SortIcon aria-hidden className="absolute right-full top-1/2 mr-0.5 size-3 -translate-y-1/2" />}
      {label}
    </button>
  );
  const ariaSort = (by: GridSort["by"]) =>
    sort?.by !== by ? undefined : sort.dir === "desc" ? "descending" : "ascending";

  const total = (label: string, pick: (t: YearGrid["year"]) => number, strong?: boolean) => (
    <tr className={strong ? "font-semibold" : undefined}>
      <th scope="row" className={cn(FIRST, "h-10 pr-2 text-[14px]", strong ? "font-semibold" : "font-normal text-n-ink-2")}>
        {label}
      </th>
      {sums.totals.map((t, i) => (
        <td
          key={grid.months[i]}
          className={cn("whitespace-nowrap px-2 text-right text-[14px]", pick(t) < 0 && "text-n-bad", i === now && "bg-n-accent-soft/60")}
        >
          {whole(pick(t))}
        </td>
      ))}
      <td className={cn("whitespace-nowrap px-3 text-right text-[14px]", pick(sums.year) < 0 && "text-n-bad")}>
        {whole(pick(sums.year))}
      </td>
    </tr>
  );

  const rows = (list: GridRow[]) =>
    sortRows(list, sort).map(({ bill, cells, total: sum }) => {
      const isOff = off.has(bill.id);
      // Não no <tr>: a primeira coluna ficaria transparente sobre os meses rolados.
      const faded = isOff && "line-through opacity-40";
      return (
        <tr key={bill.id}>
          <th scope="row" className={cn(FIRST, "py-0 pr-0 font-medium")}>
            {/* Largura fixa: sem ela um nome longo alarga a coluna em vez de ser cortado. */}
            <div className="flex w-[9rem] items-center lg:w-[14.75rem]">
              <button
                type="button"
                onClick={() => onBill(bill)}
                className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl pr-1 text-left text-[14px] hover:bg-n-sunk"
              >
                {bill.direction === "out" && (
                  <Dot color={bill.payment === "card" ? CARD : DEBIT} className={cn("size-2", isOff && "opacity-40")} />
                )}
                <span className={cn("min-w-0 truncate", faded)}>{bill.name}</span>
              </button>
              <IconButton
                label={isOff ? `Mostrar ${bill.name}` : `Ocultar ${bill.name} e ver as somas sem ela`}
                onClick={() => onToggleOff(bill.id)}
                className={cn("w-8 rounded-xl bg-transparent", !isOff && "text-n-ink-3 hover:text-n-ink")}
              >
                {isOff ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </IconButton>
            </div>
          </th>
          {cells.map((c, i) => (
            <td key={c.month} className={cn("p-0.5", i === now && "bg-n-accent-soft/60")}>
              <GridCell cell={c} text={whole(c.value)} className={faded} onClick={() => onCell(c)} />
            </td>
          ))}
          <td className="whitespace-nowrap px-3 text-right text-[14px] text-n-ink-2">
            <span className={cn(faded)}>{whole(sum)}</span>
          </td>
        </tr>
      );
    });

  const group = (label: string, action?: React.ReactNode) => (
    <tr>
      <th scope="colgroup" className={cn(FIRST, "h-11 pt-3 text-[13px] font-semibold text-n-ink-2")}>
        {label}
      </th>
      <td colSpan={13} className="pt-3">
        {action}
      </td>
    </tr>
  );

  return (
    <Card className="overflow-hidden px-0 pb-4 pt-3">
      <div ref={scroller} className="n-scroll-x relative overflow-x-auto pr-4 lg:pr-5">
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              <th data-first className={cn(FIRST, "h-10")}>
                <span className="sr-only">Conta</span>
                <button
                  type="button"
                  onClick={() => cycle(sort?.by ?? "year")}
                  className={cn(
                    "flex h-10 max-w-full items-center gap-1.5 whitespace-nowrap text-[13px] hover:text-n-ink",
                    sort ? "font-semibold text-n-ink" : "font-medium text-n-ink-2",
                  )}
                >
                  <SortIcon aria-hidden className="size-3.5 shrink-0" />
                  <span className="truncate">{sortLabel(sort)}</span>
                </button>
              </th>
              {grid.months.map((m, i) => (
                <th
                  key={m}
                  scope="col"
                  data-month={i}
                  aria-sort={ariaSort(i)}
                  className={cn(
                    "min-w-[4.6rem] px-2 text-right text-[13px] font-medium text-n-ink-2",
                    i === now && "rounded-t-2xl bg-n-accent-soft/60 font-semibold text-n-accent-ink",
                  )}
                >
                  {sortable(
                    i,
                    <>
                      <span className="lg:hidden">{monthName(i + 1).slice(0, 3)}</span>
                      <span className="hidden lg:inline">{capitalize(monthName(i + 1))}</span>
                    </>,
                  )}
                </th>
              ))}
              <th
                scope="col"
                aria-sort={ariaSort("year")}
                className="min-w-[5rem] px-3 text-right text-[13px] font-medium text-n-ink-2"
              >
                {sortable("year", "Ano")}
              </th>
            </tr>
          </thead>
          <tbody>
            {group(
              "Contas",
              offHere > 0 && (
                <p className="sticky left-[10.75rem] inline-flex items-center gap-2 whitespace-nowrap text-[13px] text-n-ink-2 lg:left-[16.5rem]">
                  {offHere} {offHere === 1 ? "oculta" : "ocultas"}
                  <button type="button" className="h-8 font-medium text-n-accent-ink" onClick={onShowAll}>
                    Mostrar {offHere === 1 ? "de novo" : "todas"}
                  </button>
                </p>
              ),
            )}
            {rows(grid.out)}
            {total("Total do mês", (t) => t.out, true)}
            {total("No débito", (t) => t.debit)}
            {total("No cartão", (t) => t.card)}
            {group("Entradas")}
            {rows(grid.in)}
            {grid.in.length === 0 && (
              <tr>
                <td className={cn(FIRST, "py-0 pr-0")}>
                  <Button tone="soft" size="sm" onClick={onNewIncome}>
                    <Plus className="size-4" /> Entrada
                  </Button>
                </td>
              </tr>
            )}
            {grid.in.length > 0 && total("Total de entradas", (t) => t.in, true)}
            {grid.in.length > 0 && total("Sobra", (t) => t.net, true)}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 px-5 text-[13px] text-n-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <Dot color={DEBIT} className="size-2" /> débito
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Dot color={CARD} className="size-2" /> cartão
        </span>
        <Swatch className="bg-n-mint">paga</Swatch>
        <Swatch className="bg-n-peach">sem pagamento</Swatch>
        <span>
          <span aria-hidden>---</span> pulada
        </span>
        {grid.in.length > 0 && (
          <button type="button" className="font-medium text-n-accent-ink" onClick={onNewIncome}>
            + Entrada
          </button>
        )}
      </div>
    </Card>
  );
}

function sortLabel(sort: GridSort | null) {
  if (!sort) return "Ordenar por valor";
  const where = sort.by === "year" ? "no ano" : `em ${monthName(sort.by + 1).slice(0, 3)}`;
  return `${sort.dir === "desc" ? "Maior" : "Menor"} ${where}`;
}

function Swatch({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("size-3 rounded", className)} /> {children}
    </span>
  );
}

function GridCell({
  cell,
  text,
  className,
  onClick,
}: {
  cell: Cell;
  text: string;
  className?: string | false;
  onClick: () => void;
}) {
  const { status, bill, month } = cell;
  const blank = status === "none";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${bill.name}, ${monthName(Number(month.slice(5)))}: ${statusText(cell)}`}
      className={cn(
        "block h-10 w-full whitespace-nowrap rounded-xl px-1.5 text-right text-[14px] transition active:scale-95",
        status === "paid" && "bg-n-mint font-medium",
        status === "late" && "bg-n-peach font-medium",
        status === "today" && "bg-n-sky font-semibold",
        status === "due" && "hover:bg-n-sunk",
        (status === "skipped" || status === "settled" || blank) && "text-[12px] text-n-ink-2 hover:bg-n-sunk",
        className,
      )}
    >
      {status === "skipped" ? "---" : status === "settled" ? "Quitado" : blank ? "" : text}
    </button>
  );
}
