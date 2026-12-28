import { lastDayOfMonth } from "@/lib/dates";
import { normalizeText } from "@/lib/transactions/rules";
import { addDays, daysBetween } from "./periods";
import type { Tx } from "./types";

export type Direction = "out" | "in";
export type Payment = "debit" | "card";

export type Bill = {
  id: number;
  direction: Direction;
  name: string;
  amount: number;
  dueDay: number;
  payment: Payment;
  /** Meses do ano (1 a 12) em que acontece; vazio é todo mês. */
  months: number[];
  /** Primeiro e último mês, YYYY-MM. */
  start: string;
  end: string | null;
  categoryId: number | null;
  matchText: string;
  notify: boolean;
  /** Custo fixo: o pagamento não desconta do uso livre. */
  fixed: boolean;
  /** Conta da casa: entra na divisão com quem mora junto. */
  house: boolean;
};

/** O que é próprio de um mês. */
export type BillMonth = {
  billId: number;
  /** YYYY-MM */
  month: string;
  amount: number | null;
  skipped: boolean;
  paid: boolean;
  txId: number | null;
};

/**
 * none: não acontece neste mês. settled: já terminou ("Quitado"). late: o dia
 * passou e nada foi vinculado nem marcado como pago.
 */
export type CellStatus = "none" | "settled" | "skipped" | "paid" | "late" | "today" | "due";

export type Cell = {
  bill: Bill;
  month: string;
  status: CellStatus;
  dueDate: string;
  /** Valor previsto; 0 quando não acontece. */
  expected: number;
  /** O que vale nas somas: o pago de verdade ou, até lá, o previsto. */
  value: number;
  tx: Tx | null;
  own: BillMonth | null;
};

export const cellKey = (billId: number, month: string) => `${billId}:${month}`;
export const isOpen = (c: Cell) => c.status === "late" || c.status === "today" || c.status === "due";
export const happens = (c: Cell) => isOpen(c) || c.status === "paid";

/**
 * Desde quando o uso livre desconta tudo que não for conta marcada como fixa.
 * Antes disso ele conta só as macros e categorias escolhidas no plano.
 */
export const FIXED_SINCE = "2027-01-01";

/** Conta planejada que não é fixa: quem paga é o uso livre. */
export const comesFromFree = (c: Cell) =>
  c.bill.direction === "out" && !c.bill.fixed && c.month >= FIXED_SINCE.slice(0, 7);

export const monthsOfYear = (year: number) =>
  Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);

