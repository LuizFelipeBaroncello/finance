import { normalizeText } from "@/lib/transactions/rules";
import type { Direction, Payment } from "./bills";
import { parseDecimal } from "./money";

/** Conta lida de uma planilha colada, pronta para conferir e criar. */
export type PastedBill = {
  name: string;
  direction: Direction;
  payment: Payment;
  amount: number;
  dueDay: number;
  /** false quando a planilha não diz o dia. */
  knowsDay: boolean;
  months: number[];
  start: string;
  end: string | null;
  /** Só os meses que fogem do padrão. */
  overrides: { month: string; amount: number | null; skipped: boolean }[];
};

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const INCOME = /salario|receita|entrada|rendimento|freela|bonus|decimo|13o|ferias|dividendo|reembolso/;
const ON_CARD = /spotf?i?fy|netflix|prime|disney|hbo|max|meli|icloud|google|youtube|assinatura|clube|globoplay|chatgpt|claude/;
const DEFAULT_DAY = 10;

/** Aceita "Janeiro", "jan", "jan/26" e "jan. 2026". */
function monthOf(text: string): { month: number; year: number | null } | null {
  const m = /^([a-z]{3,9})\.?(?:[ /-]*(\d{4}|\d{2}))?$/.exec(normalizeText(text));
  if (!m) return null;
  const at = MONTHS.indexOf(m[1].slice(0, 3));
  if (at < 0) return null;
  return { month: at + 1, year: m[2] ? Number(m[2]) + (m[2].length === 2 ? 2000 : 0) : null };
}

/** Põe cada coluna no seu ano. Sem ano no cabeçalho, conta a partir do escolhido e vira o ano depois de dezembro. */
function datedColumns(header: string[], year: number) {
  let current = year;
  let before = 0;
  return header.flatMap((text, at) => {
    const read = monthOf(text);
    if (!read) return [];
    if (read.year !== null) current = read.year;
    else if (read.month <= before) current += 1;
    before = read.month;
    return [{ at, month: read.month, key: `${current}-${String(read.month).padStart(2, "0")}` }];
  });
}

type CellValue = { kind: "value"; amount: number } | { kind: "skip" } | { kind: "settled" } | { kind: "blank" };

function readCell(text: string | undefined): CellValue {
  const raw = (text ?? "").trim();
  if (!raw) return { kind: "blank" };
  if (/^[-–—]+$/.test(raw)) return { kind: "skip" };
  if (/^quitad[oa]/i.test(raw)) return { kind: "settled" };
  const number = raw.replace(/r\$/i, "").replace(/\s/g, "");
  // "1.000" na planilha brasileira é mil, não um.
  const amount = /^\d{1,3}(\.\d{3})+$/.test(number) ? Number(number.replace(/\./g, "")) : parseDecimal(number);
  return amount === null || amount < 0 ? { kind: "blank" } : { kind: "value", amount };
}

/**
 * Lê o que o Google Sheets copia: uma linha por conta, uma coluna por mês.
 * Traço é mês pulado e "Quitado" encerra a conta. Linhas de total são ignoradas.
 */
export function parseBillSheet(text: string, year: number): PastedBill[] {
  const rows = text.split(/\r?\n/).map((line) => line.split("\t"));
  const header = rows.findIndex((r) => r.filter((c) => monthOf(c) !== null).length >= 2);
  if (header < 0) return [];
  const named = datedColumns(rows[header], year);
  // Meses que ninguém preencheu ainda não são meses sem conta.
  const last = named.findLastIndex(({ at }) => rows.slice(header + 1).some((r) => readCell(r[at]).kind !== "blank"));
  const columns = named.slice(0, last + 1);
  if (columns.length === 0) return [];

  return rows.slice(header + 1).flatMap((row): PastedBill[] => {
    const name = row.slice(0, columns[0].at).map((c) => c.trim()).find(Boolean) ?? "";
    const plain = normalizeText(name);
    if (!name || /\btotal\b/.test(plain)) return [];
    const cells = columns.map((c) => ({ month: c.month, key: c.key, cell: readCell(row[c.at]) }));
    const settledAt = cells.findIndex((c) => c.cell.kind === "settled");
    const alive = settledAt < 0 ? cells : cells.slice(0, settledAt);
    const values = alive.flatMap((c) => (c.cell.kind === "value" ? [{ month: c.month, amount: c.cell.amount }] : []));
    if (values.length === 0) return [];

    // Com valor na maioria dos meses é mensal; senão, só acontece naqueles.
    const monthly = values.length * 2 > alive.length;
    const amount = values[values.length - 1].amount;
    const day = Number(/\b(\d{1,2})$/.exec(plain)?.[1] ?? 0);
    const knowsDay = day >= 1 && day <= 31;
    return [
      {
        name,
        direction: INCOME.test(plain) ? "in" : "out",
        payment: ON_CARD.test(plain) ? "card" : "debit",
        amount,
        dueDay: knowsDay ? day : DEFAULT_DAY,
        knowsDay,
        months: monthly ? [] : [...new Set(values.map((v) => v.month))].sort((a, b) => a - b),
        start: columns[0].key,
        end: settledAt > 0 ? cells[settledAt - 1].key : null,
        overrides: alive.flatMap((c): PastedBill["overrides"] =>
          c.cell.kind === "value"
            ? c.cell.amount === amount
              ? []
              : [{ month: c.key, amount: c.cell.amount, skipped: false }]
            : monthly
              ? [{ month: c.key, amount: null, skipped: true }]
              : [],
        ),
      },
    ];
  });
}
