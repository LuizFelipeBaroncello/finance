import "server-only";
import { WebPushError, sendNotification } from "web-push";
import type { AdminClient } from "@/lib/supabase/admin";
import { isPushEndpoint, noticeKey, noticesFor, type Notice } from "./bill-notices";

export type Vapid = { subject: string; publicKey: string; privateKey: string };

type Device = { push_subscription_id: number; endpoint: string; p256dh: string; auth: string };

const PAGE = 1000;
/** O aviso é do dia: chegando depois disso já não serve. */
const TTL_SECONDS = 12 * 60 * 60;

async function every<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    all.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return all;
  }
}

/** Avisa cada pessoa das contas de hoje. Rodar de novo no mesmo dia não repete. */
export async function sendBillNotices(admin: AdminClient, vapid: Vapid, today: string) {
  const devices = await every((from, to) =>
    admin
      .from("push_subscription")
      .select("push_subscription_id, client_id, endpoint, p256dh, auth")
      .order("push_subscription_id")
      .range(from, to),
  );
  const clients = [...new Set(devices.map((d) => d.client_id))];
  if (clients.length === 0) return { notices: 0, sent: 0, removed: 0, failed: 0 };

  const since = `${shiftMonth(today, -1)}-01`;
  const bills = await every((from, to) =>
    admin
      .from("planned_bill")
      .select("*")
      .in("client_id", clients)
      .eq("notify", true)
      .order("planned_bill_id")
      .range(from, to),
  );
  const [months, sent] = await Promise.all([
    every((from, to) =>
      admin
        .from("planned_bill_month")
        .select("planned_bill_id, month, amount, skipped, paid, trans_id, planned_bill!inner(client_id)")
        .in("planned_bill.client_id", clients)
        .gte("month", since)
        .lte("month", today)
        .order("planned_bill_id")
        .order("month")
        .range(from, to),
    ),
    every((from, to) =>
      admin
        .from("bill_notice")
        .select("planned_bill_id, month")
        .gte("month", since)
        .order("planned_bill_id")
        .order("month")
        .range(from, to),
    ),
  ]);

  const notices = noticesFor({
    bills: bills.map((b) => ({
      id: b.planned_bill_id,
      clientId: b.client_id,
      direction: b.direction,
      name: b.name,
      amount: Number(b.amount),
      dueDay: b.due_day,
      payment: b.payment,
      months: b.months,
      start: b.start_month.slice(0, 7),
      end: b.end_month?.slice(0, 7) ?? null,
      categoryId: b.category_id,
      matchText: b.match_text ?? "",
      notify: b.notify,
    })),
    months: months.map((m) => ({
      billId: m.planned_bill_id,
      month: m.month.slice(0, 7),
      amount: m.amount === null ? null : Number(m.amount),
      skipped: m.skipped,
      paid: m.paid,
      txId: m.trans_id,
    })),
    sent: new Set(sent.map((s) => noticeKey(s.planned_bill_id, s.month.slice(0, 7)))),
    today,
  });

  const result = { notices: notices.length, sent: 0, removed: 0, failed: 0 };
  for (const notice of notices) {
    const rows = notice.cells.map((c) => ({ planned_bill_id: c.bill.id, month: `${c.month}-01` }));
    // Marca antes de enviar: se duas execuções coincidirem, a segunda falha aqui.
    const claim = await admin.from("bill_notice").insert(rows);
    if (claim.error) continue;
    const outcomes = await Promise.all(
      devices.filter((d) => d.client_id === notice.clientId).map((d) => sendTo(d, notice, vapid)),
    );
    result.sent += outcomes.filter((o) => o === "sent").length;
    result.failed += outcomes.filter((o) => o === "failed").length;
    const gone = devices.filter((d) => d.client_id === notice.clientId).filter((_, i) => outcomes[i] === "gone");
    if (gone.length > 0) {
      await admin
        .from("push_subscription")
        .delete()
        .in("push_subscription_id", gone.map((d) => d.push_subscription_id));
      result.removed += gone.length;
    }
    if (!outcomes.includes("sent")) {
      // Ninguém recebeu: libera para a próxima execução tentar de novo.
      for (const r of rows) await admin.from("bill_notice").delete().match(r);
    }
  }
  return result;
}

async function sendTo(device: Device, notice: Notice, vapid: Vapid): Promise<"sent" | "gone" | "failed"> {
  if (!isPushEndpoint(device.endpoint)) return "gone";
  try {
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify({ title: notice.title, body: notice.body, url: notice.url }),
      { vapidDetails: vapid, TTL: TTL_SECONDS, timeout: 10_000 },
    );
    return "sent";
  } catch (err) {
    // 404 e 410: a pessoa desligou o aviso ou o aparelho não existe mais.
    if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) return "gone";
    console.error("[aviso de conta]", err instanceof WebPushError ? err.statusCode : (err as Error).message);
    return "failed";
  }
}

function shiftMonth(date: string, by: number) {
  const [y, m] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}
