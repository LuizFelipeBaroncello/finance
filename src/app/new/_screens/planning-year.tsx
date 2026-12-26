"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ClipboardPaste, Plus } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useBillCells } from "../_data/queries";
import { isOpen, monthsOfYear, yearGrid, type Bill, type Cell, type YearGrid } from "../_lib/bills";
import { capitalize, monthName, periodOf, type Period } from "../_lib/periods";
import { useBillSheets, statusText } from "../_ui/bill-sheets";
import { Dot } from "../_ui/category";
import { BigMoney, Button, Card, Empty, Gate, Skeleton, useFormat } from "../_ui/kit";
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
          grid && (
            <div className="space-y-3 lg:space-y-4">
              <MatchBanner cells={view.cells} txs={txs.txs} linked={view.linked} today={today} />
              <Summary grid={grid} month={month} />
              <GridCard
                key={year.year}
                grid={grid}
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

function Summary({ grid, month }: { grid: YearGrid; month: string }) {
  const at = grid.months.indexOf(month);
  const open = grid.out.flatMap((r) => r.cells.filter((c) => c.month === month && isOpen(c)));
  const name = monthName(at + 1);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      <Tile label={`Contas de ${name}`} value={grid.totals[at].out} />
      <Tile
        label={`Falta pagar em ${name}`}
        value={open.reduce((s, c) => s + c.value, 0)}
        note={open.length === 0 ? "tudo em dia" : `${open.length} ${open.length === 1 ? "conta" : "contas"}`}
      />
      <Tile label="Contas no ano" value={grid.year.out} />
      <Tile label="Sobra das entradas no ano" value={grid.year.net} />
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="min-w-0 rounded-[26px] bg-n-card p-4 lg:p-5">
      <p className="text-[13px] leading-snug text-n-ink-2 lg:text-[14px]">{label}</p>
      <BigMoney value={value} className="mt-1 block truncate text-[21px] lg:text-[26px]" />
      {note && <p className="text-[13px] text-n-ink-2">{note}</p>}
    </div>
  );
}

/* ── Grade ──────────────────────────────────────────────────────────────── */

const whole = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

// A margem fica na própria coluna: no contêiner, os meses rolados apareceriam atrás dela.
const FIRST =
  "sticky left-0 z-10 w-[9.25rem] min-w-[9.25rem] bg-n-card pl-5 text-left lg:w-[14rem] lg:min-w-[14rem]";

function GridCard({
  grid,
  today,
  onCell,
  onBill,
  onNewIncome,
}: {
  grid: YearGrid;
  today: string;
  onCell: (c: Cell) => void;
  onBill: (b: Bill) => void;
  onNewIncome: () => void;
}) {
  const fmt = useFormat();
  const short = (v: number) => (fmt.hidden ? "••" : whole.format(v).replace("-", "−"));
  const now = grid.months.indexOf(today.slice(0, 7));
  const scroller = useRef<HTMLDivElement>(null);

  // Abre no mês corrente, com o anterior à vista.
  useEffect(() => {
    const box = scroller.current;
    const head = box?.querySelector<HTMLElement>(`[data-month="${Math.max(0, now - 1)}"]`);
    const first = box?.querySelector<HTMLElement>("[data-first]");
    if (box && head && first) box.scrollLeft = head.offsetLeft - first.offsetWidth;
  }, [now]);

  const total = (label: string, pick: (t: YearGrid["year"]) => number, strong?: boolean) => (
    <tr className={strong ? "font-semibold" : undefined}>
      <th scope="row" className={cn(FIRST, "h-10 pr-2 text-[14px]", strong ? "font-semibold" : "font-normal text-n-ink-2")}>
        {label}
      </th>
      {grid.totals.map((t, i) => (
        <td
          key={grid.months[i]}
          className={cn("px-2 text-right text-[14px]", pick(t) < 0 && "text-n-bad", i === now && "bg-n-accent-soft/60")}
        >
          {short(pick(t))}
        </td>
      ))}
      <td className={cn("px-3 text-right text-[14px]", pick(grid.year) < 0 && "text-n-bad")}>{short(pick(grid.year))}</td>
    </tr>
  );

  const rows = (list: YearGrid["out"]) =>
    list.map(({ bill, cells, total: sum }) => (
      <tr key={bill.id}>
        <th scope="row" className={cn(FIRST, "py-0 pr-0 font-medium")}>
          <button
            type="button"
            onClick={() => onBill(bill)}
            className="flex h-11 w-full min-w-0 items-center gap-2 rounded-xl pr-2 text-left text-[14px] hover:bg-n-sunk"
          >
            {bill.direction === "out" && (
              <Dot color={bill.payment === "card" ? CARD : DEBIT} className="size-2" />
            )}
            <span className="min-w-0 truncate">{bill.name}</span>
          </button>
        </th>
        {cells.map((c, i) => (
          <td key={c.month} className={cn("p-0.5", i === now && "bg-n-accent-soft/60")}>
            <GridCell cell={c} text={short(c.value)} onClick={() => onCell(c)} />
          </td>
        ))}
        <td className="px-3 text-right text-[14px] text-n-ink-2">{short(sum)}</td>
      </tr>
    ));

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
              </th>
              {grid.months.map((m, i) => (
                <th
                  key={m}
                  scope="col"
                  data-month={i}
                  className={cn(
                    "min-w-[4.6rem] px-2 text-right text-[13px] font-medium text-n-ink-2",
                    i === now && "rounded-t-2xl bg-n-accent-soft/60 font-semibold text-n-accent-ink",
                  )}
                >
                  <span className="lg:hidden">{monthName(i + 1).slice(0, 3)}</span>
                  <span className="hidden lg:inline">{capitalize(monthName(i + 1))}</span>
                </th>
              ))}
              <th scope="col" className="min-w-[5rem] px-3 text-right text-[13px] font-medium text-n-ink-2">
                Ano
              </th>
            </tr>
          </thead>
          <tbody>
            {group("Contas")}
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

function Swatch({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("size-3 rounded", className)} /> {children}
    </span>
  );
}

function GridCell({ cell, text, onClick }: { cell: Cell; text: string; onClick: () => void }) {
  const { status, bill, month } = cell;
  const blank = status === "none";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${bill.name}, ${monthName(Number(month.slice(5)))}: ${statusText(cell)}`}
      className={cn(
        "block h-10 w-full rounded-xl px-1.5 text-right text-[14px] transition active:scale-95",
        status === "paid" && "bg-n-mint font-medium",
        status === "late" && "bg-n-peach font-medium",
        status === "today" && "bg-n-sky font-semibold",
        status === "due" && "hover:bg-n-sunk",
        (status === "skipped" || status === "settled" || blank) && "text-[12px] text-n-ink-2 hover:bg-n-sunk",
      )}
    >
      {status === "skipped" ? "---" : status === "settled" ? "Quitado" : blank ? "" : text}
    </button>
  );
}
