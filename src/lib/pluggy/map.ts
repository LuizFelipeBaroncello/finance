import { externalDateToAppDate } from "@/lib/dates";
import type { ParsedRow, TransactionKind } from "@/lib/transactions/types";

export type PluggyTransactionLike = {
  description: string;
  amount: number;
  type: "DEBIT" | "CREDIT";
  date: string;
};

export type MappedRow = ParsedRow & { type: TransactionKind };

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function dateWindow(days: number, now: Date = new Date()): { from: string; to: string } {
  const to = isoDate(now);
  const fromDate = new Date(now);
  fromDate.setUTCDate(fromDate.getUTCDate() - days);
  return { from: isoDate(fromDate), to };
}

/**
 * Converte uma transação da Pluggy para o formato do import.
 * - Data: em horário de Brasília (antes cortava a data em UTC, e um Pix depois
 *   das 21h caía no dia seguinte).
 * - Conta: DEBIT = saída (negativo), CREDIT = entrada (positivo).
 * - Cartão (`isCreditCard`): segue a convenção do CSV do cartão, compra
 *   positiva e estorno/crédito na fatura negativo.
 */
export function mapPluggyTransaction(
  tx: PluggyTransactionLike,
  isCreditCard = false,
): MappedRow {
  const abs = Math.abs(tx.amount);
  const isDebit = tx.type === "DEBIT";
  const rawAmount = isCreditCard ? (isDebit ? abs : -abs) : isDebit ? -abs : abs;
  return {
    date: externalDateToAppDate(tx.date),
    description: tx.description,
    amount: abs,
    rawAmount,
    type: isDebit ? "debit" : "credit",
  };
}
