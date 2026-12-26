import { cellOf, type Bill, type BillMonth, type Cell } from "@/app/new/_lib/bills";
import { brl } from "@/app/new/_lib/money";
import { addDays, dayMonth, daysBetween } from "@/app/new/_lib/periods";

/** Se o cron falhar num dia, os seguintes ainda avisam o que venceu até aqui. */
const CATCH_UP_DAYS = 2;

export type OwnedBill = Bill & { clientId: number };

export type Notice = {
  clientId: number;
  title: string;
  body: string;
  url: string;
  cells: Cell[];
};

export const noticeKey = (billId: number, month: string) => `${billId}:${month}`;

/** Avisos de hoje: um por pessoa, juntando as contas que ainda não foram avisadas. */
export function noticesFor(input: {
  bills: OwnedBill[];
  months: BillMonth[];
  /** Chaves `noticeKey` já enviadas. */
  sent: Set<string>;
  today: string;
}): Notice[] {
  const { bills, months, sent, today } = input;
  const own = new Map(months.map((m) => [noticeKey(m.billId, m.month), m]));
  const candidates = [...new Set([addDays(today, -CATCH_UP_DAYS).slice(0, 7), today.slice(0, 7)])];
  const byClient = new Map<number, Cell[]>();
  for (const bill of bills) {
    if (!bill.notify) continue;
    for (const month of candidates) {
      const key = noticeKey(bill.id, month);
      const cell = cellOf(bill, month, own.get(key) ?? null, new Map(), today);
      const late = daysBetween(cell.dueDate, today);
      if ((cell.status !== "today" && cell.status !== "late") || late > CATCH_UP_DAYS || sent.has(key)) continue;
      byClient.set(bill.clientId, [...(byClient.get(bill.clientId) ?? []), cell]);
    }
  }
  return [...byClient].map(([clientId, cells]) => ({ clientId, cells, url: "/new/planejar", ...textOf(cells) }));
}

function textOf(cells: Cell[]): { title: string; body: string } {
  if (cells.length === 1) {
    const [c] = cells;
    const verb =
      c.bill.direction === "in"
        ? c.status === "today" ? "cai hoje" : `era para cair em ${dayMonth(c.dueDate)}`
        : c.status === "today" ? "vence hoje" : `venceu em ${dayMonth(c.dueDate)}`;
    return { title: `${c.bill.name} ${verb}`, body: brl(c.expected) };
  }
  const out = cells.filter((c) => c.bill.direction === "out");
  const incoming = cells.length - out.length;
  const title = [
    out.length > 0 && `${out.length} ${out.length === 1 ? "conta" : "contas"}`,
    incoming > 0 && `${incoming} ${incoming === 1 ? "entrada" : "entradas"}`,
  ]
    .filter(Boolean)
    .join(" e ");
  return {
    title: `${title} para hoje`,
    body: cells.map((c) => `${c.bill.name}: ${brl(c.expected)}`).join("\n"),
  };
}

/**
 * Só os serviços de push dos navegadores. O endereço é gravado pelo aparelho da
 * pessoa: sem isto o servidor chamaria qualquer host que alguém escrevesse lá.
 */
export function isPushEndpoint(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, port } = new URL(endpoint);
  return (
    protocol === "https:" &&
    port === "" &&
    /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(
      hostname,
    )
  );
}
