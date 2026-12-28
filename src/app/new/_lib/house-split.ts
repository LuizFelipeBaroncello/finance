import { happens, type Bill, type Cell } from "./bills";

/** Quem divide a casa e quanto cada um ganha por mês. */
export type HouseSplit = { mySalary: number; partnerName: string; partnerSalary: number };

/** A minha parte das contas, de 0 a 1: a mesma que tenho na soma dos salários. */
export const myShare = (s: Pick<HouseSplit, "mySalary" | "partnerSalary">) =>
  s.mySalary / (s.mySalary + s.partnerSalary);

export type SplitRow = { cell: Cell; mine: number; partner: number };
export type SplitTotals = { total: number; mine: number; partner: number };

/** Reparte conta a conta, em centavos: as partes somam a conta e as linhas somam o total. */
export function splitCells(cells: Cell[], share: number): { rows: SplitRow[]; sum: SplitTotals } {
  const cents = { total: 0, mine: 0 };
  const rows = cells
    .filter((c) => c.bill.direction === "out" && c.bill.house && happens(c))
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0))
    .map((cell) => {
      const total = Math.round(cell.value * 100);
      const mine = Math.round(total * share);
      cents.total += total;
      cents.mine += mine;
      return { cell, mine: mine / 100, partner: (total - mine) / 100 };
    });
  return {
    rows,
    sum: { total: cents.total / 100, mine: cents.mine / 100, partner: (cents.total - cents.mine) / 100 },
  };
}

/**
 * Média por mês, contando só os meses com alguma conta da casa. null quando todo
 * mês é igual: aí ela não diz nada além do valor do mês.
 */
export function monthlyAverage(cells: Cell[], share: number): SplitTotals | null {
  const { rows, sum } = splitCells(cells, share);
  const byMonth = new Map<string, number>();
  for (const { cell } of rows) byMonth.set(cell.month, (byMonth.get(cell.month) ?? 0) + cell.value);
  const totals = [...byMonth.values()];
  if (totals.every((t) => Math.abs(t - totals[0]) < 0.01)) return null;
  const per = (v: number) => Math.round((v * 100) / totals.length) / 100;
  const [total, mine] = [per(sum.total), per(sum.mine)];
  return { total, mine, partner: Math.round((total - mine) * 100) / 100 };
}

/**
 * Entradas de todo mês do planejamento: um bom palpite para o próprio salário.
 * Se elas só começam depois de `month`, vale o primeiro mês delas.
 */
export function monthlyIncome(bills: Bill[], month: string) {
  const incomes = bills.filter((b) => b.direction === "in" && b.months.length === 0);
  const first = incomes.map((b) => b.start).sort()[0];
  const at = first > month ? first : month;
  return incomes.filter((b) => b.start <= at && (!b.end || b.end >= at)).reduce((s, b) => s + b.amount, 0);
}