/** Dia 31 em mês curto vence no último dia. */
export function dueDateOf(bill: Pick<Bill, "dueDay">, month: string) {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(Math.min(bill.dueDay, lastDayOfMonth(y, m))).padStart(2, "0")}`;
}

export type BillData = { bills: Bill[]; months: Map<string, BillMonth> };

export function cellOf(
  bill: Bill,
  month: string,
  own: BillMonth | null,
  txById: Map<number, Tx>,
  today: string,
): Cell {
  const dueDate = dueDateOf(bill, month);
  const base = { bill, month, dueDate, own, tx: null, expected: 0, value: 0 };
  if (own?.skipped) return { ...base, status: "skipped" };

  // Um valor próprio cria a conta mesmo num mês em que ela não aconteceria.
  const isExtra = own !== null && (own.amount !== null || own.paid || own.txId !== null);
  if (!isExtra) {
    if (month < bill.start) return { ...base, status: "none" };
    if (bill.end && month > bill.end) return { ...base, status: "settled" };
    if (bill.months.length > 0 && !bill.months.includes(Number(month.slice(5)))) {
      return { ...base, status: "none" };
    }
  }

  const expected = own?.amount ?? bill.amount;
  const tx = own?.txId != null ? (txById.get(own.txId) ?? null) : null;
  if (tx || own?.paid || own?.txId != null) {
    return { ...base, status: "paid", expected, value: tx?.amount ?? expected, tx };
  }
  const status = dueDate === today ? "today" : dueDate < today ? "late" : "due";
  return { ...base, status, expected, value: expected };
}

export function cellsOf(data: BillData, months: string[], txs: Tx[], today: string): Map<number, Cell[]> {
  const txById = new Map(txs.map((t) => [t.id, t]));
  return new Map(
    data.bills.map((b) => [
      b.id,
      months.map((m) => cellOf(b, m, data.months.get(cellKey(b.id, m)) ?? null, txById, today)),
    ]),
  );
}

export type MonthTotals = { in: number; out: number; card: number; debit: number; net: number };

export function totalsOf(cells: Cell[]): MonthTotals {
  const t = { in: 0, card: 0, debit: 0 };
  for (const c of cells) {
    if (c.bill.direction === "in") t.in += c.value;
    else t[c.bill.payment] += c.value;
  }
  const out = t.card + t.debit;
  return { ...t, out, net: t.in - out };
}

export type GridRow = { bill: Bill; cells: Cell[]; total: number };

export type YearGrid = {
  months: string[];
  out: GridRow[];
  in: GridRow[];
  totals: MonthTotals[];
  year: MonthTotals;
};

/** Em quantos meses a conta existe; um mês pulado conta, para a linha não mudar de lugar. */
const activeMonths = (cells: Cell[]) => cells.filter((c) => c.status !== "none" && c.status !== "settled").length;

export function yearGrid(data: BillData, year: number, txs: Tx[], today: string): YearGrid {
  const months = monthsOfYear(year);
  const rows = [...cellsOf(data, months, txs, today)]
    .map(([, cells]) => ({
      bill: cells[0].bill,
      cells,
      total: cells.reduce((s, c) => s + c.value, 0),
    }))
    // Conta que não existe neste ano não ocupa linha.
    .filter((r) => activeMonths(r.cells) > 0)
    // As de todo mês primeiro e as de poucos meses no fim; no empate, fica a ordem do vencimento.
    .sort((a, b) => activeMonths(b.cells) - activeMonths(a.cells));
  return gridOf(months, rows);
}

const gridOf = (months: string[], rows: GridRow[]): YearGrid => ({
  months,
  out: rows.filter((r) => r.bill.direction === "out"),
  in: rows.filter((r) => r.bill.direction === "in"),
  totals: months.map((_, i) => totalsOf(rows.map((r) => r.cells[i]))),
  year: totalsOf(rows.flatMap((r) => r.cells)),
});

/** A grade e as somas como seriam se estas contas não existissem. */
export function withoutBills(grid: YearGrid, ids: ReadonlySet<number>): YearGrid {
  return gridOf(grid.months, [...grid.out, ...grid.in].filter((r) => !ids.has(r.bill.id)));
}

/** `by` é a coluna: a posição do mês ou o total do ano. */
export type GridSort = { by: number | "year"; dir: "desc" | "asc" };

/** Quem não acontece na coluna fica no fim nos dois sentidos; no empate, vale a ordem da grade. */
export function sortRows(rows: GridRow[], sort: GridSort | null): GridRow[] {
  if (!sort) return rows;
  const { by, dir } = sort;
  const at = (r: GridRow) => (by === "year" ? r.cells : [r.cells[by]]);
  const value = (r: GridRow) => at(r).reduce((s, c) => s + c.value, 0);
  const blank = (r: GridRow) => Number(!at(r).some(happens));
  return [...rows].sort(
    (a, b) => blank(a) - blank(b) || (dir === "desc" ? value(b) - value(a) : value(a) - value(b)),
  );
}

/* ── Vínculo com o extrato ──────────────────────────────────────────────── */

const GENERIC = new Set(["conta", "parcela", "taxa", "seguro", "salario", "imposto", "mensalidade", "para", "carro"]);

/** Quantos dias o pagamento pode fugir do vencimento quando cai em outro mês. */
const NEARBY = 7;
const STRONG = 3;
const WEAK = 1.5;

export function matchScore(cell: Cell, tx: Tx): number {
  const { bill, dueDate, expected } = cell;
  const incoming = tx.type === "credit" || (tx.type === "transfer" && tx.signed > 0);
  if (incoming !== (bill.direction === "in")) return 0;
  if (tx.date.slice(0, 7) !== cell.month && Math.abs(daysBetween(dueDate, tx.date)) > NEARBY) return 0;

  const description = normalizeText(tx.description);
  const text = normalizeText(bill.matchText);
  const words = normalizeText(bill.name)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !GENERIC.has(w) && !/^\d+$/.test(w));
  let score = 0;
  if (text && description.includes(text)) score += 3;
  else if (words.length > 0 && words.every((w) => description.includes(w))) score += 2;
  // Dinheiro entre contas próprias só vale quando a descrição confirma.
  if (tx.type === "transfer" && score === 0) return 0;

  if (bill.categoryId !== null && tx.categoryIds.includes(bill.categoryId)) score += 1.5;
  if (expected > 0) {
    const off = Math.abs(tx.amount - expected) / expected;
    if (off <= 0.02) score += 1.5;
    else if (off <= 0.15) score += 1;
    else if (off > 1) score -= 1;
  }
  return score;
}

export type Match = { cell: Cell; tx: Tx; score: number };

/** Transações que podem ser o pagamento desta conta, da mais provável à menos. */
export function candidatesFor(cell: Cell, txs: Tx[], linked: Set<number>, today: string): Match[] {
  return txs
    .filter((t) => t.date <= today && !linked.has(t.id))
    .map((tx) => ({ cell, tx, score: matchScore(cell, tx) }))
    .filter((m) => m.score >= WEAK)
    .sort(byLikelihood);
}

const byLikelihood = (a: Match, b: Match) =>
  b.score - a.score ||
  Math.abs(daysBetween(a.cell.dueDate, a.tx.date)) - Math.abs(daysBetween(b.cell.dueDate, b.tx.date));

/** Pares seguros para vincular de uma vez. */
export const autoMatches = (cells: Cell[], txs: Tx[], linked: Set<number>, today: string) =>
  pairUp(cells.filter(isOpen), txs, linked, today);

/** Cada transação paga uma conta só. */
function pairUp(cells: Cell[], txs: Tx[], linked: Set<number>, today: string): Match[] {
  const pairs = cells
    .filter((c) => addDays(c.dueDate, -NEARBY * 4) <= today)
    .flatMap((c) => candidatesFor(c, txs, linked, today))
    .filter((m) => m.score >= STRONG)
    .sort(byLikelihood);
  const usedTx = new Set<number>();
  const usedCell = new Set<string>();
  return pairs.filter((m) => {
    const key = cellKey(m.cell.bill.id, m.cell.month);
    if (usedTx.has(m.tx.id) || usedCell.has(key)) return false;
    usedTx.add(m.tx.id);
    usedCell.add(key);
    return true;
  });
}

export function linkedIds(data: BillData) {
  return new Set([...data.months.values()].flatMap((m) => (m.txId === null ? [] : [m.txId])));
}

/**
 * Transações que são custo fixo: as vinculadas a uma conta fixa e as que batem com
 * segurança com uma ainda sem vínculo, para o uso livre não cair até alguém confirmar.
 */
export function fixedTxIds(data: BillData, cells: Cell[], txs: Tx[], today: string): Set<number> {
  const fixed = new Set(data.bills.filter((b) => b.fixed).map((b) => b.id));
  const linked = [...data.months.values()].flatMap((m) => (m.txId !== null && fixed.has(m.billId) ? [m.txId] : []));
  // As não fixas também disputam os pares: sem elas, a transação de uma cairia na outra.
  const unlinked = cells.filter((c) => c.bill.direction === "out" && happens(c) && c.own?.txId == null);
  const matched = pairUp(unlinked, txs, linkedIds(data), today).filter((m) => m.cell.bill.fixed);
  return new Set([...linked, ...matched.map((m) => m.tx.id)]);
}

/* ── Avisos ─────────────────────────────────────────────────────────────── */

const LATE_WINDOW = 10;

/** O que avisar no sino e no Início: vence hoje ou passou há pouco, sem pagamento. */
export function dueNow(data: BillData, txs: Tx[], today: string): Cell[] {
  const months = [...new Set([addDays(today, -LATE_WINDOW).slice(0, 7), today.slice(0, 7)])];
  return [...cellsOf({ ...data, bills: data.bills.filter((b) => b.notify) }, months, txs, today).values()]
    .flat()
    .filter((c) => c.status === "today" || (c.status === "late" && daysBetween(c.dueDate, today) <= LATE_WINDOW))
    .sort((a, b) => (a.dueDate < b.dueDate ? 1 : -1));
}
