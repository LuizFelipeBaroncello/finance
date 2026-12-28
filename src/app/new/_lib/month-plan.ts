import { comesFromFree, isOpen, totalsOf, type BillData, type Cell } from "./bills";
import { addDays, daysBetween, periodRange, type Period } from "./periods";
import { totals } from "./stats";
import type { Category, Tx } from "./types";

/** Uma fatia do dinheiro disponível no mês. */
export type Allocation = {
  id: number;
  /** YYYY-MM */
  month: string;
  name: string;
  amount: number;
  macroIds: number[];
  categoryIds: number[];
};

export type BufferEntry = {
  id: number;
  date: string;
  /** Preenchido quando é o fechamento de um mês (YYYY-MM). */
  month: string | null;
  amount: number;
  note: string;
};

/** Uso livre do mês, que já tem plano próprio e entra como uma fatia pronta. */
export type FreeSlice = { amount: number; spent: number };

export type Slice = Allocation & { spent: number };

export type MonthPlan = {
  income: { expected: number; received: number };
  /** `fromFree` é a parte das contas que sai do uso livre, por não ser fixa. */
  bills: { expected: number; paid: number; fromFree: number; open: Cell[] };
  /** Entradas menos as contas que não saem do uso livre: o que há para encaixar. */
  available: number;
  slices: Slice[];
  free: FreeSlice | null;
  allocated: number;
  /** O que o plano manda para o caixa buffer; negativo quando estourou. */
  leftover: number;
  /** Gasto do mês que não está em conta, fatia nem uso livre. */
  unplanned: number;
  /** Entrou menos saiu, pelo extrato. */
  actualNet: number;
};

/** Parte de um gasto que pertence às categorias de uma fatia. */
export function shareOf(
  tx: Tx,
  slice: Pick<Allocation, "macroIds" | "categoryIds">,
  macroOf: (categoryId: number) => number | null,
) {
  if (tx.type !== "debit" || tx.categoryIds.length === 0) return 0;
  const hits = tx.categoryIds.filter((id) => {
    if (slice.categoryIds.includes(id)) return true;
    const macro = macroOf(id);
    return macro !== null && slice.macroIds.includes(macro);
  });
  return tx.amount * (hits.length / tx.categoryIds.length);
}

export function monthPlan(input: {
  cells: Cell[];
  allocations: Allocation[];
  free: FreeSlice | null;
  /** Transações do mês. */
  txs: Tx[];
  /** Transações já usadas para pagar contas, para não contar duas vezes. */
  linked: Set<number>;
  categories: Category[];
}): MonthPlan {
  const { cells, allocations, free, txs, linked, categories } = input;
  const macro = new Map(categories.map((c) => [c.id, c.macroId]));
  const macroOf = (id: number) => macro.get(id) ?? null;
  const expected = totalsOf(cells);
  const paid = cells.filter((c) => c.status === "paid");
  const done = totalsOf(paid);
  // Já estão no aporte do uso livre: descontadas de novo, contariam duas vezes.
  const outOfFree = (list: Cell[]) => (free ? totalsOf(list.filter(comesFromFree)).out : 0);
  const fromFree = outOfFree(cells);
  const available = expected.net + fromFree;
  const loose = txs.filter((t) => !linked.has(t.id));
  const slices = allocations.map((a) => ({
    ...a,
    spent: loose.reduce((s, t) => s + shareOf(t, a, macroOf), 0),
  }));
  const allocated = slices.reduce((s, a) => s + a.amount, 0) + (free?.amount ?? 0);
  const real = totals(txs);
  const known =
    done.out - outOfFree(paid) + slices.reduce((s, a) => s + a.spent, 0) + Math.max(0, free?.spent ?? 0);
  return {
    income: { expected: expected.in, received: done.in },
    bills: { expected: expected.out, paid: done.out, fromFree, open: cells.filter((c) => c.bill.direction === "out" && isOpen(c)) },
    available,
    slices,
    free,
    allocated,
    leftover: available - allocated,
    unplanned: Math.max(0, real.out - known),
    actualNet: real.net,
  };
}

/* ── Curva planejada do mês ─────────────────────────────────────────────── */

/**
 * Gasto acumulado que o plano prevê até cada dia: as contas entram no
 * vencimento; o resto (fatias e uso livre) é diluído por igual.
 */
export function plannedCurve(input: {
  cells: Cell[];
  allocations: Allocation[];
  freeAmount: number;
  month: Period;
}): number[] | null {
  const { cells, allocations, freeAmount, month } = input;
  const bills = cells.filter(
    (c) => c.bill.direction === "out" && c.expected > 0 && !(freeAmount > 0 && comesFromFree(c)),
  );
  // Só com o uso livre a linha ficaria muito abaixo do gasto real: não compara.
  if (bills.length === 0 && allocations.length === 0) return null;
  const { from, to } = periodRange(month);
  const days = daysBetween(from, to) + 1;
  const spread = (allocations.reduce((s, a) => s + a.amount, 0) + freeAmount) / days;
  let sum = 0;
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i);
    sum += spread + bills.filter((c) => c.dueDate === date).reduce((s, c) => s + c.expected, 0);
    return sum;
  });
}

/* ── Caixa buffer ───────────────────────────────────────────────────────── */

export const bufferBalance = (entries: BufferEntry[]) => entries.reduce((s, e) => s + e.amount, 0);

const CLOSE_BACK = 3;

/** Meses terminados, com plano e ainda sem fechamento, do mais antigo ao mais novo. */
export function monthsToClose(input: {
  data: BillData;
  allocations: Allocation[];
  entries: BufferEntry[];
  today: string;
}): string[] {
  const { data, allocations, entries, today } = input;
  const starts = [...data.bills.map((b) => b.start), ...allocations.map((a) => a.month)].sort();
  if (starts.length === 0) return [];
  const closed = new Set(entries.map((e) => e.month));
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: CLOSE_BACK }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - CLOSE_BACK + i, 1));
    return d.toISOString().slice(0, 7);
  }).filter((month) => month >= starts[0] && !closed.has(month));
}
